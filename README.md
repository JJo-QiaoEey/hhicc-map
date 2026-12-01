# HhiCc地图 · 小众旅行坐标

纯静态的中国地图站点：收集小众旅行地点的**坐标 + 简短描述 + 小红书笔记链接**，访客投稿、站长审核后上线。

无后端、无数据库、无登录、无图片托管 —— 图片留在小红书，这里只存链接，成本为零。

- 站点：https://jjo-qiaoeey.github.io/hhicc-map/
- 入库工作台：https://jjo-qiaoeey.github.io/hhicc-map/admin.html （noindex，仅自己用）
- 仓库：https://github.com/JJo-QiaoEey/hhicc-map

## 现在有什么

| 模块 | 说明 |
|---|---|
| 地图画布 | 整屏中国地图，可缩放拖动 |
| **底图切换** | 右上角可切 **矢量 / 影像（卫星）/ 地形** 三种天地图底图，选择记在本机 |
| 地名 | 全国视野显示省名（影像底图上自动切成浅色描边）；放大后显示城市名；省名自动避让不压字 |
| 双语 | **中英同屏**（中文为主、英文小一号跟在后面），没有语言切换 |
| 入场 | 品牌页 + 英文诗句 → 细线展开 → 地图揭幕 → 标题栏/控件依次落位 |
| 地点标注 | 铜色圆点 + 悬停显示名称；点击打开详情 |
| 详情 | 名称（中/英）、地区、坐标（点击复制）、标签、描述（中/英）、**看小红书笔记**、定位、高德导航 |
| 浏览 | 列表 + 搜索（名称/地区/标签/描述）+ 标签筛选，点条目飞到该点 |
| 投稿 | 地图选点 → 名称 / 简短描述 / **小红书链接或「请站长代发」** / 地区 / **预设标签（最多 3 个）** / 联系方式 → 邮件发送 |
| 入库工作台 | 粘贴投稿 JSON → 校验/编辑/排序/取点 → 导出 `places.json` |
| 一键入库 | `tools/publish-places.ps1`：校验 + 覆盖 + 提交 + 推送 |

## 配色与版式

- **深墨绿黑**（`#11140f`，顶栏 / 开屏 / 玻璃控件）+ **暖石纸**（`#ece9e0`，地图与面板）+ **香槟铜**（`#b8925a`，字标光晕 / 标记 / 选中态）。深色装饰面与浅色地图形成对比，比原来的"全浅色"更有杂志感。
- 中文正文用系统黑体，开屏诗句用 Georgia 斜体，品牌是「HhiCc（紧排）+ 地图（小号、疏排）」的双字重字标。
- 地图淡化按底图类型分别处理：矢量 `saturate(.38)` 最"纸感"，影像保留 `saturate(.92)` 才看得出是卫星图，地形居中。
- 所有色值集中在 `assets/style.css` 顶部的 `:root`，一改全站生效。

## 底图切换

右上角三枚胶囊按钮：

| 底图 | 天地图图层 | 处理 |
|---|---|---|
| 矢量 Vector | `vec` + `cva` | 透明度 0.42，低饱和，最接近"纸" |
| 影像 Satellite | `img` + `cva` | 透明度 0.88，保留色彩，顶栏/控件自动加不透明度 |
| 地形 Terrain | `ter` + `cta` | 透明度 0.55 |

- 选择存在 `localStorage` 的 `tn.baseType`，下次进来还是上次那种。
- 天地图不可用时会自动回退到公开浅色底图：**按钮不会消失**，上排出现「底图异常，点上排按钮可重试」提示，点任意一档即重新尝试天地图；恢复后每 20 秒自动探测一次并自动切回。# 注意：只有短时间内大量瓦片失败（≥10 次且失败率>60%）才判定为底图故障，零星失败只影响那一块
- `?base=tdt` 强制重试天地图，`?base=amap` 强制占位底图。

## 文件结构

```
index.html              站点页面
admin.html              入库工作台（站长自用，noindex）
assets/config.js        全部可调项（Key/sk、三种底图参数、预设标签、投稿通道、性能与动效）
assets/geo.js           WGS-84 ↔ GCJ-02 坐标换算、距离计算
assets/base.js          底图瓦片工厂（三种天地图底图 + 安全密钥、占位底图、快速失败回退）
assets/i18n.js          中英同屏文案（["中文","English"] 成对定义）
assets/map.js           地图、底图切换、省名层、标记、选点、瓦片预取
assets/app.js           入场编排、数据加载、详情/浏览/投稿面板
assets/admin.js         入库工作台逻辑
assets/style.css        配色、版式与动效
data/places.json        已审核地点（目前为空数组）
tools/publish-places.ps1 一键入库脚本
```

## 完整链路

```
① 访客：点「投稿」→ 点地图选点 → 填名称 / 描述 / 小红书链接 / 选标签 → 生成内容 → 「邮件发送给站长」
② 站长：打开 admin.html → 「导入投稿」粘贴邮件里的 JSON → 地图上核对
③ 站长：补标签 / 必要时「在地图上取点」修正坐标 → 「下载 places.json」
④ 站长：运行 tools\publish-places.ps1（校验 + 覆盖 + 提交 + 推送）
⑤ 约 1 分钟后 GitHub Pages 生效
```

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools\publish-places.ps1
powershell -NoProfile -ExecutionPolicy Bypass -File tools\publish-places.ps1 -Source "C:\path\places-2026-12-01.json"
powershell -NoProfile -ExecutionPolicy Bypass -File tools\publish-places.ps1 -NoPush
```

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
      "tags": ["徒步", "日出"],
      "desc": "一段简短描述：怎么去、什么季节、要注意什么",
      "desc_en": "（可空）",
      "xhs": "https://www.xiaohongshu.com/explore/…（站长代发的可留空，发布后补）",
      "credit": "署名（可空）",
      "source": "投稿人（可空）",
      "added": "2026-12-01"
    }
  ]
}
```

- **不存图片**：`xhs` 是小红书笔记链接（`xiaohongshu.com` / `xhslink.com` 短链都行）。
- **标签用预设**：投稿只能在 `assets/config.js` 的 `TAGS` 里选（最多 3 个），避免"日出/看日出"这类碎片化；要加新标签就改这个数组，中英成对写。
- **坐标一律 WGS-84**；底图回退到高德（GCJ-02）时页面与工作台会自动换算。
- `lat`/`lng`/`name` 必填；`xhs` 投稿表单已做必填 + 格式校验。

## 小红书发布方式（两种）

投稿时二选一：

1. **我自己发过了** → 填小红书笔记链接，详情页出现「看小红书笔记」按钮。
2. **请站长代发** → 不用链接，但要：
   - 勾选【授权发布】（"文字与照片由我本人拍摄/撰写，授权 HhiCc地图 站长在其账号代为发布并按约定署名"）
   - 填【署名方式】（如 `小红书 @旅行者A` 或 `匿名`）
   - 照片作为**邮件附件**一起发送（站点不存图片，零成本）

投稿 JSON 会带授权记录，便于留存：

```json
"rights": {
  "mode": "owner",
  "granted": true,
  "grantedAt": "2026-12-01T10:26:02+08:00",
  "statement": "投稿人确认文字与照片为本人拍摄/撰写，并授权 HhiCc地图 站长在其账号代为发布并按约定署名。",
  "credit": "小红书 @旅行者A"
}
```

数据里的 `credit` 字段在详情页显示为「署名」；`xhs` 链接等发布后补上即可（没有链接时详情页会显示「笔记由站长代发」）。

## 双语是怎么做的

没有语言切换按钮。每条文案在 `assets/i18n.js` 里写成一对：

```js
"action.submit": ["投稿", "Submit"],
```

- `data-i18n="action.submit"` → 渲染成「投稿 *Submit*」（中文正常号，英文小一号、浅一点）
- 长标题的英文换行成副标题；按钮里的英文跟在中文后面
- 数据里的 `name_en` / `desc_en` 作为副标题 / 浅色段落显示，没有就自动隐藏

## 天地图 Key 与安全密钥

```js
TIANDITU_KEY: "25664a...",   // 密钥 tk
TIANDITU_SK:  "c6c93bf4..."  // 安全密钥 sk（开了安全密钥才需要）
```

- 开了「安全密钥」后，**每个瓦片请求都必须带 `&sk=`**，否则 403（`{"code":301020,"msg":"安全核验异常"}`）。
- 域名白名单按 **Referer** 校验：`jjo-qiaoeey.github.io` 与"无 Referer"放行；`127.0.0.1` / `localhost` 会被拒。
  想让本地服务预览也看到天地图，把这两个加进白名单。

## 性能

1. **瓦片预取**：地图静下来约 0.9 秒后预取下一级缩放瓦片，下次放大直接命中缓存。
2. **快速失败回退**：3 张瓦片失败即切占位底图，`sessionStorage` 记 30 分钟。
3. `updateWhenZooming: false` + `keepBuffer: 6`。
4. 首屏对 CDN 与瓦片服务器 `preconnect` / `dns-prefetch`。
5. 只保留一层淡化（此前 opacity 叠加成 0.25，看着像没加载完）。

实测：一次缩放的瓦片请求数已是最小（15 张/级），瓶颈在延迟与失败等待，不在请求数。

## 部署

仓库 Settings → Pages → Source 选 `main` 分支根目录。纯静态，`.nojekyll` 已包含。
