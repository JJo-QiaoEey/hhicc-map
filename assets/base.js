/* ============================================================
   HhiCc地图 · 底图瓦片
   ------------------------------------------------------------
   天地图三种底图（矢量 / 影像 / 地形，含安全密钥 sk）
   与公开占位底图（高德）的图层工厂，地图页与入库工作台共用。
   ============================================================ */

window.TN = window.TN || {};

window.TN.base = (function () {
  "use strict";

  var cfg = window.TN.config;

  function hasKey() {
    var k = String(cfg.TIANDITU_KEY || "").trim();
    return k !== "" && k !== "在此填入";
  }

  function hasSk() {
    var s = String(cfg.TIANDITU_SK || "").trim();
    return s !== "" && s !== "在此填入";
  }

  function baseConfig(type) {
    var all = (cfg.BASES) || {};
    return all[type] || all.vector || {
      base: "vec", labelLayer: "cva", opacity: cfg.TILE_OPACITY, labelOpacity: cfg.LABEL_OPACITY
    };
  }

  // 天地图 WMTS：开启「安全密钥」的应用必须带 &sk=，否则 403（安全核验失败）
  function tiandituUrl(layerName) {
    var q = "?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=" + layerName +
      "&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles" +
      "&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}" +
      "&tk=" + encodeURIComponent(cfg.TIANDITU_KEY);
    if (hasSk()) q += "&sk=" + encodeURIComponent(cfg.TIANDITU_SK);
    return "https://t{s}.tianditu.gov.cn/" + layerName + "_w/wmts" + q;
  }

  function tiandituLayer(layerName, opacity, extra) {
    var opts = {
      subdomains: ["0", "1", "2", "3", "4", "5", "6", "7"],
      opacity: opacity,
      maxZoom: 18,
      keepBuffer: (cfg.PERF && cfg.PERF.keepBuffer) || 6,
      updateWhenZooming: false,
      attribution: '&copy; <a href="https://www.tianditu.gov.cn/" target="_blank" rel="noopener">天地图</a>'
    };
    if (extra) for (var k in extra) opts[k] = extra[k];
    return L.tileLayer(tiandituUrl(layerName), opts);
  }

  function placeholderLayer(opacity, extra) {
    var opts = {
      subdomains: ["1", "2", "3", "4"],
      opacity: opacity,
      maxZoom: 18,
      keepBuffer: (cfg.PERF && cfg.PERF.keepBuffer) || 6,
      updateWhenZooming: false,
      attribution: "底图占位 &copy; 高德地图"
    };
    if (extra) for (var k in extra) opts[k] = extra[k];
    return L.tileLayer(
      "https://webrd0{s}.is.autonavi.com/appmaptile" +
        "?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}",
      opts
    );
  }

  // 按底图类型返回 [底图层, 注记层]；fallback 时只有一张占位底图
  function layersFor(type, fallback) {
    if (fallback) return [placeholderLayer(cfg.TILE_OPACITY)];
    var c = baseConfig(type);
    // 影像/地形瓦片更重：少留几圈、等缩放停下来再批量取，避免"边缩放边抢带宽"导致超时
    var heavy = (type === "imagery" || type === "terrain");
    var extra = heavy
      ? { keepBuffer: 3, updateWhenIdle: true, errorTileUrl: TRANSPARENT_TILE }
      : { errorTileUrl: TRANSPARENT_TILE };
    return [
      tiandituLayer(c.base, c.opacity, extra),
      tiandituLayer(c.labelLayer, c.labelOpacity, extra)
    ];
  }

  // 1x1 透明像素：某块瓦片确实缺失时就留背景色，而不是破图图标
  var TRANSPARENT_TILE = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

  // 给任意地图挂底图（默认矢量），带"3 张失败即回退"的快速失败逻辑。
  // 入库工作台用这个；主站走 map.js 自己的底图类型切换。
  function attach(map, opacity, labelOpacity, onFallback) {
    var state = { layers: [], fallback: false, errors: 0, type: "vector" };

    function clear() {
      state.layers.forEach(function (l) { map.removeLayer(l); });
      state.layers = [];
    }

    function addFallback() {
      clear();
      state.fallback = true;
      state.layers.push(placeholderLayer(opacity).addTo(map));
      if (onFallback) onFallback({ fallback: true });
    }

    function add(type) {
      state.type = type || state.type;
      clear();
      var pair = layersFor(state.type, false);
      pair.forEach(function (layer) {
        layer.on("tileerror", function () {
          if (state.fallback) return;
          if (++state.errors >= 3) addFallback();
        });
        state.layers.push(layer.addTo(map));
      });
    }

    if (!hasKey()) addFallback();
    else add("vector");

    return {
      state: state,
      setType: add,
      isFallback: function () { return state.fallback; }
    };
  }

  return {
    hasKey: hasKey,
    hasSk: hasSk,
    baseConfig: baseConfig,
    tiandituUrl: tiandituUrl,
    tiandituLayer: tiandituLayer,
    placeholderLayer: placeholderLayer,
    layersFor: layersFor,
    attach: attach
  };
})();
