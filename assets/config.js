/* ============================================================
   HhiCc地图 · 配置
   ------------------------------------------------------------
   全站可调项集中在这里，改这一个文件即可。
   ============================================================ */

window.TN = window.TN || {};

window.TN.config = {
  /* ---------- 底图 ---------- */
  // 天地图 Key：https://console.tianditu.gov.cn/ 免费申请。
  // 留空或保持"在此填入"→ 直接使用公开浅色底图占位。
  TIANDITU_KEY: "25664a787e7f8a32691fd793c50191b8",

  // 安全密钥（sk）：在控制台"应用设置"里开启「安全密钥」后才有。
  // 开启后每个瓦片请求都必须带 &sk=...，否则会 403（安全核验失败）。
  // 没开启就留空字符串，代码会自动不带 sk。
  TIANDITU_SK: "c6c93bf4954bf284ba791e4f58c90d11",

  // 底图淡化程度 0.3 ~ 0.5（越小越素；0.42 比之前更清楚一点，看着不费眼）
  TILE_OPACITY: 0.42,
  // 地名注记层透明度（比底图实一点，省名/城市名才看得清）
  LABEL_OPACITY: 0.72,

  /* ---------- 三种底图（天地图） ----------
     矢量：官方矢量图，淡淡一层，最"纸感"
     影像：卫星影像，颜色和对比都保留得多一些，否则看不出是卫星图
     地形：地形晕渲，比矢量多一点质感 */
  BASES: {
    vector: {
      label: "map.base.vector",
      base: "vec", labelLayer: "cva",
      opacity: 0.42, labelOpacity: 0.72
    },
    imagery: {
      label: "map.base.imagery",
      base: "img", labelLayer: "cva",
      opacity: 0.88, labelOpacity: 0.92
    },
    terrain: {
      label: "map.base.terrain",
      base: "ter", labelLayer: "cta",
      opacity: 0.55, labelOpacity: 0.78
    }
  },
  DEFAULT_BASE: "vector",

  /* ---------- 预设标签（投稿只能从这里选，避免条目多了标签碎片化） ---------- */
  TAGS: [
    ["徒步", "Hiking"],
    ["自驾", "Road trip"],
    ["海岛", "Island"],
    ["古镇", "Old town"],
    ["露营", "Camping"],
    ["观星", "Stargazing"],
    ["日出", "Sunrise"],
    ["摄影", "Photography"],
    ["温泉", "Hot spring"],
    ["博物馆", "Museum"],
    ["咖啡馆", "Café"],
    ["小众", "Hidden gem"]
  ],

  // 初始视野：中国大陆及海南（西南角 / 东北角）
  INITIAL_BOUNDS: [[17.8, 73.4], [53.7, 135.2]],

  /* ---------- 数据 ---------- */
  // 已审核地点数据（纯静态 JSON）。空数组 = 地图上暂无条目。
  DATA_URL: "data/places.json",

  /* ---------- 投稿通道 ----------
     纯静态站没有后端，投稿靠"访客生成内容 → 发给站长 → 站长审核后入库"。
     目前只开一个通道：邮件。其余留空即不显示。 */
  SUBMIT: {
    EMAIL: "jjo_qiaoeeytan0603@foxmail.com",  // 唯一投稿通道：邮件
    WECHAT: "",                 // 例如 "your_wechat_id"：出现"微信投稿"提示
    GITHUB_ISSUE_URL: "",       // 例如 "https://github.com/you/repo/issues/new"：出现 Issue 按钮
    FORM_ENDPOINT: ""           // 例如 Formspree 端点：出现"直接提交"按钮（需自行配置）
  },

  /* ---------- 性能 ---------- */
  PERF: {
    keepBuffer: 6,             // 已加载的瓦片多留几圈，回看/来回拖不再请求
    prefetch: true,            // 空闲时预取下一级缩放瓦片（让下一次缩放几乎瞬时）
    prefetchMaxTiles: 12       // 单次最多预取多少张，避免浪费流量
  },

  /* ---------- 动效 ---------- */
  ANIM: {
    intro: true,               // 首屏"地图展开"动画
    markers: true              // 标记浮现动画
  }
};
