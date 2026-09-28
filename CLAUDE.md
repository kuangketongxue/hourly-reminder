# 复习提醒 · CLAUDE.md

> 部署上线的复习提醒工具仓库。**本地工作文件夹 `OneDrive\Desktop\复习提醒\` 已于 2026-09-11 删除**，本仓 + 线上 `hourly-reminder.pages.dev` 是唯一现役副本。
> 考试内容 / 错题学习工作流已迁至 `kuangketongxue/gaokao-to-tsinghua` 的 `projects/gaokao-learn/`。

## 仓库定位

这个仓库**只放工具**，不是考试内容工作空间：

- **工具源码**：`public/index.html`（单文件 HTML 提醒工具，零依赖、离线可用）+ `public/背景图片.jpg`（表盘背景）
- **部署**：GitHub Actions `.github/workflows/deploy.yml` → `wrangler pages deploy public` → Cloudflare Pages `hourly-reminder.pages.dev`
- **私有仓**：源码不公开，但 pages.dev CDN 始终公开（2026-09-11 用户确认不处理背景图版权）
- **考试内容另处**：主仓 `kuangketongxue/gaokao-to-tsinghua`（私有），根 = 内容站 `crazy-gaokao-tsinghua.pages.dev`，`projects/` = 各考试项目子目录

### 部署产物目录（v2.7.1，重要）

**只有 `public/` 会被上传到 CDN**（CI 与本地兜底都 `pages deploy public`）。

- ⚠️ **`.pagesignore` 对 `wrangler pages deploy` 不生效**——它只对 Cloudflare Pages 的「Git 集成」部署方式有意义。曾经 CI 跑 `pages deploy .`，把仓库根**全部**文件传上 CDN，导致 `https://hourly-reminder.pages.dev/CLAUDE.md`（31KB 私有规范）、`/CHANGELOG.md`、`/README.md`、`/LICENSE`、`/.gitignore`、`/.github/workflows/deploy.yml` 全部公开可读（2026-09-14 实测确认）。
- **规矩**：任何新增的公开产物（图片、字体、额外页面）放 `public/`；任何私有文件（规范、文档、脚本、配置）**留在仓库根**即可，不会被上传。
- 未知路径会 SPA 回退到 `index.html`（200 + index 内容），所以「路径能打开」不等于「文件泄漏」——审计时要**比对响应体**，不要只看状态码。
- 旧 deployment 的快照 URL（`<hash>.hourly-reminder.pages.dev/...`）**永不过期**，改造前的泄漏需用 Cloudflare API `DELETE` 掉旧 deployment 才彻底消失。
- **⚠️ 边缘缓存比部署活得久**：Cloudflare 对「新增/变更」的资源刷新该 URL 的缓存，对「**删除**」**不刷新**。所以「改目录 + 删旧 deployment」之后，主域上那几个路径仍会继续返回最多 7 天（`s-maxage=604800`）的旧缓存（实测 `CF-Cache-Status: HIT`）。
- **`public/` 下的 8 个「缓存守卫占位」文件**（`CLAUDE.md` / `CHANGELOG.md` / `README.md` / `README_zh.md` / `LICENSE` / `.gitignore` / `.pagesignore` / `.github/workflows/deploy.yml`）就是为此存在：**占住路径**以强制刷新缓存，并防止以后同路径再出现孤儿缓存。它们内容只是「此路径已停用」说明，**不要删**。
- **purge 权限提醒**：本项目 token 是 Pages 作用域（`GET /zones` 返回 0 个 zone），**无法 purge 缓存**；且 `pages.dev` 是 Cloudflare 自家 zone，用户侧也无法单文件 purge。绕缓存只能靠「占位文件顶掉」或等 TTL。

### 文件结构

| 文件 | 用途 |
|---|---|
| `public/index.html` | 黄铜座钟提醒工具（单文件应用）|
| `public/背景图片.jpg` | 表盘背景图 |
| `CLAUDE.md` | 本仓库开发规范（即本文件）|
| `README.md` / `README_zh.md` | 中英文文档（badge-wall 版 / 纯中文版）|
| `CHANGELOG.md` | Keep a Changelog 格式 |
| `LICENSE` | MIT |
| `.pagesignore` | 仅对 Pages **Git 集成**生效；本仓走 wrangler CLI，**它不生效**（真正的防线是只部署 `public/`） |
| `.github/workflows/deploy.yml` | CI：push main → wrangler pages deploy |

**约定**：改完代码 → push → Actions 自动部署 → 1-2 分钟上线（Actions 排队卡住时走本地兜底，见「开发规则」第 4 条）。改文案后 grep `Test Run|TODO|FIXME|每周必刷|英语一轮|3科|每 4 小时一段` 确认无残留开发者话术 / 旧话术。

## 开发规则

### 修改代码时
1. 改完后主动验证（跑静态自检 / 开浏览器看效果，见文末「验证」）
2. 改大块内容用**锚点整块替换**，不要硬拼多行 `old_string`（CRLF 文件会匹配失败）；**同一文件不要并行发多个 Edit**（后写覆盖先写，工具却都报 success）

### 修改代码后
1. `git add` + `git commit`（写清楚改了什么）
2. `git push` 推送到 GitHub 私有仓库
3. 更新 `CHANGELOG.md`
4. **部署到线上** — `git push origin main` 触发 GitHub Actions 自动部署（`.github/workflows/deploy.yml` → `wrangler pages deploy`）。CI 红则不部署，线上保持旧版。
   - **⚠️ 2026-09-13 实测修正**：原文「无本地 wrangler 认证，不能本地 deploy」**已不成立**，本机可以本地兜底部署。GitHub Actions 会出现长时间 `queued`（本次 25 分钟未分配 runner），此时：
     ```bash
     export CLOUDFLARE_API_TOKEN="$(grep '^CLOUDFLARE_API_TOKEN=' ~/.claude/.secrets/tokens.env | cut -d= -f2- | tr -d '\r')"
     export CLOUDFLARE_ACCOUNT_ID="7a84c953d97a586db1eaa6e0c13445fc"
     node "<npx缓存>/node_modules/wrangler/bin/wrangler.js" pages deploy public --project-name=hourly-reminder --branch=main
     ```
     wrangler 可直接复用 `~/AppData/Local/npm-cache/_npx/*/node_modules/wrangler`（无需联网下载）；**node 的脚本路径必须写 `C:/...` 而不是 `/c/...`**（MSYS 路径会被解析成 `C:\c\...` → `MODULE_NOT_FOUND`）。本地兜底与 CI 部署同一份产物，CI 恢复后再跑一次无副作用。
5. **线上验证** — 部署后必须 `curl` 线上核对**具体内容特征**（不要只看版本号），再用 headless Chrome `--dump-dom` + 断言脚本做渲染层校验，确认更新到位
6. **正确性红线** — 静态自检不过禁止 push、禁止部署，防止线上无法回退

### 调试策略
- 遇到 JS 错误 → 先用 `node --check`（抽内联 script 到临时文件）定位，不要盲改
- 遇到样式问题 → 用 headless Chrome 截图目检；弹窗（到点提醒）挡视线时，复制一份 `index.html` 把初始状态改成 `paused: true` 再截
- 每次修复后验证完整功能（不要只验证你改的那一点）

## 开源渠道

### GitHub（代码仓库）
- 本仓：`kuangketongxue/hourly-reminder`（私有）
- 考试内容主仓：`kuangketongxue/gaokao-to-tsinghua`（私有）
- 推送：`git push` 走 `git@github.com` 已配 SSH over 443（`~/.ssh/config` → `ssh.github.com:443`），直连可用；https 走 `github.com:443` 国内常失败，失败则改走 Git Data API（`gh api`，见 `~/.claude/github-playbook.md`）
- 删除纪律：删除操作前必须做对抗性审查（逐文件「本地有 vs 云端有」对照表）

### 小红书（文章发布）
- 账号：狂客同学
- 流程：GitHub 主仓写好内容 → 改写成小红书文章发布 → 链接回填主仓 README「已发布文章」索引

---
## 工具：`public/index.html`（黄铜座钟 v3.12.1）

单文件 HTML 提醒工具：**可 360° 旋转的 3D 黄铜座钟** + 到点全屏弹窗 + 提示音 + **尽量零授权的后台提醒**（首次解锁顺带申请系统通知作后台主力线索，可拒绝）。浏览器常开一个 tab 当复习节奏钟。

### 提醒节奏（改 `EYE_HOURS` / `CYCLE_*` / `DICTS` + `ACT` + `ROWS` 即可，UI/弹窗/通知/统计自动同步）

**整点桶制**：09:00 起每整点一个桶（09–10 / 10–11 / … / 20–21），共 12 桶，**每桶只做一件事**（表盘一眼可判当前该干什么）。v3.11.0 起活动色只剩**黄（听说）/ 紫（背诵默写）/ 青（单词突围）** + 一个「什么都不排」的**空档灰** —— **绿随眼操退出活动环**（14/20 两桶归当刻的轮换任务），绿只活在表盘那两枚菱形上，代表「眼操提示」。外加每 20 分钟一档的「休息倒计时」覆盖层。同一套色贯穿表盘活动环、账本时间轴、弹窗项、表盘下方「现在」条：

| 桶 | 时间 | 活动（:00 那件） | 颜色 | 该小时另有 |
|---|---|---|---|---|
| 0 | 09:00 – 10:00 | **空档**：刚到 · 安顿 · 准备（听说 / 背诵 / 突围**都不排**，无复选框） | 灰 | — |
| 1 | 10:00 – 11:00 | 背诵卡片笔记 · 晨间 | 紫 | — |
| 2 | 11:00 – 12:00 | 英语听说训练 第 1 段 | 黄 | — |
| 3 | 12:00 – 13:00 | 英语单词突围 P1 | 青 | — |
| 4 | 13:00 – 14:00 | 背诵卡片笔记 · 午后 | 紫 | — |
| 5 | 14:00 – 15:00 | 英语听说训练 第 2 段 | 黄 | 眼保健操 第 1 组（**提示，不打勾**） |
| 6 | 15:00 – 16:00 | 英语单词突围 P2 | 青 | — |
| 7 | 16:00 – 17:00 | 背诵卡片笔记 · 下午 | 紫 | — |
| 8 | 17:00 – 18:00 | 英语听说训练 第 3 段 | 黄 | — |
| 9 | 18:00 – 19:00 | 英语单词突围 P3 | 青 | — |
| 10 | 19:00 – 20:00 | 英语听说训练 第 4 段 | 黄 | — |
| 11 | 20:00 – 21:00 | 英语单词突围 P4（末档） | 青 | 眼保健操 第 2 组（**提示，不打勾**） |

**窗口内多出一个不属于整点桶的时刻**：13:30 默写 = 三格（语文古诗词古文 / 英语作文模板 / 政治知识点），三样同一分钟到点 → 合并进一个弹窗（3 项）。

节奏派生规律（改节奏就改这几条）：

- **09:00–10:00 是空档** —— 刚到、安顿、准备，**不排任务、没有复选框**（用户明确要求：9 点刚到、眼睛还没用，不该做眼操）。v2.9.0 起听说从 10:00 起跑，v3.5.0 的交替循环也从 10:00 起跑，09 点那格仍是**纯空档**（现在条直接显示空档语义）。它在 `SLOTS_BY_HOUR[0]` 里挂 `IDLE_SLOT`，只用于表盘/现在条显示，**不进 `ALL`**（所以不计入统计与账本）。
- **整点三方轮换（v3.5.0 立两方 → v3.10.0 升三方 → v3.11.0 重排）** = 10:00 – 20:00 **每整点恰好一件事**，共 **11 格**：**背诵 3（10/13/16）+ 听说 4（11/14/17/19）+ 突围 4（12/15/18/20）**。用 `KIND_SEQ` **显式排布**（前 9 格是三次完整循环，末尾两格补「听说 + 突围」），分别进 `LSNS` / `RECS` / `WDS` 三张表（**三张表 = 三种颜色**，不合并成一张）。
  ```js
  var KIND_SEQ = ['rec','lsn','wd','rec','lsn','wd','rec','lsn','wd','lsn','wd'];
  /*        ↑10:00    11:00  12:00  13:00  14:00  15:00  16:00  17:00  18:00  19:00  20:00 */
  ```
  ⚠️ **不许退回 `_k % 3`**：11 格三等分必然是 4/4/3，凑不出用户要的 4 个 P（2026-09-22 定版）。
  ⚠️ 改 `KIND_SEQ` 要守住两条：① 保持用户点名的顺序「**背诵 → 听说 → 突围**」；
     ② **相邻两格不同活动**（读下来是 `背听突 背听突 背听突 听突`，不要出现 `突突`）。
  ⚠️ **v3.11.0 起半点任务整体消失**：眼操让出 14:00 / 20:00 之后不再需要「退让到 :30」，
     历史上那条 `if(EYE_HOURS.indexOf(_h)>=0) _min = 30;` 与 `_min` 变量**一并删除**。
     作息表从此**只有整点** —— 见到 `:30` 的任务就是在读历史代码或改坏了。
- **眼保健操 = 提示层，不是任务（v3.11.0，用户 2026-09-22：「眼保健操不需要复选框，提示即可」）** ——
  14:00 / 20:00 各一组（`EYE_HOURS`，绝对钟点），走 **`EYE_TIPS`**（每条带 `tip:true`）：
  **到点弹窗 + 系统通知 + 写进 .ics + 表盘绿菱形放大**，但**不进 `ALL`、不进分母、
  账本上没有复选框**（轴上是一行 `.tlrow.tipeye` 提示行，`.sbtn` 一个都没有）。
  ⚠️ 触发层要扫的是 **`FIRE_ALL = ALL.concat(EYE_TIPS)`，不是 `ALL`** ——
     `checkFire` / `catchupMissed` / `buildICS` 三处全读它。写新代码前先问一句：
     **「我要的是『要做的事』还是『要计数的事』」**，抓错一个就是「眼操不响了」或「分母多出 2 格」。
  ⚠️ 于是**环上不再有绿段**：14/20 两桶归当刻的轮换任务，图例回到 **4 格**（黄/紫/青/灰）。
     别把绿加回活动环 —— 图例只讲「环上有什么」。
  v3.5.0 起 21:00 不再排收工眼操；`checkFire` 也不再需要「`hourBucket<0` 而不是 `inWindow()`」那套豁免。
- **时刻口径只有一种：`dayMin`（距当日午夜的分钟数）**（v3.5.0）。v3.1.0 之前整点层用 `hourOff`（距 09:00 锚点的小时数）、背诵默写层用 `dayMin`，`slotStartTs()` 长期背 if/else，`.ics` / 统计 / 补响各写一遍换算 —— 背诵一旦退到 `:30` 就不再是整点数，双基点正式收不动了，于是统一。表盘桶序号改由 `slotHourOff(s) = floor(s.dayMin/60) - WIN_START` 派生。**默写（13:30）靠的是「它按自己的绝对分钟响」，不需要「豁免闸门」这种说法；它也不占整点桶（`SLOTS_BY_HOUR` 只吃整点），所以活动环 12 段完全不变。**
- ~~**科目写作（原第 1 层，10:00 起每 2 小时一篇 × 6 科）**~~：**v3.5.0 已整体删除**（2026-09-20 用户要求）——`ACT.write` / 红色 `#c14438` / `--c-write` / `.lrow.write` / `TYPE_COLOR.write` / `subIdx` / 账本首行全部移除；`SUBJECTS` 从六科缩到**默写三科（语 / 英 / 政）**，只作为默写格子的图标与名称来源；图例 5 → 4、账本 5 行 → 4 行、今日应做 **27 → 17 格**、`.ics` 三档 7/16/27 → **8/11/17**。**不要再把它加回来**（用户明确不要这一层）。历史实现见 git（≤ v3.4.x）。
- ~~**错题精炼（原第 4 层，每 30 分钟一格 × 22 格）**~~：**v3.3.0 已整体删除**（2026-09-18 用户要求）——`ERS` / `offMin` 基点 / `ERR_*` 常量 / `errStats()` / 「＋ 补记一次」/ `rr_err_on` / `rr_errextra` / `.lgrid.compact` / `#btnErr` / 青色 `#4b93a8` 全部移除；账本行 6 → 5、图例 6 → 5、事件筛选 7 → 6、页脚去掉「错题 N」。**不要再把它加回来**（用户明确不要这一层）。历史实现见 git（v2.7.0–v3.2.1）
- **背诵默写（v3.1.0 引入，v3.5.0 / v3.11.0 重排，v3.12.0 默写挪到 13:30）** = 背诵卡片笔记 **3 次**（10/13/16，进三方轮换）+ 默写 3 格（**13:30**，`DICTS`，时刻读常量 `DICT_MIN`）。同一组色（`cls:'rec'`，紫 `#8d7ad6`）；同一分钟到点多件事仍合并进**同一个弹窗** —— 13:30 那个是 **3 项**（三科默写），14:00 / 20:00 各是 **2 项**（轮换任务 + 眼操提示）。
  ⚠️ **v3.12.0：默写是当前唯一的半点任务**（v3.11.0 曾把半点全部消灭）。它只落在时间轴与账本上，**不参与整点桶** —— 写新层时若引入半点，先问「它要不要占桶」。
- **分母单源：`ALL = LSNS.concat(RECS, WDS, DICTS)`**（v3.5.0 立、v3.11.0 去掉 `SLOTS`）= 4 + 3 + 4 + 3 = **14 格**（v3.11.0）。⚠️ **`SLOTS` 已整体删除**（眼操不再是任务）—— 桶色现在**全部**由三张轮换表派生，`SLOTS_BY_HOUR[1..11]` 一个空桶都不会有。`todayStats()` / `DAY_TOTAL` / `todayNotches()` / `dayDueToday()` / `buildICS()` 全读这一张表，**页脚、结算单、`.ics` 档位标签、设置里的日程 hint 都不许再写死格数**（v3.5.0 实测漏在结算脚注「应做 27」上，已改 `DAY_TOTAL`）。⚠️ `todayNotches()` 要按时间排序，必须 `ALL.slice()` 再排 —— 直接排 `ALL` 会把真值表本身重排掉。
- **休息倒计时（v3.1.0）** = 09:00–21:00 **每 20 分钟一档**（`[540,1260)` 分钟网格），到点**整屏盖 20 秒**环形倒计时（`.restcov`，z-index 200，时间戳驱动），走完自动消失、同档不重开（`fired` 记 `rest@ts`）；不走弹窗体系、无复选框；独立开关 `rr_rest_on`（`state.restOn`），设置里可关；事件写 `rr_log`（act=`rest`，历史筛选 6 → 7 档；**v3.3.0 随错题层删除回到 6 档**）。`paused` / 休息日 / 窗口外都不触发。**v3.2.0 起倒计时带秒表滴答声**：每秒一响、滴/答双音交替，走完上扬双音结束（`playRestTick` / `playRestEnd`，跟 `state.sound` / `state.vol`；秒数跳格才响，游标 `restLastSec` 开/关覆盖层都要复位）。

```js
/* v3.0.1：休息日**只有一份真源** —— state.offDays（`isOffDay()` 直接读它）。
   曾经是 state.offDays + 模块级 OFF_DAYS 双份、靠 4 处手写同步，漏一处就「设置说周日休、实际按周三休」。
   默认值在 loadOffDays() 里（`'3,6'`），存 localStorage `rr_offdays`；用户可在设置里改。 */
var WIN_START = 9, WIN_END = 21;      // 活跃窗口 [09:00, 21:00)

/* 默写科目表：数组顺序 = 13:30 弹窗里并列的顺序（v3.5.0 起只剩默写用得到） */
var SUBJECTS = [
  { id:'cn', name:'语文', ico:'语', halo:'📕' },
  { id:'en', name:'英语', ico:'英', halo:'📘' },
  { id:'pol', name:'政治', ico:'政', halo:'📗' }
];

/* 活动色（真源）：CSS 里 --c-lsn / --c-eye / --c-rec 是同值镜像。
   红色已随写作层下线 —— 朱砂 #b03a2b 只留给签名位与秒针。 */
var ACT = {
  lsn:   { label:'英语听说', color:'#d9a520' },   // 黄 · 琥珀
  eye:   { label:'眼保健操', color:'#5f9e5a' },   // 绿 · 竹青
  idle:  { label:'空档',     color:'#8a7d66' },   // 灰 · 刚到／安顿（不排任务）
  rec:   { label:'背诵默写', color:'#8d7ad6' },   // 紫 · 背诵卡片 + 默写
  wd:    { label:'单词突围', color:'#5a9ec9' }    // 天青 · 单词突围（v3.10.0）
};

/* 眼保健操：绝对钟点 14 / 20（v3.7.0 起 2 组；不再挂 21:00 收工） */
var EYE_HOURS = [14,20];
var SLOTS = [];
EYE_HOURS.forEach(function(h, i){
  SLOTS.push({ id:'eye'+h, type:'eye', dayMin:h*60, name:'第'+(i+1)+'组', ico:String(i+1),
    halo:'👀', color:ACT.eye.color, a1:'做眼保健操 第'+(i+1)+'组',
    a2:pad(h)+':00 – '+pad(h+1)+':00 · 闭目 · 转睛 · 远眺' });
});

/* 整点三方轮换（v3.10.0）：10:00–20:00 每整点一件事，顺序 = 背诵 → 听说 → 单词突围
   （`_kind = _k % 3`）；撞眼操整点（14/20）的那段 → 退到 :30（不占桶、不与休息盖屏同分钟） */
var CYCLE_START = WIN_START + 1, CYCLE_N = WIN_END - 1 - CYCLE_START + 1;   /* 10:00 … 20:00 → 11 格 */
var REC_SCENE = { 10:'晨间', 13:'午后', 16:'下午', 19:'晚间' };
var WD_SCENE  = { 12:'午间', 15:'下午', 18:'晚间' };
var LSNS = [], RECS = [], WDS = [];
for(var _k=0;_k<CYCLE_N;_k++){
  var _h = CYCLE_START + _k, _kind = (_k % 3), _min = 0;
  if(EYE_HOURS.indexOf(_h)>=0) _min = 30;   /* v3.7.0 立、v3.10.0 起退让三方同规 */
  /* _kind 0/1/2 → RECS / LSNS / WDS，各带自己的 id（'rec'+dayMin / 'lsn'+dayMin / 'wd'+dayMin） */
}

/* 默写：13:30 一次、三科各一格（时刻读常量 DICT_MIN） */
var DICTS = [];   /* { id:'dictcn', type:'dict', dayMin:360, a1:'默写 · 语文古诗词古文', ... } ×3 */

/* 分母唯一真源：统计 / 打卡条 / 补响 / .ics / DAY_TOTAL 全读它（空档桶不在内） */
var ALL = SLOTS.concat(LSNS, RECS, WDS, DICTS);
var DAY_TOTAL = ALL.length;   /* 2 + 4 + 4 + 3 + 3 = 16 */

/* 时刻口径只剩一种：dayMin（距当日午夜）。表盘桶序号由它派生。 */
function slotStartTs(slot){ return dayStartTs()+slot.dayMin*60000; }
function slotHourOff(slot){ return Math.floor(slot.dayMin/60) - WIN_START; }

/* 桶号 → 该整点 :00 那件事（供活动环 / 进度弧 / 现在条取色）；:30 的听说不占桶 */
var SLOTS_BY_HOUR = { 0: IDLE_SLOT };
SLOTS.concat(LSNS, RECS, WDS).forEach(function(s){
  if(s.dayMin % 60 === 0) SLOTS_BY_HOUR[slotHourOff(s)] = s;
});

/* 账本分组：4 组任务，顺序 = 黄听说 / 紫背诵 / 青突围 / 紫默写（v3.11.0：眼操退出分组）。
   v3.8.0 起它退化成**分组元数据**（图标 / 短名 / 配色 / 计数分母 / NEXT）——
   轴上的顺序由 slot.dayMin 现排，与本数组的次序无关。 */
var ROWS = [
  { id:'lsn',  sname:'听说', name:'英语听说训练', d:'11:00 / 14:30 / 17:00 / 20:30', ico:'🎧', cls:'lsn', slots:LSNS },
  { id:'rec',  sname:'背诵', name:'背诵卡片笔记', d:'10:00 / 13:00 / 16:00 / 19:00', ico:'🃏', cls:'rec', slots:RECS },
  { id:'wd',   sname:'突围', name:'英语单词突围', d:'12:00 / 15:00 / 18:00',         ico:'📖', cls:'wd',  slots:WDS },
  { id:'eye',  sname:'眼操', name:'眼保健操',     d:'14:00 / 20:00',                  ico:'👀', cls:'eye', slots:SLOTS },
  { id:'dict', sname:'默写', name:'默写',         d:'13:30 · 语文古诗词古文 / 英语作文模板 / 政治知识点', ico:'✒️', cls:'rec', slots:DICTS }
];
/* sname 是轴顶 chip 的短名（正式名在 472px 的卡片里挤不下 4 枚）；d 是历史分组说明，改节奏必须同步改它 */
```

- **活跃窗口**：`WIN_START=9, WIN_END=21`，锚点 = **每日 09:00**（不是午夜，表盘 / 现在条 / 桶序号都按它）。12 个整点桶铺满 09:00–21:00（桶 0 是空档、桶 11 是 20:00–21:00 的突围 P4 末档整点）。**v3.5.0 起没有桶 12**：21:00 不再排收工眼操，`hourBucket()` 回到与 `inWindow()` 同口径（0..11，越界 -1）。窗口外不响；休息日（默认周三/周六 `isOffDay()`）不响。
  - 共 **14 个复选框**（4 听说 + 3 背诵 + 4 突围 + 3 默写）；**眼操不是复选框**（2 条提示，走 `EYE_TIPS`）。`todayStats()` 的 total = `DAY_TOTAL` = `ALL.length`，日期口径是**当日午夜**（`dayStartTs()`，默写 13:30 不吃 09:00 锚点那一套）。**空档桶不进 `ALL`**，所以不计入统计/账本。
    v3.8.0 起这 14 格**铺在同一条 09:00–21:00 的竖向时间轴上**（v3.12.0 起；默写入轴后 06–08 无内容）（见下「账本时间轴」），但它们仍是 `ALL` 里的 14 个 slot —— 分母、`.ics`、打卡条、补响全都没有第二种口径。
- **触发模型（v2.8.0 立、v3.5.0 收口）**：`checkFire()` 现在**只扫一张 `ALL` 表** —— `b = slotStartTs(s)`（dayMin），`now>=b && now-b<=GRACE(10min)` 且 `fired` 无记录 → 收集进 `items`。原来的「整点桶吃 `inWin` 闸门、背诵默写豁免」两套逻辑一并废除：每个槽按自己的绝对分钟响，13:30 的默写与 11:30 没有区别。`slotBoundary()` 已删除。
  **一个时刻可能不止一个任务**（13:30 三格默写、同一分钟到点的任意组合），全部合并进**同一个弹窗**（标题「N 件事都到点了」，单项时只说「到点啦」），**不要退回「每小时恰好一次提醒」的假设**。每行 NEXT 由 `nextSlotBoundary(now, row)`（按该行真实 slot 列表取最近边界，跨天显示「明日 HH:MM」）算出，**不要退回按 interval 从 09:00 步进的算法**（背诵在 10/13/16、听说在 11/14/17/19、突围在 12/15/18/20，都是整点、但间隔不均）。
  **补响错过的提醒（v3.2.1）**：`catchupMissed(now)` 在启动 / visibilitychange / focus 时跑，
  补 `(GRACE, CATCHUP_MS=30min]` 内到点未响的项（合并弹「错过了 N 条提醒」，休息档不补）——
  与 `checkFire` 的 ≤GRACE 窗口不重叠，两者对同一 key 都置 `fired`，先后顺序无所谓。
- **账本时间轴（v3.8.0）**：`#tasks` 里不再是一组一张卡片，而是**一条竖轴**：
  行 = 时刻，从左到右依次是 `.slabel`（时间，mono）· `.taxis`（竖线 + `.tnode` 节点）· `.stitle`（任务名前一枚 `.sico` 圆角图标 + 完整任务名 `disp.a1`）· `.sbtn`（复选框）。
  四组任务按 `slot.dayMin` **归并混排**（`flatSlots` 排序 → 与整点刻度归并成 `tlSeq`），排序**稳定**，所以 13:30 三科默写仍保持语文 → 英语 → 政治的先后。
  轴的可见范围 `TL_FROM=9 / TL_TO=21`（v3.12.0：默写入轴后 06–08 三个整点已无内容）：**没有任务的整点（09/21）留成 `.tlrow` 空档刻度**（空心节点 + 「空档 · 刚到 · 安顿 / 收工」），**不给复选框、不进分母**。轴共 **18 行** = 14 任务 + 2 眼操提示 + 2 空档刻度。
  轴共 **20 行** = **14 个任务行 + 2 个眼操提示行**（`.tlrow.tipeye`，无 `.sbtn`）+ 4 个空档刻度。
  v3.11.0 起半点任务已消失，20 行是「14 + 2 + 4」；**眼操提示行 push 在任务之后**，
  所以 14:00 / 20:00 那两刻是先任务行、后提示行（先看要做什么，再看还有什么提示）。
  ⚠️ 取 `row.lcEl` / `row.nxEl` 只能用 `chip.querySelector('#lc-…')` —— `headEl` 此刻还游离在文档外，`document.getElementById` 返回 null，`updateLedger` 里 `if(row.nxEl)` 直接短路（计数与 NEXT 永远不动，而「NEXT 有值」那条断言会因为 `--:--` 非空假绿）。
  分组计数与 NEXT 搬到轴顶 `.tlhead` 的 `.sgi` chip（v3.11.0：眼操退出分组，**chip 从 5 枚回到 4 枚**；`#lc-*` / `#nx-*` 的 id 与 `updateLedger()` 的驱动逻辑一字未改）；
  取某个组的格子用 `.sbox.g-<row.id>`（`g-lsn` / `g-rec` / `g-eye` / `g-dict`），**别再按位置取**。
  ⚠️ 轴线是 `.taxis::before{top:50%;height:100%}`（只画每行下半段，正好接上下一行的心）+ `.tl>*:last-child` 截尾 —— 别改成整行通铺，末行会拖出一条尾巴。
  ⚠️ `.sbtn` 从 40px 收到 **34px**（行高必须压住，20 行 × 40px 会把页面拉成一条长卷），≤380px 再收到 32px，两档都 ≥24px 触控下限。
- **今日结算（v3.9.0）** = 每天 **20:30** 自动汇报当天完成情况，**只读**：不落盘、不动 `done` / `prog`、
  不写事件日志（写了就要动历史面板的筛选档数），纯派生视图 —— 与账本上的 `miss` 态同一条纪律。
  结构：`.report` 覆盖层（z-index **215**）→ `.repbox` → 抬头 `#repDate` ·
  **14 格刻度 `#repGrid`**（`innerHTML = todayNotches(now).html`，与抽屉打卡条**同一份实物**，
  形态由 `.repgrid` 从 16px 方块放大成 34px 竖条）· 两端真实首末时刻 `#repCap` ·
  读数行 `#repRead`（到点 / 完成 / 进行中 / 漏做）· **四组小计** `#repList`（色点 + 组名 + 比例条 + N/M，随 ROWS 自动多一组）·
  结语 `#repLine` · 关闭按钮 `#repClose`；页脚 `#btnReport` 包着 `#stat`，是随时可翻的手动入口。
  - ⚠️ **它跟休息档一样让位**：`checkFire` 里 `!reportOpen && !alertOpen` 才弹、且**不记 `fired`** ——
    20:30 恰好也是**听说第 6 段**的时刻，两个不能抢同一秒；提醒处理完下一秒它自己就上来（让位不是丢弃）。
  - ⚠️ **触发复用 `fired` 那张表**（键 `report@<当日 20:30>`，`REPORT_GRACE` 30 分钟与 `catchupMissed` 同窗口）：
    跨天自动失效、重启不重弹、**休息日整日不响**、暂停时不响 —— 没有第二套时间逻辑。
  - ⚠️ 层级 215 是「**自动**靠让位、**手动**靠置顶」的分工：从页脚主动翻开时不该被还挂着的提醒弹窗压住。
    别删自动触发那个 `!alertOpen` 条件去"靠 z-index 解决"（那会在 20:30 用结算盖掉任务提醒）。
  - **刻度两端标的是真实首末时刻，不是等距时间轴**：14 格是「件数」不是「时长」
    （13:30 的 3 格落在 13:00→14:00 之间，10:00→11:00 只有 1 格），按时间比例画才是撒谎。
- **复选框三态 + 一个独立的「现状」层**（v3.6.0）：
  - `pend`（待办）：默认状态，空心方框 + 活动色边框
  - `prog`（进行中）：弹窗「知道了」标记 → 边框变活动色 + 脉冲动画
  - `done`（完成）：主页打勾 → 实心填充活动色渐变 + 阴影
  - **`miss`（到点未打勾，v3.6.0）**：判据 `!done && slotStartTs(slot) <= now && !isOffDay(now)` ——
    与历史抽屉里 `.nt.ms`「到点没做」**同一口径**。视觉 = 朱砂框 + 朱砂淡底 + **右上角朱砂圆点** + 时间标签转暖红；
    若该格同时是 `prog`，脉冲保留但换成朱砂（`@keyframes sboxPulseMiss`），不再闪着行色装作没事。
    **v3.8.0 补第四处线索：轴上那个 `.tnode` 也转朱砂** —— 竖排 20 行之后「漏了哪一格」得能沿轴线扫到（原来只靠方框与角点）。
    ⚠️ **它不是第四种「进度」，是叠加在 pend/prog 上的派生视觉态**：不落盘、不进 `done`/`prog` 表、
    `getSlotState()` 仍只返回 `pend/prog/done`。它只读「时钟 + `done`」，所以导出 JSON / 历史统计 / 多标签页的语义都不受影响。
    ⚠️ **休息日整日不标**（休息日没有「应做」，把没勾的格子画红是撒谎 —— 与 `todayNotches()` 的 `rs` 口径一致）；06:00 前也没有可标的目标。
    ⚠️ **不只靠颜色**（WCAG 1.4.1）：角点是形状线索，同时把 `aria-label` 追加「（已到点，还没打勾）」、`title` 给同一句。
  - `toggleDone(slot)` 切换 `done[slotKey]`，打勾时同时设 `prog[slotKey]=true`。`getSlotState(slot)` 返回三态。键 = `slot.id+'@'+slotStartTs(slot)` —— v3.5.0 起**全部**按 `dayMin`（距当日午夜），不再有第二种基点。⚠️ 槽 id 随作息改过（`write0`→无、`eye0`→`eye11`、`lsn0`→`lsn10`、`rec360`→`rec690`；v3.7.0 又一批：`eye11/15/17`→`eye14/eye20`、`lsn10/12/14/16/18/20`→`lsn600/720/870/960/1080/1230`（id 也改用 dayMin，与 rec 同构）、`rec690/930/1050`→`rec660/900/1020`），改节奏会让旧的 `rr_done` / `rr_fired` 键变成对不上号的死键（不影响正确性，靠 3 天裁剪自然消失）。
- **弹窗设计**（v2.0 核心改进）：
  - 「知道了」主按钮：停止铃声 + 标记所有当前项为 `prog`（进行中），**不标记完成** → 解决"刚开始写无法打勾"困境
  - 「稍后提醒」按钮：`snoozeMs()` 后重新弹窗（默认 15 分钟，设置里 5/10/15/30 可选）；**v3.3.1：按下去的那一刻就把「稍后的是哪几条」快照进 `snoozeItems`**，中途新响的提醒不会顶掉它；**v2.1.1 误触可撤销**：toast 显示「15 分钟后重新提醒」+「改为知道了」按钮（8 秒窗口），点击即取消 snooze 并按「知道了」处理
  - 弹窗**无 ✓ 按钮**（完成打勾只在主页）
  - 提示音每 25s 重响、最多 2 次（`CHIME_EVERY=25000, CHIME_MAX=2`）
- **去重**：`fired` 记 `slotId@boundaryTs`，localStorage `rr_fired` 持久化，3 天滚动清理。`rr_prog` 存进行中状态，`rr_done` 存完成状态。（`rr_err_on` / `rr_errextra` 是 v2.7.0–v3.2.1 错题层的遗留键、`rr_pick` 是 v2.3.0 遗留键，v3.3.0 起都不再读写，残留数据无害。）
- **暂停**：`state.paused` 表盘继续走但不响铃（`is-paused` 类降饱和度）。

### 后台提醒（核心能力，**尽量零授权**）

目标：挂着这个 tab，切到别的网站也能收到提醒。默认**不弹任何授权框**；首次解锁会顺带申请系统通知（用于 OS 级后台响铃），可拒绝，拒绝后仍靠页面内提示 + 切回前台补播。

- **驱动方式（关键）**：逻辑由 `setInterval(tick, 1000)` 驱动，**不能靠 rAF**——rAF 在隐藏标签页会被完全暂停，旧版一后台就彻底静音。rAF 现在只负责可见时的平滑秒针。
- **三条页面内感知通道**（`fireAlert` 同时触发；后台可靠出声另靠系统通知 + 切回前台补播，见下）：
  1. **声音**：WebAudio 三音叮当（E6→B6→E7），弹窗未关每 25s 重响、最多 2 次（≈50s 可听见窗口）。**⚠️ 后台标签页里 AudioContext 被浏览器强制 `suspended`，听不到声音**——这是提醒类应用的通病，不是 bug。**后台可靠出声靠②系统通知 + ③切回前台补播**（见下）。
  2. **Tab 标题闪烁**：`BASE_TITLE` ↔ `⏰ 到点啦 · 复习提醒`，每 1.1s 切换。
  3. **Favicon 变色**：canvas 画图标，告警时整枚转朱砂红（16px 下比小红点可见），关弹窗还原黄铜。
- **声音解锁**：Chrome 要求一次真实交互才允许 AudioContext 出声 → 未解锁时显示底部 `.gate` 提示条「点一下页面任意位置」，任意 pointerdown/keydown 即解锁（WebAudio 解锁，**不是授权**）。`rr_audio_unlocked` 只是「这台设备曾经解锁过」的历史标记 —— **v3.3.0 起闸门改看当前文档真实状态`audioRunning()`，每个新开的页面都需要一次手势**（浏览器的手势授权本来就是逐文档的），所以 gate 该提示就提示、绝不因为标志位提前 return。
- **系统通知（后台主力线索）**：`Notification` API 需要授权。**v2.9.2 起首次解锁即在用户手势内顺带 `requestPermission`**（不再只靠 `开通知权限` 按钮）。granted 后整点在后台也能 OS 级响铃 + 弹通知；若拒绝/不支持，退回页面内提示。按钮 `开通知权限` 仅在 permission=default 时显示，granted/denied 后自动隐藏。
- **切回前台补播（v2.9.2）**：`fireAlert` 在 `document.hidden` 时触发会把 `firedWhileHidden` 置真；`visibilitychange`/`focus` 回到可见时调 `replayChimeIfNeeded()`——清掉标记并重播一遍铃声（不新增弹窗项、不重弹）。这样后台那个「响过了但没声」的整点，人切回来能立刻听到。
- **使用纪律**：标签页不能关；建议右键标签 →「固定」。系统休眠 = 全停（10 分钟 GRACE 内可补响）。
- **为什么不上 Service Worker（v3.4.0 决策，别再翻案）**：SW 作用域**读不到 localStorage**，
  拿不到 `rr_done` → 它会提醒你已经做完的事；作息表还得在 SW 里再实现一遍，等于第二个真值源
  （本仓一贯单真源，见「休息日单真源」）。Push 还要后端 + 订阅授权，正面撞「尽量零授权」。
- **`.ics` 才是「标签页没开也要到达」的正解（v3.4.0）**：设置 → 数据留存 → 系统日历，
  导进手机/电脑日历即可，零权限零后端。`buildICS(scope, nowOverride)` 第二参数只给套件钉时刻。
  ⚠️ 三档条数（v3.11.0：**精简 5 = 眼操 2 + 背诵 3 / 标准 8 = 再加 13:30 默写 3 / 全部 16 = 再加听说 4 与突围 4** —— 全部档 = 14 个任务 + 2 条眼操提示，走 `FIRE_ALL`）
  必须与下拉标签、`ICS_SCOPES`、套件断言四处同源，写错一处就是一条假绿。
  日历**不知道你是否打勾**，所以默认只导到点必到的档 —— 这句诚实话要留在设置面板里。

### 表盘几何（12 小时制座钟，**勿回退 24h**）

- 12 在上(北) / 3 在右(东) / 6 在下(南) / 9 在左(西)，时针一天转两圈。`rad(h) = h/12 * 360°`，`h ∈ [0,12)`，0 = 正上方。
- **09:00 锚点的映射**：09:00 ↔ 位置 9，11:00 ↔ 11，15:00 ↔ 3，17:00 ↔ 5，19:00 ↔ 7（12h 表盘一天两轮）。第 `k` 桶（`slotHourOff=k`）在表盘的起始位 = `(WIN_START+k) % 12`；眼操菱形直接按 `EYE_HOURS[k] % 12` 落位。
- **活动环 `#band`（v2.4.0 的新时钟主体）**：12 段等宽圆弧（半径 156、`stroke-width:20`，落在 12 个数字 186 与进度弧 138 之间），**每段 = 1 小时**，按该段活动色着色（红 / 黄 / 绿）。当前段 `stroke-width:24` + `opacity:1`，其余 `opacity:.42`；段两端各留 `GAP=0.02`（小时单位）的视觉间隙。`renderBand(now)` 每 tick 只改 `stroke` / `stroke-width` / `opacity`。
- **现在的活动（v2.4.0）**：表盘下方 `.nowbar` 条（`#nowDot`/`#nowName`/`#nowTime`/`#nowLeft`）显示「当前活动 · 起止时间 · 还剩 MM:SS」，颜色 = 当前段活动色；非提醒时段 / 休息日显示对应提示 + 暖琥珀。另有 `.legend` 四格图例（黄 英语听说 / 绿 眼保健操 / 紫 背诵默写 / 灰 空档；v3.5.0 起红色随写作层除名）。
- 进度弧：外圈 `arcDay`（黄铜，当日总进度）+ 内圈 `arcHour`（**当前段活动色**，当前段进度）。
- 指针：时 104 / 分 152 / 秒 186（秒针带 34 尾），`setHand(len, tail, deg)`。
- 数字：12/3/6/9 大号 17px 700，其余 12px 400。60 个分钟刻度，整点加粗。

### 3D 实体（v2.5.0，**可 360° 旋转**）

表盘不再是一张平面图，而是一枚有厚度的黄铜实体。**SVG 表盘内容零改动**——它只是被搬到了正面上。

```
.dial-wrap   perspective:1100px; touch-action:pan-y; cursor:grab
└ .dial3d    transform-style:preserve-3d; transform:rotateX(var(--rx)) rotateY(var(--ry))
  ├ .d3-side  48 片黄铜板拼成的圆柱侧面（JS 生成）
  ├ .d3-back  translateZ(-9px) rotateY(180deg) · 黄铜背板 + 数字时间/当前活动
  └ .d3-face  translateZ(+9px) · 承载整个 <svg class="dial">
```

- **厚度** `T=18px`（`--dz:9px`，正/背面各推 9px）；**半径** `--r` 由 JS 按 `dial-wrap.clientWidth/2` 写入（`layoutDial3d()`，resize 时重算），**不要写死 px**。
- 侧面单片的变换是 `rotate(θ) translateY(calc(-1 * var(--r))) rotateX(90deg)`：先转到角度 θ、推到半径处，再把「高度」折成 Z 向深度。片宽 `--pw = 2πR/48`、片高 `--pt = T`。
- **旋转交互**：pointerdown/move/up 改 `--rx` / `--ry`；`--rx` 夹在 **±72°**（不让它翻过头变成上下颠倒），`--ry` 取模 360 可无限转。**双击复位**。`.dial-wrap{touch-action:pan-y}` → 触屏竖划仍可滚页面，因此只有鼠标指针（`pointerType==='mouse'`）才吃 `--rx`。
- 数字读数 `--ry` 为 0 时是正面；转到 180° 看到 `.d3-back` 的背板与数字时间。
- ⚠️ **绝对不要在 `.dial-wrap` / `.dial3d` / `.d3-side` 上加 `filter` 或 `opacity`**——它们是 grouping 属性，会强制 `transform-style: flat`，整个 3D 直接塌成平面。暂停/休息日的降饱和度改走 `--clock-dim` 自定义属性，**只由叶子节点**（`.d3-face` / `.d3-back` / `.d3-side i`）用 `filter:var(--clock-dim,none)` 消费。

### 交互

- 按钮：控件行 `暂停提醒` / `🔔 提示音` / `开通知权限`；工具栏 `历史` / `设置` / `关于`（内联 SVG 图标）；页脚 `#btnVer` 版本 chip；弹窗 `知道了` / `稍后提醒`；休息盖屏 `提前结束`（v2.0 删除了 `预览提醒` / `后台测试` + T/N 快捷键）
- **表盘拖拽**（v2.5.0）：横向拖动绕 Y 轴 360° 旋转，纵向拖动最多俯仰 ±72°；**双击表盘复位**到正面
- 快捷键：`空格`=暂停（焦点在 `BUTTON`/`A`/输入类控件或 `contentEditable` 上时交还给控件，抽屉打开时也不响应），`Esc`=按「休息覆盖层 → 抽屉 → 提醒弹窗」的优先级逐个关闭
- 弹窗：「知道了」（停铃+标记进行中）/「稍后提醒」（`snoozeMs()` 后重弹，toast 内 8s 窗口可撤销改为知道了），无 ✓ 按钮；**v3.3.1：弹窗永远在最上层（z 210 > 抽屉 140 / 休息盖屏 200），弹出来时自动收起抽屉**
- 数字读数：24h 制 `HH:MM:SS · 周X · M月D日`（表盘是 12h，数字读数用 24h 消歧 AM/PM）
- 窗口外 `body.is-off` 显示横幅，文案仍是两个口径（都是 `renderText()` 里的常量）：`OFFBAR_OFF`「🌙 非提醒时段 21:00–09:00 · 表盘照走 · 10:00 开工」与 `OFFBAR_WRAP`「🌙 21:00 收工 · 今日档已排完 · 明日 10:00 开工」（默写 13:30 已在窗口内，窗口外不再有任何任务）（21:00–21:59 用后者）。
  ⚠️ 两档**不许合并**：v2.9.1 立这条是为了不说假话（当时 21:00 那一小时真的会响收工眼操）；v3.5.0 删掉收工眼操后，「21:00 起不响」已经成立，但「今天收工了」与「今天还没开工」仍是两件事 —— 合并会把「做完了」说成「还没开始」。
- **v2.4.0 删除了 `#picks` 今日 3 科点选区** —— 当时六科每天全写、无选择余地，点选机制整体移除（连带 `todaySubjects` / `rotationSubjects` / `pickCount` / `btnRot` / `rr_pick`）。**不要重新引入「自动/手动决定今日科目」**。（v3.5.0 起写作层整体下线，`SUBJECTS` 只剩默写用到的语 / 英 / 政三科 —— 「不点选、由作息钉死科目」这条结论不变。）

### 视觉系统

深夜自习室·黄铜座钟：`--ink #100c08` 墨黑 + `--brass #c9a227` 黄铜金 + `--parch #f4ecd9` 羊皮纸 + `--cinnabar #b03a2b` 朱砂红。**三类活动色在 JS `ACT` 里，CSS 变量只是同值镜像**：

| 变量 | 值 | 含义 |
|---|---|---|
| ~~`--c-write`~~ | ~~`#c14438`~~ | 红 · 科目写作 —— **v3.5.0 随写作层删除**，红色不再是活动色 |
| `--c-lsn`   | `#d9a520` | 黄 · 英语听说 |
| `--c-eye`   | `#5f9e5a` | 绿 · 眼保健操 |
| `--c-rest`  | `#c48a3e` | 暖琥珀 · 休息日 / 非提醒时段提示 |
| `--c-rec`   | `#8d7ad6` | 紫 · 背诵默写（`ACT.rec`，v3.1.0） |
| `--c-wd`    | `#5a9ec9` | 天青 · 单词突围（`ACT.wd`，v3.10.0） |

**六科不再各有专色**（v2.4.0 起；原 `SUBJECTS[].color` 与 `--c-cn/--c-en/--c-pol` 已删除）——颜色只按**活动类型**编码，科目名只出现在文案里（写语文 / 写数学 …）。字体系统回退（PingFang SC / Songti SC / Georgia / Courier New）。详见记忆 `review-reminder-visual-system`。

⚠️ **朱砂 `--cinnabar #b03a2b` 不是活动色**（三类活动色只有黄 / 绿 / 紫）：它只留给签名位与 `miss`（到点未打勾）。
它表达的是**状态**而不是**类型**，所以**不进图例**（图例只讲活动类型，混进去就把两套语义搅在一起了）。
miss 的**文字**用朱砂必须混羊皮纸（同规则⑲：纯朱砂对卡片底只有 3.5:1 上下）。

**不要回退**：① 24h 表盘（数字反直觉）；② 圆形进度环/滴定管（旧版，已废弃）；③ 朱砂红铺面（仅签名位）；④ 用 rAF 驱动提醒逻辑（后台必然静音）；⑤ 午夜锚点（现在是 09:00 锚点 + 21:00 收工）；⑥ 旧 TASKS 数组结构（现在是 `SLOTS` / `LSNS` / `RECS` / `WDS` / `DICTS` 五张表 + `ALL` 派生 + `ACT`，无 `todaySubjects()` / `todayWriteEnds()` 派生）；⑦ **重新引入「今日科目点选 / 自动轮转」**（v2.4.0 起科目由作息钉死，无选择余地）；⑧ 按科目上色（颜色只按活动类型：黄听说 / 紫背诵默写 / 青突围 / 绿眼操）；⑨ 把「英语一轮复习书」加回来（v2.4.0 明确删除）；⑩ 把表盘做回平面，或在 `.dial-wrap`/`.dial3d`/`.d3-side` 上挂 `filter`/`opacity` 压暗（会塌掉 3D，用 `--clock-dim`）；⑪ 给 3D 引入 three.js / model-viewer 等外部库（本仓以「零依赖 + 完全离线」为底线）；⑫ **把 09:00–10:00 空档又塞回任务**（v2.9.0 起听说从 10:00 起跑、v3.10.0 的三方轮换也从 10:00 起跑，09 点那格真的是空的，现在条就该显示空档语义；v2.8.2 的「空档由听说段领读」已随节奏前移一并撤掉）；⑬ **把三张轮换表合并成一张或塞回 `SLOTS`**；⑭ **把 `g-lsn` / `g-rec` / `g-wd` / `g-dict` 当死代码删掉**（v3.12.1 实踩：它们在 CSS 里一条规则都没有，但 `verify_hourly.py` 有 8 处断言靠它取格子，删了套件静默归零）；⑮ **删 `restTickN`**（同族：应用侧不读，但 `verify2_hourly.py` ⑱b 靠它断言「休息秒表每秒恰好一响」，滴/答在音频层采不到声，计数器是唯一抓手）；⑯ **把 `.wd` 用作分组 chip 的类名**（v3.12.1 实踩：与抽屉星期按钮 `.wd` 撞车，`width:36px;height:32px` 把 chip 压扁 —— 同型于㉚的 `.sec` 撞车，抽屉系一律 `d*` / `w*` 前缀）；⑰ **用整块 `opacity` 压暗含文字的容器**（v3.12.1 实踩：`body.is-rest .ledger{opacity:.85}` 让 `--muted-2` 从 4.77 掉到 3.81:1，跌破 AA。要压就只压色块）；⑱ **在渐变面上用两档灰做文字层级**（v3.12.1 实踩：12 数字的小号款 `#9c8b6d` 在羊皮纸渐变中段只有 2.68:1 —— 渐变面上必然有一档不达标，层级要靠字重）；⑲ **把「纯活动色对比度不足」当成通用纪律**（v3.12.1 实测：四色全 ≥ 4.90:1，那条纪律只针对朱砂 `#b03a2b` 2.90:1 与已下线的写作红 `#c14438` 3.45:1）（v3.10.0 起它是「背诵 → 听说 → 单词突围」三方轮换，但三张表 = 三行 = 三色；塞进 `SLOTS` 会破坏「每桶只做一件事」，也会改掉活动环的锚点色）；
⑭ **把休息日、活跃窗口之类「可配置项」的文案写死在 HTML / 注释里**（v3.0.1 踩过：休息日改成可配置后，副标题 chip、`.restbar`、`.nowbar` 三处仍是写死的「周三六休 / 周三周六不工作」，用户改成周日休后界面继续撒谎）。一律走 `offDaysChip()` / `offDaysSentence()` 单一来源；
⑮ **给同一份状态开两份真源**（v3.0.1 踩过：休息日曾经是 `state.offDays` + `OFF_DAYS`，靠 4 处手写同步维持）。状态只留一份，读的地方直接读它；
⑯ **让回归套件依赖真实星期 / 真实时钟**（v3.0.1 踩过：休息日默认周三/周六，套件跑在周三会因 `isOffDay()` 整日短路而假红一片）。套件必须在 `<head>` 里抢先写 localStorage 把环境钉死；
⑰ **靠手写第二份版本号**（页脚手写 `v3.0.0` + JS `APP.ver` = 升版本必漏一处）。版本号只从 `APP.ver` 渲染；
⑱ **把「宽度够不够」交给固定 px 去赌**（v3.0.1 踩过：紧凑网格断点定 380px，390/412/430 全落缝里，溢 +20）。
   支配约束是「**标签宽度 ≤ 格子宽度**」—— 标签是内容、撑得住 min-content，所以要么让格子由 `1fr` 撑开，
   要么按标签宽度反推列数；别把 `.sbtn` 写成固定 px 就以为安全；
⑲ **在应用文字上直接用高饱和活动色**（v3.0.1 实测：当时的写作红 `#c14438` 对卡片底只有 3.54:1，AA 要 4.5；v3.5.0 换到背诵紫那两小时实测 `#nowName`/`#nowTime` 5.03:1，达标）。
   活动色只用于**边框 / 填充 / 色块**；要在文字上用，必须混羊皮纸（`color-mix(in srgb,var(--box-c) 78%,var(--parch))`）；
⑳ **用 emoji 当图标**（依赖系统字体，缺字时渲染成实心圆点 —— 本机 headless 实测 📊 变成了一个圆）。工具栏图标走内联 SVG；
㉑ **把「错题精炼」层加回来**（v3.3.0 按用户要求整体删除，见上「错题层已删除」条）。
㉒ **再给「遮罩 / 抽屉 / 休息盖屏 / 提醒弹窗 / 轻提示」这五层随便排层级**（v3.3.1 踩过两套：弹窗压在
    休息盖屏与抽屉之下 → 整点提醒看不见、要点两下）。现役唯一顺序：**遮罩 130 < 抽屉 140 < 休息盖屏 200
    < 提醒弹窗 210 < 轻提示 220**，且 `fireAlert` / `openRestOverlay` 都会先收抽屉、
    `checkFire` 在弹窗开着时让休息档顺延（不记 `fired`）。
㉓ **让两个语义无关的元素共用同一个类名**（`.sec` 既是抽屉分组又是次按钮修饰符，实测把「暂停提醒」
    撑得比邻居高 16px、弹窗两个按钮错开 8px，两轮截图复核都没看出来）。抽屉系一律 `d*` 前缀（`.dsec/.dbody/.dhead/.dbtns`）。
㉔ **把外部数据直接拼进 `innerHTML` 或直接当配置用**（导入的 JSON 是外部输入：`offDays:[9]` 会让界面
    印「周undefined休」，未转义的 `e.d` 是注入口子）。凡 `innerHTML` 拼接一律 `esc()`，凡导入一律逐字段校验。
㉕ **只把「弹窗关掉」当成「它不存在」**：`.alert` / `.restcov` 必须 `visibility:hidden`（不是只把 opacity 归零），
    否则关闭状态仍能被 Tab 选中、读屏会念出一个看不见的 `alertdialog`。
㉖ **给作息表加第二种时间基点**（v3.5.0 已收口成 `dayMin` 一种）：一旦再出现「距锚点的小时数」这类字段，
    `slotStartTs` / `.ics` / 统计 / 补响就得各写一遍换算，等于四处真值。要非整点的时刻就写 `dayMin`（11:30 = 690）。
㉘ **把「到点未打勾」退回成只靠颜色、或让它进 `done` / `prog` 表**（v3.6.0）：`miss` 是**派生视觉态** ——
    判据只有「时钟 + `done`」，不落盘、不进 `getSlotState()`；一旦落盘，「换个标签页看历史」就跟着变语义。
    也不许在休息日 / 10:00 之前标它（那是撒谎），不许只用红色表达（色盲看不见 → 必须同时给角点与 aria 文案）。
    另：`.sbox` 的 `--box-c` 是 **inline style**，**类规则里覆写它无效** —— miss 的朱砂一律写字面值。
㉚ **把「今日结算」做成会改数据的操作**（v3.9.0）：它是**派生视图** —— 不落盘、不动 `done` / `prog`、
    不写事件日志。也别把它改成常驻面板（它的价值就在「20:30 主动找你」），
    更别删掉 20:30 那个 `!alertOpen` 让位条件 —— 20:30 同时是听说第 4 段，两个会抢同一秒。
    ⚠️ 也别让「手动翻开」变成「自动弹第二遍」（v3.10.1）：20:30 之后从页脚翻过就记
    `fired['report@…']`（这一档看过了），否则关掉后下一秒 `checkFire` 又推同一张上来。
    **自动路径仍然不记** ——「让位不是丢弃」那条只对「没看过」成立。
㉛ **把动效纪律当成「有 @media 就行」**（v3.10.1）：`prefers-reduced-motion` 那条规则必须覆盖
    **每一个** `animation` / `transition` 的主体，漏一个就是漏一个 —— 原来就漏了
    `.sbox.miss.prog` 的 **infinite** 朱砂脉冲（与 `.sbox.prog` 同族，却只关了一半）。
    ⚠️ 关 `.card>*` 的动画时**必须同时写 `opacity:1`**：它的初值是 `opacity:0`，
      只写 `animation:none` 会让整张卡片永远不显示。这是最容易被漏掉的半句。
    ⚠️ `.drawer` 只准砍 `transition`、**不许**覆写 `transform` —— 它靠 `translateX(102%)` 移出屏幕。
    ⚠️ **CSS 的 `@media` 管不到 rAF**：秒针的 60fps 连续扫动要在 JS 里判（`reduceMotion()`），
      且降级后必须由 `tick` 驱动 `paintClock()` —— 少这一句指针当场冻住；
      毫秒也要归零，否则每秒 tick 抓到的毫秒是随机的、指针在两格间随机抖。
㉜ **让入场动画把加载后的第一秒吃掉**（v3.10.1）：`.card>*` 的 stagger 是 0.045s 一档、0.60s 到齐。
    这是一天要瞄几十次的一屏，编排要快 —— 步进再大就从「看层次」变成「等页面」。
    但也不要把那 12 条 `:nth-child` 收成一条无延迟的规则：自上而下的次序是这一屏唯一的编排动作，
    删了就只剩「啪」地一起出现。
㉞ **让「打开时的 focus()」打在还不可见的元素上**（v3.11.0）：可见性过渡写成
    `transition:opacity .3s ease,visibility .3s` 时，`visibility` 作为离散属性要等到
    过渡中点（150ms 上下）才翻转；而打开时的 `focus()` 只等 0~80ms ——
    于是 `focus()` 静默失败（`activeElement` 停在 `BODY`），`aria-modal="true"` 的四层
    里焦点一次都没进去过，键盘与读屏用户被留在背后被盖住的页面上。
    ✅ 正确写法（四层 `.alert` / `.report` / `.restcov` / `.drawer` 一致）：
      基态 `visibility 0s <dur>`（显示方向立刻可见），`.show` 里再写 `visibility 0s 0s` 覆盖
      （隐藏方向仍等淡出走完，动效不丢）。**这两处是一对，改一个必须改另一个。**
    ⚠️ `prefers-reduced-motion` 块里那条 `.drawer{transition:visibility …}` 必须同时命中
      `.drawer.show` —— 否则 `.show`（0,2,0）会把手感改回来，低动效设置静默失效。
    两套断言各配一条：一条读 CSSOM 查四层基态，一条真开一次结算查「立刻可见 + focus 生效」。
㉝ **把「要做的事」和「要计数的事」混成一张表**（v3.11.0）：眼操是**要提醒但不打勾**的那一类，
    所以本仓有**两张**清单 —— `ALL`（要打勾的 14 件，管分母 / 账本 / 打卡条 / 结算）与
    `FIRE_ALL = ALL.concat(EYE_TIPS)`（要到点提醒你的 16 件，管 `checkFire` / `catchupMissed` / `.ics`）。
    ⚠️ 新写任何「遍历全部时刻」的代码前，先问一遍「我要的是哪一种」：
      抓 `ALL` 会让眼操不响，抓 `FIRE_ALL` 会让分母多出 2 格。两处都已各配断言。
    ⚠️ 也别把眼操加回 `ALL` 来「简化」—— 那会让账本多出两个**永远不打勾的格子**，
      打卡条 / 今日结算 / 完成率的分母全跟着错。
㉙ **把账本退回「一组一张卡片 + 横排方格」**（v3.8.0）：账本是**一条** 09:00–21:00 的时间轴，
    顺序即一天的顺序，这是用户要的核心（原来四张卡片各自横排，交错节奏只能靠脑补）。
    也别把空档刻度（07/08/09/21）变成任务、给它复选框或把它算进 `ALL` —— 它是刻度，不是待办。
    更别为了「省高度」砍掉行或改成多列：轴一旦断掉，09:00→21:00 的「一天」就不成立了。
㉗ **把格数、条数写进文案**：`ALL` / `DAY_TOTAL` 是分母的唯一真源。历史上「结算脚注写死应做 27」「`.ics`
    下拉标签与 `ICS_SCOPES` 各写一份条数」「副标题 chip 说着已下线的层」都属同类 —— 文案要么取常量，
    要么由套件精确比对整串（`indexOf('7')` 会被「17」蒙过去，v3.5.0 已改成全串比对）。

### 验证（确定性，不靠看图）

**现役套件在仓库内**（Python 脚本，用 `python` 跑，不是 node）：`python tools/verify_hourly.py`（**103** 条 DOM 断言 + `node --check` + 运行时错误扫描）、`python tools/verify2_hourly.py`（注入 `window.__T` 钩子的**触发集成 141 条**）。临时产物只进系统临时目录，不落仓库。
> ⚠️ **加完断言必须跑一遍把这两个数字改准**（v3.10.1 从 94 / 133 加到 103 / 141）。文档里的条数撒谎过一次（写着 94 条、实际早已不止），读的人会拿它当「套件覆盖到哪儿」的判断依据。

> ⚠️ **套件必须钉死「今天不是休息日」（v3.0.1 惨痛教训）**：休息日默认周三/周六，且任何断言都建立在
> 「现在是工作日」之上。套件若跑在周三或周六，`isOffDay()` 会整日短路 —— `checkFire` 不响、现在条说「休息日」、
> `nx-*` 全是「休息日」，**几十条断言集体假红**（本次实测 verify2 假红 16 条、verify1 假红 4 条，全是假阴性，
> 一度让人以为改了 v3.0.0 就把触发层改坏了）。
> 修法：在 `<head>` 里**抢先**写 `localStorage.setItem('rr_offdays', <今天以外的某一天>)` —— 必须在主脚本之前跑，
> 所以注入点是 `<meta charset="utf-8">` 而不是 `</body>`。两套脚本都这么做，并在开头打印种子与今天。
> 通用规律：**任何「按真实时钟分叉」的断言，都要先把时钟钉死**，否则套件会随日历翻脸。

### UI / 可访问性的量化审计（v3.0.1 新增，别再靠盯截图）

⚠️ **本机 `chrome --headless --screenshot` 不可用**：页面里有无限 `requestAnimationFrame`，
与 `--virtual-time-budget` 互相顶住 → 单次截图能挂 15 分钟以上（实测）。`--dump-dom` 反而正常。
**改用 CDP**：`chrome --headless=new --remote-debugging-port=9222 --user-data-dir=<tmp> about:blank`（后台常驻），
再用 Node 22 自带的全集 `WebSocket` 驱动（**零依赖**，不需要 puppeteer）：
`Page.navigate` / `Runtime.evaluate` / `Page.captureScreenshot`。`Emulation.setDeviceMetricsOverride` 换宽度。

必查四项（都能量化，不要凭感觉）：

1. **横向溢出**：遍历 `.stage/.card/.ledger/.tlhead/.sgi/.tl/.sbox/.tlrow/.stitle/.ctrl/.credit/.tabs/.dbody`，
   断言 `scrollWidth - clientWidth <= 1`。**要在 320→1280 扫一遍**，断点缝里的机型最容易漏。
2. **对比度**：卡片是半透明渐变 + `backdrop-filter` 叠在照片上，**按设计稿推算是不准的**。
   做法：CDP 截一小块纯背景区域（用 `.card` 的左右内边距条带）→ 把 base64 塞回页面 →
   `new Image()` + canvas `getImageData` 读真实 8 位像素 → 求均值做底色 → 再对每个元素的 `computed color` 算 WCAG 比值。
   ⚠️ **`color-mix()` 的 `getComputedStyle` 结果序列化形式不定**（可能是 `oklab(...)`、`color(srgb 0.68 0.09 0.05)` 0–1 浮点，
   也可能 `rgb(0.43,0.66,0.72)`）—— 用正则抠数字会算出 1.20 这种假值。**唯一可靠归一化：填 1×1 像素再 `getImageData`。**
3. **触控目标**：所有 `button` 的 `getBoundingClientRect()` 宽高都 ≥ 24px（WCAG 2.5.8）。
4. **内容裁切**：标签元素宽度 ≤ 所在格子宽度；字号 ≥ 8.5px（低于这个在手机上是读不清）。

> 本机实测底色 `rgb(32,24,14)`（最亮处）—— 改任何中性色/活动色的文字用法后，重跑一次这个脚本即可回归。
> **v3.3.1 实测底色**：卡片 `rgb(33,24,15)`、抽屉 `rgb(33,27,20)`、弹窗 `rgb(33,26,19)`、
> 休息盖屏 `rgb(9,6,4)`。**同一段中性色在抽屉里比在卡片上低约 0.2 个比值**——`--muted-2` 定档要按抽屉量。
> ⚠️ 两处**测量假象**，不要去「修」：① 自绘不透明底色的元素（`.btn.pri` 深字压黄铜）拿容器条带算对比度必然得 1:1；
> ② `.bar .bd` 日期标签在 ≤341px 会把 `.bar` 的 scrollWidth 撑出 +2px——标签居中、邻位是空档，
>    既不裁切也不重叠，`.bars` 容器本身不溢出。断言只查**容器**，别查格子。

- `chrome --headless --dump-dom --virtual-time-budget=2000 http://127.0.0.1:PORT/public/index.html` → grep `#nums` 里 text 内容应为 `1 2 3 4 5 6 7 8 9 10 11 12`。
- **桶制必查（v3.11.0 口径）**：`EYE_TIPS.length===2`、`LSNS.length===4`、`RECS.length===3`、`WDS.length===4`、`DICTS.length===3`、`ALL.length===DAY_TOTAL===14`、**`FIRE_ALL.length===16`**；`SLOTS_BY_HOUR` 覆盖桶 **0–11**（0 = 空档 `IDLE_SLOT`，1..11 桶桶有着色，少一桶 `renderNow` 就读到 `undefined`）；**背诵 10/13/16，听说 11/14/17/19，突围 12/15/18/20，默写 13:30×3（唯一的半点任务，`DICT_MIN===810`），眼操 14:00/20:00（提示层，不在 `ALL` 里）**；桶色 = `i r l w r l w r l w l w`；账本时间轴 **18 行** = 14 任务 + 2 眼操提示 + 2 空档刻度（09/21），按 `.sbox.g-lsn / .g-rec / .g-wd / .g-dict` 数到的格子数 4 / 3 / 4 / 3，且 **`.sbox.g-eye` 必须是 0**；活动环 12 段且**环上无绿**。
- **21:00 必查（v3.5.0 改口）**：`hourBucket()` 在 21:00–21:59 返回 **-1**（桶 12 与收工眼操一起删除，与 `inWindow()` 同口径）；横幅仍走 `OFFBAR_WRAP` 收工档（见「窗口外横幅」条），但那一小时**不再响任何提醒**；表盘活动环恒为 12 段（桶 0–11），眼操菱形 2 枚落在位 2 / 8。
  ⚠️ 回归套件里「21:00 → 无提醒」与「21:05 横幅 = 收工口径」是两条**互相校验**的断言：只改文案不改触发（或反之）会立刻红一条。
- **运行时错误必查（本次踩过）**：headless 渲染时加 `--enable-logging=stderr --log-level=0`，grep `CONSOLE` 里有无 `Uncaught / ReferenceError / TypeError`。**纯语法检查 `node --check` 抓不到函数被整块删掉**——本次 `isOffDay` 被误删，语法照样通过，只在浏览器里炸。改完几何/渲染区块后必须跑这一步。
- **测试钩子纪律（v2.8.0 补）**：主脚本是 `(function(){…})()` 的 **IIFE**，`SLOTS` / `LSNS` / `RECS` / `DICTS` / `ALL` / `SLOTS_BY_HOUR` / `ACT` 都**不是全局**——断言里直接写 `SLOTS.length` 会 `Uncaught ReferenceError`，整段断言脚本被打断，**表现为「一条 @@ 输出都没有」**。纯 DOM 断言放 `verify_hourly.py`；要断言内部状态必须在测试副本里注入 `window.__T` 钩子（`verify2_hourly.py` 的做法）——**改内部变量后同步钩子的暴露清单**（v2.8.0 起含 `LSNS`）。
- **⚠️ `window.__T` 挂变量是快照值（v2.9.2 实战）**：在 `})();` 前注入的对象字面量里写 `firedWhileHidden:firedWhileHidden` 只捕获注入时刻的值，闭包变量后续变化读不到 → 断言假阴性。读实时闭包状态必须挂**函数 getter**：`getFiredWhileHidden:function(){return firedWhileHidden;}`。后台行为用 `Object.defineProperty(document,'hidden',{get:function(){return _hidden;},configurable:true})` 模拟；注意 `visibilitychange` 处理器会再跑一次 `checkFire(new Date())`——测试 dispatch 前要临时关掉会踩到真实时钟边界的开关（如休息 20min 网格）才能确定性。
- 边界必查：`currentHourOff()` 在 09:00 前 / 21:00 起 / 休息日必须返回 **-1**（不许响、不许高亮）；20:00 档是末档眼操整点（20:30 还有听说第 6 段），21:00 起没有任何任务到点（`hourBucket` 上界 11）。`nextSlotBoundary` 在 19:30 对听说行应返回**当日 20:30**（不是明日 10:00），对背诵行在 10:30 返回**当日 11:00**。
- **错题层已删除（v3.3.0）**：`ERS` / `offMin` / `slotBoundaryMin` / `errStats()` / `todayErrExtra()` / `rr_err_on` / `rr_errextra` / `.lgrid.compact` / `#btnErr` / `#lg-err` **在现役代码与文档里应零命中**（历史版本日志除外）。对应断言已从两套套件移除，改为「页面里不该再有它的任何痕迹」。
- **触发合并必查（v3.12.0 计数已更新）**：**13:30 弹 3 项**（三科默写并列，标题「3 件事都到点了」）；09:00 / 09:30 / 10:30 / 11:30 静默（半点除默写外无任务）；10:00 **1 项**（背诵 · 晨间，标题「到点啦」）；11:00 **1 项**（听说第 1 段）；12:00 **1 项**（突围 P1）；13:00 / 16:00 背诵占整点；**14:00 2 项**（听说第 2 段 + 眼保健操提示 —— 眼操不打勾，但到点照样弹）；19:00 听说第 4 段；**20:00 2 项**（突围 P4 + 眼保健操提示）；同一分钟重复调用不重弹；**21:00 / 21:20 静默**。
- **背诵默写必查（v3.12.0）**：13:30 默写必须响（dayMin 语义，不能被 hourBucket 闸门拦掉），且**不占整点桶**（`SLOTS_BY_HOUR` 无半点键）；13:05 响背诵（午后）、17:05 响听说第 3 段；**20:30 静默**（当天最后一件事是 20:00 的突围 P4 + 眼操提示）；10:30 静默。
- **补响必查（v3.2.1 / v3.3.1 计数）**：清空 `fired` 后 `catchupMissed(10:25)` 应弹 10:00 全档 **1 项**且标题含「错过了」；**断言前必须先判弹窗 `show` —— `dismissAlert()` 不清 `#alertList`，只数列表长度会把上一段的残留算成本次补响（假绿）**；
  再调不重复弹（fired 去重）；10:35 不弹（10:00 已响、10:30 在 GRACE 内不越界抢）。
- **休息倒计时必查（v3.1.0）**：09:00 打开覆盖层且**不走弹窗**、同档不重开、09:20 新档、开关关掉不开、21:10（窗口外）不开；覆盖层触发记 `rest@ts` 进 `fired`、事件日志 act=`rest`。
- 颜色必查：表盘活动环 12 段 `stroke` 只取 `#d9a520 / #8d7ad6 / #5a9ec9 / #8a7d66` **四值**（黄听说 / 紫背诵 / 青突围 / 灰空档）—— **绿已不在环上**（v3.11.0 眼操退出活动环），`#5f9e5a` 只出现在 `#eyes` 那两枚菱形里；`ACT` 与 CSS 变量的对应是 `--c-lsn / --c-rec / --c-wd / --c-eye`，空档灰 `#8a7d66` 只存在于 `ACT.idle`（无 CSS 变量）。
- 现在条必查：`.nowbar` 有 `#nowName` / `#nowTime` / `#nowLeft`；在窗口内应为当前段 `a1` + 起止时间 + `还剩 MM:SS`。**09:00 空档整点（v2.9.0）**：空档那一小时现在条显示「空档 · 刚到 · 安顿 · 准备」即可——听说从 10:00 起，09 点真的没任务（v2.8.2 的「听说领读」已废除）。
- 后台可用性必查：确认主循环是 `setInterval` 而不是 rAF；隐藏标签页下 `setInterval` 被节流到 ≥1s 属正常（小时级提醒无影响）。
- rAF 平滑秒针必查：grep `requestAnimationFrame(frame)` ≥1 确认 rAF 循环已落地；`checkFire` 必须在 `setInterval(tick, 1000)` 内（不在 `frame()` 内），否则后台标签页 rAF 暂停会导致提醒静音。
- 毫秒精度必查：`renderHands` 和 `renderArcs` 均含 `getMilliseconds()`；`renderText` 有 `elClock.textContent!==s` 防护（避免 60fps 冗余 DOM 写入）。
- 三态必查：`getSlotState()` 返回 `pend`/`prog`/`done`；`rr_prog` localStorage 键存在且可读写。
- **页脚分子必查（v2.9.1）**：勾一个「英语听说」格 → `#lc-lsn` 变 1 且页脚出现 `今日 <b>1</b>/14`。**`todayStats()` 必须只遍历那张 `ALL`** —— 只遍历 `SLOTS`（v2.8.0–v2.9.0 的实际写法）会让分母 20 的分子**封顶 9**，听说那 11 格打勾后页脚纹丝不动。⚠️ 反向的坑（v3.11.0）：**别改成遍历 `FIRE_ALL`** —— 那会把 2 条眼操提示算进分母，页脚永远差 2 格打不满。（v3.3.0：错题层删除后页脚只剩「今日 N/14 · M 进行中」，不再单列错题。）
- **21:00 横幅必查（v2.9.1）**：21:00–21:59 的 `.offbar` 必须是**收工口径**（「21:00 收工 · 做最后一组眼保健操 · 之后不再响铃」）—— 这一小时 `hourBucket()` 返回 12，`checkFire` **仍会响**收工那组眼操，所以原文案「非提醒时段 · 不响铃」是假话（与 v2.6.0 修掉的「休息日 + 非提醒时段」叠 banner 同类）。22:00 之后回到「非提醒时段」口径；休息日由 `body.is-rest .offbar{display:none}` 整日压倒。
- **空格键必查（v2.9.1）**：焦点在 `button` / `a` 上时空格**不能**触发暂停（要交还给控件本身）——`keydown` 处理器必须放行 `BUTTON`/`A`；焦点在页面空白处（`body`）时才当快捷键。断言方式：`btnSound.focus()` 后派发 `keydown{code:'Space'}`，`state.paused` 不应变化。
- **弹窗合并必查（v2.9.1）**：弹窗**没关**时下一档提醒到点 → 新项按 `key` 去重后**并入**旧项（`fireAlert` 开头那段 `alertOpen && currentItems.length` 分支），不是用新列表整体覆盖。断言：10:00 弹窗（1 项）不关，再 `checkFire(11:00)` → 列表变 2 项。
- **后台补播必查（v2.9.2）**：`window.__T.getFiredWhileHidden()` 在 `document.hidden=true` 下 `checkFire(10:00)` 后应为 `true`、弹窗仍在；`dispatchEvent(new Event('visibilitychange'))` 切回前台后应为 `false` 且弹窗不丢、**项数与切走前一致**（v3.3.1：别再写死具体项数 —— 处理器里还有一次按真实时钟的 `checkFire`/`catchupMissed` 再入，写死数字等于让断言随「套件是几点跑的」翻脸；测试里 dispatch 前 `paused=true` 把它挡掉）。`audioUnlocked` 只是历史标记，**闸门是 `audioRunning()`**；`unlockAudio` 在 permission=default 时应 `requestPermission`。
- 弹窗必查：弹窗有「知道了」和「稍后提醒」两个按钮，无 ✓ 按钮；稍后提醒 toast 有「改为知道了」撤销按钮（`undo-btn` 类，8s 自动消失）。
- 删除项必查（v2.4.0）：全仓 grep `英语一轮` / `ENG_COLOR` / `todaySubjects` / `rotationSubjects` / `todayWriteEnds` / `rr_pick` / `#picks` / `pchip` 应**零命中**（`rr_pick` 仅允许出现在本文件的「遗留键」说明里）。
- **3D 必查（v2.5.0）**：`.d3-side` 子元素数 = **48**；`--r` 由 JS 写入且 ≈ `.dial-wrap` 宽度的一半；`.dial-wrap` / `.dial3d` / `.d3-side` 的 CSS 里**不得出现 `filter:` 或 `opacity:`**（grep 校验，否则 3D 会塌）；`layoutDial3d()` 在 `resize` 时有重算；`--rx` 有 ±72 夹紧。
- 页脚 / 按钮文案改完 grep 一遍 `Test Run|TODO|FIXME|预览提醒|后台测试|每周必刷` 确认无残留旧话术。
- **落盘按「操作」不按「快照」（v3.4.0）**：带删除的变更（打勾 / 撤销）一律走 `persistKey(map, lsKey, key, on)` ——
  先回读 localStorage，只动这一个键。`saveKeys(obj, lsKey, merge)` 默认**并集**（给导入合并用），
  只有显式 `false` 才整表覆盖。⚠️ 别把 `persistKey` 改成「两表求并集」：并集会让另一页的**撤销**被旧快照复活。
- **`done` / `prog` / `fired` 不许重指对象（v3.4.0）**：清空一律 `clearMap()` 逐键 delete。
  重指会让 `window.__T` 挂的引用变成陈旧快照（`clearRecords` / `factoryReset` 曾踩）。
  读实时状态用 getter：`getDone(k)`，别 `T.done[k]`。
- **多标签页同步必查**：注入 `rr_done` 后 `dispatchEvent(new Event('storage'))`（手工挂 `.key`）→
  `getDone(key)` 为真、`.sbox.g-write.done` 数到 1、页脚 `#stat` 分子跟上；`rr_theme` 这类无关键不得触发。
- **完成率必查（v3.4.0）**：`dayNet()` = done − undo（2 勾 1 撤应得 **1**，别写成 2）；
  `dayTotal()` 休息日 = 0、工作日 = `DAY_TOTAL` = 14；`dayDueToday()` 在 05:00 = 0、07:00 = **3**
  （13:30 默写的 3 格用 dayMin，不吃 09:00 锚点）、23:59 = 14。分母三处同源：`todayStats().total` / `DAY_TOTAL` / `.ics` 全部档。
- **眼操提示层必查（v3.11.0）**：`EYE_TIPS.length===2` 且每条 `tip===true`；`ALL` 里
  **一条 `type==='eye'` 都没有**、`FIRE_ALL.length===ALL.length+2`；时间轴上
  `.tlrow.tipeye` 恰好 **2** 行、且 `.tlrow.tipeye .sbtn` 恰好 **0** 个；
  `checkFire(14:00)` 与 `checkFire(20:00)` 各弹 **2 项**（任务 + 眼操提示）。
  ⚠️ 改动 `EYE_TIPS` / `ALL` / `FIRE_ALL` 三者关系时，上面五条一起过 —— 少一条就会
  要么「眼操不响了」，要么「分母多出 2 格」（见不变量㉝）。
- **动效纪律必查（v3.10.1）**：`prefers-reduced-motion` 那条 `@media` 里必须有 `.card>*`（且**带 `opacity:1`**）、
  `.gate.show`、`.halo::after`、`.sbox.prog .sbtn`、`.sbox.miss.prog .sbtn`、`.replist .rbar i`、
  `.dial3d`、`.drawer`（且 `.drawer` 的 `transform` **不得**被覆写）；`.card>*:nth-child(12)` 的
  `animation-delay` 必须 >0 且 ≤0.6s。断言**读 CSSOM 的规则内容**，不查「有没有 @media」——
  原来那条 `@media` 一直在，漏的是它里面的规则，只查存在是抓不到的。
- **覆盖层可见性必查（v3.11.0）**：`.alert` / `.report` / `.restcov` / `.drawer` 四层基态的
  `transition` 里，`visibility` 那一段必须是 `0s <dur>`（不能是 `visibility .3s`），
  且 `.show` 里有 `visibility 0s 0s` 覆盖；`@media (prefers-reduced-motion)` 里的 `.drawer`
  覆盖要写成 `.drawer,.drawer.show`。**行为也要查**：打开结算后立刻
  `getComputedStyle(...).visibility==='visible'` 且 `focus()` 真的把 `activeElement` 移进层里
  （这两条都在套件里，别只信结构断言 —— 这条缺陷结构看着完全正常）。
- **`.ics` 必查（v3.4.0）**：钉死 `new Date(2026,8,19,12,0,0)` 后 `buildICS(1..3).n` = 5 / 8 / 16；
  每个物理行 ≤75 字节（`X-WR-CALNAME` / `X-WR-CALDESC` 也要 `icsFold`）；`DTSTART` 浮动本地（不带 Z）、
  `DTSTAMP` 带 Z；`BYDAY` 排除休息日；重复导出文本逐字节相同（UID 稳定）；整周都休 → `n===0` 且 text 空。
  ⚠️ 数 `BEGIN/END` 成对必须**按行首**（`/^END:/gm`）——`DTEND:` 里含子串 `END:`，裸匹配每个事件多算一次。
- **结算单不许加底色（v3.4.0 实测）**：`.settle` 只有边框、`background:none`。给它叠一层
  `rgba(244,236,217,.045)` 会把 `--muted-2` 从抽屉底上的 **4.66:1 拉到 4.19:1**，9.5px 的 `.st-sub` /
  `.st-ln span` 当场掉出 AA —— 与 v3.0.1「同一段中性色每多一层底就掉一档」同源。加底色前必须重测对比度。
- **14 格打卡条必查（v3.4.0）**：`.notches .nt` 恒为 **14** 格；四态类 `dn / pg / ms / ut` 之外，
  **休息日必须走 `rs`（dotted 琥珀）**，不许画成 `ms`（朱砂 = 要求了没做到）。图形 `aria-hidden="true"`
  且 `.sr` 里有一句等价文本。门槛线的名字在 `.bars + .legend` 第 4 项，`.thresh` 内部**不得有文字节点**。
- **完成率分母只数「开过页面的那天」**：`days[i].covered = 当天在 LOG 里留过任何一条事件`；
  没覆盖的天既不进 `sumTot`（否则新设备一开机就印出「近 14 天漏做 293」），也不断 `streak`。
  今天从聚合里剔除（它还没过完，单独占读数格）。
- **备份提示必查**：全新设备 → `#backupHint` 含「还没导出」且带 `.warn`；`markBackedUp()` 后转「今天」且去 warn。
  `.warn` 色沿用 `#e08b7c`（抽屉底色实测过），别引入新色值。

### v3.0 面板层必查（设置 / 历史 / 关于 / 数据留存）

- **休息日文案三处同源**：`offDaysChip()` 在 `[3,6]` / `[0]` / `[0,3,6]` / `[]` 下分别是
  `周三六休` / `周日休` / `周三六日休` / `每天都不休`（周日排末位，别写成「周日三六休」）；
  `.sub .chip.rest`、`#restbar`、`#nowName` 三处都必须跟着 `state.offDays` 变。
- **休息日单真源**：改 `state.offDays` 后 `isOffDay(new Date())` 必须立刻跟随（没有 `OFF_DAYS` 这个中间变量了）。
- **休息日账本仍可点**：`body.is-rest` 下 `.ledger` 的 `pointer-events !== 'none'` 且 `opacity` 是 **`.85`**
  （原来是 `pointer-events:none`，休息日完全点不动；压暗值 `.6` 在 v3.3.1 已被否掉 —— 那会把 `.slabel` 拉到 2.85:1）。
- **数据留存可追溯**：每点一次格子（打勾 / 撤销）必须各写一条 `rr_log`；事件动作按顺序是 `done,undo`；
  v3.4.0 的事件流筛选**仍是 6 个** —— 漏做走「应做 − 实做」纯计算，**没有也不该有 `miss` 事件类型**。
  每条事件带 `t`（时间戳）、`d`（`YYYY-MM-DD`）、`ty`、`act`、`n`。
- **两个清空按钮语义不同**：`clearRecords()` 清记录但 `rr_offdays` 必须还在；`factoryReset()` 清掉全部 `rr_*`
  并把 `state.offDays` 复位 `3,6`、`state.vol` 复位 70。**不要合并回一个「清空数据」**（原来那个名字在撒谎）。
- **更新日志**：`#paneAbout details.logv` 每版一条、第一条 `open===true`、其余 `open===false`、`.klabel` 有分类标签。
- **事件流筛选**：`#paneHist .fbtn` 6 个（全部/完成/提醒/知道了/撤销/休息）；`clearRecords()` / `factoryReset()` 会把 `state.offDays` 打回 `[3,6]`，**跑在周三/周六的后续断言会被 `isOffDay()` 整日短路**（套件里必须恢复种子），点击后高亮的唯一且 `data-f` 正确。
- **墨条**：抽屉打开后 `#tind` 的 `style.width > 0`（`moveTabInk()` 用 `getBoundingClientRect` 差值算位移，
  纯 `translateX` 的祖先变换不影响差值；首帧走 `.tabs.noanim` 免动画）。
- **设置面板结构**：`#setWeeks .wd` 7 个、`.on` 数 = `state.offDays.length`、`#setSnooze button` 4 个、
  有 `#setVol` / `#setKeep` / `#setFactory` / `#setClearRec` / `#setRestOn`，**没有** `#setClear`。
     v3.4.0 起另有 `#setIcs`（3 个 `option`）/ `#setExpIcs` / `#backupHint`，**全部塞进既有「数据留存」那一块**
     —— 抽屉分组数仍是 9 块，新控件不许新起一个 `.dsec`，也不许复用 `.sec` 类名（v3.3.1 撞车教训）。
- **版本号唯一来源**：页脚 `#btnVer` 的文本必须等于 `v + APP.ver`（断言用 `/^v\d+\.\d+\.\d+$/`，
  别再写死具体版本 —— v3.0.0 → v3.0.1 时写死的那条一直在假红）。
- **账本格子与休息日可读性（v3.3.1 立、v3.8.0 换布局）**：错题层删除后紧凑网格（`#lg-err` / `.lgrid.compact`）已不存在，
  `ROWS` 模板里也不该再出现 `row.compact`。格子现在是**时间轴上的行**：`.tl > .sbox`（34px `.sbtn`，≤380px 收到 32px），
  行内栅格是 `44px 20px minmax(0,1fr) 34px`（≤380px 收成 `38px 16px minmax(0,1fr) 34px`）；
  旧的分组卡片类名 `.lrow` / `.lhead` / `.lgrid` 在现役代码里应当**零命中**；
  休息日整行压暗只能用 `opacity:.85` —— `.6` 会把 `.slabel` 拉到实测 2.85:1，「休息日还能打勾」就变成空话。
- **通知权限按钮**：`.setPerm` 的文案随 `Notification.permission` 在 `申请 / 已开启 / 已拒绝` 之间变，
  非「申请」时必须 `disabled`（原来永远写「申请」却点不动，自相矛盾）。
- 兼容性：`clampInt()` / `loadOffDays()` 是函数声明（会提升），所以能在 `var state = {...}` 字面量里直接调用
  —— `state` 必须在任何 `isOffDay()` 调用之前完成初始化。

---

## 错题学习工作流

⚠️ **本节已迁出**：错题学习工作流（五步循环：交底 → 诊断错因 → 第一性原理推导 → 归纳套路 → 变式检验）及方法论基座（费曼学习法 / 十字路口提问法 / 双导图）、错题本索引，均迁至 `kuangketongxue/gaokao-to-tsinghua` 的 `projects/gaokao-learn/`（`CLAUDE.md`「错题学习工作流」段 + `错题本.md` + `资料/如何高效构建知识体系.md`）。本仓不再承载考试内容。

---

## 已完成事项

- [x] 部署到 GitHub 私有仓库 `kuangketongxue/hourly-reminder`（含 `index.html` + `背景图片.jpg` + `CLAUDE.md` + README + README_zh + LICENSE + .pagesignore + CHANGELOG + deploy.yml；私有仓不公开源码）
- [x] 部署到 Cloudflare Pages `hourly-reminder.pages.dev`（GitHub Actions + `CLOUDFLARE_API_TOKEN` repo secret；CI 与本地兜底都用同一份 `public/` 产物，本地兜底命令见「开发规则」第 4 条）
- [x] 线上验证 + 删本地文件夹 `OneDrive\Desktop\复习提醒\`（2026-09-11；对抗性审查确认云端严格 ≥ 本地，本地是过期副本）
- [x] ~~背景图片版权确认~~ — 用户取消：「背景图片不需要管」（2026-09-11）
- [x] v2.0.0 任务结构重构：「每周必刷」→「每 4h 写一科」（语文/英语/政治），眼操改 3 组可点击复选框，提示音规则重构（知道了/稍后提醒/25s×2），删除预览/后台测试/T/N（2026-09-11）
- [x] v2.1.1 稍后提醒误触可撤销：toast「改为知道了」8s 撤销窗口（2026-09-11）
- [x] v2.1.2 秒针平滑扫动：rAF 驱动视觉 + getMilliseconds 毫秒精度 + 主循环拆分 setInterval/rAF + 删死变量 lastTick（2026-09-12；commit e772324046b0）
- [x] v2.2.0 6 科轮转 + 钟表裁顶修复：科目 3→6（语文/数学/英语/政治/物理/化学）+ 日历轮转（6 天一周期，每日 3 科）+ 写作 slot 改存 subIdx + WRITE_ENDS 硬编码改 todayWriteEnds 派生 + `.stage justify-content:safe center` 修钟表裁顶（2026-09-12）
- [x] v2.3.0 今日科目点选（决定权交还用户）：6 科全部常驻可点选、用户自选 3 科、轮转降级为建议默认值、`rr_pick` 按日期持久化（2026-09-12）
- [x] v2.4.0 12 段制 + 三色活动环：删除「英语一轮复习书」全部内容；科目写作改 10:00 起每 2h 一篇共 6 篇（语/数/英/政/物/化 各一篇）；眼保健操维持 9/13/17；英语听说改 11/15/19；三类活动统一红/黄/绿编码（表盘活动环 + 账本行 + 弹窗 + 现在条）；表盘中央改「现在做什么」读数条 + 三色图例；删除 `#picks` 点选区、`todaySubjects`/`rotationSubjects`/`todayWriteEnds`/`rr_pick`；`nextBoundary` 改按真实 slot 求最近边界（2026-09-13）
- [x] v2.5.0 3D 座钟 + 节奏修正：表盘改成有厚度的 3D 黄铜实体（`.dial-wrap` perspective + `.dial3d` preserve-3d + `.d3-face` 正面 / `.d3-side` 48 片圆柱侧面 / `.d3-back` 黄铜背板带数字读数），**拖动 360° 旋转 + 双击复位**，全部 CSS 3D 实现、零依赖；**09:00–10:00 改为空档**（用户：9 点刚到、眼睛还没用，不该做眼操）；**眼保健操改 13:00 / 17:00 / 21:00**（21:00 为收工点事件，`checkFire` 闸门从 `inWindow` 改 `hourBucket` 才能触发）；表盘活动环新增「空档灰」第 4 色 + 眼操菱形标记回归（2026-09-13）
- [x] 2026-09-13 部署通道实测：GitHub Actions 出现长时间 `queued`（25 分钟未分配 runner），改用本机 `~/.claude/.secrets/tokens.env` 的 `CLOUDFLARE_API_TOKEN` + npx 缓存里的 wrangler 直接 `pages deploy` 成功（线上已验证）。CLAUDE.md 原文「不能本地 deploy」已修正。
- [x] v2.6.0 UX 打磨 + 边缘 bug 修复（2026-09-13）：① 修周三/周六 00:00-08:59 + 21:00-23:59 同时显示「今日休息日」+「非提醒时段」两条横幅的语义冲突（CSS `body.is-rest .offbar{display:none}` 休息日压倒非提醒时段）；② 小屏副标题不再消失（`@media (max-height:720px){.sub{display:none}}` → 字号缩小一行收尾）；③ 可访问性——`.restbar/.offbar` 加 `role="status"` + `aria-live="polite"`、`.legend` 加 `aria-hidden="true"`、`.sbtn` 加 `role="checkbox"` + `aria-checked`；④ 渲染性能微优化——`updateStat` 加 `lastStatKey` 缓存、`renderHands` 时/分针加 `lastH12Deg/lastMFracDeg` 缓存（60fps 下角度 < 0.005° 不重写属性）；⑤ 页脚加 `v2.6` 版本号标识
- [x] v2.7.0 错题精炼层（2026-09-14）：新增 09:00 起每 20 分钟一格 × 36 的错题精炼复选框层（青 `#4b93a8`），与整点桶平行（独立 `ERS` + `offMin`，不进 `SLOTS`，既有 12 桶校验全部不变）；到点并入同一个弹窗（复用 `fired`/`GRACE`）；「不限数量」= 36 格全勾 + 「＋ 补记一次」按天累加（`rr_errextra`）；新增「🔁 错题提醒」独立开关（`rr_err_on`）；图例/副标题/页脚/表盘底注同步；开发期自捉 2 个 bug（标签 `NaN:NaN`、`offMin` 基准偏 9 小时）后 25+11 条断言全绿
- [x] v2.7.1 打包修复（2026-09-14）：公开产物收进 `public/`，CI 与本地兜底改 `pages deploy public`，仓库根私有文件不再上传 CDN；用 Cloudflare API 删除改造前的旧 deployment（旧快照 URL 永不过期）；`.pagesignore` 加醒目说明（它对 wrangler CLI 不生效）
- [x] v2.8.0 英语听说改每小时（2026-09-14）：新增平行层 `LSNS`（12 段 · hourOff 0…11，09:00–20:00 每小时），整点桶与表盘活动环逐段不变；账本第 2 行改 12 格、页脚总数 21；到点与当桶任务合并弹窗；headless DOM + 触发集成 35/35 通过
- [x] v2.8.1 错题精炼改 30 分钟一格（2026-09-14）：`ERR_STEP_MIN` 20 → 30，36 格 → 24 格（09:00 … 20:30，`offMin` 0…690）；分母 / 副标题 / toast / 注释同步；其余不变；headless DOM + 触发集成 24/24 通过（含 09:20 静默、24 档全响、v2.8.0 回归）
- [x] v2.8.2 空档整点现在条修正（2026-09-14）：`renderNow` 在 `type==='idle'` 时用听说段领读（`英语听说训练 第 1 段 · 空档准备`），其它整点不变、配色不变；README 版本号补到 v2.8.2（v2.8.1 漏改）；回归套件入仓 `tools/`（31+24 条断言，均在本机实跑通过）
- [x] v2.9.0 听说 / 错题起跑线后移 1 小时（2026-09-15）：用户「9 点我刚开始学习」→ **英语听说 `LSNS` 改 10:00 起 11 段（hourOff 1…11）**、**错题精炼改 10:00 起 22 格（offMin 60…690）**，09:00–10:00 成为纯空档；页脚 0/21 → 0/20、账本 6/11/3/22、副标题「09:00 空档 · 10:00 开工」、版本 v2.9；`offMin` 语义修正为「距 09:00 锚点的分钟数」（踩过：误写成当日分钟数 600 → 首格算成 19:00）；v2.8.2 的「空档现在条由听说领读」随之废除；headless DOM 31/31 + 触发集成 24/24
- [x] 小红书文章发布后，链接回填到 README「已发布文章」索引（2026-09-15；用户确认已处理；README 实际只指向 CHANGELOG，无独立链接区）
- [x] v2.9.1 全量扫描修复（2026-09-15）：① **页脚分子的分母/分子不同源**——`todayStats()` 只遍历 `SLOTS`，分母 20（含听说 11）而分子封顶 9，听说打勾后页脚不动（v2.8.0 引入 `LSNS` 时埋下，两版未察）→ 改 `SLOTS.concat(LSNS)`；② **21:00 收工小时横幅自相矛盾**——该小时 `checkFire` 仍响收工眼操，横幅却说「非提醒时段 · 不响铃」→ 按小时切口径；③ 弹窗未关时新提醒**整体覆盖**旧项（旧提醒被静默吞掉）→ 按 `key` 合并去重；④ 空格键在按钮上**误触发暂停**（抢控件语义）→ 放行 `BUTTON`/`A`；⑤ `.card>*` 入场动画只写到 `nth-child(9)`，账本/按钮/页脚延迟为 0 先于标题出现 → 补到 12；⑥ `#nowLeft` 每秒倒计时挂在 `aria-live` 里导致读屏每秒播报 → 设 `aria-live="off"`；⑦ `renderBand` 首帧在窗口外时提前 return，活动环停在 `.42` 不进入压暗态 → `lastSector` 初值 -1 → -99；⑧ README 双语文档 stale（「12 个复选框」「每个整点恰好一次」「打开 `index.html`」漏了 `public/`）与版本号、`.pagesignore` 漏列 `CHANGELOG.md`/`README_zh.md` 一并修正。回归套件同步加断言（DOM 31 → 34 条、集成 24 → 30 条）。
- [x] v3.0.0 设置 / 历史 / 数据留存（2026-09-16）：右侧抽屉三标签（设置 / 历史 / 关于）+ 顶部工具栏 +
  节奏速记 chips；事件日志 `rr_log`（完成/撤销/提醒/知道了/补记五类，默认留 90 天）；导出 JSON / CSV + 导入合并；
  修休息日账本 `pointer-events:none` 点不动、每秒重绘 42 格、暂停时 snooze 照样弹窗；补 `theme-color` / `description`
  / iOS meta。**VERSION 表 v3.0.0**（当版尚未提交，与 v3.0.1 同一个提交落地）
- [x] v3.0.1 全量扫描修复（2026-09-16）：修 6 处「界面在撒谎」——① 休息日文案三处硬编码（改设置后不改口）；
  ② 稍后提醒 toast 写死 15 分钟；③ 音量 0 仍发 0.0004 极轻声；④ 设置面板通知权限状态不刷新；
  ⑤ 暂停期间 snooze 被静默吞掉；⑥「清空数据」只清 5 个键却自称全部 → 拆成「清空记录」/「恢复出厂」。
  去重休息日双真源（删 `OFF_DAYS`）；更新日志改折叠 + 分类标签；事件流加 6 类筛选；Tab 加滑动墨条 + 方向键；
  弹窗补焦点陷阱；页脚版本号改 `APP.ver` 单一来源；设置里显示本地数据占用。
  **套件从 34+34 扩到 56+49，且不再依赖真实星期**（在 `<head>` 抢先写 `rr_offdays` 钉死环境）。
- [x] v3.3.0 删错题层 + 修「必须点击才提醒」（2026-09-18）：① **音频解锁判据改用当前文档的真实状态**（`audioRunning()`）——原来用持久化 `rr_audio_unlocked` 当闸门，重开页面后提前 return，不重建 AudioContext 也不申请通知权限，页面还不提示，表现为「点了才响、得反复点」；② 解锁后**保活**音频通道（60Hz/0.0004 听不见的振荡器，实测后台 75s 仍 `running`），滚轮/触摸也算解锁手势，开页尝试自愈；③ 系统通知 `requireInteraction`；弹窗提示行按真实音频状态给指引；④ **删除错题精炼层**（`ERS`/`offMin`/补记/开关/青色/`#btnErr`/`.lgrid.compact` 全清，账本 6→5 行、图例 6→5、筛选 7→6）；套件 53+73 全绿
- [x] v3.2.1 错过提醒补响（2026-09-18）：① `catchupMissed` 补 (GRACE,30min] 内到点未响的项（启动/回前台触发，合并弹「错过了 N 条提醒」，休息档不补）；② 弹窗还挂着时回到前台补一声铃（重响周期没用完就不补）；③ 弹窗提示行在通知权限未决时顺带引导开通知。套件 64+77 全绿
- [x] v3.2.0 休息滴答 + 早读 06:00 + 扫描修复（2026-09-18）：① 休息倒计时加秒表滴答声（每秒一响、滴/答交替、结束上扬双音，`restTickN` 计数器入套件断言）；② 背诵早读 06:30 → 06:00（RECS 首格 + 横幅/账本/设置文案 + 双语文档 + 断言同步）；③ 修设置面板确认 toast 被抽屉压住（z-index 120 → 150）；④ 补休息覆盖层焦点陷阱。套件 63+74 全绿
- [x] v3.1.0 背诵默写 + 休息倒计时（2026-09-17）：新增第 5/6 层「背诵默写」（RECS 4 格 06:30/13:05/18:00/20:30 + DICTS 3 格 10:00，`dayMin` 距午夜语义）与休息倒计时层（09:00–21:00 每 20 分钟整屏盖 20 秒，独立开关 `rr_rest_on`，事件可追溯）；页脚 20 → 27 格、历史筛选 6 → 7 档；修「非提醒时段」横幅口径（06:30 背诵照常响）、默写读屏标签、恢复出厂重复 syncGate
- [x] ~~v2.9.2 后台/无手势时整点没声修复~~（2026-09-15）：根因是浏览器自动播放策略——后台标签页 `AudioContext` 被强制 `suspended`、`resume()` 异步、后台无手势驱动 → 静默，且 `fired` 去重在后台那次就置位、切回前台补响窗口已过期 → 这一声彻底错过。三处修复：① 新增 `firedWhileHidden` 标记 + `replayChimeIfNeeded()`，切回前台（`visibilitychange`/`focus`）重播一遍（不新增/不重弹）；② `unlockAudio()` 在用户手势内顺带 `requestPermission` 申请系统通知（后台 OS 级响铃主力通道）；③ `audioUnlocked` 持久化到 `rr_audio_unlocked`，重开页面不再重复提示；gate 文案「零授权，仅本页」纠偏为「开启提示音，并申请系统通知（后台也能响铃）」。回归套件加 4 条后台补播断言（集成 30 → 34）。
- [x] **v3.10.1 全量扫描修复 + frontend-design 审计（2026-09-22）**：用户「扫描修复所有问题」→「用好 frontend-design 这个 skill 来优化」。
  ① 扫出并修掉 **7 个真实缺陷**：**Esc 关不掉结算**（分支漏了最上层 z215，还会顺手关掉背后的提醒弹窗）、
  **结算层缺焦点陷阱**（写着 `aria-modal` 却让 Tab 穿到背后）、**恢复出厂漏复位 `state.reportOn`**、
  **导入的 `done`/`prog` 键从未消毒**（v3.3.1 那轮只洗了休息日与事件条目；且 `pruneKeys` 把「解析不出时间戳的键」
  判成**保留** → 垃圾键永生不死，撑爆配额后 `LS.set` 抛异常被 `try` 吞掉，此后每次打勾都静默不落盘）、
  **`pruneKeys` 反过来丢弃垃圾键**、**20:30 后手动翻看结算被自动弹第二遍**（让位规则只管得住自动路径）、
  **结语写死「十六件」**（不变量㉗）；
  ② 1 处**界面撒谎**（设置里「20:00 最后一档」→ 20:30 还有末档听说）+ 1 处**漏项**（表盘色注漏天青突围）
  + 11 处 stale 文案与注释（含两处「20:30 = 听说第 6 段」）；
  ③ 再按 frontend-design 的方法论**只动动效纪律**（对标它点名的 AI 模板特征后，中缀点与 mono 标签
  都判为题材驱动、保留）：入场从「12 段各自 fade-up、1.68s 才就位」压成「**一次编排、0.60s 到齐**」，
  `prefers-reduced-motion` 补全 5 处漏网（含 `.sbox.miss.prog` 那个 **infinite** 朱砂脉冲、
  `.gate.show` 的 rise、三层覆盖层的位移），秒针在 reduce 下**降级为每秒跳一格**并抽出 `paintClock()`
  供 rAF/tick 共用（CSS 的 `@media` 管不到 rAF，只能在 JS 里判）。
  双语文档 + `CLAUDE.md`（不变量㉛㉜ + 动效纪律必查）+ CHANGELOG 同步；套件 94/133 → **103/141**。
- [x] **v3.11.0 突围 4P + 眼操提示化（2026-09-22）**：用户两条需求 ——
  ①「英语单词突围 · XX」改「英语单词突围 PX」，每天 4 个 P；②「眼保健操不需要复选框，提示即可」。
  **排布**（三轮选择题的第 1 题答「背诵减到 3 次」）：轮换 11 格 = 背诵 3（10/13/16）+
  听说 4（11/14/17/19）+ 突围 4（12/15/18/20），用 `KIND_SEQ` **显式排布**保住用户点名的
  「背诵 → 听说 → 突围」顺序且相邻不同活动（`_k % 3` 三等分凑不出 4 个 P，已写进不变量）。
  **眼操退出任务层**：改走 `EYE_TIPS`（`tip:true`）—— 到点仍弹窗 / 通知 / 进 .ics / 表盘菱形放大，
  但不进 `ALL`、不进分母、账本上是一行 `.tlrow.tipeye` 提示（**没有复选框**）。
  连带：`SLOTS` 整体删除、`FIRE_ALL` 登场（见不变量㉝）、**半点任务全部消失**（退让规则废除）、
  **环上再无绿段**（图例 5 → 4 格）、格数 16 → **14**、`.ics` 三档 6/9/16 → **5/8/16**、
  时间轴 20 行 = 14 任务 + 2 提示 + 4 空档、设置里「20:30 最后一档」改回「20:00」。
  另删表盘色注（实测 6.8px / 2.8:1 且与图例重复）。双语文档 + 仓库规范 + 应用内日志 + 两份套件同步。
- [x] v3.10.0 三方轮换（2026-09-22）：用户「每小时轮换的加上一个英语单词突围」→ 新增 `WDS` 表（type `wd`，天青 `#5a9ec9`），轮换从 `_k % 2` 升 `_k % 3`：背诵 10/13/16/19、听说 11/17 + 退让 14:30/20:30、突围 12/15/18 —— 总格数 16 不变；`.ics` 三档 7/10/16 → 6/9/16（标准档 filter 同时排除 lsn 与 wd，突围时长 30min）；桶色 `irlwrewrlwre`；图例 4 → 5；今日结算 `#repList` 随 ROWS 自动五组。双语文档 + 仓库 CLAUDE.md 桶表 + 两份套件同步
- [x] v3.9.0 今日结算（2026-09-21）：用户「每天20:30自动汇报的当天完成情况，用好看的可视化」→ 新增 `#report` 覆盖层（z215，在提醒弹窗 210 与轻提示 220 之间）：16 格刻度（复用 `todayNotches()` 的实物）+ 四组小计 + 读数行 + 一句结语，**只读不落盘**；页脚 `#stat` 包进 `#btnReport` 成为随时可翻的入口；触发复用 `fired`（键 `report@<20:30>`，30 分钟宽限），与休息档同一条让位纪律（`!alertOpen` 时不弹、不记 fired，提醒处理完自动补上 —— 20:30 同时是听说第 6 段）；设置新增「今日结算」开关（`rr_report_on`）。
- [x] v3.8.0 账本改竖向时间轴（2026-09-21）：用户「下面的各个任务的复选框改成竖着的时间轴，从6点到21点，左边标记时间和任务名称，右边复选框打勾，其他功能都不变」→ `#tasks` 从「四张 `.lrow` 卡片 + `.lgrid` 横排方格」改成**一条 `.tl` 时间轴**（20 行 = 16 个任务行 + 4 个空档刻度）；时刻按 `dayMin` 归并混排，行内 = 时间 / 轴线节点 / 任务名 / 复选框；分组计数与 NEXT 提到轴顶 4 枚 `.sgi` chip（`#lc-*` / `#nx-*` id 与 `updateLedger()` 驱动未动）；`.sbox` 加 `g-<row.id>` 分组类供断言取格；miss 增加轴线节点转朱砂这第四处线索；`.lrow` / `.lhead` / `.lgrid` 三组类名整体下线。两套套件换口径 + 文档四处同步
- [x] v3.7.0 眼保健操收成 2 组（2026-09-21）：用户「眼保健操只需要14点、20点做即可」→ `EYE_HOURS` [11,15,17] → [14,20]；**退让规则泛化**（撞眼操整点的段退 :30，这次轮到听说 14:30/20:30，背诵五次全回整点 11/13/15/17/19）；今日应做 17 → 16、`.ics` 三档 8/11/17 → 7/10/16、桶色 `i r l r e r l r l r e`、菱形 2 枚位 2/8；双语文档 + 仓库 CLAUDE.md + 两份套件同步全绿
