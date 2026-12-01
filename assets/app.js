/* ============================================================
   HhiCc地图 · 页面逻辑
   ------------------------------------------------------------
   数据加载、详情 / 浏览 / 投稿面板、入场编排。
   （中英同屏双语，文案见 assets/i18n.js）
   ============================================================ */

(function () {
  "use strict";

  var cfg = window.TN.config;
  var T = window.TN.text;
  var mapApi = window.TN.mapApi;

  var state = {
    places: [],
    selected: null,
    pickPoint: null,
    panelView: null,
    browseQuery: "",
    browseTag: "",
    pickedTags: [],
    publishMode: "self",
    baseBusy: false
  };

  var DRAFT_KEY = "tn.draft";

  function $(sel) { return document.querySelector(sel); }
  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }
  function pair(key) { return T.pair(key); }

  var reduceMotion = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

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
    if (!btn.dataset.originalText) btn.dataset.originalText = btn.textContent;
    btn.textContent = text;
    clearTimeout(btn._flashTimer);
    btn._flashTimer = setTimeout(function () {
      btn.textContent = btn.dataset.originalText || btn.textContent;
    }, 1600);
  }

  function downloadJson(filename, obj) {
    var blob = new Blob([JSON.stringify(obj, null, 2) + "\n"], { type: "application/json;charset=utf-8" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 3000);
  }

  /* ---------------- 入场：品牌页 → 揭开地图 ---------------- */

  function runIntro() {
    var intro = $("#intro");
    var map = mapApi.getMap();
    var done = false;

    function reveal() {
      if (done) return;
      done = true;
      document.body.classList.remove("is-intro");
      document.body.classList.add("is-revealing");
      setTimeout(function () {
        document.body.classList.remove("is-revealing");
        if (intro) intro.hidden = true;
      }, 1800);
    }

    if (reduceMotion) {
      if (intro) intro.hidden = true;
      document.body.classList.remove("is-intro");
      return;
    }

    if (map) {
      // 首次瓦片铺满后再揭幕（最多等 1.2s，不让用户等网络）
      map.once("load", function () { setTimeout(reveal, 260); });
      setTimeout(reveal, 2200);
    } else {
      setTimeout(reveal, 700);
    }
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
        if (state.panelView === "browse") renderBrowse();
        maybeOpenFromHash();
      })
      .catch(function (err) {
        console.warn("[HhiCc地图] " + pair("err.data")[0] + "：", err);
        state.places = [];
        mapApi.setPlaces([]);
        updateEmptyBadge();
      });
  }

  function updateEmptyBadge() {
    var badge = $("#empty-badge");
    if (!badge) return;
    badge.hidden = state.places.length > 0 || state.panelView === "submit" || state.panelView === "browse";
  }

  /* ---------------- 详情 ---------------- */

  function placeName(p) { return p.name || p.name_en || ""; }
  function formatCoords(lat, lng) { return lat.toFixed(5) + ", " + lng.toFixed(5); }

  function renderDetail(p) {
    $("#d-name").textContent = placeName(p);

    var enName = p.name_en && p.name_en !== p.name ? p.name_en : "";
    $("#d-name-en").textContent = enName;
    $("#d-name-en").hidden = !enName;

    var region = p.region || p.region_en || "";
    $("#d-region-row").hidden = !region;
    $("#d-region").textContent = region;

    $("#d-coords").textContent = formatCoords(p.lat, p.lng);
    $("#d-coords").dataset.copy = formatCoords(p.lat, p.lng);

    var tags = Array.isArray(p.tags) ? p.tags : [];
    var tagsBox = $("#d-tags");
    tagsBox.innerHTML = "";
    $("#d-tags-row").hidden = tags.length === 0;
    tags.forEach(function (tag) {
      var chip = document.createElement("span");
      chip.className = "chip";
      chip.textContent = tag;
      tagsBox.appendChild(chip);
    });

    $("#d-desc").textContent = p.desc || "";
    $("#d-desc").hidden = !p.desc;
    $("#d-desc-en").textContent = p.desc_en || "";
    $("#d-desc-en").hidden = !p.desc_en;

    $("#d-source-row").hidden = !p.source;
    $("#d-source").textContent = p.source || "";

    var credit = p.credit || "";
    $("#d-credit-row").hidden = !credit;
    $("#d-credit").textContent = credit;

    var xhs = normalizeLink(p.xhs || "");
    var xhsBtn = $("#d-xhs");
    xhsBtn.hidden = !xhs;
    if (xhs) xhsBtn.href = xhs;
    var pending = $("#d-pending");
    if (pending) {
      var isPending = !xhs && (p.credit || p.source);
      pending.hidden = !isPending;
      pending.textContent = isPending ? pair("detail.pending")[0] : "";
    }

    var gcj = mapApi.toGcj(p.lat, p.lng);
    $("#d-navi").href = "https://uri.amap.com/marker?position=" + gcj[1] + "," + gcj[0] +
      "&name=" + encodeURIComponent(placeName(p)) + "&src=hhicc-map";

    $("#view-detail").hidden = false;
    $("#view-browse").hidden = true;
    $("#view-submit").hidden = true;
    state.panelView = "detail";
  }

  function openDetail(p) {
    state.selected = p;
    renderDetail(p);
    openPanel();
    if (p && p.id && location.hash !== "#" + p.id) {
      try { history.replaceState(null, "", "#" + p.id); } catch (e) { location.hash = p.id; }
    }
  }

  // 分享链接：#p001 直达
  function maybeOpenFromHash() {
    var id = (location.hash || "").replace(/^#/, "");
    if (!id || !state.places.length) return;
    var found = null;
    for (var i = 0; i < state.places.length; i++) {
      if (String(state.places[i].id) === id) { found = state.places[i]; break; }
    }
    if (!found) return;
    var ll = mapApi.toDisplay(found.lat, found.lng);
    var m = mapApi.getMap();
    if (m) m.setView(ll, Math.max(m.getZoom(), 7), { animate: false });
    openDetail(found);
  }

  /* ---------------- 浏览 + 搜索 ---------------- */

  function allTags() {
    var seen = {};
    var out = [];
    state.places.forEach(function (p) {
      (p.tags || []).forEach(function (t) {
        if (t && !seen[t]) { seen[t] = 1; out.push(t); }
      });
    });
    return out.sort();
  }

  function renderBrowse() {
    var q = state.browseQuery.trim().toLowerCase();
    var tag = state.browseTag;

    // 标签筛选条
    var tagsBox = $("#browse-tags");
    tagsBox.innerHTML = "";
    var chips = [{ key: "", label: pair("browse.all")[0] }].concat(
      allTags().map(function (t) { return { key: t, label: t }; })
    );
    chips.forEach(function (item) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tagchip" + (tag === item.key ? " is-active" : "");
      btn.textContent = item.label;
      btn.addEventListener("click", function () {
        state.browseTag = state.browseTag === item.key ? "" : item.key;
        renderBrowse();
      });
      tagsBox.appendChild(btn);
    });

    var list = state.places.filter(function (p) {
      if (tag && (p.tags || []).indexOf(tag) < 0) return false;
      if (!q) return true;
      var hay = [p.name, p.name_en, p.region, p.region_en, p.desc, p.desc_en, (p.tags || []).join(" ")]
        .join(" ").toLowerCase();
      return hay.indexOf(q) >= 0;
    });

    var ul = $("#browse-list");
    ul.innerHTML = "";
    list.forEach(function (p) {
      var li = document.createElement("li");
      li.className = "browse__item";
      var desc = (p.desc || "").slice(0, 46);
      li.innerHTML =
        '<span class="browse__name">' + esc(placeName(p)) + "</span>" +
        (p.name_en ? '<span class="browse__en">' + esc(p.name_en) + "</span>" : "") +
        (p.region ? '<span class="browse__region">' + esc(p.region) + "</span>" : "") +
        (desc ? '<span class="browse__desc">' + esc(desc) + (p.desc.length > 46 ? "…" : "") + "</span>" : "") +
        (p.xhs ? '<span class="browse__xhs">小红书 ↗</span>' : "");
      li.addEventListener("click", function () {
        closePanel();
        var ll = mapApi.toDisplay(p.lat, p.lng);
        var m = mapApi.getMap();
        if (m) {
          m.flyTo(ll, Math.max(m.getZoom(), 7), { duration: 0.85 });
          setTimeout(function () { openDetail(p); }, 700);
        } else {
          openDetail(p);
        }
      });
      ul.appendChild(li);
    });

    $("#browse-empty").hidden = list.length !== 0;
    var countText = pair("browse.count")[0].replace("{n}", list.length);
    var countEn = pair("browse.count")[1].replace("{n}", list.length);
    $("#browse-count").innerHTML = '<span class="zh">' + countText + '</span><span class="en">' + countEn + "</span>";

    $("#view-detail").hidden = true;
    $("#view-submit").hidden = true;
    $("#view-browse").hidden = false;
    state.panelView = "browse";
    updateEmptyBadge();
  }

  /* ---------------- 底图切换 ---------------- */

  function renderBaseSwitch() {
    var box = document.getElementById("base-switch");
    var locBox = document.getElementById("locate");
    var ctaBtn = document.getElementById("locate-cta");
    if (locBox) locBox.hidden = !!state.panelView;
    if (state.panelView && ctaBtn) ctaBtn.hidden = true;
    if (!box) return;
    var fallback = mapApi.isFallback();
    var current = mapApi.getBaseType ? mapApi.getBaseType() : "vector";
    box.hidden = !!state.panelView;
    box.classList.toggle("is-fallback", !!fallback);
    var notice = document.getElementById("base-notice");
    if (notice) {
      notice.hidden = !!state.panelView || (!fallback && !state.baseBusy && !state.upscaled);
      if (!notice.hidden) {
        if (fallback) notice.textContent = pair("map.base.limited")[0];
        else if (state.baseBusy) notice.textContent = pair("map.base.busy")[0];
        else notice.textContent = pair("map.base.upscaled")[0].replace("{n}", state.upscaledZ || "");
      }
    }
    Array.prototype.forEach.call(box.querySelectorAll("[data-base]"), function (btn) {
      btn.classList.toggle("is-active", btn.getAttribute("data-base") === current);
    });
  }

  /* ---------------- 预设标签 ---------------- */

  function renderTagPicker() {
    var box = document.getElementById("tag-picker");
    if (!box) return;
    box.innerHTML = "";
    var tags = cfg.TAGS || [];
    var atMax = state.pickedTags.length >= 3;

    tags.forEach(function (pair) {
      var zh = pair[0];
      var en = pair[1] || "";
      var active = state.pickedTags.indexOf(zh) >= 0;
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "tagpick" + (active ? " is-active" : "");
      btn.disabled = atMax && !active;
      btn.innerHTML = "<span>" + zh + '</span><span class="en">' + en + "</span>";
      btn.addEventListener("click", function () {
        var i = state.pickedTags.indexOf(zh);
        if (i >= 0) {
          state.pickedTags.splice(i, 1);
        } else {
          if (state.pickedTags.length >= 3) return;
          state.pickedTags.push(zh);
        }
        renderTagPicker();
      });
      box.appendChild(btn);
    });
  }
  /* ---------------- 面板 ---------------- */

  function openPanel() {
    var panel = $("#panel");
    var scrim = $("#scrim");
    panel.hidden = false;
    scrim.hidden = false;
    requestAnimationFrame(function () {
      panel.classList.add("is-open");
      scrim.classList.add("is-open");
    });
    var focusTarget = panel.querySelector("button, a, input, textarea");
    if (focusTarget) focusTarget.focus({ preventScroll: true });
    updateEmptyBadge();
    renderBaseSwitch();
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
    if (location.hash) {
      try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
    }
    mapApi.clearTempPin();
    updateEmptyBadge();
    renderBaseSwitch();
  }

  /* ---------------- 投稿 ---------------- */

  function enterPickMode() {
    closePanel();
    state.pickedTags = [];
    state.publishMode = "self";
    if (window.TN.locate) TN.locate.showCta(false);
    $("#hint-bar").hidden = false;
    mapApi.clearTempPin();
    mapApi.startPick();
  }

  function exitPickMode() {
    mapApi.stopPick();
    $("#hint-bar").hidden = true;
  }

  function onPicked(point) {
    state.pickPoint = point;
    exitPickMode();
    openSubmitPanel(point);
  }

  function openSubmitPanel(point) {
    var lat = point ? point.lat : null;
    var lng = point ? point.lng : null;

    $("#view-detail").hidden = true;
    $("#view-browse").hidden = true;
    $("#view-submit").hidden = false;
    state.panelView = "submit";

    $("#f-lat").value = lat == null ? "" : lat.toFixed(6);
    $("#f-lng").value = lng == null ? "" : lng.toFixed(6);

    var pickInfo = $("#pick-info");
    if (lat == null) {
      pickInfo.textContent = pair("submit.pickFirst")[0];
      pickInfo.classList.remove("is-ok");
    } else {
      pickInfo.textContent = pair("submit.picked")[0] + " · " + formatCoords(lat, lng);
      pickInfo.classList.add("is-ok");
    }

    $("#submit-stage").hidden = false;
    $("#submit-result").hidden = true;
    $("#btn-generate").disabled = lat == null;
    renderTagPicker();
    syncPublishMode();
    restoreDraft();
    openPanel();
  }

  function normalizeLink(url) {
    var s = String(url || "").trim();
    if (!s) return "";
    if (/^https?:\/\//i.test(s)) return s;
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$)/i.test(s)) return "https://" + s;
    return s;
  }

  function validLink(url) {
    return /^https?:\/\/[^\s]+\.[^\s]+/i.test(normalizeLink(url));
  }

  /* ---------------- 发布方式：自己发 / 站长代发 ---------------- */

  function syncPublishMode() {
    var owner = state.publishMode === "owner";
    var ownerFields = document.getElementById("owner-fields");
    var xhsField = document.getElementById("xhs-field");
    if (ownerFields) ownerFields.hidden = !owner;
    if (xhsField) xhsField.hidden = owner;
    Array.prototype.forEach.call(document.querySelectorAll("#mode-picker .mode-option"), function (el) {
      el.classList.toggle("is-active", el.getAttribute("data-mode") === state.publishMode);
    });
    var radios = document.querySelectorAll('#mode-picker input[name="publish-mode"]');
    Array.prototype.forEach.call(radios, function (r) {
      r.checked = r.value === state.publishMode;
    });
  }
  function readForm() {
    return {
      name: ($("#f-name").value || "").trim(),
      name_en: ($("#f-name-en").value || "").trim(),
      desc: ($("#f-desc").value || "").trim(),
      desc_en: ($("#f-desc-en").value || "").trim(),
      xhs: normalizeLink($("#f-xhs").value),
      region: ($("#f-region").value || "").trim(),
      contact: ($("#f-contact").value || "").trim(),
      lat: parseFloat($("#f-lat").value),
      lng: parseFloat($("#f-lng").value),
      tags: state.pickedTags.slice(),
      mode: state.publishMode,
      credit: ($("#f-credit").value || "").trim(),
      auth: !!($("#f-auth") && $("#f-auth").checked)
    };
  }

  function validate(form) {
    if (!isFinite(form.lat) || !isFinite(form.lng)) return "submit.needPoint";
    if (!form.name || !form.desc) return "submit.needNameDesc";
    if (form.mode === "owner") {
      if (!form.auth) return "submit.needAuth";
      return null;
    }
    if (!form.xhs) return "submit.needLinkSelf";
    if (!validLink(form.xhs)) return "submit.badLink";
    return null;
  }

  function buildSubmission(form) {
    var now = new Date();
    var iso = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 19) + "+08:00";
    return {
      submittedAt: iso,
      place: placeFromForm(form, iso),
      rights: form.mode === "owner"
        ? {
            mode: "owner",
            granted: true,
            grantedAt: iso,
            statement: "投稿人确认文字与照片为本人拍摄/撰写，并授权 HhiCc地图 站长在其账号代为发布并按约定署名。",
            credit: form.credit || "匿名"
          }
        : { mode: "self", granted: true, grantedAt: iso, statement: "投稿人已在本人小红书账号发布并提交链接。" },
      contact: form.contact
    };
  }

  function placeFromForm(form, iso) {
    var place = {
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
    };
    if (form.mode === "owner") place.credit = form.credit || "匿名";
    else place.xhs = form.xhs;
    return place;
  }

  function submissionText(sub) {
    var p = sub.place;
    var lines = [
      "【HhiCc地图 · 地点投稿】",
      "名称：" + p.name,
      p.name_en ? "英文名：" + p.name_en : "",
      "坐标：" + p.lat + ", " + p.lng + "（WGS-84）",
      p.region ? "地区：" + p.region : "",
      p.tags && p.tags.length ? "标签：" + p.tags.join(" / ") : "",
      sub.rights && sub.rights.mode === "owner"
        ? "发布方式：请站长代发（署名：" + (sub.rights.credit || "匿名") + "）"
        : "发布方式：投稿人已在本人账号发布",
      p.xhs ? "小红书：" + p.xhs : "",
      sub.rights && sub.rights.mode === "owner" && sub.rights.granted
        ? "授权：✔ 已授权站长代为发布（" + sub.rights.grantedAt + "）"
        : "",
      "",
      "简单描述：",
      p.desc,
      p.desc_en ? "\nEnglish: " + p.desc_en : "",
      "",
      sub.contact ? "联系方式：" + sub.contact : "",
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
    $("#submit-result-note").innerHTML = T.html("submit.result");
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

    function addButton(key, className, handler) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = className;
      btn.innerHTML = T.html(key);
      btn.addEventListener("click", handler);
      box.appendChild(btn);
      return btn;
    }

    if (channels.EMAIL) {
      any = true;
      addButton("submit.email", "btn btn--block", function () {
        var subject = "HhiCc地图投稿：" + sub.place.name;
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
      addButton("submit.issue", "btn btn--block", function () {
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
      msg.textContent = channels.WECHAT;
    }

    if (channels.FORM_ENDPOINT) {
      any = true;
      addButton("action.submit", "btn btn--block", function () {
        fetch(channels.FORM_ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Accept": "application/json" },
          body: JSON.stringify(sub)
        }).then(function (res) {
          if (!res.ok) throw new Error("HTTP " + res.status);
          $("#submit-channel-msg").hidden = false;
          $("#submit-channel-msg").textContent = pair("submit.thanks")[0];
        }).catch(function () {
          $("#submit-channel-msg").hidden = false;
          $("#submit-channel-msg").textContent = pair("err.generic")[0];
        });
      });
    }

    var fallback = document.createElement("div");
    fallback.className = "channels__fallback";
    if (any) {
      var or = document.createElement("span");
      or.className = "channels__or";
      or.innerHTML = T.html("submit.or");
      fallback.appendChild(or);
    }
    box.appendChild(fallback);

    var copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "btn btn--ghost btn--sm";
    copyBtn.innerHTML = T.html("submit.copy");
    copyBtn.addEventListener("click", function () {
      copyText(text).then(function () { flashButton(copyBtn, pair("submit.copy")[0] + " ✓"); })
        .catch(function () {
          $("#submit-channel-msg").hidden = false;
          $("#submit-channel-msg").textContent = pair("err.clipboard")[0];
        });
    });
    fallback.appendChild(copyBtn);

    var dlBtn = document.createElement("button");
    dlBtn.type = "button";
    dlBtn.className = "btn btn--ghost btn--sm";
    dlBtn.innerHTML = T.html("submit.download");
    dlBtn.addEventListener("click", function () {
      downloadJson("hhicc-submission-" + sub.place.lat.toFixed(4) + "_" + sub.place.lng.toFixed(4) + ".json", sub);
    });
    fallback.appendChild(dlBtn);

    if (!any) {
      var msg2 = $("#submit-channel-msg");
      msg2.hidden = false;
      msg2.textContent = pair("submit.nochannel")[0];
    }
  }

  /* ---------------- 草稿 ---------------- */

  function saveDraft(sub) {
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(sub)); } catch (e) {}
  }

  function restoreDraft() {
    var raw = null;
    try { raw = localStorage.getItem(DRAFT_KEY); } catch (e) {}
    if (!raw) return;
    try {
      var p = (JSON.parse(raw) || {}).place || {};
      if (p.name && !$("#f-name").value) $("#f-name").value = p.name;
      if (p.desc && !$("#f-desc").value) $("#f-desc").value = p.desc;
      if (p.xhs && !$("#f-xhs").value) $("#f-xhs").value = p.xhs;
      if (p.region && !$("#f-region").value) $("#f-region").value = p.region;
      if (p.name_en && !$("#f-name-en").value) $("#f-name-en").value = p.name_en;
      if (p.desc_en && !$("#f-desc-en").value) $("#f-desc-en").value = p.desc_en;
    } catch (e) {}
  }

  /* ---------------- 事件 ---------------- */

  function bindUI() {
    $("#btn-submit").addEventListener("click", function () {
      if (state.panelView === "submit") { closePanel(); return; }
      enterPickMode();
    });

    $("#btn-browse").addEventListener("click", function () {
      if (state.panelView === "browse") { closePanel(); return; }
      state.browseQuery = "";
      state.browseTag = "";
      var input = $("#browse-search");
      if (input) input.value = "";
      renderBrowse();
      openPanel();
    });

    $("#browse-search").addEventListener("input", function () {
      state.browseQuery = this.value;
      var view = $("#view-browse");
      var focused = true;
      renderBrowse();
      // 重新渲染后保持输入焦点
      if (focused) {
        var inp = $("#browse-search");
        if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
      }
      view.hidden = false;
    });

    Array.prototype.forEach.call(document.querySelectorAll('#mode-picker input[name="publish-mode"]'), function (r) {
      r.addEventListener("change", function () {
        state.publishMode = r.value === "owner" ? "owner" : "self";
        syncPublishMode();
      });
    });

    $("#d-share").addEventListener("click", function () {
      if (!state.selected || !state.selected.id) return;
      var url = location.origin + location.pathname + "#" + state.selected.id;
      var btn = this;
      copyText(url).then(function () { flashButton(btn, pair("detail.shared")[0]); }).catch(function () {});
    });

    window.addEventListener("hashchange", maybeOpenFromHash);

    $("#btn-pick-cancel").addEventListener("click", exitPickMode);

    Array.prototype.forEach.call(document.querySelectorAll("#base-switch [data-base]"), function (btn) {
      btn.addEventListener("click", function () {
        mapApi.setBaseType(btn.getAttribute("data-base"));
        renderBaseSwitch();
      });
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
        msg.textContent = pair(problem)[0];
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
      if (m) m.flyTo(ll, Math.max(m.getZoom(), 10), { duration: 0.9 });
    });

    $("#btn-empty-submit").addEventListener("click", enterPickMode);

    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (!$("#hint-bar").hidden) { exitPickMode(); return; }
      if (!$("#panel").hidden) closePanel();
    });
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
    maybeOpenFromHash();

    var m = mapApi.getMap();
    if (m) {
      m.on("click", function () {
        if (!state.panelView) return;
        if (document.body.classList.contains("is-picking")) return;
        closePanel();
      });
    }
    m.on("tn:basechange", function (ev) {
      state.baseBusy = !!(ev && ev.busy);
      renderBaseSwitch();
    });

    // 超过底图的原生最大级别时，明确告诉用户"已放大显示"
    m.on("zoomend", function () {
      var native = mapApi.nativeMaxZoom ? mapApi.nativeMaxZoom() : 18;
      state.upscaled = m.getZoom() > native + 0.5;
      state.upscaledZ = native;
      renderBaseSwitch();
    });
    renderBaseSwitch();
    runIntro();
  }

  function boot() {
    T.apply();
    bindUI();
    loadPlaces();

    if (window.TN.locate) TN.locate.init();

    // 检索选中一个点后：选点模式就直接开投稿表单，否则给一个「投稿这个位置」按钮
    document.addEventListener("tn:locate-picked", function (e) {
      var d = e.detail || {};
      if (document.body.classList.contains("is-picking")) {
        exitPickMode();
        openSubmitPanel({ lat: d.lat, lng: d.lng });
        return;
      }
      if (window.TN.locate) TN.locate.showCta(true);
    });

    document.addEventListener("tn:locate-submit", function (e) {
      var d = e.detail || {};
      closePanel();
      openSubmitPanel({ lat: d.lat, lng: d.lng });
    });

    document.addEventListener("leaflet:ready", onLeafletReady);
    if (window.L) onLeafletReady();

    // 地图库一直不就绪时也别把品牌页永远挂着
    setTimeout(function () {
      if (!mapInited) {
        var intro = $("#intro");
        if (intro) intro.hidden = true;
        document.body.classList.remove("is-intro");
      }
    }, 6000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
