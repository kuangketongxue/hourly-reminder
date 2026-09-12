# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.2.0] - 2026-09-12

### Added — 6 科 + 日历轮转

- 科目 3→6：语文 / 数学 / 英语 / 政治 / 物理 / 化学（顺序即此，原 3 科 id/name/color 未动）
- 日历轮转：6 天一周期，**每日 3 科，每科在 6 天里恰好出现 3 次**（均衡已验证）
- 新科目配色：数学 `#8b7ab8` 紫罗兰 / 物理 `#b86a85` 玫瑰红 / 化学 `#8a9a3c` 橄榄黄绿；halo 数学📐 / 物理🧲 / 化学🧪

### Changed — 写作 slot 属性动态派生

- 写作 slot 不再烘焙科目属性，只存 `subIdx`，name/ico/color/a1 由 `slotDisplay(slot,now)` 在渲染/提醒时解析——**跨午夜后科目名与颜色不再陈旧**（修掉昨天科目名贴在今天账本上的隐患）；`updateLedger` 每 tick 动态刷新 write 格子的色与图标
- `WRITE_ENDS` 硬编码 3 条数组删除，改 `todayWriteEnds(now)` 从今日科目派生；去重键 `'wEnd'+j+'@'+eb` 形态不变，已 fired 记录不失效
- 扇区/弧色改 `todaySubjects(now)` 动态取色，跨午夜底色与弧色自动更新

### Fixed — 钟表裁顶

- `.stage` 的 `justify-content:center` → `justify-content:safe center`：内容超视口时把顶部顶到滚动区之上不可达（30 个复选框让卡片高于笔记本视口，flex 居中把顶部顶到不可达处）；改后放得下居中、放不下退回顶对齐

### Changed — 文案

- 副标题加「一天3科」：`09:00 – 21:00 · 每小时英语 · 每4h一科·一天3科 · 周三六休`
- SVG 页脚 `3科·12H` → `6科轮转 · 每日3科 · 12H`

## [2.1.2] - 2026-09-12

### Fixed — 秒针平滑扫动（rAF + 毫秒精度）

- 秒针从每秒跳一格改为 rAF 驱动平滑扫动（`requestAnimationFrame` 可见时持续渲染）
- `renderHands` 加入 `getMilliseconds()` 实现 sub-second 精度（时针/分针/秒针均含毫秒分量）
- `renderArcs` 的 h12 计算同步加入毫秒精度
- `renderText` 加 textContent 防护，避免 60fps 冗余 DOM 写入
- 主循环拆分：`setInterval(tick, 1000)` 驱动逻辑（checkFire/renderSector/updateLedger/updateStat），rAF 驱动视觉（renderHands/renderArcs/renderText）——后台标签页 rAF 暂停不影响提醒触发
- 删除死变量 `lastTick`（已设但从未读）
- `visibilitychange`/`focus` 事件恢复 rAF 循环（从隐藏切回可见时重启 `requestAnimationFrame`）

## [2.1.1] - 2026-09-11

### Fixed — 稍后提醒误触可撤销

- 点击「稍后提醒」后 toast 显示「15 分钟后重新提醒」+「改为知道了」按钮（8 秒窗口）
- 误触后点击「改为知道了」取消 snooze 并按「知道了」处理（停止 snoozeTimer，标记 prog，刷 ledger/stat）
- 8 秒内不点击则 toast 自动消失，snooze 保持生效
- 新增 `flashUndo()` 函数：toast 内嵌可点击按钮，替代纯文本 flash()
- 新增 `.undo-btn` CSS 样式（黄铜金边框按钮）

## [2.1.0] - 2026-09-11

### Added — 30 复选框 + 休息日 + 结束提醒

- 英语一轮复习书：每小时 1 篇，09:00–21:00，12 个复选框（黄铜金 `#c9a227`）
- 英语听说训练：每小时 1 段，09:00–21:00，12 个复选框（旧黄铜 `#a0863e`）
- 休息日逻辑：周三/周六自动休眠，不提醒不工作（`OFF_DAYS=[3,6]`，`body.is-rest` 类）
- 写一科开始+结束弹窗提醒：09:00 语文开始 / 13:00 语文结束+英语开始 / 17:00 英语结束+政治开始 / 21:00 政治结束
- `WRITE_ENDS` 数组：结束提醒不需复选框，只弹窗
- `restbar` 休息日横幅 + `is-rest` CSS（restbar 显示 / ledger 灰化 / 表盘去饱和）

### Changed — 1h+4h 混合触发

- 触发频率从纯 4h 改为 1h+4h 混合：英语一轮+听说每小时触发（`interval:1`），科目写作+眼操每 4h（`interval:4`）
- `SLOTS` 从 6 条扩展为 30 条：12 eng + 12 lsn + 3 write + 3 eye
- `ROWS` 从 2 组扩展为 4 组：eng / lsn / write / eye
- `slotBoundary(slotIdx)` → `slotBoundary(hourOff)`：接受小时偏移量
- `nextSlotBoundary(now)` → `nextBoundary(now, intervalHours)`：支持不同间隔
- `slotKey(slotIdx, id)` → `slotKey(slot)`：使用 slot 对象
- `fmtNext(now)` → `fmtNext(now, intervalHours)`：每行独立 NEXT 计算
- 修复 `checkFire` 提前触发 bug：添加 `now>=b` 条件
- 表盘 stat 从 0/6 改为 0/30
- 新增 `ENG_COLOR`（黄铜金）+ `LSN_COLOR`（旧黄铜）配色

## [2.0.0] - 2026-09-11

### Changed — 任务结构重构

- 「每周必刷」→「每 4 小时写一科」：语文(09:00–13:00)、英语(13:00–17:00)、政治(17:00–21:00)
- 眼保健操改为 3 组可点击复选框（第1组/第2组/第3组），与科目共享 4h 时段边界
- 表盘扇区按科目色编码：朱砂红(语文)·靛青(英语)·铜绿(政治)，当前时段高亮
- `TASKS` 数组重构为 `SLOTS` + `SUBJECTS` 配置

### Changed — 提示音规则重构

- 弹窗删除 ✓ 完成按钮（完成打勾移到主页）
- 新增「知道了」主按钮：停止铃声 + 标记进行中状态，不标记完成
- 新增「稍后提醒」按钮：15 分钟后重新弹窗
- 提示音重复次数 5→2，间隔 18s→25s
- 三态复选框：待办(pend)→进行中(prog，脉冲动画)→完成(done)

### Removed

- 删除「预览提醒」「后台测试」按钮
- 删除 T/N 键盘快捷键
- 移除旧 `rr_done` 单状态存储，新增 `rr_prog` 进行中状态存储

### Added

- 科目配色系统：`--c-cn` `--c-en` `--c-pol` `--c-eye` CSS 变量
- `SNOOZE_MS`（15 分钟）稍后提醒定时器
- 眼保健操暖琥珀色 `#c48a3e`

## [1.0.0] - 2026-09-11

### Added

- 12-hour brass desk clock visual (hour hand makes two rotations per day)
- Boundary-triggered reminder model (not countdown) with 2-min grace window
- English review task (every 1h, 09:00–21:00, 12 daily)
- Eye exercise task (every 4h, 3 daily)
- Completion checkboxes with daily statistics (N reminders · X done · Y%)
- Quiet hours (23:00–07:00, no reminders, 🌙 indicator)
- 20-20-20 eye rest rule (every 20 min, 20 sec, look 20 ft away)
- WebAudio three-tone chime (E6→B6→E7), repeats every 18s up to 5×
- localStorage persistence (`rr_done` key, daily auto-reset, 3-day rolling cleanup)
- Keyboard shortcuts: Space (pause), Esc (close), T (preview), N (notifications)
- Cloudflare Pages deployment via GitHub Actions (auto-deploy on push to main)
- System font stack (PingFang SC / Songti SC / Microsoft YaHei / SimSun / Georgia / Courier New)
- Background image support (`背景图片.jpg`)

### Technical

- Single-file HTML, zero external dependencies
- Visibility change / focus event re-check (handles tab switching)
- Favicon color change + tab title flash on trigger
- `.pagesignore` excludes CLAUDE.md / README.md / LICENSE / .gitignore / .github / .pagesignore from deployment
