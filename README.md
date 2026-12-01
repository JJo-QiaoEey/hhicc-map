# 旅人笔记 · 小众旅行坐标地图

纯静态的中国地图站点：收集小众旅行地点的坐标与攻略，访客投稿、站长审核后上线。

无后端、无数据库、无登录、无评论 —— 数据就是一个 JSON 文件，托管在 GitHub Pages。

- 线上：https://jjo-qiaoeey.github.io/traveler-notes-map/
- 入库工作台：https://jjo-qiaoeey.github.io/traveler-notes-map/admin.html （不收录，仅自己用）
- 仓库：https://github.com/JJo-QiaoEey/traveler-notes-map

## 现在有什么

| 模块 | 说明 |
|---|---|
| 地图画布 | 整屏中国地图，可缩放拖动，天地图官方底图（低饱和淡化） |
| 地名 | 全国视野显示省名；放大后显示城市名；省名自动避让，不压字 |
| 双语 | 中文 / English（右上角切换，记住选择） |
| 地点标注 | 数据来自 `data/places.json`，地图上显示圆点，点击出详情面板 |
| 详情面板 | 名称（中/英）、地区、坐标（点击复制）、标签、攻略正文、在高德地图中打开 |
| 投稿 | 访客点「投稿」→ 地图选点 → 填写 → 生成内容 → **邮件发送**（唯一通道） |
| 入库工作台 | 站长自用：粘贴投稿 JSON → 校验/编辑/排序/取点 → 导出 `places.json` |
| 一键入库 | `tools/publish-places.ps1`：校验 + 覆盖文件 + 提交 + 推送 |
| 动效 | 首屏地图"展开"、标记浮现、面板滑入；尊重系统「减少动态效果」 |

## 文件结构

```
index.html              站点页面
admin.html              入库工作台（站长自用，noindex）
assets/config.js        全部可调项（Key/sk、透明度、投稿通道、性能与动效开关）
assets/geo.js           WGS-84 ↔ GCJ-02 坐标换算、距离计算
assets/base.js          底图瓦片工厂（天地图 + 安全密钥、占位底图、快速失败回退）
assets/i18n.js          中/英文案与切换
assets/map.js           地图、省名层、标记、选点、瓦片预取
assets/app.js           数据加载、详情面板、投稿流程、动效
assets/admin.js         入库工作台逻辑
assets/style.css        版式与动效
data/places.json        已审核地点（目前为空数组）
tools/publish-places.ps1 一键入库脚本
```

## 完整链路

```
① 访客：点「投稿」→ 点地图选点 → 填名称/攻略 → 生成内容 → 点「邮件发送给站长」
② 站长：收到邮件里的 JSON → 打开 admin.html → 点「导入投稿」粘贴 → 地图上核对位置
③ 站长：核对/补标签/必要时用「在地图上取点」修正坐标 → 点「下载 places.json」
④ 站长：运行 tools\publish-places.ps1（校验 + 覆盖 + 提交 + 推送）
⑤ 约 1 分钟后 GitHub Pages 生效，地图上出现新条目
```

`tools/publish-places.ps1` 会自动从「下载」目录找最新的 `places-*.json`；也可以指定：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools\publish-places.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File tools\publish-places.ps1 -Source "C:\path\places-2026-12-01.json"
powershell -NoProfile -ExecutionPolicy Bypass -File tools\publish-places.ps1 -NoPush   # 只提交不推送
```

## 投稿通道

当前只开一个通道：**邮件**。在 `assets/config.js`：

```js
SUBMIT: {
  EMAIL: "jjo_qiaoeeytan0603@foxmail.com",  // 唯一投稿通道
  WECHAT: "",
  GITHUB_ISSUE_URL: "",
  FORM_ENDPOINT: ""
}
```

- `EMAIL` 填了 → 投稿结果页出现「邮件发送给站长」（`mailto:` 自动带上主题和正文）+ 一个「或 复制内容 / 下载 .json」的备选行。
- 这个邮箱会出现在页面源码与投稿按钮下方（公开可见）；换地址只改这一行。
- 想换成微信 / GitHub Issue / Formspree，把对应字段填上即可，可同时开多个。

## 数据格式（data/places.json）

```json
{
  "version": 1,
  "updated": "2026-12-01",
  "places": [
    {
      "id": "p001",
      "name": "地点名称",
      "name_en": "English name（可空）",
      "lat": 28.423531,
      "lng": 98.789483,
      "region": "省 市 县（可空）",
      "region_en": "（可空）",
      "tags": ["徒步", "日出"],
      "desc": "怎么去、什么季节、要多久、有什么坑……",
      "desc_en": "（可空）",
      "source": "投稿人昵称（可空）",
      "added": "2026-12-01"
    }
  ]
}
```

约定：

- **坐标一律 WGS-84**（GPS / 天地图坐标系）。底图回退到高德（GCJ-02）时页面与工作台都会自动换算，数据不用改。
- `lat` / `lng` 必填数字；`name` 必填；其余可空。
- `id` 一旦用过就不要再分配给别的点（工作台会按最大编号自动续号）。

## 天地图 Key 与安全密钥

`assets/config.js`：

```js
TIANDITU_KEY: "25664a...",                    // 密钥（tk）
TIANDITU_SK:  "c6c93bf4..."                   // 安全密钥（sk），开了安全密钥才需要
```

- 应用开启了「安全密钥」后，**每个瓦片请求都必须带 `&sk=`**，否则返回
  `{"code":301020,"msg":"安全核验异常"}`（403）。代码已自动拼接。
- 域名白名单按 **Referer** 校验，实测：

  | 请求来源 | 结果 |
  |---|---|
  | `jjo-qiaoeey.github.io`（线上） | 200 ✅ |
  | 无 Referer（`file://` 直接打开） | 200 ✅ |
  | `127.0.0.1` / `localhost`（本地服务预览） | 403 ❌ |

  想在本地服务里也看到天地图，把 `127.0.0.1`、`localhost` 也加进白名单。
- 拿不到瓦片时（403/断网），站点会在前 3 张失败后自动切到公开浅色底图，并记住 30 分钟；`?base=tdt` 强制重试天地图，`?base=amap` 强制用占位底图。

## 性能做了什么

1. **瓦片预取**：地图静下来约 0.9 秒后，悄悄把下一级缩放的瓦片下好（瓦片带 `Cache-Control`），下次放大直接命中浏览器缓存。
2. **快速失败回退**：底图前 3 张瓦片失败即切占位底图，并 `sessionStorage` 记住 30 分钟，不让页面在坏瓦片上干等。
3. `updateWhenZooming: false` + `keepBuffer: 6`：缩放中只拉伸已有瓦片；多留几圈瓦片，来回拖动不再请求。
4. 首屏对 CDN 与瓦片服务器 `preconnect` / `dns-prefetch`。
5. 只保留一层淡化（此前图层 opacity 与 CSS opacity 叠成 0.25，看着像没加载完）。

实测：一次缩放的瓦片请求数已是最小（15 张/级，三组 Leaflet 配置完全相同），所以优化打在"网络延迟 + 失败等待"上，而不是请求数量。

## 部署

推到 GitHub 后，仓库 Settings → Pages → Source 选 `main` 分支根目录。页面纯静态，`.nojekyll` 已包含。
