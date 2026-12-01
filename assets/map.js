/* ============================================================
   HhiCc地图 · 地图底层
   ------------------------------------------------------------
   职责：底图（天地图 / 占位底图，含快速失败回退）、省名文字层、
        地点标记、选点模式、瓦片预取、视野控制。
   坐标换算见 assets/geo.js，瓦片图层见 assets/base.js。
   ============================================================ */

window.TN = window.TN || {};

window.TN.mapApi = (function () {
  "use strict";

  var cfg = window.TN.config;
  var geo = window.TN.geo;
  var base = window.TN.base;
  var BASE_MEMORY_KEY = "tn.base";
  var BASE_MEMORY_TTL = 3 * 60 * 1000; // 只记 3 分钟，避免"一次抖动半小时都回不来"

  var map = null;
  var baseLayers = [];
  var usingFallback = false;
  var tileErrors = 0;
  var tileLoads = 0;
  var errorWindow = [];
  var probeTimer = null;
  var BASE_TYPE_KEY = "tn.baseType";
  var baseType = (cfg.DEFAULT_BASE || "vector");

  var provinceLayer = null;
  var placesLayer = null;
  var places = [];
  var placeClickHandler = null;
  var pickHandler = null;
  var tempPin = null;

  var prefetchTimer = null;
  var prefetched = {};
  var prefetchImages = [];

  /* ---------------- 省名文字层 ----------------
     天地图注记层在北京/上海等直辖市之外，省名要到 z5 才出现；
     全国视野下补一层纯文字省名。只是文字：不可点击、不弹窗。
     数组顺序 = 优先级，放不下时后面的先让位。 */
  var PROVINCE_LABELS = [
    ["新疆", 41.0, 84.5], ["西藏", 31.5, 88.0], ["内蒙古", 43.4, 112.0],
    ["青海", 35.6, 96.0], ["四川", 30.6, 102.5], ["黑龙江", 47.9, 128.0],
    ["云南", 25.0, 101.5], ["甘肃", 38.5, 100.5], ["广西", 23.5, 108.5],
    ["湖南", 27.8, 111.7], ["陕西", 35.2, 108.9], ["河北", 38.6, 115.2],
    ["山西", 37.5, 112.3], ["山东", 36.3, 118.2], ["河南", 33.9, 113.5],
    ["湖北", 31.0, 112.5], ["安徽", 31.8, 117.2], ["江西", 27.6, 115.7],
    ["福建", 26.0, 118.0], ["贵州", 26.6, 106.6], ["广东", 23.6, 113.2],
    ["辽宁", 41.6, 122.9], ["吉林", 43.7, 126.2], ["浙江", 29.2, 120.3],
    ["江苏", 33.2, 119.5], ["宁夏", 37.3, 106.2], ["海南", 19.2, 109.7],
    ["台湾", 23.7, 121.0], ["北京", 40.3, 116.2], ["天津", 39.1, 117.3],
    ["上海", 31.2, 121.4], ["重庆", 29.9, 107.7]
  ];
  var PROVINCE_LABEL_MAX_ZOOM = 4.5;

  function toDisplay(lat, lng) { return geo.toDisplay(lat, lng, usingFallback); }
  function fromDisplay(lat, lng) { return geo.fromDisplay(lat, lng, usingFallback); }

  /* ---------------- 底图 ---------------- */

  function clearBaseLayers() {
    baseLayers.forEach(function (layer) { map.removeLayer(layer); });
    baseLayers = [];
  }

  function addBaseLayers() {
    clearBaseLayers();
    var layers = base.layersFor(baseType, usingFallback);
    layers.forEach(function (layer) {
      layer.on("tileerror", onTileError);
      layer.on("tileload", onTileLoad);
      baseLayers.push(layer.addTo(map));
    });
    document.body.setAttribute("data-base", usingFallback ? "fallback" : baseType);
  }

  function loadStoredBaseType() {
    try {
      var v = localStorage.getItem(BASE_TYPE_KEY);
      if (v && (cfg.BASES || {})[v]) return v;
    } catch (e) {}
    return cfg.DEFAULT_BASE || "vector";
  }

  function setBaseType(type) {
    if (!(cfg.BASES || {})[type]) return;
    baseType = type;
    try { localStorage.setItem(BASE_TYPE_KEY, type); } catch (e) {}
    // 回退状态下点任意底图 = 重试天地图
    if (usingFallback) {
      usingFallback = false;
      forgetBase();
      clearInterval(probeTimer);
    }
    tileErrors = 0; tileLoads = 0; errorWindow = [];
    addBaseLayers();
    if (map) map.fire("tn:basechange", { baseType: baseType, fallback: usingFallback });
  }

  function rememberBase(value) {
    try {
      sessionStorage.setItem(BASE_MEMORY_KEY, JSON.stringify({ base: value, at: Date.now() }));
    } catch (e) {}
  }

  function forgetBase() {
    try { sessionStorage.removeItem(BASE_MEMORY_KEY); } catch (e) {}
  }

  function recalledBase() {
    try {
      var raw = sessionStorage.getItem(BASE_MEMORY_KEY);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      if (!obj || !obj.at || Date.now() - obj.at > BASE_MEMORY_TTL) return null;
      return obj.base;
    } catch (e) { return null; }
  }

  function queryBaseOverride() {
    var m = /[?&]base=(tdt|amap)\b/.exec(location.search);
    return m ? m[1] : null;
  }

  function switchToFallback(reason) {
    if (usingFallback) return;
    usingFallback = true;
    addBaseLayers();
    rememberBase("amap");
    startProbe();
    renderPlaces();
    map.fire("tn:basechange", { fallback: true, reason: reason });
    console.warn("[HhiCc地图] 天地图瓦片不可用（" + reason + "），已切换公开占位底图，并在 30 分钟内记住该状态。");
  }

  function onTileLoad() {
    tileLoads++;

  }

  // 底图服务是否真的挂了（限流 429 / 断网）？连续失败后探一张已知瓦片即可判定。
  // 探测成功 = 偶发抖动，继续正常加载；探测失败 = 整张底图不可用，立刻切备用底图。
  var probing = false;

  function probeForFallback() {
    if (probing || usingFallback) return;
    probing = true;
    var url = base.tiandituUrl("vec")
      .replace("{s}", "0").replace("{z}", "4")
      .replace("{x}", "13").replace("{y}", "6") + "&_probe=" + Date.now();
    var img = new Image();
    var settled = false;
    function done(ok) {
      if (settled) return;
      settled = true;
      probing = false;
      if (ok) {
        // 偶发失败：清计数，等瓦片自然补齐
        tileErrors = 0;
        tileLoads = 0;
        errorWindow = [];
      } else {
        switchToFallback("probe failed (429/offline)");
      }
    }
    img.onload = function () { done(true); };
    img.onerror = function () { done(false); };
    setTimeout(function () { done(false); }, 4000);
    img.src = url;
  }

  // 成片失败（限流 429 / 断网 / 服务异常）→ 先探测再决定要不要切备用底图
  function onTileError() {
    if (usingFallback) return;
    var now = Date.now();
    errorWindow.push(now);
    errorWindow = errorWindow.filter(function (t) { return now - t < 8000; });
    tileErrors++;
    var total = tileErrors + tileLoads;
    var ratio = total > 0 ? tileErrors / total : 0;
    if (errorWindow.length >= 6 && ratio > 0.45) probeForFallback();
  }

  // 回退后每 20 秒探一次天地图，通了就自动切回来
  function startProbe() {
    clearInterval(probeTimer);
    probeTimer = setInterval(probePrimary, 20000);
  }

  function probePrimary() {
    if (!usingFallback) { clearInterval(probeTimer); return; }
    var img = new Image();
    var url = base.tiandituUrl("vec")
      .replace("{s}", "0").replace("{z}", "4")
      .replace("{x}", "13").replace("{y}", "6");
    img.onload = function () {
      clearInterval(probeTimer);
      restorePrimary();
    };
    img.src = url;
  }

  function restorePrimary() {
    if (!usingFallback) return;
    usingFallback = false;
    forgetBase();
    tileErrors = 0; tileLoads = 0; errorWindow = [];
    addBaseLayers();
    renderPlaces();
    map.fire("tn:basechange", { fallback: false });
    console.info("[HhiCc地图] 天地图已恢复，自动切回。");
  }

  /* ---------------- 省名层 ---------------- */

  function addProvinceLabels() {
    provinceLayer = L.layerGroup();
    PROVINCE_LABELS.forEach(function (item) {
      L.marker([item[1], item[2]], {
        icon: L.divIcon({
          className: "province-label",
          html: "<span>" + item[0] + "</span>",
          iconSize: [0, 0]
        }),
        interactive: false,
        keyboard: false
      }).addTo(provinceLayer);
    });
    provinceLayer.addTo(map);
    syncProvinceLabels();
  }

  function syncProvinceLabels() {
    if (!map) return;
    map.getContainer().classList.toggle(
      "province-labels-off",
      map.getZoom() >= PROVINCE_LABEL_MAX_ZOOM
    );
    layoutProvinceLabels();
  }

  // 放不下的省名直接隐藏，绝不压字（手机窄屏尤其需要）
  function layoutProvinceLabels() {
    if (!map || !provinceLayer) return;
    if (map.getZoom() >= PROVINCE_LABEL_MAX_ZOOM) return;

    var size = map.getSize();
    var placed = [];

    provinceLayer.eachLayer(function (marker) {
      var el = marker.getElement && marker.getElement();
      if (!el) return;
      var span = el.firstChild;
      if (!span) return;

      var pt = map.latLngToContainerPoint(marker.getLatLng());
      var margin = 48;
      if (pt.x < -margin || pt.y < -margin || pt.x > size.x + margin || pt.y > size.y + margin) {
        span.style.visibility = "hidden";
        return;
      }

      var w = span.offsetWidth;
      var h = span.offsetHeight;
      var box = { l: pt.x - w / 2, r: pt.x + w / 2, t: pt.y - h / 2, b: pt.y + h / 2 };
      var pad = 3;
      var hits = false;
      for (var i = 0; i < placed.length; i++) {
        var p = placed[i];
        if (!(box.r + pad < p.l || box.l - pad > p.r || box.b + pad < p.t || box.t - pad > p.b)) {
          hits = true;
          break;
        }
      }
      if (hits) {
        span.style.visibility = "hidden";
      } else {
        span.style.visibility = "visible";
        placed.push(box);
      }
    });
  }

  /* ---------------- 地点标记 ---------------- */

  function dotIcon(index) {
    var delay = cfg.ANIM.markers ? Math.min(index, 12) * 45 : 0;
    return L.divIcon({
      className: "tn-dot",
      html: '<span style="--d:' + delay + 'ms"></span>',
      iconSize: [16, 16],
      iconAnchor: [8, 8]
    });
  }

  function renderPlaces() {
    if (!placesLayer) return;
    placesLayer.clearLayers();
    places.forEach(function (place, i) {
      var ll = toDisplay(place.lat, place.lng);
      var marker = L.marker(ll, {
        icon: dotIcon(i),
        title: place.name,
        keyboard: true,
        riseOnHover: true
      });
      marker.on("click", function (ev) {
        if (ev && ev.originalEvent) L.DomEvent.stopPropagation(ev);
        if (placeClickHandler) placeClickHandler(place);
      });
      if (place.name) {
        marker.bindTooltip(place.name, {
          direction: "top",
          offset: [0, -10],
          opacity: 1,
          className: "tn-tip"
        });
      }
      marker.addTo(placesLayer);
    });
    map.fire("tn:placesrendered", { count: places.length });
  }

  function setPlaces(list) {
    places = Array.isArray(list) ? list : [];
    renderPlaces();
  }

  /* ---------------- 选点模式 ---------------- */

  function onMapClickPick(ev) {
    var wgs = fromDisplay(ev.latlng.lat, ev.latlng.lng);
    setTempPin(wgs[0], wgs[1]);
    document.body.classList.remove("is-picking");
    if (pickHandler) pickHandler({ lat: wgs[0], lng: wgs[1] });
  }

  function startPick() {
    if (!map) return;
    document.body.classList.add("is-picking");
    map.off("click", onMapClickPick);
    map.on("click", onMapClickPick);
  }

  function stopPick() {
    if (!map) return;
    document.body.classList.remove("is-picking");
    map.off("click", onMapClickPick);
  }

  function setTempPin(lat, lng) {
    if (!map) return;
    clearTempPin();
    var ll = toDisplay(lat, lng);
    tempPin = L.marker(ll, {
      icon: L.divIcon({
        className: "tn-pin",
        html: "<span></span>",
        iconSize: [26, 26],
        iconAnchor: [13, 13]
      }),
      interactive: false,
      keyboard: false,
      zIndexOffset: 500
    }).addTo(map);
  }

  function clearTempPin() {
    if (tempPin && map) {
      map.removeLayer(tempPin);
      tempPin = null;
    }
  }

  /* ---------------- 瓦片预取 ----------------
     空闲时把下一级缩放需要的瓦片悄悄下好（瓦片带 Cache-Control，
     浏览器缓存命中后，用户真正放大时几乎瞬间出图）。 */
  function lon2tile(lon, z) { return Math.floor((lon + 180) / 360 * Math.pow(2, z)); }
  function lat2tile(lat, z) {
    var r = lat * Math.PI / 180;
    return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * Math.pow(2, z));
  }

  function tileUrlFor(layer, x, y, z) {
    var tpl = layer && layer._url;
    if (!tpl) return null;
    var subs = (layer.options && layer.options.subdomains) || [""];
    var s = subs[Math.abs(x + y) % subs.length];
    return tpl
      .replace("{s}", s)
      .replace("{x}", String(x))
      .replace("{y}", String(y))
      .replace("{z}", String(z));
  }

  function prefetchNext() {
    if (!map || !cfg.PERF.prefetch) return;
    var layer = baseLayers[0];
    if (!layer || !layer._url) return;

    var z = Math.round(map.getZoom()) + 1;
    if (z > map.getMaxZoom()) return;

    var b = map.getBounds();
    var x0 = lon2tile(b.getWest(), z), x1 = lon2tile(b.getEast(), z);
    var y0 = lat2tile(b.getNorth(), z), y1 = lat2tile(b.getSouth(), z);
    var max = cfg.PERF.prefetchMaxTiles || 12;
    var queued = 0;

    for (var x = x0; x <= x1 && queued < max; x++) {
      for (var y = y0; y <= y1 && queued < max; y++) {
        var key = z + "/" + x + "/" + y;
        if (prefetched[key]) continue;
        var url = tileUrlFor(layer, x, y, z);
        if (!url) return;
        prefetched[key] = 1;
        var img = new Image();
        img.decoding = "async";
        img.src = url;
        prefetchImages.push(img);
        queued++;
      }
    }
    if (prefetchImages.length > 64) prefetchImages.splice(0, prefetchImages.length - 64);
  }

  function schedulePrefetch() {
    clearTimeout(prefetchTimer);
    prefetchTimer = setTimeout(prefetchNext, 900);
  }

  /* ---------------- 视野 ---------------- */

  function fitChina() {
    var size = map.getSize();
    var padX = size.x < 700 ? 6 : 16;
    map.fitBounds(cfg.INITIAL_BOUNDS, {
      paddingTopLeft: [padX, 54],   // 让开顶部标题栏
      paddingBottomRight: [padX, 10],
      animate: false
    });
    syncProvinceLabels();
  }

  function resetView() {
    if (!map) return;
    var size = map.getSize();
    var padX = size.x < 700 ? 6 : 16;
    map.flyToBounds(cfg.INITIAL_BOUNDS, {
      paddingTopLeft: [padX, 54],
      paddingBottomRight: [padX, 10],
      duration: 0.8
    });
  }

  /* ---------------- 初始化 ---------------- */

  function init() {
    if (map || !window.L) return;

    map = L.map("map", {
      center: [35.6, 104.6],
      zoom: 4,
      minZoom: 3,
      maxZoom: 18,
      zoomSnap: 0.25,
      zoomDelta: 1,
      zoomControl: false,
      worldCopyJump: true,
      attributionControl: true,
      inertiaDeceleration: 2600
    });

    L.control.zoom({ position: "bottomright" }).addTo(map);

    var override = queryBaseOverride();
    var recalled = recalledBase();
    if (override === "amap") {
      usingFallback = true;
    } else if (override === "tdt") {
      usingFallback = false;
    } else if (!base.hasKey()) {
      usingFallback = true;
    } else if (recalled === "amap") {
      usingFallback = true;
      console.info("[HhiCc地图] 30 分钟内天地图曾不可用，本次直接用占位底图。加 ?base=tdt 可强制重试。");
    }

    baseType = loadStoredBaseType();
    addBaseLayers();

    addProvinceLabels();
    placesLayer = L.layerGroup().addTo(map);
    renderPlaces();

    map.on("zoomend", function () {
      syncProvinceLabels();
      schedulePrefetch();
    });
    map.on("moveend", function () {
      layoutProvinceLabels();
      schedulePrefetch();
    });

    fitChina();
    schedulePrefetch();

    var container = document.getElementById("map");
    var resizeTimer = null;
    var userMoved = false;
    map.on("dragend", function () { userMoved = true; });
    map.on("zoomend", function () { userMoved = true; });
    function onResize() {
      if (userMoved) return;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        map.invalidateSize();
        fitChina();
      }, 200);
    }
    if (window.ResizeObserver && container) {
      new ResizeObserver(onResize).observe(container);
    } else {
      window.addEventListener("resize", onResize);
    }

    window.TN.map = map;
  }

  /* ---------------- 对外接口 ---------------- */

  return {
    init: init,
    getMap: function () { return map; },
    isFallback: function () { return usingFallback; },
    getBaseType: function () { return baseType; },
    nativeMaxZoom: function () {
      var c = base.baseConfig(usingFallback ? "vector" : baseType);
      var max = 18;
      (c.layers || []).forEach(function (l) { if (l.maxNativeZoom && l.maxNativeZoom < max) max = l.maxNativeZoom; });
      return max;
    },
    retryPrimary: function () { if (usingFallback) { setBaseType(baseType); } },
    debugState: function () {
      return {
        fallback: usingFallback, errors: tileErrors, loads: tileLoads,
        window: errorWindow.length, probing: probing, base: baseType
      };
    },
    setBaseType: setBaseType,
    setPlaces: setPlaces,
    getPlaces: function () { return places; },
    onPlaceClick: function (fn) { placeClickHandler = fn; },
    onPick: function (fn) { pickHandler = fn; },
    startPick: startPick,
    stopPick: stopPick,
    setTempPin: setTempPin,
    clearTempPin: clearTempPin,
    resetView: resetView,
    toDisplay: toDisplay,
    fromDisplay: fromDisplay,
    toGcj: geo.wgs84ToGcj02,
    toWgs: geo.gcj02ToWgs84,
    prefetchNow: prefetchNext
  };
})();
