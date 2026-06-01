# Better Record（BR）— 个人饮食与训练记录

一个**纯前端、纯本地、单用户、免费、离线可用**的 PWA。可在 iPhone Safari 里「添加到主屏幕」，像原生 App 一样使用：按克重记录每日饮食的蛋白/碳水/脂肪/热量、记录当天是否训练及训练状态、跟踪体重，并查看趋势。

- ✅ 无后端、无账号、无网络请求、不收集任何数据，所有数据只存在本机浏览器
- ✅ 首次联网加载后**完全离线可用**
- ✅ 一键导出/导入备份（含食物照片）
- ✅ 零运行时外部依赖（字体已自托管、图表为原生 SVG 手绘）

---

## 一、文件清单

```
index.html              主页面（应用外壳）
style.css               全部样式（「晨雾」极简风）
manifest.webmanifest    PWA 清单
service-worker.js       离线缓存（缓存优先，带版本号）
favicon.png             浏览器标签图标
apple-touch-icon.png    iOS 主屏图标（180×180）
icon-192.png icon-512.png                普通图标
icon-192-maskable.png icon-512-maskable.png   maskable 图标（带安全边距）
fonts/
  fonts.css             @font-face 声明（本地相对路径）
  bricolage-700.woff2 bricolage-800.woff2     标题/数字字体
  hanken-400/500/600.woff2                    正文字体
js/
  app.js        启动、Tab 路由、FAB、Service Worker 注册
  util.js       工具函数、常量、日期与数字格式化
  store.js      localStorage 数据层
  idb.js        IndexedDB（食物照片）
  seed.js       首次启动种子数据
  state.js      应用状态 + 派生计算（生效目标、当日总量）
  bus.js        事件总线
  ui.js         底部 sheet / toast / 对话框
  charts.js     原生 SVG 图表
  flows.js      记录一餐 / 食物编辑 / 常用餐 / 复制某天
  today.js foods.js stats.js settings.js   四个页面
README.md       本文件
docs/ tools/     设计决策与构建脚本（部署时可不上传，但保留无妨）
```

> 部署只需上传根目录全部文件（含 `fonts/`、`js/`、图标与 `index.html` 等）。`docs/`、`tools/` 是构建说明与脚本，不影响运行，可传可不传。

---

## 二、部署到 GitHub Pages（面向不懂代码的用户）

1. 登录 [github.com](https://github.com)，点右上角 **+ → New repository**，给仓库起个名字（例如 `br`），选择 **Public**，点 **Create repository**。
2. 进入新仓库，点 **Add file → Upload files**，把本项目**所有文件和文件夹**（`index.html`、`style.css`、`js/`、`fonts/`、各图标、`manifest.webmanifest`、`service-worker.js` 等）整体拖进去上传，然后点 **Commit changes**。
   - ⚠️ 注意保持目录结构：`js/` 下的脚本、`fonts/` 下的字体必须在对应子文件夹里。
3. 打开仓库的 **Settings ▸ Pages**：
   - **Source** 选 `Deploy from a branch`；
   - **Branch** 选 `main`（或你的默认分支）、目录选 `/ (root)`，点 **Save**。
4. 等待约 1 分钟，刷新该页面，会出现一个网址，形如：
   `https://<你的用户名>.github.io/<仓库名>/`
   这就是你的 App 网址。

> 本应用全部使用**相对路径**，因此放在 GitHub Pages 的子目录（`/<仓库名>/`）下也能正常运行。

---

## 三、在 iPhone 上像 App 一样使用

1. 用 **Safari**（不要用微信/其它 App 内置浏览器）打开上面的网址。
2. 点底部的 **分享按钮**（方框向上箭头）。
3. 选择 **「添加到主屏幕」**，确认。
4. 主屏会出现绿色 **BR** 图标，点开即全屏运行、有独立启动背景色。
5. 首次联网打开一次后，之后**断网也能正常使用**。

---

## 四、使用说明

- **今天**：核心页。
  - 顶部 ‹ › 翻看任意日期；点中间日期可弹出日历跳转。
  - 总览卡显示当日总热量与目标、蛋白/碳水/脂肪进度条、以及「还剩 X 可吃」。点 ⚙ 设置每日目标。
  - **训练卡**：打开「今天是健身日」后，可多选训练部位、打 1–5 星、写备注。
  - **训练日自动加目标**：开启健身日后，当日目标自动 = 基础目标 + 加成（默认 +300 kcal），进度与「剩余可吃」会立即重算，并在目标旁显示「+300 训练」徽标。关闭后恢复基础目标。
  - 每餐右上角 **⋯** 可「从常用餐添加」或「把这一餐存为常用餐」。底部有「复制昨天」「常用餐」；翻到历史日期时可「把这一天复制到今天」。
- **食物**：食物库。新建/编辑食物（名称、每 100g 营养、可选「1 份 = X 克」、可选照片）。收藏（★）的食物置顶。热量留空会按 `4×蛋白 + 4×碳水 + 9×脂肪` 自动估算。右下角 **＋** 在此页 = 新建食物。
- **统计**：近 7/30 天营养趋势（可切换 热量/蛋白/碳水/脂肪，含目标线）+ 体重曲线（点选数据点看具体数值，显示最近一次与上次增减）。可在此记录今天体重。体重下方有 **基础代谢 BMR**：用 Mifflin-St Jeor 公式，按身体信息（默认 男 183cm / 24 岁，写在 `js/stats.js` 顶部的 `BODY` 常量，可改）与**近 5 天平均体重**自动计算（5 天内无称重则回退到最近一次）。
- **设置**：每日营养目标、训练日加成（开关 + 各项数值）、训练类型管理、导出/导入备份、关于。

记录一餐：右下角 **＋**（在「今天」页）→ 选食物 → 选餐次（按当前时间智能推荐）→ 输入克数（可用 +1份 / ×0.5 / ×1 / ×2 快捷），实时显示这一份的 kcal 与 P/C/F → 加入。

**临时记录（⚡）**：临时吃的东西不想新建食物时，在选食物面板或某餐右上角 ⋯ 菜单选「⚡ 临时记录」，直接填这一份的蛋白/碳水/脂肪（热量留空按 4P+4C+9F 自动估算）即可加入当天，不会写进食物库；之后点该条目可再编辑/删除。

---

## 五、重要提醒（务必阅读）

- 数据保存在「**该网址 + 本机浏览器**」里。换网址、换设备、换浏览器都看不到原数据。
- **不要用无痕/隐私模式**打开，否则关闭后数据会丢失。
- **不要清理该网站的数据 / 缓存**，否则记录会被清空。
- 换机或清理浏览器前，请先到 **设置 ▸ 导出备份**，把 JSON 文件存好；新设备上「导入备份」即可恢复（含照片）。

---

## 六、GitHub 同步（可选：多设备 / 换机不丢数据）

App 默认纯本地。若想把记录同步到云端、在多台设备间共享或换机不丢数据，可开启 GitHub 同步：

- 你的记录存到一个**私有**仓库 `better-record-data`，公开的代码仓库不含任何个人数据。
- 在「**设置 ▸ GitHub 同步**」里填入一个**细粒度访问令牌（PAT）**：
  1. github.com → 头像 → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**
  2. **Repository access** 选「Only select repositories」→ 勾选 `better-record-data`
  3. **Permissions ▸ Repository permissions ▸ Contents** 设为「**Read and write**」
  4. 生成并复制令牌 → 粘贴到设置里 → 点「**保存并测试连接**」（显示「连接成功」即可）
- 之后：
  - 点「**⬆ 立即上传**」把当前数据（含照片）推到云端；点「**⬇ 从云端拉取**」用云端数据覆盖本机。
  - 打开「**自动同步**」：数据变更约 15 秒后自动上传；每次打开 App 自动拉取较新版本（本地有未同步改动时不会被覆盖，会提示你手动拉取）。
- **安全**：令牌只存在你本机浏览器，仅通过 HTTPS 发往 GitHub，**绝不写入仓库**；建议令牌只授权 `better-record-data` 这一个仓库。
- **多设备建议**：以一台为主力设备；换设备时先在旧设备「上传」、再在新设备「拉取」，避免互相覆盖。

> 数据在云端是一个 JSON 文件 `br-data.json`（含全部记录与照片）。首次上传前 App 会探测该文件是否存在，GitHub 返回的一次 404 属正常现象（已妥善处理）。

## 七、开发者备注

- **无构建步骤**：原生 HTML + CSS + ES Modules，直接部署即可，便于手改。
- **字体自托管**：`fonts/` 内为 Google Fonts 的 latin 子集 woff2，中文走系统字体回退（PingFang SC 等），离线也不会出现方块。
- **更新缓存**：修改任何静态文件后，把 `service-worker.js` 顶部的 `CACHE = 'br-cache-v1'` 版本号 +1（如 `v2`），用户下次联网打开即会自动更新缓存。
- **重新生成图标/字体**：运行 `python tools/build_assets.py`（需要 `pip install fonttools brotli pillow` 与联网）。
- **数据键**：`br_foods / br_logs / br_workout / br_weight / br_goals / br_workoutTypes / br_meals / br_meta`（localStorage）+ IndexedDB `br_images`（照片）。日期键为本地时区 `YYYY-MM-DD`。
- **同步**：`js/sync.js` 经 GitHub Contents API 把 `{data, images}` 提交到私有库 `better-record-data` 的 `br-data.json`；同步配置存 `br_sync`（含访问令牌，**仅在本机**，切勿提交进任何仓库）。
