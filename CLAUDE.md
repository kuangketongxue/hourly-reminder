# CLAUDE.md · 复习提醒 v4（深夜自习室 · 核心版）

> v4.0.0（2026-10-17）整层重写：从 5697 行 / 456KB 砍到 1000 行 / 48KB，只留用户点名的核心功能。
> v4.1.0 补回三样「被一起砍掉但用户点名要留」的东西：**版本号 / 近 14 天柱状图 / 桌面提醒卡片**。
> v3.37.0 及以前那份 108KB 的开发规范已随代码作废，需要考古请看 git 历史（`016cbf7` 及之前）。

## 0. 一句话

单文件、零依赖、离线可用的**到点提醒 + 工时统计**页面。产物只有 `public/index.html`
（背景图 `public/背景图片.jpg` 是唯一资源）。

## 1. 作息真源（改作息只改这里）

`public/index.html` 里的 `CFG`：

| 字段 | 现值 | 含义 |
|---|---|---|
| `enMin` | `[540,660,720,780,840,960,1020]` | 英语卷*1类型：09 / 11 / 12 / 13 / 14 / 16 / 17 点 |
| `eyeMin` | `[1140]` | 眼保健操一组：19:00 |
| `offDays` | `[3,6]` | 周三 / 周六 = 休息日，**全静默**（任务、眼操、休息都不推） |
| `restFrom` / `restTo` | `540` / `1260` | 休息提醒窗口 09:00–21:00 |
| `restStep` | `20` | 每 20 分钟一档（墙钟对齐，一天 36 档） |
| `catchMin` | `30` | 错过提醒的补响窗口 |
| `adjMin` | `15` | **补记步长**：`−15` / `+15` 按钮一次加减多少分钟（v4.3.0） |
| `doMin` | `10` | **执行窗口**：到点后满 10 分钟才允许打勾（v4.2.0） |

- 任务表 `TASKS` 由 `enMin` / `eyeMin` **派生**，分母 `TOTAL` 由 `TASKS.length` 派生。
  ⇒ 加一档任务只加一个时刻，不要在任何地方再写一遍「8 格」「7 个英语卷」。
- `type` 只影响颜色与文案（`en` 紫 / `eye` 绿），不参与判定。

## 2. 结构

```
public/index.html
├─ CSS          :root 变量 → .scene 背景 → 卡片 → 弹窗/浮条/抽屉
├─ 一、CFG      作息真源
├─ 二、工具     NOW() / dayMin() / startOfWeek() / fmtHM()
├─ 三、持久化   hr4_* 五个键 + 消毒 + 修剪
├─ 四、计时器   会话数组 [起点, 终点|null, 心跳]
├─ 五、提醒引擎 tick() → checkDue()
├─ 六、通知     桌面卡片 / 提示音 / toast
├─ 七、渲染     renderNow / renderTasks / renderTimer / renderDayStrip / renderRest / renderPill
├─ 八、交互     全部事件绑定
├─ 九、表盘     buildDial() 生成弧与刻度
└─ 十、启动     normalize → prune → tick → setInterval
```

## 3. 不变量（改代码前先读，这些是踩过的坑）

1. **时刻判定一律用 `dayMin(ts)`（距午夜分钟），不用时间戳取模**。取模在跨午夜、跨时区会算错。
2. **计时器是会话区间模型，不是「每日累加一个数字」。** 所有统计 = Σ(会话 ∩ 查询区间)。
   跨午夜、跨周、跨月因此自动正确，且不需要「每天结算」任务。
3. **心跳是防虚增的唯一凭据**：运行中每 10 秒把 `s[2]=now` 落盘；重新打开时若
   `now - 心跳 > 2 分钟`，就把终点截在心跳时刻（关页面 / 休眠那段不算工时）。
   **不要**改成「一直算到现在」——那会让你早上发现多了 8 小时。
4. **休息是墙钟网格**（`dayMin % step === 0`），不是「距上次休息 20 分钟」的滚动计时。
   理由：用户要的是「每 20 分钟」这个节奏，滚动版会漂移且页面一刷新就重算。
   防重复靠 `lastRest = 'YYYY-MM-DD|分钟'`，同一分钟只推一次。
5. **任务弹窗开着时，休息要排队不能丢**（`pendingRestAt`），关掉弹窗 10 分钟内补推。
   直接丢弃会让「9:00 那一档休息」永久消失。
6. **休息日整页静默**：`checkDue` 第一行就是 `if(isOffDay(t)) return;`。这是用户 2026-10-17 的硬要求
   （「周三周六不学，全天不要吵」），不要在任何分支里给休息日开口子。
7. **打勾 / 提醒过 都按 `日期|任务id` 存**，所以跨天自动归零，不需要清理任务。
   `prune()` 只保留最近 3 天的 done/fired（防 localStorage 膨胀）。
8. **持久化键全部 `hr4_` 前缀**。v3 的 `rr_*` 结构不同，**绝不复用**——复用会让旧键错位命中。
9. **文案里的时刻一律从 `CFG` 派生**（`mmLabel()`），不要手写「9:00」这类字符串。
   手写的第二份真值是这个仓库历史上错过四次的地方。
10. **`aria-label` 不要重复可见文字**：`label-content-name-mismatch`（WCAG 2.5.3）会判违规，
    而且这类违规在人工看截图时完全看不出来（v4.0.0 首次 axe 就抓到 8 条）。
    任务行用 `aria-pressed` 表达状态，可访问名交给可见文字。
11. **桌面卡片是唯一能穿透到别的窗口的通道**（页面内弹窗只在盯着这一页时有用）。
    ⇒ 未授权时顶部必须有 `#permBar` 提示条；`hr4_permooff` 只记「用户自己关掉了」，不记「已授权」。
    ⚠️ `requireInteraction` **只给任务卡片**（一天 8 张，停住值得）；休息一天 36 张，常驻会堆满桌面。
12. **柱状图的尺度 = `max(目标工时, 最高的一天)`**，不是「最高的一天」。
    否则某天干了 16 小时，其余天全被压扁、12 小时目标线跑到图外，图就看不出「有没有过线」。
    渲染有签名缓存（`_chartSig`），别每秒重画。
13. **层级顺序固定**：遮罩 120 < 休息浮条 130 < 抽屉 140 < 提醒弹窗 160 < 轻提示 170。
    这条是 v4.1.1 用一次真实事故换来的：v4.0.0 的弹窗在 130、抽屉在 150，
    「设置开着时到了 19:00」这一档被抽屉整个盖住 —— DOM 打开、`fired` 记账、人看不见，
    还堵住后面 15 分钟（`alertTask` 非空）。**弹窗必须是除 toast 外最高的一层**；
    `fireTask` 里那句 `if(!$('sheet').hidden) closeSheet(true)` 是同一件事的第二道保险，别删。
17. **补记 / 扣除写完必须 `mergeSess()`**（v4.3.0）：`sumRange` 是**逐段求和**，
   两段一重叠就会被重复计时 ⇒ 补记那 15 分钟凭空翻倍。
   ⚠️ 报给用户的数字用「`todaySec()` 的真实变化量」，不是「我传进去多少」——
   正在计时的那 15 分钟本来就在记录里，补一遍等于零收益，要说清楚而不是假装加上了。
   ⚠️ `adjMin` 在 `CFG` 里，**不在** `st.cfg`（那是用户可改配置的落盘对象）。
   写 `st.cfg.adjMin` 会拿到 `undefined` → `NaN` → 补记**静默失效**（本轮实撞，门禁抓到的）。
18. **计时器有四个数字，别混用**：今日累计（`todaySec`）· 本段（`now - run[0]`）·
   上一段（`lastClosedSec`）· 今日分段条（`st.sess` 逐段画在 24h 轴上）。
   分段条不是装饰：补记到底加在哪、有没有断段，只有它能取证。
14. **外部数据一律逐字段消毒**（会话数组尤其）：起点必须是有意义的数字、终点不得早于起点、
    **只有最后一条**会话允许未结束。少了这一步，一条坏数据就能让今日工时翻倍或恒显示 0h。
15. **周期性判据一律相对起点算**（休息网格 = `(dayMin - restFrom) % step`），不要对午夜取模：
    720 除不尽 25 / 35 / 40 / 50 / 55，午夜对齐会整体偏移十几分钟，档数也会少数一档。
16. **打勾有 10 分钟执行窗口**（v4.2.0 · 用户 2026-10-18「应该给人10分钟去做然后才打勾做完了」）：
   判据 `canFinish(task,t) = t >= 该档时刻 + CFG.doMin 分钟`。弹窗的「做完了」与清单行**两处都拦**
   （只拦一处等于没拦）。
   ⚠️ 弹窗按钮**不要用 `disabled` 属性**：`disabled` 的元素拿不到焦点，`fireTask` 里的 `focus()`
   会静默失败、键盘与读屏用户被留在被盖住的页面上（v3.3.1 踩过同族）。用 `aria-disabled` + 处理器拦截。
   ⚠️ 解锁后**不会自动打勾**，也不记 `fired` 之外的任何状态 —— 窗口纯粹是「读时钟」，不落盘。

## 4. 门禁（按速度跑，结论要按维度说）

```bash
# ① 行为断言（约 1s，jsdom 真跑页面脚本，182 条）
NODE_PATH="C:/Users/kuang/.workbuddy/binaries/node/workspace/node_modules" \
  "C:/Users/kuang/.workbuddy/binaries/node/versions/22.22.2-6/node.exe" tools/check.js

# ② 无障碍（约 80s，两档视口 × 7 个真实状态 = 14 次）
NODE_PATH="C:/Users/kuang/.workbuddy/binaries/node/workspace/node_modules" \
  "C:/Users/kuang/.workbuddy/binaries/node/versions/22.22.2-6/node.exe" tools/axe_audit.js public/index.html --gate
```

- 隐藏期保活（v4.6.0 Worker 补拍）jsdom 测不到，用 CDP 探针实测：
  `NODE_PATH=... node tools/hidden_probe.js public/index.html B` —— 隐藏 90 秒，
  判据：秒针持续更新（未修复版 80 秒完全冻结）+ 钉死休息档后浮条在隐藏态弹出。
  ⚠️ 探针会在真实时钟下加载页面，若恰好落在任务补响窗口，弹窗占用会让休息档让位（正常纪律），换一分钟重跑。
- `tools/check.js` 的期望值**现场从 `CFG` 取**，不写第二份时刻表；时刻表改了断言不用改。
  版本号同理：不写死字面量，改成 `CFG` / 页脚 / 设置里那一行 / `LOG` 首条**四处交叉对账**。
- ⚠️ **axe 必须跑两档视口**（v4.1.1）：同一份 DOM 在 1280 宽下 axe 报「0 违规 / 87 incomplete」
  （卡片背景是 `backdrop-filter` + 渐变，读不出合成色），在 430 宽下同一个元素被判定
  `color-contrast 2.7:1` 的真违规。**只扫桌面 = 把「读不出」当成「没问题」**，这已经不是第一次了。
- 已退役不再适用：`tools/verify_hourly.py` / `tools/verify2_hourly.py` / `tools/docs_gate.py` /
  `tools/smoke.js`（它们断言的是 v3 的 12 整点桶、5 组账本、16 格分母，v4 里这些都不存在了）。
  **不要为了让它们变绿而改代码**；要恢复那套覆盖面，就按 v4 的结构重写断言。
- `axe_audit.js` 的 `STATES` 已按 v4 的 DOM 重写（`#sheet` / `#alert` / `#pill` / 本周明细），
  旧版那 5 个元素不存在了。

## 5. 部署

- CI 只跑 `wrangler pages deploy public`（`.github/workflows/deploy.yml`），**私有文件不能进 `public/`**。
- `public/` 下 8 个约 909 字节的 `CLAUDE.md` / `CHANGELOG.md` / `README*.md` / `LICENSE` /
  `.gitignore` / `.pagesignore` / `.github/workflows/deploy.yml` 是**缓存守卫占位**，删了会漏旧边缘缓存，
  **不要动它们**。
- **`git push` 到 github.com 常年不通**（本机无 VPN，`github.com:443` 直连超时；
  `api.github.com` 反而通）。发布走 `gh api` 逐文件 PUT：
  1. `gh api repos/kuangketongxue/hourly-reminder/contents/<path> --jq .sha` 拿当前 sha（更新必须带）；
  2. `gh api -X PUT .../contents/<path> --input -` 走 **stdin JSON**（大文件命令行 `-f content=` 会撞 ARG_MAX）；
  3. 逐文件 PUT 会触发多次 Actions，**只有最后一条真跑完**，看列表里最新那条的状态；
  4. 事后核对内容而不是状态：`curl 线上 | md5sum` 与本地对齐。

## 6. 验证套路（截图）

**不要用 `chrome --headless --screenshot --window-size=430,932`**：这台机器系统 DPI 是 125%，
Chrome 有最小窗口宽度 504px，结果会得到「布局 504 / 截图 430」的半张图，看起来像页面被切掉，
其实是截图管线在骗人。要 430px 视口就用 iframe 包一层（`<iframe width=430>`）再截，
或者直接接受 504px 的近似。

## 7. 数据

| 键 | 内容 |
|---|---|
| `hr4_done` | `{'2026-10-15|en540': 1}` 打勾 |
| `hr4_fired` | 同上结构，已提醒过的档（防重复响） |
| `hr4_sess` | `[[起点, 终点|null, 心跳], …]` 计时会话 |
| `hr4_cfg` | `{goalH, restOn, step, sec, sound}` |
| `hr4_last_rest` | `'2026-10-15|600'` 最后一次休息 |
| `hr4_permooff` | `1` = 用户把「开启桌面提醒」顶部提示条关掉了，不再弹 |

导出口在设置里（JSON）。没有后端，数据只在本机。
