# CLAUDE.md · 复习提醒 v5（深夜自习室 · 核心版）

> v4.0.0（2026-10-17）整层重写：从 5697 行 / 456KB 砍到 1000 行 / 48KB，只留用户点名的核心功能。
> v5.0.0（2026-10-28）整层重做视觉（黄铜仪表）+ 现场合成的提示音 + 计时器取证（分段明细可删）。
> v5.9.9（2026-11-10）第二档收摊改回 18:00（`quizSpan [300,180]`），题档打勾闸门反转：只能在自己时段
> [起点,终点) 内打勾，时段外（早晚都算）勾不上、清单显示「没做」（新增 miss 态）；18:00–19:00 重新成空档。
> v5.9.7（2026-11-10）两个做题时段各往后延：10:00~15:00 与 15:00~19:00。`quizSpan` 从单一值改成
> 与 `quizMin` 平行的按档数组 `[300,240]`，`taskHoldMin` 读 `task.span`；打勾闸门推到 15:00 / 19:00。
> v5.9.6（2026-11-10）此刻卡按时段判（时段外写「空档」）+ 清单时间列放宽到 84px（时段不截断）。
> v5.9.5（2026-11-10）题档打勾闸门 = 时段结束（quizSpan 120）：10:00 档 12:00 解锁，15:00 档 17:00 解锁；
> 清单行写整个时段「10:00~12:00」。
> v5.9.4（2026-11-10）时段归并：每时段一档一个勾（10:00 / 15:00），不是每整点一档。
> v5.9.3（2026-11-10）作息收窄：做题档 8 → 4（10/11/15/16 点，每档 1 篇）+ 眼操 20:00 → 19:00。
> v5.9.2（2026-11-08）每档做题量 2 → 3 道（`quizName` 一个字改到底，一天合计 24 道）。
> v5.9.1（2026-11-06）每档做题量 1 → 2 道（`quizName` 一个字改到底，一天合计 16 道）。
> v5.9.0（2026-11-05）作息按星期分流（周三/周六不再全天静默）+ **一次到点只发一次提醒**：
> 同一分钟的休息与做题合并成一个弹窗、一张桌面卡；桌面卡全局共用一个 tag。
> v5.7.1（2026-11-03）休息「稍后」窗口内不再被任务补响顶掉；休息卡文案与标签页标题对齐真值。
> v5.7.0（2026-11-03）**休息从「20 秒浮条」改成弹窗** —— 浮条 20 秒自己消失，人不在标签页前
> 就等于没提醒，而 `lastRest` 已经记账、这一档不再来。现在是「到点弹窗 → 选完才进倒计时」。
> v3.37.0 及以前那份 108KB 的开发规范已随代码作废，需要考古请看 git 历史（`016cbf7` 及之前）。

## 0. 一句话

单文件、零依赖、离线可用的**到点提醒 + 工时统计**页面。产物：`public/index.html` +
两张静态资源（`背景图片.jpg` **保持原样，用户明确要求不换**；`logo.png` 生成的品牌标）。
提示音由页面现场合成，不下载音频。

## 1. 作息真源（改作息只改这里）

`public/index.html` 里的 `CFG`：

| 字段 | 现值 | 含义 |
|---|---|---|
| `version` | `5.9.9` | 四处交叉对账（CFG / 页脚 / 设置里那一行 / LOG 首条），别写死字面量。⚠️ 本行是**第五份抄本**，发版时必须跟着改；`tools/docs_gate.py` 现在会把它和两份 README 一起对账（v5.6.0 重写：v4.0.0 起它解析的是 v3 符号，一直是「死但会叫」的状态） |
| `winEnd` | `21` | 收工时刻的**默认值**。用户可在设置里调（18–23），实际值在 `st.cfg.winEndH`，
  读点一律走 `winEndH()` —— 直接读 `CFG.winEnd` 会在用户改过之后撒谎。活跃窗口左端点仍由 `restFrom` 表达，**不要写 `winStart`** |
| `quizMin` | `[600,900]` | 每周必刷档：非周三周六 10:00 与 15:00 各一档（一档管一个时段：10:00–15:00 / 15:00–18:00），一档一篇一个勾 |
| `quizName` | `'每周必刷*1篇'` | 所有题档共用这一个名字（不是与时刻平行的数组） |
| `quizSpan` | `[300,180]` | 题档时段长度（分钟），**与 `quizMin` 逐项平行**：10:00 档管到 15:00、15:00 档管到 18:00（v5.9.9 从 `[300,240]` 改来）。两档长度不同，所以不是单一标量。构造 `TASKS` 时挂成 `task.span`，**所有读点一律走 `task.span`，不要再读 `CFG.quizSpan` 当标量**。到点只响「开始做」；**打勾闸门 = 时段内**（v5.9.9 反转：`canFinish` 题档判 `起点 <= t < 起点+span`，时段外勾不上、清单写「没做」走 miss 态；其余档仍取 `doMin`）。清单行时间写整个时段「10:00~15:00」「15:00~18:00」。⚠️ 第二档 18:00 收摊，与 `eyeMin` 的 19:00 之间留一小时空档（不再首尾相接） |
| `eyeMin` | `[1140]` | 眼保健操一组：19:00（v5.9.3 从 20:00 挪来） |
| `offDays` | `[3,6]` | 周三 / 周六 = **专题日**：按专题日程提醒，不再全天静默（用户 2026-11-05 定，覆盖 10-17 旧要求）。常规打卡任务不排，但清单照常显示、打勾照常能记 |
| `planHours` / `planText` | `[13…21]` / 按星期文案 | 专题日 13–21 点每个整点的提醒内容。**纯提醒层**：不进 `TASKS` / 分母 / 表盘弧 / 清单 |
| `restFrom` / `restTo` | `540` / `1260` | 工作日休息窗口 09:00–21:00（36 档） |
| `topicRestFrom` / `topicRestTo` | `720` / `1260` | 专题日休息窗口 12:00–21:00（27 档）。所有网格读点一律走 `restWindow(t)` |
| `restStep` | `20` | 每 20 分钟一档（墙钟对齐，一天 36 档）。**这只是默认值**，用户可在设置里调（5–60），实际值在 `st.cfg.step` —— 与 `winEndH` 同一类坑，见下面那条。v5.7.0 起休息到点是**弹窗**（`#restAsk`），选了「开始」才进 `st.cfg.sec` 秒浮条 |
| `catchMin` | `30` | 错过提醒的补响窗口 |
| `snoozeMin` | `5` | 「稍后」按钮延后多久 |
| `adjMin` | `15` | 补记步长：`−15` / `+15` 一次加减多少分钟（长按可连续） |
| `doMin` | `10` | 执行窗口：到点后满 10 分钟才允许打勾 |
| `nagMs` / `nagMax` | `90000` / `3` | 到点无人处理时每 90 秒补一次提醒，最多 3 次 |

- 🔴 **凡是「设置里可调」的档位，`CFG.*` 里那个数就只是默认值**：判定与文案的读点一律走
  `st.cfg.*`（`step` / `sec` / `goalH` / `winEndH`）。v5.4.1 撞到的正是这条 —— 九处功能读点都走
  `st.cfg.step`，唯独设置页那句作息说明抄了 `CFG.restStep`，用户改完间隔后同一个界面上并排出现
  两个数字，而那句还被同步进 `<meta name="description">`，撒谎一路到分享卡片。
  配套的还有：改完设置必须重算派生文案（`syncSettings()` 收尾调 `syncDerived()`），
  只在启动时跑一次的「派生」等于第二份死值。
- 任务表 `TASKS` 由 `quizMin` / `eyeMin` **派生**，分母 `TOTAL` 由 `TASKS.length` 派生（3 格）。
  题档一档一个勾（名字统一取 `quizName`）；眼操一组一个勾。
  ⇒ 加一档任务只加一个时刻，不要在任何地方再写一遍「3 格」「3 个复选框」。
- `type` 只影响颜色与文案（`quiz` 暗紫 / `eye` 苔绿），不参与判定。

## 2. 结构

```
public/index.html
├─ CSS          :root 材质三色 → .scene 背景/颗粒 → 卡片 → 弹窗/浮条/抽屉
├─ 一、CFG      作息真源
├─ 二、工具     NOW() / dayMin() / startOfWeek() / fmtHM() / fmtSpan()
├─ 三、持久化   hr4_* + hr5_goal + 消毒 + 修剪
├─ 四、计时器   会话数组 [起点, 终点|null, 心跳]
├─ 五、提醒引擎 tick() → checkDue() → nagCheck()
├─ 六、通知/声音 桌面卡片 / 权限 / testNotif / 合成钟 chime()
├─ 七、分段明细 openSegSheet() / deleteSeg()
├─ 八、渲染     renderNow / renderTasks / renderTimer / renderDayStrip / renderChart / renderPill
├─ 九、交互     全部事件绑定（含长按补记）
├─ 十、表盘     buildDial() 生成弧与刻度 + paintDial() 按时态分级明度
└─ 十一、启动   normalize → prune → tick → setInterval → Worker 补拍
```

## 3. 不变量（改代码前先读，这些是踩过的坑）

1. **时刻判定一律用 `dayMin(ts)`（距午夜分钟），不用时间戳取模**。取模在跨午夜、跨时区会算错。
2. **计时器是会话区间模型，不是「每日累加一个数字」。** 所有统计 = Σ(会话 ∩ 查询区间)。
   跨午夜、跨周、跨月因此自动正确，且不需要「每天结算」任务。
3. **心跳是防虚增的唯一凭据**：运行中每 10 秒把 `s[2]=now` 落盘；重新打开时若
   `now - 心跳 > 2 分钟`，看空档归属（同一天照算，跨天截在心跳）。
   **不要**改成「一直算到现在」——那会让你早上发现多了 8 小时。
4. **休息是墙钟网格**（相对 `restWindow(t).from` 的 `(dayMin-from) % step === 0`），不是滚动计时；
   工作日 09:00 起、专题日 12:00 起。防重复靠 `lastRest = 'YYYY-MM-DD|分钟'`，同一分钟只推一次。
5. **一次到点 = 一次提醒**（用户 2026-11-05 定，取代 10-29 的「先休息、休息完再弹任务」）：
   所有整点都落在 20 分钟休息网格上，旧实现会在每个整点连弹两个模态窗口、按三种 tag 发多张卡，
   顺序由让位逻辑决定 —— 用户看到的就是「卡片顺序乱 + 反复弹」。
   现在 `checkDue()` 先看本分钟的休息档，用 `dueExtras(t)` 把同刻的题档 / 专题整点内容
   并进**同一个** `#restAsk` 弹窗副行与**同一张**桌面卡片，`markMerged()` 把它们记进 `fired`
   ⇒ 关掉休息弹窗后**不再接力弹任务窗**；任务仍能在清单里打勾（10 分钟执行窗口照旧）。
   `restHolds()` 仍是「这一刻被休息占用」的唯一判据（任务段与休息段共用），
   `st.restAsk` / 稍后窗口 / 浮条都算占用。
   **非同一刻**时任务弹窗开着、后来的休息仍排队不丢（`pendingRestAt`，关掉弹窗 10 分钟内补推），
   补推时也走同一套合并。⚠️ 测「弹窗开着时休息排队」要把 `st.cfg.step` 临时调小
   （默认 20 分钟会撞上「弹窗 15 分钟自动收起」）。

5b. **休息提醒的三条硬约束**（v5.7.0，全部有断言钉着）：
   ① **到点必须弹窗**，不是「响过就算」。没人处理它就一直留着，10 分钟后自动收起
   （`restAskExpired`），收起 ≠ 记为休息过，只是这一档不再纠缠 —— 不能让一个没人理的弹窗
   把后面所有提醒堵死（任务弹窗同理，15 分钟）。
   ② **处理方式只有三条出口**：开始 N 秒（`startRestPill` 才开浮条）/ 稍后 `snoozeMin` 分钟
   （到点重弹，凭 `restSnoozeAt`）/ 这一档跳过。点遮罩与回车都等于「开始」——
   默认动作是让人停下来，不是「关掉算了」。
   ③ **浮条从此只是倒计时器**，不再是提醒本身。所以「浮条不可见」不再等于「没提醒」，
   断言必须看 `#restAsk`；`restHolds()` 里 `pillEnd` 与 `restAsk` 是并列的两条。
   ④ **「稍后」窗口内整段都算被休息占用**（v5.7.1）：`restHolds()` 在 `t < restSnoozeAt` 时
   返回 **true**。v5.7.0 返回 false（「这一刻不占用」），结果是 10:00 摁「稍后 5 分钟」、
   下一秒同刻那档任务的弹窗就顶上来 —— 用户刚要求安静 5 分钟，立刻被另一件事打断，
   而 10:05 的休息还得排在它后面（那颗弹窗最长占 15 分钟）。**「稍后」= 这几分钟都别来，
   不是换一件事来**；任务有 30 分钟补响窗口兜底，押后几分钟不丢档。
   ⑤ **休息的文字必须与真值同源**（v5.7.1，两条都实撞过）：
   ① `#restNext` 必须认 `restSnoozeAt` —— 摁过「稍后」还写「下次 10:20」而 10:05 就弹，
     属于「界面在撒谎」；② 休息窗口结束**不许写「已收工」**：收工时刻是 `st.cfg.winEndH`
     （可调到 23 点），而休息窗口固定到 `CFG.restTo`，20:41–20:59 之间「此刻」卡写正在做、
     这一行写已收工，同一屏两个结论。只说「今天排完了」。
   ⑥ **标签页标题是提醒通道之一，两种提醒都得用它**：任务弹窗时写「到点了 · X」，
   休息弹窗时写「该休息了 · 第 N/M 档」。v5.7.0 只做了任务那半边，
   切到别的标签页时同一个位置对两种提醒给出两个答案。
6. **专题日按日程提醒，不藏数据**（用户 2026-11-05 覆盖 10-17 的「全天静默」旧要求）：
   `isOffDay(t)` 仍指周三 / 周六（页面、门禁、跨仓库读取都用它），但语义变成「不排常规打卡任务」。
   `checkDue()` **不再**在专题日直接 return：12:00–21:00 走 `restWindow()` 的休息网格，
   13–21 点每个整点走 `planTextFor()` 的专题提醒（21:00 在休息窗口外，只发卡 + 轻提示）。
   专题内容不进 `TASKS` / 分母 / 表盘弧；常规题档当天不触发。
   清单照常显示、打勾照常能记（10-28 周六实际学了 17h14m 就是反例），仍受打勾闸门约束（常规档到点满 `doMin`；题档只能在自己时段内，见不变量 16），专题日不开后门；
   「主动收起清单」只剩横幅上那个开关（`st.restListShut`，不落盘）。
7. **打勾 / 提醒过 都按 `日期|任务id` 存**，跨天自动归零。`prune()` 只保留最近 3 天的 done/fired。
8. **持久化键全部 `hr4_` 前缀**（v5 新增的达标纪念是 `hr5_goal`）。v3 的 `rr_*` 绝不复用。
9. **文案里的时刻一律从 `CFG` 派生**（`mmLabel()` / `syncDerived()`），不要手写「9:00」这类字符串。
   手写的第二份真值是这个仓库历史上错过四次的地方。
10. **`aria-label` 不要重复可见文字**：`label-content-name-mismatch`（WCAG 2.5.3）会判违规，
    而且这类违规在人工看截图时完全看不出来。任务行用 `aria-pressed` 表达状态。
    ⚠️ 反过来也一样：把可见文字**包进全角括号**再拼上别的词（`做完了（还差 6:00）` 配可见的
    `还差 6:00`）照样判 serious 违规 —— 肉眼看着「就是子串」，axe 的 CJK 分支不认括号。
    分隔一律用空格（`做完了 还差 6:00` 实测通过）。v5.4.1 撞到，且它只在「执行窗口未解锁」
    那一格里出现，以前只有真实时钟正好落在档后 10 分钟内才会被扫到。
11. **桌面卡片是唯一能穿透到别的窗口的通道**。未授权时顶部必须有 `#permBar`；
    `hr4_permooff` 只记「用户自己关掉了」，不记「已授权」。
    ⚠️ **被拒绝（denied）时提示条也要显示**，按钮换成「怎么恢复」并把恢复路径写进设置——
    denied 是唯一用户自己改不回来的状态，藏起来 = 永久失去桌面提醒且毫不知情。
    ⚠️ `requireInteraction`（v5.7.0 起任务与休息都给）。v5.9.0 起**所有提醒共用一个 tag `CARD_TAG`**
    （任务 / 休息 / 专题 / 到点合并卡）：`notify()` 先亲手 `close()` 上一条同 tag 的卡，
    不指望浏览器按 tag 去重（MDN 明确各家实现有差异），桌面上永远最多一张，且都常驻到下一次替换。
    **催办 `alertPing()` 不再新建卡片** —— 催了几次 / 拖了多久只写在弹窗里的 `#alertNag`，
    避免「一件事反复弹好几张卡」。依据：MDN `Notification.tag` / `requireInteraction`、web.dev 通知入门。
12. **柱状图的尺度 = `max(目标工时, 最高的一天)`**，不是「最高的一天」。
    渲染有签名缓存（`_chartSig` / 分段条的 `_stripSig`），别每秒重画 ——
    但**签名必须含输出的全部依赖**：柱状图少了 `st.sess.length` 就不重画，
    分段条 v5.4.0 少了 `winEndH()` 就画不出新的收工线（实撞过一次）。目标标签放在目标线**下方 + 左侧轴沟**——
    挂在线上方时，目标线到 100% 标签会跑出绘图区压住卡片标题（v5.0.0 修）。
    零数据的日子留 2px 基线，否则整张图看起来「坏了」。
13. **层级顺序固定**：遮罩 120 < 抽屉/分段明细 140 < 休息浮条 150 < 提醒弹窗 160 < 轻提示 170。
    ⚠️ v5.7.0 把浮条从 130 抬到 150（旧顺序是「浮条 < 抽屉」）：130 时设置抽屉一开，浮条整个被
    盖在里面，20 秒后自己消失、`lastRest` 却已记账 ⇒ 那一档等于没提醒（真 Chrome 实测：浮条中心
    命中的是抽屉里的 `.sgrp`）。**「别盖住用户主动打开的抽屉」是次要约束，被盖住的提醒才是真的没了。**
    休息弹窗 `#restAsk` 与任务弹窗 `#alert` 同层（160）、共用 `#mask`。
    **弹窗必须是除 toast 外最高的一层**；`fireTask` 里那句 `if(!$('sheet').hidden) closeSheet(true)`
    是第二道保险，`segSheet` 同理，别删。
14. **外部数据一律逐字段消毒**（会话数组尤其）：起点必须是有意义的数字、终点不得早于起点、
    **只有最后一条**会话允许未结束。少了这一步，一条坏数据就能让今日工时翻倍或恒显示 0h。
15. **周期性判据一律相对起点算**（休息网格 = `(dayMin - restFrom) % step`），不要对午夜取模：
    720 除不尽 25 / 35 / 40 / 50 / 55，午夜对齐会整体偏移十几分钟，档数也会少数一档。
16. **打勾闸门**：常规档 `canFinish(task,t) = t >= 该档时刻 + CFG.doMin 分钟`（10 分钟执行窗口）；
    题档例外（v5.9.9 反转）`canFinish = 时段起点 <= t < 时段起点 + task.span`，时段外勾不上、清单写「没做」（miss 态）。
    弹窗的「做完了」与清单行**两处都拦**。⚠️ 弹窗按钮**不要用 `disabled` 属性**：
    `disabled` 拿不到焦点，`fireTask` 里的 `focus()` 会静默失败。用 `aria-disabled` + 处理器拦截。
17. **补记 / 扣除写完必须 `mergeSess()`**：`sumRange` 是逐段求和，重叠就会重复计时。
    ⚠️ 报给用户的数字用「`todaySec()` 的真实变化量」，不是「我传进去多少」。
    ⚠️ `adjMin` 在 `CFG` 里，**不在** `st.cfg`。写 `st.cfg.adjMin` 会拿到 `undefined` → 补记静默失效。
    ⚠️ 这两个按钮的 click 处理**只**挂在 `bindAdjHold` 里：曾经另挂了一个 click 监听，
    于是长按绑定的 click 与它叠加 ⇒ 点一次扣两次（门禁抓到：−15 变 −30）。
    ⚠️ **`todaySec()` 返回秒**：拼进「N 分钟」必须 `/60`（v5.6.0 实撞：点 +15 弹「已补记 900 分钟」，
    −15 弹「已扣除 300 分钟」）。
    ⚠️ **± 只作用在今天这一段**：扣除不许顺着会话往回吃 —— 今天没记录时旧写法削的是昨天，
    回执还照样说「今天没有可扣的记录」；凌晨 00:10 按 +15 只能补进今天装得下的 10 分钟。
    **「清空今天」遇到跨午夜的段要截到午夜**，不能整条删（否则昨天 22:00–24:00 跟着消失，
    而确认框承诺的是「本周 / 本月其它日子的数据不受影响」）。
18. **计时器有四个数字，别混用**：今日累计（`todaySec`）· 本段（`now - run[0]`）·
    上一段（`lastClosedSec`）· 今日分段条（`st.sess` 逐段画在 24h 轴上）。
    分段条不是装饰：补记到底加在哪、有没有断段，只有它能取证。
    v5.0.0 起整条是**按钮**，点开逐段明细并可删掉误记的一段 —— 手机上没有 hover，
    title 提示等于不存在，这张表是唯一能逐段核对的入口。
19. **时钟被往回调（换时区 / 手动改系统时间 / 夏令时）不许造出负长度会话**：
    `normalizeSess` 里 `gap < 0` 时只把心跳对齐到现在，既不延长也不截断；
    跨天收口也要 `s[1] = Math.max(s[0], beat)`。曾经的写法会用「未来的心跳」收口 ⇒ 今日工时归零。
20. **提示音是现场合成的钟，不是三声正弦蜂鸣**。声学模型：非谐分音（1 : 2 : 2.76 : 4.16 : 5.43）
    + 各自的指数衰减（高次分音衰减更快）+ 每个分音拆成相差 0.25% 的一对产生拍频 + Schroeder 小厅。
    等比叠加听起来就是电子门铃，而截图永远看不出这一点。
    ⚠️ AudioContext 没有用户手势时是 suspended 的：第一次自动响会静默失败，pointerdown 时 resume + 预热。
    离线渲染与测量见 `tools/bell.js`（与页面同一套数学）。
21. **达标瞬间一天只庆祝一次**：读数变色每帧都可以，toast / 音效只在 `hr5_goal` 未记今天时来一次。
    刷新页面不该再庆祝一遍。
22. **图像资产两个坑（都实撞过，`tools/prep_logo.js` 已兜住）**：
    ① 生图给的 `transparent` 常常是**把棋盘格画进图里**（像素 alpha 全 255）——
       直接当透明图用，页头会变成一个白色方块。必须按「暖度 r−b」抠底 + 反预乘去白边
       （`--key` 模式；黄铜 r−b 40~120，浅灰底 r−b ≤ 6）；
    ② `canvas.toDataURL('image/webp', q<1)` 输出的是**不带 alpha** 的有损 webp
       （VP8X 的 alpha 位是 0，透明区变白底）。**带透明的成品一律 PNG**，别被 webp 的小体积诱惑。
    另外背景图 `背景图片.jpg` 是**用户定稿的资产**，不要自作主张换成生成图。

23. **休息的补响随 `tick` 每秒跑，不靠 `visibilitychange`**（v5.7.0）：
    `restCatchUp()` 原来只在 `visibilitychange` 里调一次，可后台标签页被 Chrome 冻结后
    Worker 也会停摆，回来时那个事件不一定触发（PWA 切回 / 系统唤醒 / 跨窗口切焦点都可能不触发）
    ⇒ 漏掉的那一档永久丢。现在 `tick()` 里每秒调一次，`restCatchUp` 自带两条闸门
    （档位分钟交给 `checkDue`、同一档不重复）。⚠️ 「不重复」的判据必须是
    **「今天最后一次休息 ≥ 这一档」而不是「相等」**：用户按「稍后」时 `fireRest` 记的是
    当下那一分钟（不在网格上），比相等的话补响逻辑会把上一档重新翻出来（v5.7.0 实撞）。

## 4. 门禁（按速度跑，结论要按维度说）

```bash
# ① 行为断言（约 2s，jsdom 真跑页面脚本，452 条）
NODE_PATH="C:/Users/kuang/.workbuddy/binaries/node/workspace/node_modules" \
  "C:/Users/kuang/.workbuddy/binaries/node/versions/22.22.2-6/node.exe" tools/check.js

# ② 无障碍（约 110s，两档视口 × 9 个真实状态 = 18 次）
NODE_PATH="C:/Users/kuang/.workbuddy/binaries/node/workspace/node_modules" \
  "C:/Users/kuang/.workbuddy/binaries/node/versions/22.22.2-6/node.exe" tools/axe_audit.js public/index.html --gate

# ③ 文档一致性（秒级；v5.6.0 重写，解析 v5 的 CFG 真源）
#   退出码 0=通过 1=有漂移 2=用法错 3=门禁自己没跑起来（解析失败不许报「0 问题」）
PYTHONIOENCODING=utf-8 PYTHONUTF8=1 \
  "C:/Users/kuang/.workbuddy/binaries/python/versions/3.13.12/python.exe" tools/docs_gate.py
```

- 隐藏期保活（Worker 补拍）jsdom 测不到，用 CDP 探针实测：
  `node tools/hidden_probe.js public/index.html B` —— 隐藏 90 秒，
  判据：秒针持续更新 + 钉死休息档后 `#restAsk` 在隐藏态弹出（v5.7.0 起是弹窗，不是浮条）。
  ⚠️ 探针会在真实时钟下加载页面，若恰好落在任务补响窗口，弹窗占用会让休息档让位（正常纪律），换一分钟重跑。
- **`tools/check.js` 的期望值全部现场从 `CFG` / `TASKS` 派生，不写第二份时刻表。**
  v4.9.0 改作息后套件集体假红 —— 红的原因不是页面坏了，是断言自己成了第二份作息表。
  想断言具体时刻，去看 `CFG` 那一处真源。
- ⚠️ **axe 必须跑两档视口**：同一份 DOM 在 1280 宽下 axe 报「0 违规 / 若干 incomplete」
  （卡片背景是 `backdrop-filter` + 渐变，读不出合成色），在 430 宽下同一个元素可能被判定真违规。
  **只扫桌面 = 把「读不出」当成「没问题」**。
- 🔴 **门禁的每个状态必须从干净基线开始**（v5.4.1 实测教训）：`axe_audit.js` 的 `RESET` 原本只
  `remove('show')` —— 那是 v3 的显隐方式，v4 起浮层改用 `hidden` 属性，于是它**什么都没关掉**，
  加载那一拍按真实时钟弹出的提醒会一路漏进后面每个状态：20:0x 跑套件时报出 2 条 serious
  `label-content-name-mismatch`（污染了「主页面」与「设置抽屉」），换个分钟跑就是 0 条。
  ⇒ **「结论随跑批时刻变化」不是应用的毛病，是状态没隔离**。改门禁脚本时先确认它清得干净，
  再确认它真的量到了东西（`audit_v4.js` 的对比表里那条 `.lbl` 就是这么一个永不生效的检查，
  产物里 0 个匹配，它只打一行 `SKIP not-found` 就继续报「0 问题」）。
- 已退役不再适用：`tools/verify_hourly.py` / `tools/verify2_hourly.py`（断言的是 v3 的 12 整点桶、5 组账本、16 格分母）。
  **不要为了让它们变绿而改代码。**
  ⚠️ `tools/smoke.js` 与 `tools/docs_gate.py` 曾在这张名单里，v5.6.0 已修复并回到门禁序列：
  smoke 的 LOG 单引号守卫此前找的是 v3 的 `var CHANGELOG=[`（v4 起改名 `LOG`），每次都打印
  「未找到，跳过」然后报通过；它的三行启动读数打的是 v3 的 `#clock/#clockDay/#stat`，
  页面里没有这些 id，于是永远印「(元素不存在)」也照样通过。docs_gate 见 §1 的版本行。

## 5. 开发工具（v5.0.0 新增，都在 `tools/`）

| 脚本 | 干什么 | 为什么 |
|---|---|---|
| `shot.js <url> <out.png> [w h dpr scene]` | CDP 截图，scene = live/empty/sheet/seg/alert/pill/week | `chrome --headless --screenshot` 在这台机器上会得到「布局 504 / 截图 430」的半张图（DPI 125%） |
| `measure.js <url> <w h> [expr]` | 量关键元素盒子 + 近似对比度 | 截图看不出「差 8px」和「4.6:1 vs 4.4:1」 |
| `bell.js --check / --wav out.wav task\|rest` | 提示音离线渲染、测量峰值/余音、可导出 WAV | 页面里是运行时合成，这里用同一套数学离线验 |
| `prep_bg.js <src.png> <out.jpg> [w h q 裁底]` | 生成图裁水印 + 降采样 + 压 JPEG | 本机没有 ImageMagick / Pillow，浏览器 canvas 是现成编码器 |
| `prep_logo.js <src.png> <out.png> [尺寸 裁切 fmt q key]` | logo 裁方 + 抠假棋盘格底 + 出真透明 PNG | 同上；`key` = 按暖度抠底（见不变量 22） |
| `pxprobe.js <图>` | 抽样几个像素的 RGBA | 判断「透明」是真是画上去的（截图看不出来） |

⚠️ 截图脚本的种子必须在**页面内部**重建 `st.sess`：走 localStorage 播种再 reload 的话，
加载那一拍 `normalizeSess` 会按真实时钟处理「未来」的会话并把它收口，截图里就会出现
「已暂停 1297 分钟」这类假象。

## 6. 部署

- CI 只跑 `wrangler pages deploy public`，**私有文件不能进 `public/`**。
- `public/` 下 8 个约 909 字节的 `CLAUDE.md` / `CHANGELOG.md` / `README*.md` / `LICENSE` /
  `.gitignore` / `.pagesignore` / `.github/workflows/deploy.yml` 是**缓存守卫占位**，删了会漏旧边缘缓存，
  **不要动它们**。
- **`git push` 到 github.com 常年不通**（本机无 VPN；`api.github.com` 反而通）。发布走 `gh api` 逐文件 PUT：
  1. `gh api repos/kuangketongxue/hourly-reminder/contents/<path> --jq .sha` 拿当前 sha（更新必须带）；
  2. `gh api -X PUT .../contents/<path> --input -` 走 **stdin JSON**（大文件命令行 `-f content=` 会撞 ARG_MAX）；
  3. 逐文件 PUT 会触发多次 Actions，**只有最后一条真跑完**，看列表里最新那条的状态；
  4. 事后核对内容而不是状态：`curl 线上 | md5sum` 与本地对齐。
- 本轮要部署的产物：`public/index.html`（约 122KB）+ `public/logo.png`（20KB，新增）。
  **`public/背景图片.jpg` 与线上逐字节一致，不需要上传**（已从线上取回并核对）。

### 6b. 本地 `~/_hr_tmp` 是**镜像**，不是工作分支（2026-10-29 定版）

发布走 Contents API ⇒ 远端每 PUT 一次就多一批 commit。**本地 `main` 只要落过 commit，
就必然与远端分叉**（2026-10-29 实测：本地 15 ↔ 远端 116，`git pull --ff-only` 直接
`Not possible to fast-forward`，只能改用 `git archive origin/main` 另取干净树干活）。定版：

- **本地 `main` 只跟随远端，永不落 commit。** 机械闸门 = `tools/git-hooks/pre-commit`
  （在 main 上 commit 直接拒绝；出口 `HOURY_ALLOW_LOCAL_COMMIT=1`，或 `git switch -c wip/xxx` 走分支）。
  每个克隆要开一次：`git config core.hooksPath tools/git-hooks` —— ⚠️ 这条**不在版本控制里**，
  `_hr_tmp` 整目录丢失重建后必须重做。
- **动手前先拉平并取证**：
  ```bash
  cd /c/Users/kuang/_hr_tmp
  git fetch origin main && git checkout -- . && git merge --ff-only origin/main
  git rev-list --count origin/main..main    # 必须是 0，不是 0 就说明有本地 commit 要处理
  ```
  用 `merge --ff-only` 而不是 `reset --hard`：万一真绕过硬落过 commit，它**报错**而不是悄悄抹掉。
  🔴 **`git checkout -- .` 会连未发布的文档/工具改动一起抹掉**：发布是**按文件选择性 PUT**
  （`publish.py <path>`），所以常见「线上只有 `public/index.html` 是新的，而 CHANGELOG / CLAUDE /
  README / tools 的配套改动只存在于工作区」。⇒ **跑拉平之前先确认工作区没有独份改动**
  （`git status --short` + 逐文件与远端比 md5），有就先备份到仓库外或把文档一起发。
  别把「拉平失败」当成「协议坏了」，也别在没取证前执行它。
  ⚠️ **`git fetch` 走 `github.com`，比 `api.github.com` 容易断得多**（2026-10-29 实测同一分钟内
  `gh api` 全通、`git fetch` 443 超时 21s）。而 `ahead/behind` 是按本地
  `refs/remotes/origin/main` 算的 —— **fetch 没成功时它俩恒为 0，那是 stale，不是对齐的证据**。
  要取证先核远端 HEAD：`gh api repos/kuangketongxue/hourly-reminder/commits/main --jq .sha`
  对 `git rev-parse origin/main`；不一致就重试 fetch。别把「拉平失败」当成「协议坏了」。
- **重建克隆别 `--depth 1`**：shallow 克隆的历史搬不进新仓库
  （`git fetch <它> refs/remotes/origin/main:refs/heads/main` 报
  `shallow roots are not allowed to be updated`），要 `git archive` 之外还得先 `git fetch --unshallow`。
  `cd /c/Users/kuang && git clone https://kuangketongxue:<PAT>@github.com/kuangketongxue/hourly-reminder.git _hr_tmp`
  ⚠️ 本机跑 git / gh **不要剥代理**（`env -u http_proxy` 在这台机器上全断，见 skill §0 的更正）。
- v3.28.0~v4.9.0 那 15 个**只存在于本地**的 commit 已归档，不是被丢掉了：
  分支 `local-history-v4.9.0` + tag `archive-local-v4.9.0-9dc100f`（在 `_hr_tmp/.git` 里），
  仓库外另有自包含备份 `C:/Users/kuang/_hr_wip_backup_20261029/hr-local-history-v4.9.0-full.bundle`
  （`git bundle verify` 通过）与 15 个 `patches/*.patch`。

## 7. 数据

| 键 | 内容 |
|---|---|
| `hr4_done` | `{'2026-10-15|quiz600': 1}` 打勾 |
| `hr4_fired` | 同上结构，已提醒过的档（题档 `quiz600` / 专题整点 `plan780`） |
| `hr4_sess` | `[[起点, 终点|null, 心跳], …]` 计时会话 |
| `hr4_cfg` | `{goalH, winEndH, restOn, step, sec, sound}`（v5.4.0 起多一个 `winEndH`） |
| `hr4_last_rest` | `'2026-10-15|600'` 最后一次休息 |
| `hr4_permooff` | `1` = 用户把「开启桌面提醒」顶部提示条关掉了，不再弹 |
| `hr5_goal` | `'2026-10-15'` 达标纪念，一天只庆祝一次 |

没有导出功能（v5.2.0 删，用户明确无需求）。没有后端，数据只在本机浏览器。
⚠️ 每日复盘要读「当日工时 + 近 14 天趋势」，走的是**复盘侧** `feishu-daily-review/scripts/hr_today.js`：
复制本机浏览器 Local Storage 到临时目录 → headless Chrome 用副本打开线上页 → 读页面自带的
`window.__hr4`（`sumRange` / `doneCount` / `TOTAL`），数字一律由页面自己算。
⇒ **`__hr4` 是跨仓库的读取契约**：删/改这些导出函数名之前先看那份脚本，否则复盘静默读不到。
