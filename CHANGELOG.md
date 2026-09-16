# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [3.1.0] - 2026-09-17

### Added

- **背诵默写提醒**：06:30 / 13:05 / 18:00 / 20:30 提醒背诵卡片笔记，10:00 提醒默写（语文古诗词古文 /
  政治知识点 / 英语作文模板）——账本新增两行共 7 个复选框，照常计入页脚进度（20 → 27 格）与事件日志。
  固定时刻用 `dayMin`（距当日午夜）语义，06:30 早读在 09:00 锚点之前也能响。
- **休息倒计时**：09:00–21:00 每 20 分钟一档，到点整屏盖住 20 秒环形倒计时（时间戳驱动，后台节流不走慢），
  走完自动消失、同档不重开，直到下一档；设置里可关（`rr_rest_on`）；Esc / 「提前结束」可跳出；
  每次触发写入事件日志，历史多一档「休息」筛选（6 → 7）。
- 设置面板新增「休息提醒」开关；日程速记补齐背诵 / 默写 / 休息。

### Fixed

- **「非提醒时段」横幅撒谎**：06:30 背诵其实会响铃，横幅却说「不响铃」→ 文案改口径。
- 默写三格的读屏标签从重复的「默写 10:00」改为各自科目名（`aria-label` 用完整事项名）。
- 恢复出厂里重复的 `syncGate()` 调用去重。

## [3.0.1] - 2026-09-16

### Fixed — 全量扫描出的 6 个「界面在撒谎」问题

- **休息日文案硬编码「周三六休」**：休息日从 v3.0.0 起可在设置里改，但副标题 chip、
  `.restbar` 横幅、`.nowbar` 现在条**三处仍是写死的字符串**——用户把休息日改成周日，
  界面还在显示周三/周六（文案撒谎，比不显示更糟）。三处统一走
  `offDaysChip()` / `offDaysSentence()` 单一来源，改设置即时生效。
- **「稍后提醒」toast 写死「15 分钟后重新提醒」**：时长改成 5 / 10 / 30 之后提示与实际不符
  → 改读 `state.snoozeMin`。
- **音量拖到 0 仍会响一声**：`playChime()` 的衰减下限是 `0.0004`（WebAudio 无法指数衰减到 0），
  所以 0% 其实不是静音 → 加 `state.vol<=0` 直接 return，0 现在是真的不响。
- **设置面板里「系统通知」状态不刷新**：权限变化只刷新了工具栏按钮，设置行那段描述要关掉抽屉
  重开才对 → 统一出口 `syncPermAll()`。
- **暂停期间点「稍后提醒」被静默吞掉**：用户以为 15 分钟后还会响，其实 `snoozeTimer` 里
  `if(state.paused) return` 直接丢弃 → 现在明确 flash 一条「这条不再重弹」。
- **「清空数据」名不副实**：原来只清 5 个键（记录），设置全部留着，却打着「全部本地数据」的旗号
  → 拆成**「清空记录」**（保设置）与**「恢复出厂」**（清全部 `rr_*` 并把休息日 / 音量 / 保留期复位）两个诚实的按钮。

### Added

- **「恢复出厂」**：清掉全部 `rr_*` 键 + 设置复原默认（休息日回周三/周六、音量 70%、保留 90 天）。
- **设置里显示本地数据占用**（`localStorage` 里 `rr_*` 键的字节数），导出前心里有数。

### Changed

- **更新日志改折叠式**：`<details>` 每版一条，最新版默认展开，其余折叠；每条按
  **新增 / 改进 / 修复 / 文档** 打分类标签（取法 Raycast / VS Code release notes 惯例）。
  此前是 7 版一路铺到底，翻到 v2.8 要走完大半屏。
- **事件流加类型筛选**：全部 / 完成 / 提醒 / 知道了 / 撤销 / 补记，每个筛选带实时条数
  ——150 条事件倒序铺开时，想找「哪天撤销过」只能人眼扒。
- **抽屉标签页加 2px 滑动墨条 + `←`/`→` 方向键切换**（Semi / Arco 的 Tab 惯例，roving tabindex）。
- **提醒弹窗补焦点陷阱**：抽屉本来有，弹窗原来没有，`Tab` 会跑到背后的账本上。
- **页脚版本号改由 `APP.ver` 单一来源写入**，HTML 里不再手写第二份（原来升版本要改两处，必漏一处）。
- 导入备份的提示补「合并模式，不覆盖现有记录」。

### Fixed · 测试基础设施（本次的意外收获）

- **回归套件不再依赖真实星期**：休息日从 v3.0.0 起可配置、默认周三/周六，而套件里几十条断言
  都建立在「今天不是休息日」之上 —— 跑在周三/周六会因 `isOffDay()` 整日短路而**集体假红**
  （本次实测 verify2 假红 16 条、verify1 假红 4 条，全部是假阴性）。
  修法：在 `<head>` 里抢先写 `localStorage.rr_offdays`，把休息日设成「今天以外的某一天」。
- **过期断言修正**：页脚版本断言写死 `v2.9.2`（升 v3.0.0 后一直在假红）；副标题断言写死无空格的
  「听说每小时」（实际是「听说 每小时」）。
- **新增 v3.0.1 断言**：休息日文案三处同源 + chip 紧凑写法（`周三六休` / `周日休` / `周三六日休` /
  `每天都不休`）、休息日账本 `pointer-events !== none`、事件日志逐条落盘、事件流 6 个筛选可切、
  更新日志折叠默认态、墨条定位、清空记录 vs 恢复出厂的语义差异。

### Fixed · UI / 可访问性（把渲染结果量化审计之后才现形的一批）

- **移动端横向溢出 3 处**：`.card` 写的是 `min(96vw,472px)`，却没减掉 `.stage` 的 14px 左右内边距
  → 390px 视口下卡片比容器宽 12px，`.stage` 又 `overflow:auto`，手机上平白多一条横向滚动条。
  22 格紧凑网格的断点定在 380px，而 **390 / 412 / 430 这些常见机型全落在缝里**（实测溢 +20px）。
- **对比度不达 WCAG AA**：`--muted-2` (`#6f6455`) 对卡片底只有 **3.11:1**（AA 小字要 4.5），
  而 `.hint` 10px、`.empty` 11px、`.logv .ld` 9.5px 都在用它。
- **进行中态的图标字直接用纯活动色**：写作红 `#c14438` 实测只有 **3.54:1** → 混 22% 羊皮纸后 5.87:1。
- **紧凑网格时间标签只有 7.5px**（22 格要挤进一行，标签宽度反过来撑着格子宽度，只能压字号）——读不清。
- **触控目标过小**：`.vchip` 只有 16px 高、`.seg button` / `.fbtn` 20px、`.addbtn` 22px，
  低于 WCAG 2.5.8 的 24px 建议线。
- **工具栏三个图标用 emoji**：依赖系统字体，缺字时渲染成实心圆点（截图实测 📊 变成了一个圆）。
- **近 14 天柱状图的 14 个日期标签**在 ~330px 容器里挤成一团，糊成一片。
- **设置里「系统通知」按钮永远写「申请」**：权限已被拒绝时仍写「申请」却点不动，自相矛盾。
- **`APP.ver` 与文档不一致**：CHANGELOG / README 已写 v3.0.1，应用内页脚还显示 v3.0.0
  —— 这处是**截图复核**抓到的，断言当时全绿。

### Changed · 上述问题的修法

- **对比度**：先测量再改值 —— 卡片是半透明渐变 + `backdrop-filter` 叠在背景照片上，按设计稿推算不可靠，
  所以改成「CDP 截图一小块纯背景 → 塞回页面用 canvas `getImageData` 取真实 8 位像素 → 算比值」。
  实测底色 `rgb(32,24,14)`，据此把 `--muted` 调到 5.65:1、`--muted-2` 调到 4.62:1（层级关系不变）。
- **紧凑网格改两档自适应**：>460px 走 12 列 × 2 行；≤460px 直接 8 列 × 3 行、格子由 `1fr` 撑开。
  两档都用 8.5px 标签。手机上手反而更大（每格 32–47px），不必再把标签压到 7.5px。
  支配约束是「标签宽度 ≤ 格子宽度」（标签是内容，撑得住 min-content），所以列数要按它来定。
- **卡片宽度**改 `width:100%;max-width:472px`，让它老实待在 `.stage` 的内容盒里。
- **工具栏图标**换成 `currentColor` 的内联 SVG（零依赖、跟随主题、不依赖 emoji 字体）。
- **柱状图标签**隔天标一个、今天必标，完整日期留在 `title` 里。
- **版本号**：页脚 chip 改为从 `APP.ver` 渲染 —— 单一来源，升版本只改一行。

### Verified

- `node --check` 通过；headless DOM **56 条** + 触发集成 **51 条**，0 失败、0 浏览器报错。
- **15 个宽度全部零横向溢出**：320 / 340 / 341 / 360 / 380 / 390 / 412 / 430 / 460 / 461 / 520 / 768 / 1024 / 1280。
  触控目标最小 24px，时间标签无裁切。
- **对比度实测 24 个关键文字元素全部 ≥ AA**（小字 4.5 / 大字 3.0）。
- 键盘可达性实测：抽屉内 `←` / `→` 切换标签页生效（`ArrowRight` → 焦点与面板切到「历史」）。

## [3.0.0] - 2026-09-16

### Added — 设置面板 / 历史追溯 / 数据留存

- **右侧抽屉三标签**（取法字节 Semi / Arco 的 Drawer + Tab、腾讯 TDesign 的分组设置行、
  cc-switch 的单一控制面板 + 用量仪表盘）：
  - **设置**：暂停 / 提示音 / 音量（滑杆）/ 稍后提醒时长（5·10·15·30 分段）/ 错题提醒 /
    系统通知 / 休息日（7 个星期按钮）/ 数据保留期（30·90·365 天·永久），**全部持久化**。
  - **历史**：连续天数 · 今日完成 · 留存内累计 · 事件条数四张 KPI 卡 + 近 14 天完成量柱状图 +
    逐条事件流。
  - **关于**：版本 + 构建日期 + 技术栈 + 快捷键 + 更新日志。
- **数据留存可追溯**：**完成 / 撤销 / 提醒 / 知道了 / 补记** 五类动作全部写进本地事件日志
  （`rr_log`，默认保留 90 天，上限 12000 条，超了丢最旧的 20%）。
- **导出 / 导入**：导出 JSON 全量备份（设置 + 打勾 + 补记 + 日志）、导出 CSV 事件日志（带 BOM，
  Excel 直接开）、导入备份（**合并**模式，按 `时间|事项|动作` 去重）。

### Fixed

- **休息日账本完全点不动**：`body.is-rest .ledger{pointer-events:none}` 让人在休息日既不能打勾
  也不能补记 —— 改 `opacity:.6`，保留可点。
- **每秒重绘 42 个格子**：原实现每秒对全部格子做 `querySelector` + 3 次 `classList.toggle` +
  `getAttribute`；改增量重绘，状态没变一个 DOM 写入都不做。
- **暂停时「稍后提醒」照样弹窗**：`snoozeTimer` 回调无视 `state.paused` 直接打断。
- **窄屏 22 格错题网格溢出卡片**（`max-width:380px` 改 11 列 × 2 行）。
- **图例对读屏不可见**（`aria-hidden="true"` → `role="img"` + `aria-label`）。
- 补 `theme-color` / `description` / iOS `apple-mobile-web-app-*` 元信息。

### Changed

- 顶部工具栏（历史 / 设置 / 关于三个图标按钮）+ 节奏速记 chips 取代原来的纯文字副标题。

## [2.9.2] - 2026-09-15

### Fixed — 后台标签页 / 无用户手势时整点没声

- **根因（非代码 bug，是浏览器自动播放策略 + 提醒类应用通病）**：`fireAlert` 一直有调 `playChime()`，
  但后台标签页里 `AudioContext` 被浏览器强制 `suspended`，`resume()` 异步、后台无手势驱动 → **静默**；
  且 `fired` 去重在后台那次就置位，切回前台时补响窗口（2×25s）已过期 → 这一声响彻底错过。
  人切回前台只看到弹窗、听不到声，表现就是「明明到点了却没声音」。
- **修复 1 · 切回前台补播**：新增 `firedWhileHidden` 标记 —— `fireAlert` 在 `document.hidden` 时触发置真，
  `visibilitychange`/`focus` 回到可见时调 `replayChimeIfNeeded()` 清标记并重播一遍（不新增弹窗项、不重弹）。
  后台那个「响过没声」的整点，人切回来立刻能听到。
- **修复 2 · 首次解锁顺带申请系统通知**：`unlockAudio()` 在用户手势内若 `Notification.permission==='default'`
  即 `requestPermission()`。`notify()` 仍是 OS 级后台唯一可靠出声通道（WebAudio 后台被掐），granted 后整点后台也有响铃 + 通知。
- **修复 3 · `audioUnlocked` 持久化**：原每次加载硬编码 `false`、gate 遮罩反复出现；现存 `rr_audio_unlocked`，重开页面不再重复提示。
- **gate 文案纠偏**：原「零授权，仅本页」误导（现已顺带申请通知）→ 改为「开启提示音，并申请系统通知（后台也能响铃）」。

### Verified

- `node --check` 通过；headless DOM **34/34** + 触发集成 **34/34**（集成由 30 → 34，新增 4 条后台补播断言），0 浏览器报错。
  新增断言：`document.hidden=true` 下 `checkFire(10:00)` → `getFiredWhileHidden()` 真、弹窗仍在；
  `dispatchEvent(visibilitychange)` 切回前台 → 标记清掉、弹窗不丢、项数不变（3）。

## [2.9.1] - 2026-09-15

### Fixed — 全量扫描出的 8 个问题

- **页脚分子的分母与分子不同源（功能性 bug）**：`todayStats()` 只遍历 `SLOTS`（写作 6 + 眼操 3），
  但分母是 `SLOTS.length + LSNS.length` = 20。于是「英语听说」那 11 格**打勾后页脚纹丝不动**，
  分子实际封顶 9 —— 永远显示不出 20 分之几。v2.8.0 引入平行层 `LSNS` 时埋下，两个版本未察。
  改为遍历 `SLOTS.concat(LSNS)`；「错题精炼」22 格仍不在这个分母里，单独由 `errStats()` 统计并单列。
- **21:00 收工那一小时的横幅自相矛盾**：`hourBucket()` 允许桶 12，`checkFire` 在该小时**仍会响**
  「收工那组眼保健操」，但 `.offbar` 写的是「🌙 非提醒时段 21:00–09:00 · 表盘照走，不响铃」。
  现按小时切口径：21:00–21:59 显示「21:00 收工 · 做最后一组眼保健操 · 之后不再响铃」，22:00 起恢复。
  （与 v2.6.0 修掉的「休息日 + 非提醒时段」叠 banner 属同类问题。）
- **弹窗未关时新提醒整体覆盖旧项**：`fireAlert()` 直接 `currentItems=items` + 清空列表，
  10:00 的弹窗若一直没关，10:30 那档错题到点会把 10:00 的三项**静默吞掉**。改为按 `key` 去重后合并。

### Changed — 细节与可访问性

- **空格键不再抢控件的活**：焦点在 `button` / `a` 上时空格交还给控件本身（原先会在「提示音」按钮上
  误触发「暂停」）；焦点在页面空白处时才当快捷键。`keydown` 处理器同时放行 `SELECT` 与 `contenteditable`。
- **`.card>*` 入场动画补到 `nth-child(12)`**：账本 / 按钮 / 页脚原本没有延迟（`animation-delay` 默认 0），
  会抢在标题之前浮现。
- **`#nowLeft` 设 `aria-live="off"`**：每秒刷新的倒计时挂在 `role="status"` 的 live region 里，
  会让读屏逐秒播报「还剩 59:58…」。
- **`renderBand()` 首帧补画**：`lastSector` 初值 -1 与「窗口外」的返回值相同，导致页面在 21:00–09:00
  之间打开时活动环停在 `.42` 而不进入压暗态；初值改 -99。

### Docs

- `README.md` / `README_zh.md`：修正 stale 文案（「共 12 个复选框」→ 整点层 20、错题 22 单独一行；
  「每个整点恰好一次」→ 同一边界的多件事合并成一个弹窗、错题每 30 分钟一档；打开路径漏了 `public/`；
  活动环补「灰空档」第四色；版本号 v2.9.0 → v2.9.1；补「错题提醒可单独开关」）。
- `.pagesignore`：补 `CHANGELOG.md` / `README_zh.md`（原表只列了 CLAUDE.md / README.md / LICENSE）。
- `CLAUDE.md`：验证清单补 4 条回归（页脚分子 / 21:00 横幅口径 / 空格键 / 弹窗合并）。

### Verified

- `node --check` 通过；headless DOM **34/34** + 触发集成 **30/30**，0 浏览器报错。
  新增断言：勾「英语听说」格 → 页脚变 `今日 1/20`；21:05 横幅为收工口径 / 22:05 与 09:05 为非提醒时段口径；
  焦点在按钮上按空格不切暂停、焦点在空白处按空格切暂停；弹窗开着时 10:30 那档并入 10:00 的 3 项变 4 项。

## [2.9.0] - 2026-09-15

### Changed — 英语听说 / 错题精炼起跑线后移 1 小时（09:00 → **10:00**）

- 用户口径：「9 点我刚开始学习」—— 09:00–10:00 整体保持**空档**（刚到 / 安顿 / 准备），
  **英语听说**与**错题精炼**都不再从 9 点起跑；这条同时推翻了 v2.8.2「空档整点由听说段领读」的设定。
- 英语听说 `LSNS`：`hourOff` 0…11（12 段）→ **1…11（11 段）**，即 **10:00 … 20:00**（末段 20:00–21:00）。
  新增常量 `LSNS_OFF = 1` 与派生段数 `LSNS_LEN = WIN_END - 1 - (WIN_START+1) + 1`。
- 错题精炼：起跑小时改由新常量 `ERR_START_HOUR = WIN_START + 1` 派生 → **10:00 起共 22 格**
  （10:00 … 20:30，末格 20:30–21:00）。**`offMin` 语义修正为「距 09:00 锚点的分钟数」**
  （首格 60、末格 690）—— 若沿用「当日分钟数」会把首格算回 09:00。
- 页脚总数 **0/21 → 0/20**（写作 6 + 眼操 3 + 听说 11）；账本第 2 行 12 格 → **11 格**、第 4 行 24 格 → **22 格**；
  副标题改「**09:00 空档 · 10:00 开工** · 听说每小时 · 写作每2h · 眼操 13/17/21 · 错题每30min · 周三六休」；
  页脚版本 v2.8 → **v2.9**。
- 现在条：09:00 空档那格**不再由听说段领读**，直接显示「空档 · 刚到 · 安顿 · 准备」。

### Unchanged

- 表盘活动环仍是 **12 段**、逐段配色不变（hourOff 1/3/5/7/9/11 写作红、4/8 眼操绿、2/6/10 由听说黄补齐、0 空档灰）
- 21:00 仍是收工那组眼操；整点桶制、3D 座钟、提示音、`fired` 去重 + `GRACE`、3 天滚动清理、错题独立开关均未动

### Verified

- `node --check` 通过；headless DOM **31/31** + 触发集成 **24/24**，0 浏览器报错。
  改写的关键断言：09:00 与 09:30 必须**完全静默**（听说 / 错题均未开工）、10:00 合并 3 项
  （写作第 1 篇 + 听说第 1 段 + 错题第 1 格）、20:00 含听说第 11 段、22 档网格全响、09:05 现在条为纯空档。

## [2.8.2] - 2026-09-14

### Fixed — 空档整点的「现在」条看不出有任务

- 09:00 是**空档**（不排写作 / 眼操），但「听说」层在 09:00 有一段 —— 现在条原本只显示
  「空档 · 刚到 · 安顿 · 准备」，只看卡片会以为 09 点没事。现在**空档整点由听说段领读**：
  `英语听说训练 第 1 段 · 空档准备`（尾部保留空档语义）
- 只在 `type==='idle'` 时改写，其它整点仍以整点桶为准；现在条与活动环的**配色不变**（空档仍是灰）
- 顺带修正：`README.md` / `README_zh.md` 版本号停留在 v2.8.0（v2.8.1 漏改）→ 更新到 v2.8.2

### Verified

- headless DOM 31/31 + 触发集成 24/24（新增：09:05 现在条由听说领读、10:00 仍以写作桶为准、11:00 不出现「听说+听说」自乘），0 浏览器报错

## [Unreleased]

### Fixed — 文档与仓库卫生（2026-09-14）

- `README.md` / `README_zh.md`：使用表被插入的「听说每小时」段落**拦腰截断**（段落落在两行表格之间，GitHub 上表格后半段渲染成纯文本）——段落移到表尾；同时删掉表内残留空行（空行同样会终结 GFM 表格）
- `CLAUDE.md`：修三处文本损伤与过期表述——①「工具源码」仍写仓根 `index.html`（v2.7.1 起已移入 `public/`）；② 缓存守卫那条缺了开头的 `public/`（早前用 shell 内联编辑时反引号被当作命令替换吃掉）；③「已完成事项」里「wrangler 本机不装」与「开发规则」第 4 条自相矛盾；④ 颜色必查口径补齐 `--c-err`
- `CLAUDE.md`：验证段新增「测试钩子纪律」——主脚本是 IIFE，`SLOTS/LSNS/ERS` 非全局，直接引用会 `Uncaught ReferenceError` 并静默打断整段断言
- `public/index.html`：活动色注释补 `--c-err`（v2.7.0 起就有青错题色，注释漏了；纯注释，无行为变化）
- `.gitignore`：补 `*.bak` / `.wrangler/` / `extracted*.js` / `live*.html` / `_*.json` 等开发残留防护
- `README.md` / `README_zh.md`：复选框「合计」与实际 UI 不符——README 写 21，界面实为 **45**（整点层 21 + 错题精炼 24），且文档从未提及错题层；已补一行「错题精炼 24」并改总数口径
- 回归套件修 harness 缺陷：断言输出首行被 `<div>` 前缀吃掉 → **首条断言静默丢失**（`ERS 格数` 等）；已改为以换行开头，并把两套断言数从 30/20 提升到 31/21
- 回归套件同步到 v2.8.1 不变量：账本 6/12/3/24、末格 20:30、30 分钟网格（09:20 静默、24 档全响）、页脚版本与图例文案

## [2.8.1] - 2026-09-14

### Changed — 错题精炼改为**每 30 分钟一格**（36 格 → 24 格）

- `ERR_STEP_MIN` 20 → **30**：09:00 起共 **24 格**（09:00 … 20:30，末格 20:30–21:00），`offMin` 0…690
- 账本第 4 行计数分母 `n/36` → `n/24`；副标题「错题每20min」→「错题每30min」；开关键 toast 与代码注释同步
- 其余一切不变：平行层机制、`fired` 去重 + `GRACE`、合并弹窗、「＋ 补记一次」不限次数、独立开关 `rr_err_on`

### Note

- 30 分钟网格**覆盖所有整点**，所以整点弹出的合并项数与 v2.8.0 完全一致（09:00 → 2 项 / 10:00 → 3 项 / 21:00 → 只有眼操）；只有非整点的 09:20 这类时刻不再响。


## [2.8.0] - 2026-09-14

### Changed — 英语听说训练改为**每小时一段**（09:00 – 20:00，共 12 段）

- 原「11:00 / 15:00 / 19:00，每 4 小时一段（3 段）」→ **09:00 起每整点一段、共 12 段**（末段 20:00–21:00）
- 实现沿用 v2.7.0「错题精炼」的**平行层**范式：新数组 `LSNS`（12 项，`hourOff` 0…11），**不进 `SLOTS`** —— 所以整点桶（写作 6 / 眼操 3 / 空档 1）与**表盘活动环 12 段的颜色逐段不变**（11:00 / 15:00 / 19:00 仍是黄）
- 到点与当桶任务**合并进同一个弹窗**（复用 `fired` 去重 + `GRACE`）：10:00 一次看到「科目写作 第 1 篇 · 语文 + 英语听说训练 第 2 段 + 错题精炼」三项
- 账本第 2 行改 12 格（标签 09:00 … 20:00）；页头副标题改「听说每小时」；页脚总数 **0/21**（写作 6 + 眼操 3 + 听说 12）

### Unchanged

- 09:00–10:00 仍是**空档**（不排写作 / 眼操，只走听说第 1 段）；21:00 仍是收工那组眼操，**不排第 13 段听说**（21:20 静默）
- 整点桶制、表盘活动环 / 现在条 / 3D 座钟 / 提示音 / 去重键 / 3 天滚动清理全部未动

### Verified

- `node --check` 通过；headless Chrome DOM + 触发集成 **35/35 断言通过**，0 浏览器报错；线上特征核对见提交说明


## [2.7.1] - 2026-09-14

### Fixed — 私有文件随站点一起发布（CDN 暴露）

- **问题**：CI 跑 `wrangler pages deploy .`，把**仓库根所有文件**上传到 Cloudflare Pages。`.pagesignore` 只对 Pages「Git 集成」生效，**对 wrangler CLI 无效**——线上可直接读取 `/CLAUDE.md`（31KB 私有开发规范）、`/CHANGELOG.md`、`/README.md`、`/README_zh.md`、`/LICENSE`、`/.gitignore`、`/.pagesignore`、`/.github/workflows/deploy.yml`。
- **修复**：
  1. 公开产物收进 `public/`（`public/index.html` + `public/背景图片.jpg`）
  2. CI 与本地兜底部署命令改为 `pages deploy public`
  3. 用 Cloudflare API 删除改造前的旧 deployment（`<hash>.hourly-reminder.pages.dev` 快照 URL 永不过期，不删则泄漏仍在）
  4. `.pagesignore` 加醒目说明，避免再被误当成防线
- **审计提示**：未知路径会 SPA 回退到 `index.html`（200 + index 内容），审计必须**比对响应体**，只看状态码会误判。

## [2.7.0] - 2026-09-14

### Added — 错题精炼：每 20 分钟一档（第 4 层提醒）

- 09:00 起**每 20 分钟一格**，共 **36 格**（09:00 … 20:40，最后一格 20:40–21:00），每格一个复选框，青色（`#4b93a8`）与红/黄/绿三类活动色区分。
- **与整点桶平行、不占桶**：独立数组 `ERS`（`offMin` = 相对 09:00 锚点的分钟数 0…700），**不进 `SLOTS`**——所以 `SLOTS.length` 仍是 12、表盘活动环仍是 12 段、`todayStats().total` 仍是 12，v2.4.0 以来的全部既有校验不变。
- **「不限数量」= 不设上限**：36 格全勾也可以；格子用满还能按「＋ 补记一次」继续累加，补记次数按日期存（localStorage `rr_errextra`，只留最近 3 天）。账本行显示 `今日 n/36`，有补记时追加「· 补记 m 次」。
- **到点提醒并入同一个弹窗**：`checkFire` 里对 `ERS` 复用同一套 `fired` 去重 + `GRACE` 10 分钟补响；与整点任务（如 10:00 写作第 1 篇）同一分钟到点时**不弹两次**，复用既有「N 件事都到点了」列表。
- **独立开关**：控件区新增「🔁 错题提醒」按钮（localStorage `rr_err_on`），36 次/天可单独关掉，不影响其他提醒；关掉后复选框仍可打勾。
- 图例新增「错题精炼」，表盘底注改「红写作 · 黄听说 · 绿眼操 · 青错题」，副标题加「错题每20min」，页脚统计加「错题 n」。

### Changed — 布局收紧

- 错题网格用 `display:grid;grid-template-columns:repeat(12,1fr)` 固定 **12 列 × 3 行**，格子 26px、标签 7.5px——卡片高度只增加约 235px（对比基线 1162px → 1397px）。

### Fixed — 开发期自捉两个 bug

- **错题格子时间标签 `NaN:NaN`**：账本生成处仍用 `slotBoundary(slot.hourOff)`，错题槽没有 `hourOff`，取到 `undefined`。改用统一的 `slotStartTs(slot)`。
- **`offMin` 基准算错**：初版把 `offMin` 写成「距午夜分钟数」（540…1240），导致格子标签整体偏 9 小时（首格显示 18:00）。已改为「距 09:00 锚点分钟数」（0…700），并由 `WIN_START/WIN_END` 派生，改窗口时自动跟随。

## [2.6.0] - 2026-09-13

### Fixed — 休息日边缘时点横幅冲突

- **Bug**：周三/周六的 00:00-08:59 + 21:00-23:59 同时加 `is-rest` 和 `is-off` 类，导致「📅 今日休息日」+「🌙 非提醒时段」两条横幅**同时显示**——语义冲突。
- **第一性修复**：休息日压倒非提醒时段。CSS 加 `body.is-rest .offbar{display:none}`，周三/周六整日只看「今日休息日」一条横幅，不再叠加非提醒时段提示。

### Changed — 小屏副标题不再消失

- `@media (max-height:720px){ .sub{display:none} }` → `font-size:10px;letter-spacing:1.2px;line-height:1.45`
- **理由**：副标题包含工具核心信息（09:00-21:00 / 写作每2h / 眼操 13·17·21 / 周三六休），屏幕矮就消失 = 小屏用户看不到节奏速记。改成字号缩小一行收尾，绝不消失。

### Added — 可访问性（A11y）强化

- `.restbar` / `.offbar` 加 `role="status"` + `aria-live="polite"`——屏幕阅读器能听到「今日休息日 / 非提醒时段」状态切换
- `.legend` 加 `aria-hidden="true"`——图例只是 `nowbar` 信息的视觉冗余，对屏幕阅读器是噪音
- `.sbtn` 加 `role="checkbox"` + `aria-checked`（done=true，其余=false）——`updateLedger` 每 tick 同步状态；进行中用视觉脉冲表达（不污染 aria 语义）

### Changed — 渲染性能微优化

- `updateStat`：加 `lastStatKey` 缓存——tick 每秒跑一次，done/prog 不变就不再 `innerHTML` 重写
- `renderHands`：时/分针加 `lastH12Deg` / `lastMFracDeg` 缓存——60fps 下角度变化 < 0.005°（对应 `setHand` 的 `toFixed(2)` 精度）不重写属性；秒针保持每帧重写（每帧位置都变）

### Added — 页脚版本号

- 页脚新增 `v2.6` 标识（与 `空格暂停 · Esc关闭` 同列），方便用户确认部署版本

## [2.5.0] - 2026-09-13

### Added — 3D 座钟（可 360° 旋转）

- 表盘从平面图改成**有厚度的 3D 黄铜实体**，纯 CSS 3D 实现，**不引入任何外部库**（继续保持零依赖 + 完全离线）：
  - `.dial-wrap` 提供 `perspective:1100px`
  - `.dial3d` 是 `transform-style:preserve-3d` 的旋转容器
  - `.d3-face` = 正面，承载**原封不动的 SVG 表盘**（指针 / 活动环 / 进度弧全部照旧）
  - `.d3-side` = 侧面，48 片黄铜板拼成圆柱壁（每片 `rotate(θ) translateY(-R) rotateX(90deg)`）
  - `.d3-back` = 背面黄铜板，带**数字时间 + 当前活动**读数（转到 180° 也能看时间）
- **拖拽旋转**：横向绕 Y 轴无限转，纵向俯仰夹在 ±72°；**双击复位**；`touch-action:pan-y` 保证触屏竖划仍能滚页面
- 表盘直径随容器宽度自适应（`--r` 由 `layoutDial3d()` 按 `clientWidth × 224/460` 写入，resize 重算）

### Changed — 节奏修正（09:00 空档 + 眼操改点）

- **09:00–10:00 改为空档**：只显示「空档 · 刚到 · 安顿 · 准备」，**不排任务、没有复选框**。原因：9 点刚到，眼睛还没用，不该先做眼保健操。表盘活动环为此新增第 4 色「空档灰」`#8a7d66`，图例同步
- **眼保健操** 09:00 / 13:00 / 17:00 → **13:00 / 17:00 / 21:00**（都在用过眼睛之后；21:00 那组是收工前最后一组）
- **21:00 可触发**：`checkFire` 的闸门从 `inWindow(now)`（`[09:00,21:00)` 半开区间，会排除 21:00）改为 `hourBucket(now)<0`；新增 `hourBucket()` 返回 0–12
- 眼保健操**菱形标记回归**表盘（13/17/21 → 表盘位 1/5/9，画在活动环外沿），当前到点的那枚会放大点亮
- 写作（10/12/14/16/18/20）与听说（11/15/19）**不变**

### Fixed

- `.dial-wrap` 上的 `filter`（暂停/休息日降饱和）**必须撤掉**——`filter`/`opacity` 是 grouping 属性，会强制 `transform-style: flat`，3D 会直接塌成平面。改为 `--clock-dim` 变量由叶子节点（`.d3-face` / `.d3-back` / `.d3-side i`）消费

### Docs

- `CLAUDE.md`：新增「3D 实体」几何章节（含 grouping 属性禁忌）、节奏表改为「整点桶」制、验证清单加 3D 与运行时错误检查项
- README / README_zh 同步节奏表、3D 说明与版本号

## [2.4.0] - 2026-09-13

### Removed — 英语一轮复习书全部内容

- 删除 `ROWS` 的 `eng` 行、12 个 `eng` SLOT、`ENG_COLOR` 常量、CSS `.lrow.eng`
- 复选框总数 30 → 12

### Changed — 12 段制节奏 + 三色活动编码

- **科目写作**：每 4h 一科（3 篇，用户自选 3 科）→ **10:00 起每 2 小时一篇、共 6 篇 = 语/数/英/政/物/化 六科每天各写一篇**（顺序 = `SUBJECTS` 数组顺序）
- **眼保健操**：维持 **09:00 / 13:00 / 17:00 不变**（每 4 小时一组，共 3 组）
- **英语听说训练**：12 段/小时制 → **11:00 / 15:00 / 19:00**（填满写作与眼操之外的空档，每 4 小时一段，共 3 段）
- 结果：09:00–21:00 **每个整点恰好一段、无缝铺满**，每段只做一件事
- **三色活动编码**：红 `#c14438` 科目写作 / 黄 `#d9a520` 英语听说 / 绿 `#5f9e5a` 眼保健操——同一套色贯穿表盘活动环、账本行、弹窗项、现在条；新增 `ACT` 常量与 CSS `--c-write/--c-lsn/--c-eye/--c-rest`
- **删除 `todayWriteEnds` 写一科结束提醒**：逐段提醒已覆盖每个整点，保留会与整点提醒重复弹两次

### Added — 时钟优化（能看出这个时间段要做什么）

- **表盘活动环 `#band`**：12 段等宽圆弧（半径 156），每段 1 小时、按活动色着色，当前段加粗高亮——取代原先「3 个 4h 科目色扇区 + 眼操菱形标记」
- **现在条 `.nowbar`**：表盘下方显示 `当前活动 · 起止时间 · 还剩 MM:SS`，颜色随当前段活动色变化
- **三色图例 `.legend`**：红 科目写作 / 黄 英语听说 / 绿 眼保健操
- 进度弧 `arcHour` 改按**当前段活动色**着色（原按科目色）

### Removed — 今日 3 科点选（v2.3.0 功能下线）

- 六科每天全写、无选择余地，`#picks` 点选区整体移除：`#picksGrid` / `#pickCount` / `#btnRot` / `togglePick` / `renderPicks` / `PICK_ORDS` / `PICK_HOURS` / `todaySubjects` / `rotationSubjects` / `ROT_EPOCH` / `rr_pick` 持久化
- 六科专色一并移除（`SUBJECTS[].color`、CSS `--c-cn/--c-en/--c-pol`）——颜色只按活动类型编码
- `nextBoundary(now, intervalHours)` → `nextSlotBoundary(now, row)`：按该行真实 slot 求最近边界（写作槽在 10/12/…/20，不是 9/11/…，原算法会算错 NEXT 显示）

### Docs

- `CLAUDE.md` 工具章节整体重写为 v2.4 规范（12 段表、三色表、活动环几何、验证清单、删除项 grep 清单）
- README / README_zh 节奏表与版本号同步

## [2.3.0] - 2026-09-12

### Changed — 今日 3 科的决定权交还用户

- 6 科（语文/数学/英语/政治/物理/化学）**全部常驻显示为可点选卡片**，用户自己圈 3 个当今日计划——不再由 6 天日历自动决定
- 轮转降级为「今日建议」默认值：原轮转逻辑改名为 `rotationSubjects(now)`，**只在当天用户未手动选过时生效**（空槽由它补齐），不再替用户做决定
- 新 `todaySubjects(now)` = 用户点选（`picks[dayKey]`）**优先** + 空槽由轮转建议**补齐**，任何时刻恰好返回 3 科——所以 `todayWriteEnds` / `slotDisplay` / `renderSector` / `renderArcs` 调用点零改动
- 文案：页头 sub →「每4h一科·你选3科」；表盘中央 →「6科自选 · 每日3科 · 12H」

### Added — 点选区 + 按日期持久化

- `#picks` 点选区：`#picksGrid` 6 个 `.pchip` chip + `#pickCount` 计数（n/3）+ `#btnRot`「用轮转建议」按钮，插在 restbar 与 ledger 之间
- 点选规则：点未选中的第 4 科 → 拒绝 + toast「今日 3 科已满」；点已选中的 → 移除（空槽自动由轮转补齐）；「用轮转建议」→ 清掉当天选择回到轮转默认
- `rr_pick` localStorage 键：`{ 'YYYY-MM-DD': ['cn','ma','en'] }`，3 天滚动清理同口径。**按日期键存** → 开着的旧标签页跨午夜自动落到新日期的轮转默认值，零额外代码
- 完成上限仍是 3 科：结构里 3 个写作时段 = 3 科各写一次，上限本来就是 3，无需新增机制

### Unchanged

- 30 复选框、1h+4h 混合触发、去重键（`slotId@boundaryTs` / `'wEnd'+j+'@'+eb`）、3 天滚动清理、表盘几何、弹窗、提示音全部不动

> 注：v2.2.0 的「6 天自动轮转替用户决定今日科目」**当天即被取代**（用户明确否定自动决定，要求自己选）；轮转公式本身保留为默认建议生成器，未删除。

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
