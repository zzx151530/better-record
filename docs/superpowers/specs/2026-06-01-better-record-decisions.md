# Better Record (BR) — 构建决策记录

> 规范见 `BR_claude_code_prompt.md`(本身已是完整设计文档)。本文件只记录构建期的技术决策与对可两解之处的取舍,均已与用户确认。日期:2026-06-01。

## 已确认决策
- **字体**:自托管。从 Google Fonts 下载 Bricolage Grotesque(700/800)+ Hanken Grotesk(400/500/600)的 latin 子集 woff2 到 `/fonts`,`fonts/fonts.css` 声明 `@font-face`(本地相对路径,`font-display:swap`)。CJK 走 `unicode-range` 之外 → 回退 PingFang/系统字体。SW 缓存所有 woff2 → 真离线。
- **图标**:Python PIL 生成真实 PNG(绿底 `#5E8B7E` + 白色 BR,Bricolage 800)。产出 `icon-192.png`、`icon-512.png`、`icon-512-maskable.png`(14% 安全边距)、`apple-touch-icon.png`(180)、`favicon.png`。
- **代码**:原生 ES Modules,无构建步骤,全部相对路径(`./`)。
- **验收**:Playwright 无头 Chromium 跑核心流程 + 零 console 报错。
- **交付**:文件 + 中文 README;最后用 `gh`(用户自行 `gh auth login`)推送到用户 GitHub 并开 Pages。

## 对规范可两解之处的取舍(已确认)
1. **餐次智能推荐**:`<10:30` 早餐 / `10:30–15:00` 午餐 / `15:00–21:00` 晚餐 / 其余加餐。
2. **体重录入位置**:统计页体重曲线上方「记录今天体重」输入框,同日覆盖。
3. **图表**:营养趋势=柱状图 + 目标虚线,顶部切换 热量/蛋白/碳水/脂肪 与 7/30 天;体重=折线 + 数据点,点选看数值,显示最近一次与上次增减。
4. **训练类型管理**:今天页训练卡「+」快速加自定义类型;设置页完整增/删/改名(预设+自定义均可删)。删食物弹确认并提示「历史记录不受影响」。
5. **质感**:底部 sheet、toast、按钮按压缩放、进度条过渡动画,均实现。

## 其它构建期决定
- **基础每日目标**:首次种子置空(`null`),忠于规范「可留空则不显示」;设置页输入框用 2000/120/200/60 作占位提示;今天页空目标给「设置目标」CTA。训练日加成种子 `{kcal:300,p:0,c:0,f:0}`、`applyBonusOnWorkout:true`(规范明确)。
- **营养快照**:`Entry` 存浮点全精度,展示时四舍五入(kcal 整数、宏量 1 位小数),避免求和漂移。
- **模块**:`util / idb / store / seed / state / bus / ui / charts / flows / today / foods / stats / settings / app`。页面用稳定 root + 事件委托,数据变更经 `bus` 触发重渲染。

## 执行流程
构建 → 多智能体并行评审(对照 §7 验收清单分片对抗审查)→ 修复 → Playwright 无头验收 → 推送 GitHub Pages。
