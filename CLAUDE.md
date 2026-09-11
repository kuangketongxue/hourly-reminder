# 复习提醒 · CLAUDE.md

> 部署上线的复习提醒工具仓库。**本地工作文件夹 `OneDrive\Desktop\复习提醒\` 已于 2026-09-11 删除**，本仓 + 线上 `hourly-reminder.pages.dev` 是唯一现役副本。
> 考试内容 / 错题学习工作流已迁至 `kuangketongxue/gaokao-to-tsinghua` 的 `projects/gaokao-learn/`。

## 仓库定位

这个仓库**只放工具**，不是考试内容工作空间：

- **工具源码**：`index.html`（单文件 HTML 提醒工具，零依赖、离线可用）+ `背景图片.jpg`（表盘背景）
- **部署**：GitHub Actions `.github/workflows/deploy.yml` → Cloudflare Pages `hourly-reminder.pages.dev`
- **私有仓**：源码不公开，但 pages.dev CDN 始终公开（2026-09-11 用户确认不处理背景图版权）
- **考试内容另处**：主仓 `kuangketongxue/gaokao-to-tsinghua`（私有），根 = 内容站 `crazy-gaokao-tsinghua.pages.dev`，`projects/` = 各考试项目子目录

### 文件结构

| 文件 | 用途 |
|---|---|
| `index.html` | 黄铜座钟提醒工具（单文件应用）|
| `背景图片.jpg` | 表盘背景图 |
| `CLAUDE.md` | 本仓库开发规范（即本文件）|
| `README.md` / `README_zh.md` | 中英文文档（badge-wall 版 / 纯中文版）|
| `CHANGELOG.md` | Keep a Changelog 格式 |
| `LICENSE` | MIT |
| `.pagesignore` | 排除 CLAUDE.md / README / LICENSE / .gitignore / .github / .pagesignore |
| `.github/workflows/deploy.yml` | CI：push main → wrangler pages deploy |

**约定**：改完代码 → push → Actions 自动部署 → 1-2 分钟上线。本机不装 wrangler。改文案后 grep `Test Run|TODO|FIXME` 确认无残留开发者话术。

## 开源渠道

### GitHub（代码仓库）
- 本仓：`kuangketongxue/hourly-reminder`（私有）
- 考试内容主仓：`kuangketongxue/gaokao-to-tsinghua`（私有）
- 推送：Git Data API（中国 `git push` 不通 `github.com:443`，走 `gh api`，见 `~/.claude/github-playbook.md` §1.7）；云端优先，不克隆本地
- 删除纪律：删除操作前必须做对抗性审查（逐文件「本地有 vs 云端有」对照表）

### 小红书（文章发布）
- 账号：狂客同学
- 流程：GitHub 主仓写好内容 → 改写成小红书文章发布 → 链接回填主仓 README「已发布文章」索引

---
## 工具：复习提醒.html（黄铜座钟）

单文件 HTML 提醒工具：黄铜座钟表盘 + 到点全屏弹窗 + 提示音 + **零授权后台提醒**。浏览器常开一个 tab 当复习节奏钟。

### 提醒节奏（改 `TASKS` 数组即可，UI/弹窗/通知自动同步）

```js
var TASKS = [
  { id:'eng',   hours:1, level:'full', cls:'eng'   },  // 每 1 小时：做 1 篇英语一轮复习书
  { id:'lsn',   hours:1, level:'full', cls:'lsn'   },  // 每 1 小时：训练 1 个英语听说
  { id:'paper', hours:2, level:'full', cls:'paper' },  // 每 2 小时：做 1 个每周必刷全卷
  { id:'eye',   hours:4, level:'full', cls:'eye'   },  // 每 4 小时：做 1 组眼保健操
  // { id:'rest', hours:1/3, level:'light' }           // 20-20-20 轻提醒，默认注释掉
];
```

- **活跃窗口**：`WIN_START=9, WIN_END=21`，锚点 = **每日 09:00**（不是午夜）。边界 = 9:00 + k×`hours`，且必须落在 [09:00, 21:00) 内（21:00 是窗口结束，不触发）。窗口外 `lastBoundary()` 返回 `null` → 不响。
  - 每 1h → 9:00～20:00 共 12 个点；每 2h → 9/11/13/15/17/19 共 6 个；每 4h → 9/13/17 共 3 个。复选框数 = `Math.floor((21-9)/hours)`：eng=12, lsn=12, paper=6, eye=3（菱形点非方格），总计 30。
  - 20:00 是 1h 最后一响；21:00 窗口结束不响（`t>=winEnd` → `lastBoundary()` 返回 `null`）。
- **触发模型**：`lastBoundary(now,hours)` 取 ≤ now 的最近边界；`now-b ≤ GRACE(10min)` 且 `fired` 无记录 → 触发（补齐休眠/重载错过的一响）。`nextBoundary()` 供卡面 NEXT 显示，跨天显示「明日 09:00」。
- **轻重分级**（`level` 字段，`checkFire` 路由）：
  - `full` → 全屏弹窗 + 三音叮当 + ✓ 已完成按钮，记入 `fired`/`done` 统计。
  - `light`（当前默认关闭，代码路径保留）→ 底部 20 秒 toast + 进度条 + 单音蜂鸣，不阻断、可点关，不计入统计；全屏弹窗开着时跳过。
- **同点合并**：同一时刻多个 full 任务合并成**一个**弹窗、多条列表，标题「N 件事都到点了」。
- **去重**：`fired` 记 `taskId@boundaryTimestamp`，localStorage 持久化，3 天滚动清理。
- **进度账本 + 已完成勾选**（`done` 存储，平行 `fired`）：主页面每 grid 任务有 `Math.floor((21-9)/hours)` 个黄铜印章方格（eng=12/lsn=12/paper=6，eye 用 3 个菱形点非方格），对应 [09:00,21:00) 内每个边界。`toggleBox(t,i)` 切换 `done[t.id+'@'+boundaryTs(i,t.hours)]`，`saveDone()` 持久化。弹窗每条 ✓ 与主页面方格**共享同一键**（双向同步：主卡勾选 → 弹窗 ✓ 亮，弹窗 ✓ → 主卡方格亮）。`updateLedger()` 渲染方格 `on` 态（任务专色渐变）。页脚统计 `今日 N 提醒 · 完成 X（Y%）`。
- **数据持久化（跨重启不丢）**：`rr_done` 存 localStorage，页面加载时 `LS.get('rr_done')` 读回 → 启动序列 `updateLedger(new Date())` 渲染方格。键 = `taskId@<当天 09:00 + i×hours 的 Unix 时间戳>`，同一天键不变 → 关浏览器/重启电脑后当天勾选状态完整保留；新天 `todayAnchor()` 返回新 09:00 → 新键 → 自动清零（旧键 3 天后滚动清理）。预览/后台测试模式 ✓ 只视觉 toggle 不持久化。
- **暂停**：`state.paused` 表盘继续走但不响铃（`is-paused` 类降饱和度）。

### 后台提醒（核心能力，**零授权**）

目标：挂着这个 tab，切到别的网站也能收到提醒，且**不弹任何授权框**。

- **驱动方式（关键）**：逻辑由 `setInterval(tick, 1000)` 驱动，**不能靠 rAF**——rAF 在隐藏标签页会被完全暂停，旧版一后台就彻底静音。rAF 现在只负责可见时的平滑秒针。
- **三条零授权感知通道**（`fireAlert` 同时触发）：
  1. **声音**：WebAudio 三音叮当（E6→B6→E7），弹窗未关每 18s 重响、最多 5 次（≈90s 可听见窗口）。后台标签页声音照常播放。
  2. **Tab 标题闪烁**：`BASE_TITLE` ↔ `⏰ 到点啦 · 复习提醒`，每 1.1s 切换。
  3. **Favicon 变色**：canvas 画图标，告警时整枚转朱砂红（16px 下比小红点可见），关弹窗还原黄铜。
- **声音解锁**：Chrome 要求一次真实交互才允许 AudioContext 出声 → 未解锁时显示底部 `.gate` 提示条「点一下页面任意位置」，任意 pointerdown/keydown 即解锁，**这不是授权**。
- **系统通知（可选）**：`Notification` API 需要授权，按钮 `系统通知` 只在 permission=default 时出现，granted 后自动隐藏。**主路径不依赖它**。
- **后台自检**：`STALL_GAP=90s`，主循环间隔 > 90s 记一次中断（系统休眠/被浏览器冻结），页脚 `后台自检 · 检出 N 次中断`。检出即说明提醒可能延迟 → 把页面加入 `chrome://settings/performance` 的「始终保持这些网站处于活动状态」。
- **使用纪律**：标签页不能关；建议右键标签 →「固定」。系统休眠 = 全停（10 分钟 GRACE 内可补响）。
- **light 任务用单音 880Hz 蜂鸣**（开始+结束各一声，手动点关静音）。

### 表盘几何（12 小时制座钟，**勿回退 24h**）

- 12 在上(北) / 3 在右(东) / 6 在下(南) / 9 在左(西)，时针一天转两圈。`rad(h) = h/12 * 360°`，`h ∈ [0,12)`，0 = 正上方。
- **09:00 锚点的映射**：09:00 ↔ 位置 9，13:00 ↔ 1，17:00 ↔ 5，21:00 ↔ 9（12h 表盘一天两轮）。
- 眼保健操每 4h（9/13/17）→ 菱形标记落在 **1 / 5 / 9** 三个位置，每 12h 重复一轮（`for(i=0;i<3;i++) hh=((WIN_START%12)+i*4)%12`）。
- 3 个扇区（9-13 / 13-17 / 17-21）同理画在 1 / 5 / 9，当前扇区高亮。**当前段用 `sectorStartH12()` 算，勿改回 `Math.floor(h12/4)*4`**（那是午夜锚点的算法）。
- 进度弧：内圈 r=120 = 当前小时（对齐到整点），外圈 r=136 = 当前 4 小时段（对齐到 9/13/17 段起点）。
- 2 小时节奏（全卷）：r=150 一圈 6 根靛青短刻度，落在奇数点位 1/3/5/7/9/11（原来 r=150 的淡圆环已被它替换）。
- 指针：时 104 / 分 152 / 秒 186（秒针带 34 尾），`setHand(len, tail, deg)`。
- 数字：12/3/6/9 大号 17px 700，其余 12px 400。60 个分钟刻度，整点加粗。

### 交互

- 按钮：`暂停提醒` / `预览提醒` / `🔔 提示音` / `后台测试`（20s 后触发一次，用来验证切走标签页也能响）/ `系统通知`（可选，权限已授予或被拒后隐藏）
- 快捷键：`空格`=暂停，`Esc`=关弹窗，`T`=预览，`N`=系统通知（页脚只露空格/Esc/T）
- 弹窗：halo 按内容选（多件 📚 / 单件用任务自己的 halo 📖🎧📝👀），ribbon `Time's Up`（预览/后台测试时 `Preview`），标题 `到点啦` / `N 件事都到点了`（预览时 `提醒预览`）
- 数字读数：24h 制 `HH:MM:SS · 周X · M月D日`（表盘是 12h，数字读数用 24h 消歧 AM/PM）
- 窗口外 `body.is-off` 显示 `🌙 非提醒时段 21:00–09:00 · 表盘照走，不响铃`

### 视觉系统

深夜自习室·黄铜座钟：`--ink #100c08` 墨黑 + `--brass #c9a227` 黄铜金 + `--parch #f4ecd9` 羊皮纸 + `--cinnabar #b03a2b` 朱砂红。**四个任务各有专色**：eng 黄铜 / lsn 铜绿 `#6f9c8f` / paper 靛青 `#7c8fb0` / eye 朱砂。字体 Fraunces（display）+ Noto Serif SC（CJK）+ IBM Plex Mono（数字）。详见记忆 `review-reminder-visual-system`。

**不要回退**：① 24h 表盘（数字反直觉）；② 圆形进度环/滴定管（旧版，已废弃）；③ 朱砂红铺面；④ 用 rAF 驱动提醒逻辑（后台必然静音）；⑤ 午夜锚点（现在是 09:00 锚点 + 21:00 收工）。

### 验证（确定性，不靠看图）

- `chrome --headless --dump-dom --virtual-time-budget=2500 file:///<path>` → grep `#nums` 里 text 内容应为 `1 2 3 4 5 6 7 8 9 10 11 12`。
- 改 `rad()` 后必查：`arcPath`/`sectorPath` 的 `large` 判断用 `(h2-h1)/12*360 > 180`（12h 下 4h 扇区=120° < 180 → large=0，正确）。
- 边界必查：09:00 锚点下 2h 任务应为 9/11/13/15/17/19，4h 应为 9/13/17；**21:00 时 `lastBoundary()` 必须返回 `null`（不许响）**，20:00 是 1h 最后一个边界。
- 后台可用性必查：确认主循环是 `setInterval` 而不是 rAF；隐藏标签页下 `setInterval` 被节流到 ≥1s 属正常（小时级提醒无影响）。
- 页脚 / 按钮 / 弹窗文案改完 grep 一遍 `Test Run|TODO|FIXME` 确认无残留开发者话术（「后台测试」是面向用户的功能名，保留）。

---

## 错题学习工作流

⚠️ **本节已迁出**：错题学习工作流（五步循环：交底 → 诊断错因 → 第一性原理推导 → 归纳套路 → 变式检验）及方法论基座（费曼学习法 / 十字路口提问法 / 双导图）、错题本索引，均迁至 `kuangketongxue/gaokao-to-tsinghua` 的 `projects/gaokao-learn/`（`CLAUDE.md`「错题学习工作流」段 + `错题本.md` + `资料/如何高效构建知识体系.md`）。本仓不再承载考试内容。

---

## 已完成事项（2026-09-11 收尾）

- [x] 部署到 GitHub 私有仓库 `kuangketongxue/hourly-reminder`（含 `index.html` + `背景图片.jpg` + `CLAUDE.md` + README + README_zh + LICENSE + .pagesignore + CHANGELOG + deploy.yml；私有仓不公开源码）
- [x] 部署到 Cloudflare Pages `hourly-reminder.pages.dev`（GitHub Actions + `CLOUDFLARE_API_TOKEN` repo secret；wrangler 在 runner 上跑，本机不装）
- [x] 线上验证 + 删本地文件夹 `OneDrive\Desktop\复习提醒\`（2026-09-11；对抗性审查确认云端严格 ≥ 本地，本地是过期副本）
- [x] ~~背景图片版权确认~~ — 用户取消：「背景图片不需要管」（2026-09-11）
- [ ] 小红书文章发布后，链接回填到 README「已发布文章」索引
