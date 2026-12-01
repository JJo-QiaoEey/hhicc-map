/* ============================================================
   旅人笔记 · 地图画布
   ------------------------------------------------------------
   本阶段只做一张完整的中国地图画布：
   没有地点、没有标注点、没有筛选、没有详情卡片。
   底图用「天地图」（官方、边界完整、坐标系与 WGS-84 一致）。
   没填 Key 时自动退回公开浅色底图，保证页面任何时候都能打开。
   ============================================================ */

"use strict";

/* ---------------- 配置区（只改这里） ---------------- */

// 天地图 Key：在 https://console.tianditu.gov.cn/ 免费申请。
// 留空或保持"在此填入"时，自动使用公开浅色底图占位。
const TIANDITU_KEY = "25664a787e7f8a32691fd793c50191b8";

// 底图淡化程度，取值 0.3 ~ 0.5（越接近 1 越清楚，越小越素）
const TILE_OPACITY = 0.5;
// 地名注记层单独给一点透明度，保证省名 / 城市名看得清
const LABEL_OPACITY = 0.68;

// 初始视野：中国大陆及海南的范围（西南角 / 东北角）
const CHINA_BOUNDS = [[17.8, 73.4], [53.7, 135.2]];

/* ---------------- 底图定义 ---------------- */

const TDT_ATTR = '&copy; <a href="https://www.tianditu.gov.cn/" target="_blank" rel="noopener">天地图</a>';

// 天地图官方底图：矢量底图 vec + 中文注记 cva
function tiandituLayer(layer, opacity) {
  return L.tileLayer(
    "https://t{s}.tianditu.gov.cn/" + layer + "_w/wmts" +
      "?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=" + layer +
      "&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles" +
      "&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&tk=" + encodeURIComponent(TIANDITU_KEY),
    {
      subdomains: ["0", "1", "2", "3", "4", "5", "6", "7"],
      opacity: opacity,
      maxZoom: 18,
      attribution: TDT_ATTR
    }
  );
}

// 公开浅色底图占位（中文注记，含完整边界与九段线；坐标系 GCJ-02）
function placeholderLayer(opacity) {
  return L.tileLayer(
    "https://webrd0{s}.is.autonavi.com/appmaptile" +
      "?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}",
    {
      subdomains: ["1", "2", "3", "4"],
      opacity: opacity,
      maxZoom: 18,
      attribution: "底图占位 &copy; 高德地图"
    }
  );
}

/* ---------------- 省名文字层 ----------------
   天地图注记在北京、上海等直辖市之外，省名要到 z5 才出现；
   这里补一层纯文字省名，让默认的全国视野就有省名。
   只是文字：不可点击、不弹窗、不存任何地点数据。
   坐标为 WGS-84，与天地图坐标系一致。
   数组顺序 = 显示优先级，空间不够时后面的先让位。 */
const PROVINCE_LABELS = [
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

// 缩放到 4.5 以上时瓦片就是 z5，底图自带省名与城市名，隐去这层文字避免重叠
const PROVINCE_LABEL_MAX_ZOOM = 4.5;

/* ---------------- 运行状态 ---------------- */

let map = null;
let provinceLayer = null;
let userMoved = false;
let usingFallbackBase = false;
let failedTileCount = 0;

function hasRealKey() {
  const k = String(TIANDITU_KEY || "").trim();
  return k !== "" && k !== "在此填入";
}

/* ---------------- 图层组装 ---------------- */

function addBaseLayers() {
  if (usingFallbackBase) {
    placeholderLayer(TILE_OPACITY).addTo(map);
    return;
  }
  tiandituLayer("vec", TILE_OPACITY).addTo(map);
  tiandituLayer("cva", LABEL_OPACITY).addTo(map);
}

function addProvinceLabels() {
  const group = L.layerGroup();
  PROVINCE_LABELS.forEach(function (item) {
    L.marker([item[1], item[2]], {
      icon: L.divIcon({
        className: "province-label",
        html: "<span>" + item[0] + "</span>",
        iconSize: [0, 0]
      }),
      interactive: false,
      keyboard: false
    }).addTo(group);
  });
  group.addTo(map);
  provinceLayer = group;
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

/* 省名自动避让：屏幕上放不下的省名直接隐去，绝不互相压字。
   这样做的好处是手机窄屏、桌面宽屏都能保持干净，不需要按设备写死。 */
function layoutProvinceLabels() {
  if (!map || !provinceLayer) return;
  if (map.getZoom() >= PROVINCE_LABEL_MAX_ZOOM) return; // 该层级整层由 CSS 隐藏

  const size = map.getSize();
  const placed = [];

  provinceLayer.eachLayer(function (marker) {
    const el = marker.getElement && marker.getElement();
    if (!el) return;
    const span = el.firstChild;
    if (!span) return;

    const pt = map.latLngToContainerPoint(marker.getLatLng());
    const margin = 48;
    if (pt.x < -margin || pt.y < -margin || pt.x > size.x + margin || pt.y > size.y + margin) {
      span.style.visibility = "hidden";
      return;
    }

    const w = span.offsetWidth;
    const h = span.offsetHeight;
    const box = {
      l: pt.x - w / 2, r: pt.x + w / 2,
      t: pt.y - h / 2, b: pt.y + h / 2
    };
    const pad = 3;
    const hits = placed.some(function (p) {
      return !(box.r + pad < p.l || box.l - pad > p.r || box.b + pad < p.t || box.t - pad > p.b);
    });

    if (hits) {
      span.style.visibility = "hidden";
    } else {
      span.style.visibility = "visible";
      placed.push(box);
    }
  });
}

// Key 填了但瓦片被拒（403 等）时，退回占位底图，不让页面白屏
function switchToFallbackBase(reason) {
  if (usingFallbackBase) return;
  usingFallbackBase = true;
  map.eachLayer(function (layer) {
    if (layer !== provinceLayer && layer instanceof L.TileLayer) {
      map.removeLayer(layer);
    }
  });
  placeholderLayer(TILE_OPACITY).addTo(map);
  console.warn("[旅人笔记] 天地图瓦片加载失败（" + reason + "），已退回公开占位底图。");
}

/* ---------------- 视野 ---------------- */

function fitChina() {
  // 初始定位瞬时完成，不做缩放动画。
  // 窄屏（手机）少留边距，让国土尽量占满画面宽度。
  const size = map.getSize();
  const padX = size.x < 700 ? 6 : 16;
  map.fitBounds(CHINA_BOUNDS, {
    paddingTopLeft: [padX, 54],   // 留出顶部标题栏的高度，国土不会被标题压住
    paddingBottomRight: [padX, 10],
    animate: false
  });
  syncProvinceLabels();
}

/* ---------------- 地图初始化 ---------------- */

function initMap() {
  if (map || !window.L) return;

  map = L.map("map", {
    center: [35.6, 104.6],
    zoom: 4,
    minZoom: 3,
    maxZoom: 18,
    zoomSnap: 0.25,   // 允许四分之一级缩放，初始视野才能真正贴合国土
    zoomDelta: 1,
    zoomControl: false,
    worldCopyJump: true,
    attributionControl: true
  });

  // 缩放控件放右下角，避开顶部标题栏
  L.control.zoom({ position: "bottomright" }).addTo(map);

  usingFallbackBase = !hasRealKey();
  addBaseLayers();
  addProvinceLabels();

  map.on("tileerror", function () {
    if (usingFallbackBase) return;
    if (++failedTileCount >= 6) switchToFallbackBase("瓦片被拒或网络不通");
  });

  map.on("zoomend", function () {
    userMoved = true;
    syncProvinceLabels();
  });
  map.on("moveend", function () { layoutProvinceLabels(); });
  map.on("dragend", function () { userMoved = true; });

  fitChina();

  // 视口尺寸变化（横竖屏切换、手机地址栏收起）时，只要用户还没自己动过地图
  // 就重新适配全国视野；用 ResizeObserver 而不只监听 window.resize，更可靠。
  let resizeTimer = null;
  const container = document.getElementById("map");
  const onResize = function () {
    if (userMoved) return;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      map.invalidateSize();
      fitChina();
    }, 200);
  };
  if (window.ResizeObserver && container) {
    new ResizeObserver(onResize).observe(container);
  } else {
    window.addEventListener("resize", onResize);
  }
}

/* ---------------- 启动 ---------------- */

// 两种加载顺序都覆盖：Leaflet 先就绪 / 本文件先执行
window.__leafletReady = initMap;
document.addEventListener("leaflet:ready", initMap);
if (window.L) initMap();
