/* ============================================================
   旅人笔记 · 页面逻辑
   ------------------------------------------------------------
   数据加载、双语切换、详情面板、投稿流程、首屏动效。
   ============================================================ */

(function () {
  "use strict";

  var cfg = window.TN.config;
  var i18n = window.TN.i18n;
  var mapApi = window.TN.mapApi;

  var state = {
    places: [],
    selected: null,
    pickPoint: null,
    panelView: null,
    picked: false
  };

  var DRAFT_KEY = "tn.draft";
  var MAP_READY_TIMEOUT = 8000;

  function $(sel) { return document.querySelector(sel); }
  function $all(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }

  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /* ---------------- 剪贴板 / 下载 ---------------- */

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function (resolve, reject) {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;left:-9999px;top:0";
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy") ? resolve() : reject(new Error("execCommand failed"));
      } catch (e) { reject(e); }
      document.body.removeChild(ta);
    });
  }

  function flashButton(btn, text) {
    if (!btn || !btn.dataset.originalText) btn.dataset.originalText = btn.textContent;
    btn.textContent = text;
    clearTimeout(btn._flashTimer);
    btn._flashTimer = setTimeout(function () {
      btn.textContent = btn.dataset.originalText || btn.textContent;
    }, 1600);
  }

  function downloadJson(filename, obj) {
    var blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
  }

  /* ---------------- 数据 ---------------- */

  function loadPlaces() {
    fetch(cfg.DATA_URL, { cache: "no-cache" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        var list = Array.isArray(data) ? data : (data && data.places) || [];
        state.places = list.filter(function (p) {
          return p && typeof p.lat === "number" && typeof p.lng === "number";
        });
        mapApi.setPlaces(state.places);
        updateEmptyBadge();
      })
      .catch(function (err) {
        console.warn("[旅人笔记] " + i18n.t("err.data") + "：", err);
        state.places = [];
        mapApi.setPlaces([]);
        updateEmptyBadge();
      });
  }

  function updateEmptyBadge() {
    var badge = $("#empty-badge");
    if (!badge) return;
    badge.hidden = state.places.length > 0 || state.panelView === "submit";
  }

  /* ---------------- 详情面板 ---------------- */

  function placeName(place) {
    var en = i18n.getLang() === "en";
    return (en && place.name_en) ? place.name_en : place.name;
  }

  function placeDesc(place) {
    var en = i18n.getLang() === "en";
    var text = (en && place.desc_en) ? place.desc_en : (place.desc || "");
    return text;
  }

  function placeRegion(place) {
    var en = i18n.getLang() === "en";
    return (en && place.region_en) ? place.region_en : (place.region || "");
  }

  function formatCoords(lat, lng) {
    return lat.toFixed(5) + ", " + lng.toFixed(5);
  }

  function renderDetail(place) {
    var en = i18n.getLang() === "en";

    $("#d-name").textContent = placeName(place);
    $("#d-name-en").textContent = en ? "" : (place.name_en || "");

    var region = placeRegion(place);
    $("#d-region-row").hidden = !region;
    $("#d-region").textContent = region;

    $("#d-coords").textContent = formatCoords(place.lat, place.lng);
    $("#d-coords").dataset.copy = formatCoords(place.lat, place.lng);

    var tags = Array.isArray(place.tags) ? place.tags : [];
    var tagsBox = $("#d-tags");
    tagsBox.innerHTML = "";
    $("#d-tags-row").hidden = tags.length === 0;
    tags.forEach(function (tag) {
      var chip = document.createElement("span");
      chip.className = "chip";
      chip.textContent = tag;
      tagsBox.appendChild(chip);
    });

    $("#d-desc").textContent = placeDesc(place);
    $("#d-desc").hidden = !placeDesc(place);

    var source = place.source || "";
    $("#d-source-row").hidden = !source;
    $("#d-source").textContent = source;

    // 外部跳转（高德需要 GCJ-02 坐标）
    var gcj = mapApi.toGcj(place.lat, place.lng);
    $("#d-navi").href = "https://uri.amap.com/marker?position=" + gcj[1] + "," + gcj[0] +
      "&name=" + encodeURIComponent(placeName(place) || "") + "&src=traveler-notes-map";

    $("#view-detail").hidden = false;
    $("#view-submit").hidden = true;
    state.panelView = "detail";
  }

  function openDetail(place) {
    state.selected = place;
    renderDetail(place);
    openPanel();
  }

  /* ---------------- 面板开关 ---------------- */

  function openPanel() {
    var panel = $("#panel");
    var scrim = $("#scrim");
    panel.hidden = false;
    scrim.hidden = false;
    // 下一帧加 class，保证过渡能触发
    requestAnimationFrame(function () {
      panel.classList.add("is-open");
      scrim.classList.add("is-open");
    });
    var focusTarget = panel.querySelector("button, a, input, textarea");
    if (focusTarget) focusTarget.focus({ preventScroll: true });
    updateEmptyBadge();
  }

  function closePanel() {
    var panel = $("#panel");
    var scrim = $("#scrim");
    panel.classList.remove("is-open");
    scrim.classList.remove("is-open");
    setTimeout(function () {
      if (!panel.classList.contains("is-open")) {
        panel.hidden = true;
        scrim.hidden = true;
      }
    }, 240);
    state.panelView = null;
    mapApi.clearTempPin();
    updateEmptyBadge();
  }

  /* ---------------- 投稿流程 ---------------- */

  var pickHintTimer = null;

  function enterPickMode() {
    closePanel();
    $("#hint-bar").hidden = false;
    state.picked = false;
    mapApi.clearTempPin();
    mapApi.startPick();
    var cancelBtn = $("#btn-pick-cancel");
    if (cancelBtn) cancelBtn.focus({ preventScroll: true });
  }

  function exitPickMode() {
    mapApi.stopPick();
    $("#hint-bar").hidden = true;
    clearTimeout(pickHintTimer);
  }

  function onPicked(point) {
    state.pickPoint = point;
    state.picked = true;
    exitPickMode();
    openSubmitPanel(point);
  }

  function openSubmitPanel(point) {
    var lat = point ? point.lat : null;
    var lng = point ? point.lng : null;

    $("#view-detail").hidden = true;
    $("#view-submit").hidden = false;
    state.panelView = "submit";

    $("#f-lat").value = lat == null ? "" : lat.toFixed(6);
    $("#f-lng").value = lng == null ? "" : lng.toFixed(6);

    var pickInfo = $("#pick-info");
    if (lat == null) {
      pickInfo.textContent = i18n.t("submit.pickFirst");
      pickInfo.classList.remove("is-ok");
    } else {
      pickInfo.textContent = i18n.t("submit.picked") + " · " + formatCoords(lat, lng);
      pickInfo.classList.add("is-ok");
    }

    $("#submit-stage").hidden = false;
    $("#submit-result").hidden = true;
    var generateBtn = $("#btn-generate");
    generateBtn.disabled = lat == null;
    restoreDraft();
    openPanel();
  }

  function readForm() {
    return {
      name: ($("#f-name").value || "").trim(),
      name_en: ($("#f-name-en").value || "").trim(),
      desc: ($("#f-desc").value || "").trim(),
      desc_en: ($("#f-desc-en").value || "").trim(),
      region: ($("#f-region").value || "").trim(),
      contact: ($("#f-contact").value || "").trim(),
      lat: parseFloat($("#f-lat").value),
      lng: parseFloat($("#f-lng").value),
      tags: []
    };
  }

  function validate(form) {
    if (!isFinite(form.lat) || !isFinite(form.lng)) return "submit.needPoint";
    if (!form.name || !form.desc) return "submit.needNameDesc";
    return null;
  }

  function buildSubmission(form) {
    var now = new Date();
    var iso = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 19) + "+08:00";
    return {
      submittedAt: iso,
      place: {
        id: "",
        name: form.name,
        name_en: form.name_en,
        lat: Number(form.lat.toFixed(6)),
        lng: Number(form.lng.toFixed(6)),
        region: form.region,
        tags: form.tags,
        desc: form.desc,
        desc_en: form.desc_en,
        source: "",
        added: iso.slice(0, 10)
      },
      contact: form.contact
    };
  }

  function submissionText(sub) {
    var p = sub.place;
    var lines = [
      "【旅人笔记 · 地点投稿】",
      "名称：" + p.name,
      (p.name_en ? "英文名：" + p.name_en : ""),
      "坐标：" + p.lat + ", " + p.lng + "（WGS-84）",
      (p.region ? "地区：" + p.region : ""),
      (p.tags.length ? "标签：" + p.tags.join(" / ") : ""),
      "",
      "旅行信息：",
      p.desc,
      (p.desc_en ? "\nEnglish: " + p.desc_en : ""),
      "",
      (sub.contact ? "联系方式：" + sub.contact : ""),
      "提交时间：" + sub.submittedAt,
      "",
      "--- 以下为可直接入库的 JSON ---",
      JSON.stringify(sub, null, 2)
    ];
    return lines.filter(function (l) { return l !== ""; }).join("\n");
  }

  function showSubmission(sub) {
    var text = submissionText(sub);
    $("#submit-payload").textContent = text;
    $("#submit-stage").hidden = true;
    $("#submit-result").hidden = false;
    $("#submit-result-note").textContent = i18n.t("submit.result");
    $("#submit-channel-msg").hidden = true;
    buildChannelButtons(sub, text);
    saveDraft(sub);
    $("#submit-result").scrollIntoView({ block: "nearest" });
  }

  function buildChannelButtons(sub, text) {
    var box = $("#submit-channels");
    box.innerHTML = "";
    var channels = cfg.SUBMIT || {};
    var any = false;

    function addButton(label, className, handler) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = className;
      btn.textContent = label;
      btn.addEventListener("click", handler);
      box.appendChild(btn);
      return btn;
    }

    // 主通道：邮件（当前只开这一个）
    if (channels.EMAIL) {
      any = true;
      addButton(i18n.t("submit.email"), "btn btn--block", function () {
        var subject = "旅人笔记投稿：" + sub.place.name;
        location.href = "mailto:" + encodeURIComponent(channels.EMAIL) +
          "?subject=" + encodeURIComponent(subject) +
          "&body=" + encodeURIComponent(text);
      });

      var mailHint = document.createElement("p");
      mailHint.className = "channels__hint";
      mailHint.textContent = channels.EMAIL;
      box.appendChild(mailHint);
    }

    if (channels.GITHUB_ISSUE_URL) {
      any = true;
      addButton(i18n.t("submit.issue"), "btn btn--block", function () {
        var url = channels.GITHUB_ISSUE_URL +
          (channels.GITHUB_ISSUE_URL.indexOf("?") >= 0 ? "&" : "?") +
          "title=" + encodeURIComponent("地点投稿：" + sub.place.name) +
          "&body=" + encodeURIComponent(text);
        window.open(url, "_blank", "noopener");
      });
    }

    if (channels.WECHAT) {
      any = true;
      var msg = $("#submit-channel-msg");
      msg.hidden = false;
      msg.textContent = i18n.t("submit.wechat") + "：" + channels.WECHAT;
    }

    if (channels.FORM_ENDPOINT) {
      any = true;
      addButton(i18n.t("submit.send"), "btn btn--block", function () {
        fetch(channels.FORM_ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Accept": "application/json" },
          body: JSON.stringify(sub)
        }).then(function (res) {
          if (!res.ok) throw new Error("HTTP " + res.status);
          $("#submit-channel-msg").hidden = false;
          $("#submit-channel-msg").textContent = i18n.t("submit.thanks");
        }).catch(function () {
          $("#submit-channel-msg").hidden = false;
          $("#submit-channel-msg").textContent = i18n.t("err.generic");
        });
      });
    }

    // 备用：复制 / 下载（不经过任何服务器，邮件打不开时也能把内容带走）
    var fallback = document.createElement("div");
    fallback.className = "channels__fallback";
    if (any) {
      var or = document.createElement("span");
      or.className = "channels__or";
      or.textContent = i18n.t("submit.or");
      fallback.appendChild(or);
    }
    box.appendChild(fallback);

    var copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "btn btn--ghost btn--sm";
    copyBtn.textContent = i18n.t("submit.copy");
    copyBtn.addEventListener("click", function () {
      copyText(text).then(function () { flashButton(copyBtn, i18n.t("action.copied")); })
        .catch(function () {
          $("#submit-channel-msg").hidden = false;
          $("#submit-channel-msg").textContent = i18n.t("err.clipboard");
        });
    });
    fallback.appendChild(copyBtn);

    var dlBtn = document.createElement("button");
    dlBtn.type = "button";
    dlBtn.className = "btn btn--ghost btn--sm";
    dlBtn.textContent = i18n.t("submit.download");
    dlBtn.addEventListener("click", function () {
      downloadJson("traveler-notes-submission-" + sub.place.lat.toFixed(4) + "_" + sub.place.lng.toFixed(4) + ".json", sub);
    });
    fallback.appendChild(dlBtn);

    if (!any) {
      var msg2 = $("#submit-channel-msg");
      msg2.hidden = false;
      msg2.textContent = i18n.t("submit.nochannel");
    }
  }

  /* ---------------- 投稿草稿 ---------------- */

  function saveDraft(sub) {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(sub)); } catch (e) {}
  }

  function restoreDraft() {
    // 只回填文字字段；坐标始终以本次选点为准
    var raw = null;
    try { raw = localStorage.getItem(DRAFT_KEY); } catch (e) {}
    if (!raw) return;
    try {
      var sub = JSON.parse(raw);
      var p = sub.place || {};
      if (p.name && !$("#f-name").value) $("#f-name").value = p.name;
      if (p.desc && !$("#f-desc").value) $("#f-desc").value = p.desc;
      if (p.region && !$("#f-region").value) $("#f-region").value = p.region;
      if (p.name_en && !$("#f-name-en").value) $("#f-name-en").value = p.name_en;
      if (p.desc_en && !$("#f-desc-en").value) $("#f-desc-en").value = p.desc_en;
    } catch (e) {}
  }

  /* ---------------- 界面绑定 ---------------- */

  function bindUI() {
    var langBtn = $("#btn-lang");
    langBtn.addEventListener("click", function () {
      i18n.setLang(i18n.getLang() === "zh" ? "en" : "zh");
    });

    $("#btn-submit").addEventListener("click", function () {
      if (state.panelView === "submit") { closePanel(); return; }
      enterPickMode();
    });

    $("#btn-pick-cancel").addEventListener("click", function () {
      exitPickMode();
    });

    $("#panel-close").addEventListener("click", closePanel);
    $("#scrim").addEventListener("click", closePanel);

    $("#btn-repick").addEventListener("click", function () {
      closePanel();
      enterPickMode();
    });

    $("#btn-generate").addEventListener("click", function () {
      var form = readForm();
      var problem = validate(form);
      var msg = $("#submit-form-msg");
      if (problem) {
        msg.hidden = false;
        msg.textContent = i18n.t(problem);
        return;
      }
      msg.hidden = true;
      showSubmission(buildSubmission(form));
    });

    $("#btn-back-form").addEventListener("click", function () {
      $("#submit-result").hidden = true;
      $("#submit-stage").hidden = false;
    });

    $("#d-coords").addEventListener("click", function () {
      var text = this.dataset.copy || this.textContent;
      var el = this;
      copyText(text).then(function () {
        el.classList.add("is-copied");
        setTimeout(function () { el.classList.remove("is-copied"); }, 1200);
      }).catch(function () {});
    });

    $("#d-locate").addEventListener("click", function () {
      if (!state.selected) return;
      var ll = mapApi.toDisplay(state.selected.lat, state.selected.lng);
      var m = mapApi.getMap();
      if (m) m.flyTo(ll, Math.max(m.getZoom(), 9), { duration: 0.9 });
    });

    $("#empty-badge").addEventListener("click", function (e) {
      if (e.target.closest("#btn-empty-submit")) enterPickMode();
    });

    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (!$("#hint-bar").hidden) { exitPickMode(); return; }
      if (!$("#panel").hidden) closePanel();
    });

    document.addEventListener("tn:langchange", function () {
      if (state.panelView === "detail" && state.selected) renderDetail(state.selected);
      if (state.panelView === "submit" && state.pickPoint) {
        var lat = state.pickPoint.lat, lng = state.pickPoint.lng;
        $("#pick-info").textContent = i18n.t("submit.picked") + " · " + formatCoords(lat, lng);
        if (!$("#submit-result").hidden) showSubmission(buildSubmission(readForm()));
      }
      applyLangButton();
    });
  }

  function applyLangButton() {
    var btn = $("#btn-lang");
    if (!btn) return;
    btn.textContent = i18n.t("lang.switch");
    btn.setAttribute("aria-label", i18n.t("lang.aria"));
    btn.setAttribute("lang", i18n.getLang() === "zh" ? "en" : "zh-CN");
  }

  /* ---------------- 首屏动效 ---------------- */

  function startIntro() {
    if (!cfg.ANIM.intro || prefersReducedMotion()) return;
    document.body.classList.add("has-anim");
  }

  /* ---------------- 启动 ---------------- */

  var mapInited = false;

  function onLeafletReady() {
    if (mapInited) return;
    mapInited = true;
    mapApi.init();
    mapApi.onPlaceClick(openDetail);
    mapApi.onPick(onPicked);
    mapApi.setPlaces(state.places);
    var m = mapApi.getMap();
    if (m) {
      m.on("click", function () {
        if (!state.panelView) return;
        if (document.body.classList.contains("is-picking")) return;
        closePanel();
      });
    }
  }

  function boot() {
    i18n.init();
    bindUI();
    applyLangButton();
    startIntro();
    loadPlaces();

    document.addEventListener("leaflet:ready", onLeafletReady);
    if (window.L) onLeafletReady();

    // 万一 Leaflet 一直没就绪，至少让提示出现
    setTimeout(function () {
      if (!mapInited) console.warn("[旅人笔记] 地图库尚未就绪");
    }, MAP_READY_TIMEOUT);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
