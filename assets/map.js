/* ============================================================
   旅人笔记 · 地图底层
   ------------------------------------------------------------
   职责：底图（天地图 / 占位底图，含快速失败回退）、省名文字层、
        地点标记、选点模式、瓦片预取、视野控制。
   ============================================================ */

window.TN = window.TN || {};

window.TN.mapApi = (function () {
  "use strict";

  var cfg = window.TN.config;
  var BASE_MEMORY_KEY = "tn.base";
  var BASE_MEMORY_TTL = 30 * 60 * 1000; // 30 分钟内记住"天地图不可用"

  var map = null;
  var baseLayers = [];
  var usingFallback = false;
  var tileErrors = 0;
  var tileLoads = 0;
  var keyRejected = false;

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

  /* ---------------- 坐标系换算（WGS-84 ↔ GCJ-02） ----------------
     天地图是 WGS-84/CGCS2000，占位底图（高德）是 GCJ-02。
     数据一律以 WGS-84 存储；占位底图生效时只在"显示"这一步做偏移换算。 */
  var PI = Math.PI;
  var AXIS = 6378245.0;
  var EE = 0.00669342162296594323;

  function outOfChina(lat, lng) {
    return lng < 72.004 || lng > 137.8347 || lat < 0.8293 || lat > 55.8271;
  }

  function transformLat(x, y) {
    var ret = -100.0 + 2.0 * x + 3.0 * y + 0.2 * y * y + 0.1 * x * y + 0.2 * Math.sqrt(Math.abs(x));
    ret += (20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0 / 3.0;
    ret += (20.0 * Math.sin(y * PI) + 40.0 * Math.sin(y / 3.0 * PI)) * 2.0 / 3.0;
    ret += (160.0 * Math.sin(y / 12.0 * PI) + 320 * Math.sin(y * PI / 30.0)) * 2.0 / 3.0;
    return ret;
  }

  function transformLng(x, y) {
    var ret = 300.0 + x + 2.0 * y + 0.1 * x * x + 0.1 * x * y + 0.1 * Math.sqrt(Math.abs(x));
    ret += (20.0 * Math.sin(6.0 * x * PI) + 20.0 * Math.sin(2.0 * x * PI)) * 2.0 / 3.0;
    ret += (20.0 * Math.sin(x * PI) + 40.0 * Math.sin(x / 3.0 * PI)) * 2.0 / 3.0;
    ret += (150.0 * Math.sin(x / 12.0 * PI) + 300.0 * Math.sin(x / 30.0 * PI)) * 2.0 / 3.0;
    return ret;
  }

  function wgs84ToGcj02(lat, lng) {
    if (outOfChina(lat, lng)) return [lat, lng];
    var dLat = transformLat(lng - 105.0, lat - 35.0);
    var dLng = transformLng(lng - 105.0, lat - 35.0);
    var radLat = lat / 180.0 * PI;
    var magic = Math.sin(radLat);
    magic = 1 - EE * magic * magic;
    var sqrtMagic = Math.sqrt(magic);
    dLat = (dLat * 180.0) / ((AXIS * (1 - EE)) / (magic * sqrtMagic) * PI);
    dLng = (dLng * 180.0) / (AXIS / sqrtMagic * Math.cos(radLat) * PI);
    return [lat + dLat, lng + dLng];
  }

  function gcj02ToWgs84(lat, lng) {
    if (outOfChina(lat, lng)) return [lat, lng];
    // 一次反向近似即可把误差压到米级
    var g = wgs84ToGcj02(lat, lng);
    return [lat * 2 - g[0], lng * 2 - g[1]];
  }

  function toDisplay(lat, lng) {
    return usingFallback ? wgs84ToGcj02(lat, lng) : [lat, lng];
  }

  function fromDisplay(lat, lng) {
    return usingFallback ? gcj02ToWgs84(lat, lng) : [lat, lng];
  }

  /* ---------------- 底图 ---------------- */

  function hasKey() {
    var k = String(cfg.TIANDITU_KEY || "").trim();
    return k !== "" && k !== "在此填入" && k !== "在此填入";
  }

  function tiandituLayer(layerName, opacity) {
    return L.tileLayer(
      "https://t{s}.tianditu.gov.cn/" + layerName + "_w/wmts" +
        "?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=" + layerName +
        "&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles" +
        "&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&tk=" + encodeURIComponent(cfg.TIANDITU_KEY),
      {
        subdomains: ["0", "1", "2", "3", "4", "5", "6", "7"],
        opacity: opacity,
        maxZoom: 18,
        keepBuffer: cfg.PERF.keepBuffer,
        updateWhenZooming: false,   // 缩放中不请求中间层，只拉伸已有瓦片
        attribution: '&copy; <a href="https://www.tianditu.gov.cn/" target="_blank" rel="noopener">天地图</a>'
      }
    );
  }

  function placeholderLayer(opacity) {
    return L.tileLayer(
      "https://webrd0{s}.is.autonavi.com/appmaptile" +
        "?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}",
      {
        subdomains: ["1", "2", "3", "4"],
        opacity: opacity,
        maxZoom: 18,
        keepBuffer: cfg.PERF.keepBuffer,
        updateWhenZooming: false,
        attribution: "底图占位 &copy; 高德地图"
      }
    );
  }

  function clearBaseLayers() {
    baseLayers.forEach(function (layer) { map.removeLayer(layer); });
    baseLayers = [];
  }

  function addBaseLayers() {
    clearBaseLayers();
    if (usingFallback) {
      baseLayers.push(placeholderLayer(cfg.TILE_OPACITY).addTo(map));
      return;
    }
    baseLayers.push(tiandituLayer("vec", cfg.TILE_OPACITY).addTo(map));
    baseLayers.push(tiandituLayer("cva", cfg.LABEL_OPACITY).addTo(map));
  }

  function rememberBase(value) {
    try {
      sessionStorage.setItem(BASE_MEMORY_KEY, JSON.stringify({ base: value, at: Date.now() }));
    } catch (e) {}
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
    renderPlaces();
    map.fire("tn:basechange", { fallback: true, reason: reason });
    console.warn("[旅人笔记] 天地图瓦片不可用（" + reason + "），已切换公开占位底图，并在 30 分钟内记住该状态。");
  }

  function onTileError() {
    if (usingFallback) return;
    tileErrors++;
    // 前 3 张就失败说明不是偶发网络抖动，立刻回退，不让用户干等
    if (tileErrors >= 3) {
      keyRejected = true;
      switchToFallback("tile-error x" + tileErrors);
    }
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
    var layer = baseLayers[baseLayers.length - 1];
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
      // 惯性拖动更跟手，但别滑太远
      inertiaDeceleration: 2600
    });

    L.control.zoom({ position: "bottomright" }).addTo(map);

    var override = queryBaseOverride();
    var recalled = recalledBase();
    if (override === "amap") {
      usingFallback = true;
    } else if (override === "tdt") {
      usingFallback = false;
    } else if (!hasKey()) {
      usingFallback = true;
    } else if (recalled === "amap") {
      usingFallback = true;
      console.info("[旅人笔记] 30 分钟内天地图曾不可用，本次直接用占位底图。加 ?base=tdt 可强制重试。");
    }

    addBaseLayers();

    baseLayers.forEach(function (layer) {
      layer.on("tileloadstart", function () { tileLoads++; });
      layer.on("tileerror", onTileError);
    });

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
    map.on("mousedown", function () { map.getContainer().classList.add("is-dragging"); });
    map.on("mouseup", function () { map.getContainer().classList.remove("is-dragging"); });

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
    toGcj: wgs84ToGcj02,
    toWgs: gcj02ToWgs84,
    prefetchNow: prefetchNext
  };
})();
