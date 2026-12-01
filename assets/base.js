/* ============================================================
   HhiCc地图 · 底图瓦片
   ------------------------------------------------------------
   天地图（含安全密钥 sk）与公开占位底图（高德）的图层工厂，
   地图页与入库工作台共用。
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

  // 天地图 WMTS：开启「安全密钥」的应用必须带 &sk=，否则 403（安全核验失败）
  function tiandituUrl(layerName) {
    var q = "?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=" + layerName +
      "&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles" +
      "&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}" +
      "&tk=" + encodeURIComponent(cfg.TIANDITU_KEY);
    if (hasSk()) q += "&sk=" + encodeURIComponent(cfg.TIANDITU_SK);
    return "https://t{s}.tianditu.gov.cn/" + layerName + "_w/wmts" + q;
  }

  function options(withAttribution) {
    return {
      subdomains: ["1", "2", "3", "4"],
      maxZoom: 18,
      keepBuffer: (cfg.PERF && cfg.PERF.keepBuffer) || 6,
      updateWhenZooming: false,
      attribution: withAttribution ? "底图占位 &copy; 高德地图" : ""
    };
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
    var opts = options(true);
    opts.opacity = opacity;
    if (extra) for (var k in extra) opts[k] = extra[k];
    return L.tileLayer(
      "https://webrd0{s}.is.autonavi.com/appmaptile" +
        "?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}",
      opts
    );
  }

  // 给任意地图挂底图，带"3 张失败即回退"的快速失败逻辑
  function attach(map, opacity, labelOpacity, onFallback) {
    var state = { layers: [], fallback: false, errors: 0 };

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

    function guard(layer) {
      layer.on("tileerror", function () {
        if (state.fallback) return;
        if (++state.errors >= 3) addFallback();
      });
    }

    if (!hasKey()) {
      addFallback();
      return state;
    }

    clear();
    var vec = tiandituLayer("vec", opacity);
    var cva = tiandituLayer("cva", labelOpacity);
    guard(vec); guard(cva);
    state.layers.push(vec.addTo(map), cva.addTo(map));
    return state;
  }

  return {
    hasKey: hasKey,
    hasSk: hasSk,
    tiandituUrl: tiandituUrl,
    tiandituLayer: tiandituLayer,
    placeholderLayer: placeholderLayer,
    attach: attach
  };
})();
