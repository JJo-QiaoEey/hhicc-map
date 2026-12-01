/* ============================================================
   HhiCc地图 · 入库工作台（站长自用）
   ------------------------------------------------------------
   从线上 data/places.json 读入 → 粘贴投稿 → 校验 / 编辑 / 排序
   → 导出 places.json → 替换仓库文件后推送。
   纯本地操作，不上传任何数据。
   ============================================================ */

(function () {
  "use strict";

  var cfg = window.TN.config;
  var geo = window.TN.geo;
  var base = window.TN.base;
  var DRAFT_KEY = "tn.admin.draft";

  var state = {
    online: [],
    places: [],
    selected: -1,
    fallback: false,
    picking: false,
    map: null,
    markers: L.layerGroup ? null : null,
    markerLayer: null
  };

  var $ = function (s) { return document.querySelector(s); };
  var $$ = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function toast(msg, isError) {
    var el = $("#toast");
    if (!el) return;
    el.textContent = msg;
    el.className = "toast" + (isError ? " toast--err" : "");
    el.hidden = false;
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.hidden = true; }, 3200);
  }

  function today() {
    var d = new Date();
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  /* ---------------- 数据整理 ---------------- */

  function cleanPlace(p) {
    var out = {
      id: String(p.id || ""),
      name: String(p.name || "").trim(),
      lat: Number(p.lat),
      lng: Number(p.lng)
    };
    if (p.name_en) out.name_en = String(p.name_en).trim();
    if (p.region) out.region = String(p.region).trim();
    if (p.region_en) out.region_en = String(p.region_en).trim();
    if (Array.isArray(p.tags) && p.tags.length) out.tags = p.tags.map(String);
    if (p.desc) out.desc = String(p.desc).trim();
    if (p.desc_en) out.desc_en = String(p.desc_en).trim();
    if (p.xhs) out.xhs = String(p.xhs).trim();
    if (p.credit) out.credit = String(p.credit).trim();
    if (p.source) out.source = String(p.source).trim();
    out.added = p.added || today();
    return out;
  }

  function problemsOf(p) {
    var list = [];
    if (!p.name) list.push("缺少名称");
    if (!isFinite(p.lat) || !isFinite(p.lng)) list.push("坐标不是数字");
    else {
      if (p.lat < 3 || p.lat > 54) list.push("纬度超出中国范围（3~54）");
      if (p.lng < 73 || p.lng > 136) list.push("经度超出中国范围（73~136）");
    }
    if (isFinite(p.lat) && isFinite(p.lng)) {
      for (var i = 0; i < state.places.length; i++) {
        var q = state.places[i];
        if (q === p || !isFinite(q.lat) || !isFinite(q.lng)) continue;
        if (geo.distanceMeters(p.lat, p.lng, q.lat, q.lng) < 30) {
          list.push("与「" + (q.name || q.id) + "」距离很近（<30 米），确认不是重复？");
          break;
        }
      }
    }
    if (!p.desc) list.push("建议填写简单描述（可为空但不推荐）");
    if (!p.xhs) list.push("还没有小红书链接：若是站长代发，发布后记得回来补链接");
    return list;
  }

  function nextId() {
    var max = 0;
    state.places.forEach(function (p) {
      var m = /^p?(\d+)$/.exec(String(p.id || ""));
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    return "p" + String(max + 1).padStart(3, "0");
  }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function saveDraft() {
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({
        onlineSignature: state.online.length + ":" + state.online.map(function (p) { return p.id; }).join(","),
        places: state.places
      }));
    } catch (e) {}
  }

  function loadDraft() {
    try {
      var raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (e) { return null; }
  }

  /* ---------------- 列表 / 表单 ---------------- */

  function renderList() {
    var filter = ($("#filter").value || "").trim().toLowerCase();
    var ol = $("#list");
    ol.innerHTML = "";

    state.places.forEach(function (p, index) {
      var hay = [p.name, p.name_en, p.region, p.desc, (p.tags || []).join(" ")].join(" ").toLowerCase();
      if (filter && hay.indexOf(filter) < 0) return;

      var li = document.createElement("li");
      li.className = "alist__item" + (index === state.selected ? " is-active" : "");
      li.innerHTML =
        '<span class="alist__name">' + esc(p.name || "(未命名)") + "</span>" +
        '<span class="alist__meta">' + esc(p.id || "无 id") + " · " +
          esc((p.lat || 0).toFixed(4)) + "," + esc((p.lng || 0).toFixed(4)) + "</span>";
      li.addEventListener("click", function () {
        state.selected = index;
        renderList();
        renderEditor();
        focusMarker(index);
      });
      ol.appendChild(li);
    });

    var added = state.places.filter(function (p) { return !state.online.some(function (o) { return o.id === p.id; }); }).length;
    var removed = state.online.filter(function (o) { return !state.places.some(function (p) { return p.id === o.id; }); }).length;
    $("#summary").textContent = "共 " + state.places.length + " 条（新增 " + added + " / 删除 " + removed + "）";
  }

  function renderEditor() {
    var p = state.places[state.selected];
    var form = $("#editor");
    var empty = $("#editor-empty");
    if (!p) {
      form.hidden = true;
      empty.hidden = false;
      return;
    }
    form.hidden = false;
    empty.hidden = true;

    $("#f-id").value = p.id || "";
    $("#f-name").value = p.name || "";
    $("#f-name-en").value = p.name_en || "";
    $("#f-lat").value = isFinite(p.lat) ? p.lat : "";
    $("#f-lng").value = isFinite(p.lng) ? p.lng : "";
    $("#f-region").value = p.region || "";
    $("#f-region-en").value = p.region_en || "";
    $("#f-tags").value = (p.tags || []).join(", ");
    $("#f-desc").value = p.desc || "";
    $("#f-desc-en").value = p.desc_en || "";
    $("#f-xhs").value = p.xhs || "";
    $("#f-credit").value = p.credit || "";
    $("#f-source").value = p.source || "";
    $("#f-added").value = p.added || "";

    var probs = problemsOf(p);
    var box = $("#problems");
    if (probs.length) {
      box.hidden = false;
      box.innerHTML = probs.map(function (t) { return "<div>· " + esc(t) + "</div>"; }).join("");
    } else {
      box.hidden = true;
    }
  }

  function readEditor() {
    var p = state.places[state.selected];
    if (!p) return;
    p.id = ($("#f-id").value || "").trim() || p.id;
    p.name = $("#f-name").value;
    p.name_en = $("#f-name-en").value;
    p.lat = parseFloat($("#f-lat").value);
    p.lng = parseFloat($("#f-lng").value);
    p.region = $("#f-region").value;
    p.region_en = $("#f-region-en").value;
    p.desc = $("#f-desc").value;
    p.desc_en = $("#f-desc-en").value;
    p.xhs = $("#f-xhs").value;
    p.credit = $("#f-credit").value;
    p.source = $("#f-source").value;
    p.added = $("#f-added").value;
    p.tags = $("#f-tags").value.split(/[,，]/).map(function (s) { return s.trim(); }).filter(Boolean);
    renderList();
    renderEditor();
    renderMarkers();
    saveDraft();
  }

  /* ---------------- 地图 ---------------- */

  function initMap() {
    state.map = L.map("admin-map", {
      center: [34.5, 104.5], zoom: 3, minZoom: 2, maxZoom: 18,
      zoomSnap: 0.25, attributionControl: true
    });

    base.attach(state.map, cfg.TILE_OPACITY, cfg.LABEL_OPACITY, function (ev) {
      state.fallback = !!ev.fallback;
      renderMarkers();
      $("#base-state").textContent = state.fallback ? "占位底图（高德）" : "天地图";
    });
    $("#base-state").textContent = (base.hasKey() ? "天地图" : "占位底图（高德）");

    state.markerLayer = L.layerGroup().addTo(state.map);

    // 初始视野对准全国
    state.map.fitBounds(cfg.INITIAL_BOUNDS, { padding: [10, 10], animate: false });

    state.map.on("click", function (ev) {
      if (!state.picking) return;
      var wgs = geo.fromDisplay(ev.latlng.lat, ev.latlng.lng, state.fallback);
      var p = state.places[state.selected];
      if (!p) { toast("先选一条再取点", true); return; }
      p.lat = Number(wgs[0].toFixed(6));
      p.lng = Number(wgs[1].toFixed(6));
      $("#f-lat").value = p.lat;
      $("#f-lng").value = p.lng;
      renderEditor();
      renderMarkers();
      saveDraft();
      toast("坐标已更新：" + p.lat + ", " + p.lng);
    });

    renderMarkers();
  }

  function markerIcon(isActive) {
    return L.divIcon({
      className: "amark" + (isActive ? " is-active" : ""),
      html: "<span></span>",
      iconSize: [16, 16],
      iconAnchor: [8, 8]
    });
  }

  function renderMarkers() {
    if (!state.markerLayer) return;
    state.markerLayer.clearLayers();
    state.places.forEach(function (p, i) {
      if (!isFinite(p.lat) || !isFinite(p.lng)) return;
      var ll = geo.toDisplay(p.lat, p.lng, state.fallback);
      var m = L.marker(ll, { icon: markerIcon(i === state.selected), title: p.name || p.id });
      m.on("click", function () {
        state.selected = i;
        renderList();
        renderEditor();
        renderMarkers();
      });
      m.addTo(state.markerLayer);
    });
  }

  function focusMarker(index) {
    var p = state.places[index];
    if (!p || !state.map || !isFinite(p.lat)) return;
    var ll = geo.toDisplay(p.lat, p.lng, state.fallback);
    state.map.flyTo(ll, Math.max(state.map.getZoom(), 6), { duration: 0.5 });
    renderMarkers();
  }

  /* ---------------- 导出 ---------------- */

  function exportObject() {
    var places = state.places
      .map(cleanPlace)
      .filter(function (p) { return p.name && isFinite(p.lat) && isFinite(p.lng); });
    return { version: 1, updated: today(), places: places };
  }

  function downloadJson() {
    var data = exportObject();
    var blob = new Blob([JSON.stringify(data, null, 2) + "\n"], { type: "application/json;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "places-" + today() + ".json";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
    toast("已下载 " + a.download + "（" + data.places.length + " 条）→ 覆盖 data/places.json 后推送");
  }

  function copyText(text, okMsg) {
    var done = function () { toast(okMsg || "已复制"); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { toast("复制失败", true); });
    } else {
      var ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      done();
    }
  }

  function commitCommand() {
    var n = state.places.length;
    return [
      'git add data/places.json',
      'git commit -m "数据：更新地点（共 ' + n + ' 条）"',
      'git push'
    ].join("\n");
  }

  /* ---------------- 导入 ---------------- */

  function parseImport(text) {
    var raw = String(text || "").trim();
    if (!raw) throw new Error("内容是空的");
    // 允许整段投稿文本里夹着 JSON：截取第一个 { 或 [ 到最后一个 } 或 ]
    var start = raw.search(/[\[{]/);
    if (start > 0) raw = raw.slice(start);
    var end = Math.max(raw.lastIndexOf("}"), raw.lastIndexOf("]"));
    if (end > 0) raw = raw.slice(0, end + 1);

    var data = JSON.parse(raw);
    var list = [];
    if (Array.isArray(data)) list = data;
    else if (Array.isArray(data.places)) list = data.places;
    else if (data.place) list = [data.place];
    else if (data.name) list = [data];
    else throw new Error("认不出格式：需要 place 对象 / 数组 / places 文件");

    return list.map(function (p) {
      var clean = cleanPlace(p);
      clean.id = clean.id || nextId();
      if (p.source == null && data.contact) clean.source = String(data.contact).slice(0, 40);
      return clean;
    });
  }

  function doImport() {
    var msg = $("#import-msg");
    try {
      var list = parseImport($("#import-text").value);
      if (!list.length) throw new Error("解析出 0 条");
      list.forEach(function (p) { state.places.push(p); });
      state.selected = state.places.length - 1;
      $("#dialog").hidden = true;
      $("#import-text").value = "";
      msg.textContent = "";
      renderList();
      renderEditor();
      renderMarkers();
      saveDraft();
      toast("已导入 " + list.length + " 条，记得核对后再导出");
    } catch (e) {
      msg.textContent = "解析失败：" + e.message;
      msg.className = "a-hint a-hint--err";
    }
  }

  /* ---------------- 事件绑定 ---------------- */

  function bind() {
    $("#filter").addEventListener("input", renderList);

    ["f-id", "f-name", "f-name-en", "f-lat", "f-lng", "f-region", "f-region-en",
     "f-tags", "f-desc", "f-desc-en", "f-xhs", "f-credit", "f-source", "f-added"].forEach(function (id) {
      $("#" + id).addEventListener("input", readEditor);
    });

    $("#btn-add").addEventListener("click", function () {
      var p = cleanPlace({ id: nextId(), name: "", lat: 35, lng: 105 });
      state.places.push(p);
      state.selected = state.places.length - 1;
      renderList();
      renderEditor();
      renderMarkers();
      saveDraft();
      $("#f-name").focus();
    });

    $("#btn-up").addEventListener("click", function () { move(-1); });
    $("#btn-down").addEventListener("click", function () { move(1); });
    function move(dir) {
      var i = state.selected;
      var j = i + dir;
      if (i < 0 || j < 0 || j >= state.places.length) return;
      var tmp = state.places[i];
      state.places[i] = state.places[j];
      state.places[j] = tmp;
      state.selected = j;
      renderList();
      renderEditor();
      renderMarkers();
      saveDraft();
    }

    $("#btn-del").addEventListener("click", function () {
      var p = state.places[state.selected];
      if (!p) return;
      if (!confirm("删除「" + (p.name || p.id) + "」？用过的 id 不要再分配给别的点。")) return;
      state.places.splice(state.selected, 1);
      state.selected = Math.min(state.selected, state.places.length - 1);
      renderList();
      renderEditor();
      renderMarkers();
      saveDraft();
    });

    $("#btn-pick").addEventListener("click", function () {
      state.picking = !state.picking;
      this.classList.toggle("is-on", state.picking);
      this.textContent = state.picking ? "取点中：点地图修改坐标（再点一次取消）" : "在地图上取点";
      $("#admin-map").classList.toggle("is-picking", state.picking);
    });

    $("#btn-import").addEventListener("click", function () {
      $("#dialog").hidden = false;
      $("#import-msg").textContent = "";
      $("#import-text").focus();
    });
    $("#btn-import-cancel").addEventListener("click", function () { $("#dialog").hidden = true; });
    $("#btn-import-ok").addEventListener("click", doImport);

    $("#btn-export").addEventListener("click", downloadJson);
    $("#btn-copyjson").addEventListener("click", function () {
      copyText(JSON.stringify(exportObject(), null, 2), "JSON 已复制");
    });
    $("#btn-copycmd").addEventListener("click", function () {
      copyText(commitCommand(), "提交命令已复制（在仓库目录执行）");
    });

    $("#btn-reload").addEventListener("click", function () {
      if (!confirm("丢弃本地未导出的改动，重新从线上加载？")) return;
      try { localStorage.removeItem(DRAFT_KEY); } catch (e) {}
      loadOnline(true);
    });

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        $("#dialog").hidden = true;
        if (state.picking) $("#btn-pick").click();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "s") {
        e.preventDefault();
        downloadJson();
      }
    });
  }

  /* ---------------- 启动 ---------------- */

  function loadOnline(force) {
    fetch(cfg.DATA_URL + "?t=" + Date.now(), { cache: "no-store" })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function (data) {
        state.online = (Array.isArray(data) ? data : data.places || []).map(cleanPlace);
        var draft = force ? null : loadDraft();
        if (draft && Array.isArray(draft.places) && draft.places.length) {
          state.places = draft.places.map(cleanPlace);
          $("#banner").hidden = false;
          $("#banner").textContent = "已恢复上次未发布的本地草稿（" + state.places.length + " 条）。确认无误后导出即可；如需放弃，点右上「从线上重新加载」。";
        } else {
          state.places = clone(state.online);
        }
        state.selected = state.places.length ? 0 : -1;
        renderList();
        renderEditor();
        renderMarkers();
      })
      .catch(function (err) {
        state.online = [];
        state.places = [];
        state.selected = -1;
        renderList();
        renderEditor();
        toast("读取 data/places.json 失败：" + err.message + "（本地直接双击打开时会失败，请用本地服务或线上地址访问）", true);
      });
  }

  function boot() {
    bind();
    initMap();
    loadOnline(false);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
