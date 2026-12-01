/* ============================================================
   旅人笔记 · 双语（中 / 英）
   ------------------------------------------------------------
   用法：
     TN.i18n.t("key")                 取文案
     TN.i18n.setLang("en")            切换语言（会存到 localStorage）
     <... data-i18n="key">            自动替换 textContent
     <... data-i18n-ph="key">         自动替换 placeholder
     <... data-i18n-aria="key">       自动替换 aria-label
   ============================================================ */

window.TN = window.TN || {};

window.TN.i18n = (function () {
  "use strict";

  var STORAGE_KEY = "tn.lang";

  var dict = {
    zh: {
      "brand": "旅人笔记",
      "doc.title": "旅人笔记",
      "doc.desc": "旅人笔记 · 收集小众旅行坐标与攻略的地图",

      "action.submit": "投稿",
      "action.cancel": "取消",
      "action.back": "返回修改",
      "action.close": "关闭",
      "action.copy": "复制",
      "action.copied": "已复制",
      "action.retry": "重试",
      "lang.switch": "EN",
      "lang.aria": "Switch to English",

      "map.aria": "中国地图",
      "map.reset": "回到全国视野",

      "hint.pick": "在地图上点击要记录的位置",
      "hint.esc": "按 Esc 取消",

      "empty.badge": "暂无条目 · 欢迎投稿第一条",

      "detail.region": "地区",
      "detail.coords": "坐标",
      "detail.tags": "标签",
      "detail.source": "投稿人",
      "detail.locate": "定位到这里",
      "detail.navi": "在高德地图中打开",
      "detail.coordTip": "点击坐标可复制",

      "submit.title": "投稿一个地点",
      "submit.subtitle": "写下你发现的小众旅行信息，站长审核后上线。",
      "submit.pickFirst": "先在地图上点击一个位置",
      "submit.picked": "已选定位置",
      "submit.repick": "重新选点",
      "submit.name": "地点名称",
      "submit.namePh": "这个地方叫什么？",
      "submit.desc": "旅行信息",
      "submit.descPh": "怎么去、什么季节最好、要多久、有什么坑……",
      "submit.region": "地区（选填）",
      "submit.regionPh": "省 / 市 / 县",
      "submit.contact": "联系方式（选填）",
      "submit.contactPh": "邮箱或微信，仅站长可见",
      "submit.enToggle": "补充英文（选填）",
      "submit.enName": "English name",
      "submit.enDesc": "English description",
      "submit.generate": "生成投稿内容",
      "submit.result": "已生成。点下面的「邮件发送」把内容发给站长，审核通过后就会出现在地图上。",
      "submit.copy": "复制内容",
      "submit.download": "下载 .json",
      "submit.or": "或",
      "submit.send": "直接提交",
      "submit.email": "邮件发送给站长",
      "submit.issue": "在 GitHub 提交",
      "submit.wechat": "微信投稿",
      "submit.nochannel": "站长还没配置投稿通道，先用「复制内容」或「下载 .json」把内容发过去。",
      "submit.needPoint": "请先在地图上选择位置",
      "submit.needNameDesc": "请填写地点名称与旅行信息",
      "submit.thanks": "已生成内容，感谢投稿。",

      "err.data": "地点数据加载失败",
      "err.generic": "出了点问题",
      "err.clipboard": "复制失败，请手动选中文本复制"
    },

    en: {
      "brand": "Traveler's Notes",
      "doc.title": "Traveler's Notes",
      "doc.desc": "Traveler's Notes — a map of lesser-known travel spots",

      "action.submit": "Submit",
      "action.cancel": "Cancel",
      "action.back": "Back to edit",
      "action.close": "Close",
      "action.copy": "Copy",
      "action.copied": "Copied",
      "action.retry": "Retry",
      "lang.switch": "中文",
      "lang.aria": "切换到中文",

      "map.aria": "Map of China",
      "map.reset": "Back to country view",

      "hint.pick": "Click the map to pick a location",
      "hint.esc": "Press Esc to cancel",

      "empty.badge": "No entries yet · be the first to submit",

      "detail.region": "Region",
      "detail.coords": "Coordinates",
      "detail.tags": "Tags",
      "detail.source": "Submitted by",
      "detail.locate": "Zoom to here",
      "detail.navi": "Open in Amap",
      "detail.coordTip": "Click the coordinates to copy",

      "submit.title": "Submit a place",
      "submit.subtitle": "Describe a lesser-known spot you found. It goes live after review.",
      "submit.pickFirst": "First, click a location on the map",
      "submit.picked": "Location picked",
      "submit.repick": "Pick again",
      "submit.name": "Place name",
      "submit.namePh": "What is this place called?",
      "submit.desc": "Travel notes",
      "submit.descPh": "How to get there, best season, how long it takes, what to watch out for…",
      "submit.region": "Region (optional)",
      "submit.regionPh": "Province / city / county",
      "submit.contact": "Contact (optional)",
      "submit.contactPh": "Email or WeChat — seen only by the site owner",
      "submit.enToggle": "Add English (optional)",
      "submit.enName": "English name",
      "submit.enDesc": "English description",
      "submit.generate": "Generate submission",
      "submit.result": "Generated. Tap “Email to the owner” below to send it; it appears once reviewed.",
      "submit.copy": "Copy text",
      "submit.download": "Download .json",
      "submit.or": "or",
      "submit.send": "Send",
      "submit.email": "Email to the site owner",
      "submit.issue": "Open a GitHub issue",
      "submit.wechat": "Submit via WeChat",
      "submit.nochannel": "No submission channel configured yet — use “Copy text” or “Download .json”.",
      "submit.needPoint": "Please pick a location on the map first",
      "submit.needNameDesc": "Please fill in the place name and travel notes",
      "submit.thanks": "Generated. Thanks for contributing.",

      "err.data": "Failed to load places",
      "err.generic": "Something went wrong",
      "err.clipboard": "Copy failed — select the text and copy it manually"
    }
  };

  var lang = "zh";

  function detect() {
    var saved = null;
    try { saved = localStorage.getItem(STORAGE_KEY); } catch (e) {}
    if (saved === "zh" || saved === "en") return saved;
    var nav = (navigator.language || "zh").toLowerCase();
    return nav.indexOf("zh") === 0 ? "zh" : "en";
  }

  function t(key, fallback) {
    var table = dict[lang] || dict.zh;
    if (table[key] != null) return table[key];
    if (dict.zh[key] != null) return dict.zh[key];
    return fallback != null ? fallback : key;
  }

  function apply(root) {
    root = root || document;

    var nodes = root.querySelectorAll("[data-i18n]");
    for (var i = 0; i < nodes.length; i++) {
      nodes[i].textContent = t(nodes[i].getAttribute("data-i18n"));
    }
    var phs = root.querySelectorAll("[data-i18n-ph]");
    for (var j = 0; j < phs.length; j++) {
      phs[j].setAttribute("placeholder", t(phs[j].getAttribute("data-i18n-ph")));
    }
    var arias = root.querySelectorAll("[data-i18n-aria]");
    for (var k = 0; k < arias.length; k++) {
      arias[k].setAttribute("aria-label", t(arias[k].getAttribute("data-i18n-aria")));
    }

    document.documentElement.setAttribute("lang", lang === "zh" ? "zh-CN" : "en");
    document.documentElement.setAttribute("data-lang", lang);
    document.title = t("doc.title");
    var desc = document.querySelector('meta[name="description"]');
    if (desc) desc.setAttribute("content", t("doc.desc"));
  }

  function setLang(next) {
    lang = next === "en" ? "en" : "zh";
    try { localStorage.setItem(STORAGE_KEY, lang); } catch (e) {}
    apply();
    document.dispatchEvent(new CustomEvent("tn:langchange", { detail: { lang: lang } }));
  }

  function getLang() { return lang; }

  function init() {
    lang = detect();
    apply();
  }

  return { t: t, apply: apply, setLang: setLang, getLang: getLang, init: init };
})();
