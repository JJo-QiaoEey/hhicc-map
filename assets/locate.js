/* ============================================================
   HhiCc地图 · 定位检索
   ------------------------------------------------------------
   三种输入都能定位：
     1. 地名  → 天地图 v2 检索（免费、中文准确、与底图同坐标系）
     2. 坐标  → 十进制度 / 度分秒 / 带 N E 方位字母
     3. 链接  → 高德 / 腾讯 / 百度 / Google / OSM 链接里的坐标
   选中后：地图飞过去 + 打一个临时标记 + 可以「投稿这个位置」。
   ============================================================ */

window.TN = window.TN || {};

window.TN.locate = (function () {
  "use strict";

  var cfg = window.TN.config;
  var geo = window.TN.geo;
  var mapApi = window.TN.mapApi;

  var input, resultsBox, statusBox, ctaBtn;
  var timer = null;
  var items = [];
  var pending = null;

  function t(key) { return window.TN.text.pair(key)[0]; }

  /* ---------------- 坐标解析 ---------------- */

  function dmsToDecimal(match) {
    var deg = parseFloat(match[1]) || 0;
    var min = parseFloat(match[2]) || 0;
    var sec = parseFloat(match[3]) || 0;
    var v = deg + min / 60 + sec / 3600;
    var h = (match[4] || "").toUpperCase();
    if (h === "S" || h === "W") v = -v;
    return { value: v, hemi: h };
  }

  function parseCoords(text) {
    var s = String(text || "").trim();
    if (!s) return null;

    // 度分秒：25°41'54"N 100°09'37"E（也支持 25度41分54秒N）
    var dmsRe = /(\d{1,3}(?:\.\d+)?)\s*[°度]\s*(?:(\d{1,2}(?:\.\d+)?)\s*['′分]\s*)?(?:(\d{1,2}(?:\.\d+)?)\s*["″秒]?\s*)?([NSEWnsew])/g;
    var m, dms = [];
    while ((m = dmsRe.exec(s)) !== null) dms.push(dmsToDecimal(m));
    if (dms.length >= 2) {
      var latD = null, lngD = null;
      dms.forEach(function (d) {
        if (d.hemi === "N" || d.hemi === "S") latD = d.value;
        if (d.hemi === "E" || d.hemi === "W") lngD = d.value;
      });
      if (latD != null && lngD != null) return { lat: latD, lng: lngD };
    }

    // 十进制度：25.69842, 100.16038 / 25.69842 100.16038 / N25.69 E100.16
    var nums = s.match(/-?\d{1,3}(?:\.\d+)?/g);
    if (!nums || nums.length < 2) return null;
    var a = parseFloat(nums[0]);
    var b = parseFloat(nums[1]);
    if (!isFinite(a) || !isFinite(b)) return null;
    // 习惯是「纬度, 经度」；若第一个超过 90 说明写反了
    if (Math.abs(a) > 90 && Math.abs(b) <= 90) return { lat: b, lng: a };
    return { lat: a, lng: b };
  }

  /* ---------------- 链接解析（统一换算成 WGS-84） ---------------- */

  var X_PI = Math.PI * 3000 / 180;

  // 百度 BD-09 → 火星 GCJ-02
  function bd09ToGcj(lat, lng) {
    var x = lng - 0.0065, y = lat - 0.006;
    var z = Math.sqrt(x * x + y * y) - 0.00002 * Math.sin(y * X_PI);
    var theta = Math.atan2(y, x) - 0.000003 * Math.cos(x * X_PI);
    return [z * Math.sin(theta), z * Math.cos(theta)];
  }

  function pair(str) {
    if (!str) return null;
    var m = String(str).match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
    if (!m) return null;
    return [parseFloat(m[1]), parseFloat(m[2])];
  }

  function parseLink(text) {
    var s = String(text || "").trim();
    if (!/^https?:\/\//i.test(s)) return null;
    var url;
    try { url = new URL(s); } catch (e) { return null; }
    var q = url.searchParams;
    var lat = null, lng = null, src = "wgs";

    // 高德：position=经度,纬度（GCJ-02）
    var p = pair(q.get("position"));
    if (p) { lng = p[0]; lat = p[1]; src = "gcj"; }

    // 腾讯：coord=纬度,经度（GCJ-02）
    if (lat == null) {
      var c = pair(q.get("coord"));
      if (c) { lat = c[0]; lng = c[1]; src = "gcj"; }
    }

    // 百度：location=纬度,经度（BD-09）
    if (lat == null) {
      var loc = pair(q.get("location"));
      if (loc) { lat = loc[0]; lng = loc[1]; src = "bd09"; }
    }

    // Google：/@纬度,经度,缩放
    if (lat == null) {
      var at = url.pathname.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
      if (at) { lat = parseFloat(at[1]); lng = parseFloat(at[2]); src = "wgs"; }
    }

    // Google：?q=纬度,经度 或 ?ll=纬度,经度
    if (lat == null) {
      var gq = pair(q.get("q")) || pair(q.get("ll"));
      if (gq) { lat = gq[0]; lng = gq[1]; src = "wgs"; }
    }

    // OSM：#map=缩放/纬度/经度
    if (lat == null) {
      var h = url.hash.match(/map=\d+(?:\.\d+)?\/(-?\d+\.\d+)\/(-?\d+\.\d+)/);
      if (h) { lat = parseFloat(h[1]); lng = parseFloat(h[2]); src = "wgs"; }
    }

    if (lat == null || !isFinite(lat) || !isFinite(lng)) return null;

    if (src === "gcj") {
      var w = geo.gcj02ToWgs84(lat, lng);
      lat = w[0]; lng = w[1];
    } else if (src === "bd09") {
      var g = bd09ToGcj(lat, lng);
      var w2 = geo.gcj02ToWgs84(g[0], g[1]);
      lat = w2[0]; lng = w2[1];
    }
    return { lat: lat, lng: lng };
  }

  /* ---------------- 天地图地名检索 ---------------- */

  function tdtSearch(keyword) {
    var sk = String(cfg.TIANDITU_SK || "").trim();
    var body = {
      keyWord: keyword,
      level: 12,
      mapBound: "73.4,3.8,135.1,53.6",
      queryType: 1,
      start: 0,
      count: 8
    };
    var url = "https://api.tianditu.gov.cn/v2/search?postStr=" +
      encodeURIComponent(JSON.stringify(body)) + "&type=query" +
      "&tk=" + encodeURIComponent(cfg.TIANDITU_KEY) +
      (sk && sk !== "在此填入" ? "&sk=" + encodeURIComponent(sk) : "");

    return fetch(url, { cache: "no-store" })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function (data) {
        return (data.pois || []).map(function (p) {
          var ll = String(p.lonlat || "").split(",");
          return {
            name: p.name,
            addr: p.address || "",
            lat: parseFloat(ll[1]),
            lng: parseFloat(ll[0]),
            kind: "name"
          };
        }).filter(function (p) { return isFinite(p.lat) && isFinite(p.lng); });
      });
  }

  /* ---------------- 结果渲染 ---------------- */

  function hideResults() {
    resultsBox.hidden = true;
    resultsBox.innerHTML = "";
    items = [];
  }

  function setStatus(msg) {
    if (!statusBox) return;
    statusBox.hidden = !msg;
    statusBox.textContent = msg || "";
  }

  function render(list) {
    items = list;
    resultsBox.innerHTML = "";
    if (!list.length) { hideResults(); return; }
    list.forEach(function (item, i) {
      var li = document.createElement("li");
      li.className = "locate__item";
      li.innerHTML =
        '<span class="locate__name">' + escapeHtml(item.name) + "</span>" +
        '<span class="locate__addr">' + escapeHtml(item.addr || (item.lat.toFixed(5) + ", " + item.lng.toFixed(5))) + "</span>";
      li.addEventListener("click", function () { choose(i); });
      resultsBox.appendChild(li);
    });
    resultsBox.hidden = false;
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }

  function choose(i) {
    var item = items[i];
    if (!item) return;
    hideResults();
    setStatus("");
    input.blur();
    focusItem(item);
  }

  // 定位到某点：飞过去 + 打临时标记 + 通知页面
  function focusItem(item) {
    var map = mapApi.getMap();
    var ll = mapApi.toDisplay(item.lat, item.lng);
    if (map) map.flyTo(ll, item.zoom || 13, { duration: 0.8 });
    mapApi.setTempPin(item.lat, item.lng);
    pending = item;
    document.dispatchEvent(new CustomEvent("tn:locate-picked", { detail: item }));
  }

  /* ---------------- 输入处理 ---------------- */

  function handleInput() {
    var raw = (input.value || "").trim();
    clearTimeout(timer);
    setStatus("");
    if (!raw) { hideResults(); return; }

    // ① 链接
    var link = parseLink(raw);
    if (link) {
      render([{
        name: t("locate.link") + " · " + link.lat.toFixed(5) + ", " + link.lng.toFixed(5),
        addr: raw.length > 64 ? raw.slice(0, 64) + "…" : raw,
        lat: link.lat, lng: link.lng, zoom: 14
      }]);
      return;
    }

    // ② 坐标
    var coords = parseCoords(raw);
    if (coords && Math.abs(coords.lat) <= 90 && Math.abs(coords.lng) <= 180) {
      render([{
        name: t("locate.coords") + " · " + coords.lat.toFixed(5) + ", " + coords.lng.toFixed(5),
        addr: "WGS-84",
        lat: coords.lat, lng: coords.lng, zoom: 14
      }]);
      return;
    }

    // ③ 地名（防抖后请求天地图）
    timer = setTimeout(function () {
      if (raw.length < 2) return;
      setStatus(t("locate.searching"));
      tdtSearch(raw)
        .then(function (list) {
          setStatus(list.length ? "" : t("locate.none"));
          items = list;
          if (list.length) {
            list.forEach(function (it) { it.zoom = 13; });
            render(list);
          } else hideResults();
        })
        .catch(function (err) {
          console.warn("[HhiCc地图] 地名检索失败：", err);
          setStatus(t("locate.error"));
          hideResults();
        });
    }, 420);
  }

  /* ---------------- 初始化 ---------------- */

  function init() {
    input = document.getElementById("locate-input");
    resultsBox = document.getElementById("locate-results");
    statusBox = document.getElementById("locate-status");
    ctaBtn = document.getElementById("locate-cta");
    if (!input || !resultsBox) return;

    input.addEventListener("input", handleInput);
    input.addEventListener("focus", function () {
      if (input.value.trim()) handleInput();
    });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        if (items.length) choose(0);
      } else if (e.key === "Escape") {
        hideResults();
        input.blur();
      }
    });

    document.addEventListener("click", function (e) {
      var root = document.getElementById("locate");
      if (root && !root.contains(e.target)) hideResults();
    });

    // 「投稿这个位置」按钮
    if (ctaBtn) {
      ctaBtn.addEventListener("click", function () {
        if (!pending) return;
        ctaBtn.hidden = true;
        document.dispatchEvent(new CustomEvent("tn:locate-submit", { detail: pending }));
      });
    }
  }

  function showCta(show) {
    if (ctaBtn) ctaBtn.hidden = !show;
  }

  function getPending() { return pending; }
  function clear() {
    pending = null;
    hideResults();
    setStatus("");
    if (input) input.value = "";
    showCta(false);
    mapApi.clearTempPin();
  }

  return { init: init, showCta: showCta, getPending: getPending, clear: clear, parseCoords: parseCoords, parseLink: parseLink };
})();
