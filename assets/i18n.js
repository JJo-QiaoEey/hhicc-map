/* ============================================================
   HhiCc地图 · 文案（中英同屏，不做语言切换）
   ------------------------------------------------------------
   每条文案是 [中文, English] 一对：
     T.plain("action.submit")  → "投稿 Submit"
     T.html("action.submit")   → 中文 + 小号英文的 HTML
   <... data-i18n="key">       自动填 HTML（中文 + 小号英文）
   <... data-i18n-ph="key">    只填中文 placeholder
   <... data-i18n-aria="key">  只填中文 aria-label
   ============================================================ */

window.TN = window.TN || {};

window.TN.text = (function () {
  "use strict";

  var dict = {
    /* 品牌 */
    "brand": ["HhiCc地图", "HhiCc Map"],

    /* 底图切换 */
    "map.base.vector": ["矢量", "Vector"],
    "map.base.imagery": ["影像", "Satellite"],
    "map.base.terrain": ["地形", "Terrain"],
    "map.base.aria": ["切换底图", "Switch base map"],
    "map.base.notice": ["底图异常，点上排按钮可重试", "Base map issue — tap a button above to retry"],
    "map.base.busy": ["底图请求过多，正在自动重试…", "Too many tile requests — retrying automatically…"],
    "map.base.limited": ["底图服务限流中，已切备用底图（稍后自动恢复）", "Tile service rate-limited — using the backup map (auto-recovers)"],
    "map.base.upscaled": ["该底图最高 {n} 级，已放大显示", "This base maxes out at z{n} — showing upscaled"],

    /* 通用动作 */
    "action.submit": ["投稿", "Submit"],
    "action.browse": ["浏览", "Browse"],
    "action.close": ["关闭", "Close"],
    "action.cancel": ["取消", "Cancel"],
    "action.back": ["返回修改", "Back to edit"],
    "action.locate": ["定位到这里", "Zoom here"],

    /* 地图 */
    "map.aria": ["中国地图", "Map of China"],
    "hint.pick": ["在地图上点击要记录的位置", "Click the map to pick a location"],
    "hint.esc": ["按 Esc 取消", "Esc to cancel"],
    "empty.badge": ["暂无条目 · 欢迎投稿第一条", "No entries yet · be the first"],

    /* 定位检索 */
    "locate.ph": ["搜索地点 / 坐标 / 地图链接", "Search a place, coordinates or a map link"],
    "locate.aria": ["定位检索", "Locate"],
    "locate.searching": ["搜索中…", "Searching…"],
    "locate.coords": ["使用坐标", "Use coordinates"],
    "locate.link": ["从链接解析", "From link"],
    "locate.none": ["没找到，试试更完整的名称", "Nothing found — try a fuller name"],
    "locate.error": ["检索服务暂时不可用，可直接输入「纬度, 经度」", "Search unavailable — type “lat, lng” instead"],
    "locate.cta": ["投稿这个位置", "Submit this spot"],

    /* 详情 */
    "detail.region": ["地区", "Region"],
    "detail.coords": ["坐标", "Coordinates"],
    "detail.tags": ["标签", "Tags"],
    "detail.source": ["投稿人", "Submitted by"],
    "detail.navi": ["在高德地图中打开", "Open in Amap"],
    "detail.xhs": ["看小红书笔记", "Open on Xiaohongshu"],
    "detail.coordTip": ["点击坐标可复制", "Click coordinates to copy"],
    "detail.locate": ["定位到这里", "Zoom here"],
    "detail.nav": ["导航", "Navigate"],
    "detail.share": ["复制链接", "Copy link"],
    "detail.shared": ["链接已复制", "Link copied"],
    "detail.credit": ["署名", "Credit"],
    "detail.pending": ["笔记由站长代发", "Published by the site owner"],

    /* 浏览 */
    "browse.title": ["浏览地点", "Browse places"],
    "browse.subtitle": ["按名称、地区、标签或描述搜索", "Search by name, region, tags or notes"],
    "browse.searchPh": ["搜索…", "Search…"],
    "browse.all": ["全部", "All"],
    "browse.empty": ["没有匹配的条目", "Nothing matches"],
    "browse.count": ["共 {n} 条", "{n} places"],

    /* 投稿 */
    "submit.title": ["投稿一个地点", "Submit a place"],
    "submit.subtitle": ["写下你发现的小众旅行信息。已发过笔记就贴链接；没发过可以把素材交给我代发（需勾选授权）。",
                        "Describe a spot you found. Paste your Xiaohongshu link, or hand over the material and let the owner publish it (authorisation required)."],
    "submit.pickFirst": ["先在地图上点击一个位置", "First, click a location on the map"],
    "submit.picked": ["已选定位置", "Location picked"],
    "submit.repick": ["重新选点", "Pick again"],
    "submit.name": ["地点名称", "Place name"],
    "submit.namePh": ["这个地方叫什么？", "What is this place called?"],
    "submit.desc": ["简单描述", "Short note"],
    "submit.descPh": ["一句话说清：怎么去、什么季节、多久、要注意什么…",
                      "One short paragraph: how to get there, best season, what to watch out for…"],
    "submit.publish": ["小红书笔记怎么发", "How the note gets published"],
    "submit.mode.self": ["我自己发过了，填链接", "I posted it myself — paste the link"],
    "submit.mode.owner": ["还没发，请站长代发", "Not posted yet — publish it for me"],
    "submit.ownerHint": ["照片请作为邮件附件一起发送；文字用下面生成的内容。站长代发会标注你的署名。", "Attach your photos to the email; the text is in the generated submission. Your credit will be shown."],
    "submit.credit": ["署名方式", "Credit as"],
    "submit.creditPh": ["例如：小红书 @旅行者A，或「匿名」", "e.g. Xiaohongshu @yourname, or \"anonymous\""],
    "submit.authTitle": ["授权发布", "Publishing authorisation"],
    "submit.authText": ["我确认文字与照片由我本人拍摄/撰写，并授权 HhiCc地图 站长的账号代为发布，按上面的署名方式署名。", "I confirm the text and photos are my own, and authorise the site owner to publish them on their account with the credit above."],
    "submit.needAuth": ["请勾选授权后继续", "Please tick the authorisation box"],
    "submit.needLinkSelf": ["选了「我自己发」就需要填小红书链接", "You chose to post it yourself — please paste the link"],
    "submit.xhs": ["小红书笔记链接", "Xiaohongshu link"],
    "submit.xhsPh": ["https://www.xiaohongshu.com/…（也可以贴 xhslink.com 短链）",
                     "https://www.xiaohongshu.com/… or a xhslink.com short link"],
    "submit.region": ["地区", "Region"],
    "submit.regionPh": ["省 / 市 / 县", "Province / city / county"],
    "submit.tags": ["标签", "Tags"],
    "submit.tagsHint": ["最多选 3 个，方便以后按标签筛选", "Pick up to 3 — used for filtering"],
    "submit.contact": ["联系方式", "Contact"],
    "submit.contactPh": ["邮箱或微信，仅站长可见", "Email or WeChat — seen only by the owner"],
    "submit.enToggle": ["补充英文（选填）", "Add English (optional)"],
    "submit.enName": ["English name", "English name"],
    "submit.enDesc": ["English note", "English note"],
    "submit.generate": ["生成投稿内容", "Generate submission"],
    "submit.result": ["已生成。点下面的「邮件发送给站长」把内容发给站长，审核通过后就会出现在地图上。",
                      "Generated. Tap “Email to the owner” below; it appears once reviewed."],
    "submit.email": ["邮件发送给站长", "Email to the owner"],
    "submit.or": ["或", "or"],
    "submit.copy": ["复制内容", "Copy text"],
    "submit.download": ["下载 .json", "Download .json"],
    "submit.needPoint": ["请先在地图上选择位置", "Pick a location on the map first"],
    "submit.needNameDesc": ["请填写地点名称与简单描述", "Please fill in the name and a short note"],
    "submit.needLink": ["请填写小红书笔记链接", "Please add the Xiaohongshu link"],
    "submit.badLink": ["链接格式看着不对（应为 http/https 开头）", "That does not look like a valid link"],
    "submit.thanks": ["已生成内容，感谢投稿。", "Generated. Thanks for contributing."],
    "submit.nochannel": ["站长还没配置投稿通道，先用「复制内容」或「下载 .json」把内容发过去。",
                         "No channel configured yet — use “Copy text” or “Download .json”."],

    /* 错误 */
    "err.data": ["地点数据加载失败", "Failed to load places"],
    "err.generic": ["出了点问题", "Something went wrong"],
    "err.clipboard": ["复制失败，请手动选中文本复制", "Copy failed — select and copy manually"]
  };

  function pair(key) {
    return dict[key] || [key, ""];
  }

  function plain(key) {
    var p = pair(key);
    return p[1] ? p[0] + " " + p[1] : p[0];
  }

  function html(key, vars) {
    var p = pair(key);
    var zh = p[0];
    var en = p[1];
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        zh = zh.replace("{" + k + "}", vars[k]);
        en = en.replace("{" + k + "}", vars[k]);
      });
    }
    return en ? '<span class="zh">' + zh + '</span><span class="en">' + en + "</span>" : zh;
  }

  function apply(root) {
    root = root || document;

    var nodes = root.querySelectorAll("[data-i18n]");
    for (var i = 0; i < nodes.length; i++) {
      nodes[i].innerHTML = html(nodes[i].getAttribute("data-i18n"));
    }
    var phs = root.querySelectorAll("[data-i18n-ph]");
    for (var j = 0; j < phs.length; j++) {
      phs[j].setAttribute("placeholder", pair(phs[j].getAttribute("data-i18n-ph"))[0]);
    }
    var arias = root.querySelectorAll("[data-i18n-aria]");
    for (var k = 0; k < arias.length; k++) {
      arias[k].setAttribute("aria-label", pair(arias[k].getAttribute("data-i18n-aria"))[0]);
    }

    document.documentElement.setAttribute("lang", "zh-CN");
    document.title = pair("brand")[0];
  }

  return { pair: pair, plain: plain, html: html, apply: apply };
})();

/* 兼容旧调用点（内部已无语言状态） */
window.TN.i18n = {
  t: function (key) { return window.TN.text.plain(key); },
  apply: function () { window.TN.text.apply(); },
  getLang: function () { return "bi"; },
  setLang: function () {},
  init: function () { window.TN.text.apply(); }
};
