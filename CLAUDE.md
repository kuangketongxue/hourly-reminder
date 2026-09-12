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

**约定**：改完代码 → push → Actions 自动部署 → 1-2 分钟上线。本机不装 wrangler。改文案后 grep `Test Run|TODO|FIXME|每周必刷` 确认无残留开发者话术 / 旧话术。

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
## 工具：复习提醒.html（黄铜座钟 v2.3）

单文件 HTML 提醒工具：黄铜座钟表盘 + 到点全屏弹窗 + 提示音 + **零授权后台提醒**。浏览器常开一个 tab 当复习节奏钟。

### 提醒节奏（改 `SLOTS` + `SUBJECTS` 数组即可，UI/弹窗/通知自动同步）

科目名单改 `SUBJECTS`（**6 科全部常驻显示为可点选卡片**，用户自己圈 3 个当今日计划）；**当日实际写哪 3 科由用户点选决定**，轮转只作「今日建议」默认值——用户未手动选过时用 `rotationSubjects(now)` 的 3 科补齐空槽。改轮转相位（即默认建议生成器）调 `ROT_EPOCH`，不是改数组顺序硬编码。

```js
var OFF_DAYS  = [3, 6];               // 周三、周六休息不工作
var SUBJECTS = [
  { id:'cn',   name:'语文', ico:'语', halo:'📕', color:'#c14438' },  // 朱砂红
  { id:'ma',   name:'数学', ico:'数', halo:'📐', color:'#8b7ab8' },  // 紫罗兰
  { id:'en',   name:'英语', ico:'英', halo:'📘', color:'#7c8fb0' },  // 靛青
  { id:'pol',  name:'政治', ico:'政', halo:'📗', color:'#6f9c8f' },  // 铜绿
  { id:'phy',  name:'物理', ico:'理', halo:'🧲', color:'#b86a85' },  // 玫瑰红
  { id:'chem', name:'化学', ico:'化', halo:'🧪', color:'#8a9a3c' }   // 橄榄黄绿
];
var EYE_COLOR = '#c48a3e';  // 暖琥珀
var ENG_COLOR = '#c9a227';  // 英语一轮 · 黄铜金
var LSN_COLOR = '#a0863e';  // 英语听说 · 旧黄铜

/* 6 天轮转（v2.3.0 起只作「今日建议」默认值生成器，不再替用户决定）：每日 3 科，每科在 6 天里恰好出现 3 次 */
var ROT_EPOCH = Date.UTC(2026,8,12); /* 本地 2026-09-13 = d=0 = 语文/数学/英语 */
function rotationSubjects(now){
  var d = Math.floor((new Date(now.getFullYear(),now.getMonth(),now.getDate()) - ROT_EPOCH)/86400000);
  var i0=((d%6)+6)%6, i1=(((d+1)%6)+6)%6, i2=(((d+2)%6)+6)%6;
  return [SUBJECTS[i0], SUBJECTS[i1], SUBJECTS[i2]];
}
/* v2.3.0：今日 3 科 = 用户点选（picks[dayKey]，localStorage rr_pick 按 'YYYY-MM-DD' 存）优先 + 空槽由轮转建议补齐，
   任何时刻恰好返回 3 科 → todayWriteEnds / slotDisplay / renderSector / renderArcs 调用点零改动 */
function todaySubjects(now){
  var k = dayKey(now);
  var picked = (picks[k]||[]).map(function(id){ return SUBJECTS_BY_ID[id]; }).filter(Boolean).slice(0,3);
  var out = picked.slice();
  rotationSubjects(now).forEach(function(s){
    if(out.length>=3) return;
    if(!picked.some(function(p){ return p.id===s.id; })) out.push(s);
  });
  return out;
}
function todayWriteEnds(now){
  var ts = todaySubjects(now);
  return [
    { hourOff:4,  name:ts[0].name, ico:ts[0].ico, halo:'🔔', color:ts[0].color, a1:ts[0].name+'时间结束', a2:'下一科：'+ts[1].name+' 13:00 开始' },
    { hourOff:8,  name:ts[1].name, ico:ts[1].ico, halo:'🔔', color:ts[1].color, a1:ts[1].name+'时间结束', a2:'下一科：'+ts[2].name+' 17:00 开始' },
    { hourOff:12, name:ts[2].name, ico:ts[2].ico, halo:'🔔', color:ts[2].color, a1:ts[2].name+'时间结束', a2:'今日科目写作完成 ✓' }
  ];
}
function slotDisplay(slot, now){
  if(slot.type==='write'){
    var s = todaySubjects(now)[slot.subIdx];
    return { name:s.name, ico:s.ico, halo:s.halo, color:s.color, a1:'写'+s.name };
  }
  return { name:slot.name, ico:slot.ico, halo:slot.halo||'', color:slot.color, a1:slot.a1 };
}

/* 30 个时段：英语一轮×12 + 英语听说×12 + 科目写作×3 + 眼操×3 */
var SLOTS = [];
var _i, _h;
for(_i=0;_i<12;_i++){ _h=WIN_START+_i;
  SLOTS.push({ id:'eng'+_i, type:'eng', hourOff:_i, name:'英语一轮', ico:'读', color:ENG_COLOR, a1:'英语一轮 #'+(_i+1), a2:pad(_h)+':00' });
}
for(_i=0;_i<12;_i++){ _h=WIN_START+_i;
  SLOTS.push({ id:'lsn'+_i, type:'lsn', hourOff:_i, name:'英语听说', ico:'听', color:LSN_COLOR, a1:'英语听说 #'+(_i+1), a2:pad(_h)+':00' });
}
for(_i=0;_i<3;_i++){
  SLOTS.push({ id:'write'+_i, type:'write', hourOff:_i*4, subIdx:_i, a2:pad(WIN_START+_i*4)+':00 – '+pad(WIN_START+(_i+1)*4)+':00' });
}
for(_i=0;_i<3;_i++){
  SLOTS.push({ id:'eye'+_i, type:'eye', hourOff:_i*4, name:'第'+(_i+1)+'组', ico:String(_i+1), color:EYE_COLOR, a1:'做眼保健操 第'+(_i+1)+'组', a2:'闭目 · 转睛 · 远眺' });
}

/* 写一科结束提醒：不再硬编码数组，改由 todayWriteEnds(now) 从今日 3 科派生（去重键 'wEnd'+j+'@'+eb 形态不变，已 fired 记录不失效） */

var ROWS = [
  { id:'eng',   name:'英语一轮复习书', d:'每小时 · 完成一篇',  ico:'📖', cls:'eng',   interval:1, slots:SLOTS.filter(function(s){return s.type==='eng';}) },
  { id:'lsn',   name:'英语听说训练',   d:'每小时 · 训练一段',  ico:'🎧', cls:'lsn',   interval:1, slots:SLOTS.filter(function(s){return s.type==='lsn';}) },
  { id:'write', name:'科目写作',       d:'每 4 小时 · 写一科', ico:'📝', cls:'write', interval:4, slots:SLOTS.filter(function(s){return s.type==='write';}) },
  { id:'eye',   name:'眼保健操',       d:'每 4 小时 · 做一组',  ico:'👀', cls:'eye',   interval:4, slots:SLOTS.filter(function(s){return s.type==='eye';}) }
];
```

- **活跃窗口**：`WIN_START=9, WIN_END=21`，锚点 = **每日 09:00**（不是午夜）。1h+4h 混合触发：英语一轮+听说每小时（`interval:1`），科目写作+眼操每 4h（`interval:4`）。窗口外不响。休息日（周三/周六 `isOffDay()`）不响。
  - 每个时段一科（今日 3 科 = 用户在 `#picks` 区点选的 3 科，slot 0/1/2 = 所选第 1/2/3 科；未选满时由轮转建议补齐）+ 一组眼保健操，共 **30 个复选框**（12 英语一轮 + 12 英语听说 + 3 科目 + 3 眼操）。
  - 17:00–21:00 是最后一个时段，21:00 窗口结束不触发。
- **触发模型**：`slotBoundary(hourOff)` 取 09:00 + hourOff×1h 边界；`now>=b && now-b<=GRACE(10min)` 且 `fired` 无记录 → 触发。`nextBoundary(now, intervalHours)` 供每行 NEXT 显示，跨天显示「明日 09:00」。`isOffDay(now)` 检查休息日。`todayWriteEnds(now)` 从今日科目派生写一科结束提醒，独立检查（含 21:00，不受 inWindow 限制），去重键 `'wEnd'+j+'@'+eb`。
- **三态复选框**（`pend`→`prog`→`done`）：
  - `pend`（待办）：默认状态，空心方框 + 科目色边框
  - `prog`（进行中）：弹窗「知道了」标记 → 边框变科目色 + 脉冲动画
  - `done`（完成）：主页打勾 → 实心填充科目色渐变 + 阴影
  - `toggleDone(slot)` 切换 `done[slotKey]`，打勾时同时设 `prog[slotKey]=true`。`getSlotState(slot)` 返回三态。键 = `slot.id+'@'+slotBoundary(slot.hourOff)`。
- **弹窗设计**（v2.0 核心改进）：
  - 「知道了」主按钮：停止铃声 + 标记所有当前项为 `prog`（进行中），**不标记完成** → 解决"刚开始写无法打勾"困境
  - 「稍后提醒」按钮：15 分钟后（`SNOOZE_MS`）重新弹窗；**v2.1.1 误触可撤销**：toast 显示「15 分钟后重新提醒」+「改为知道了」按钮（8 秒窗口），点击即取消 snooze 并按「知道了」处理
  - 弹窗**无 ✓ 按钮**（完成打勾只在主页）
  - 提示音每 25s 重响、最多 2 次（`CHIME_EVERY=25000, CHIME_MAX=2`）
- **去重**：`fired` 记 `slotId@boundaryTs`，localStorage `rr_fired` 持久化，3 天滚动清理。`rr_prog` 存进行中状态，`rr_done` 存完成状态。`rr_pick` 存今日科目点选 `{ 'YYYY-MM-DD': ['cn','ma','en'] }`（v2.3.0，同口径 3 天滚动清理；按日期键存 → 跨午夜旧标签页自动落到新日期轮转默认值，零额外代码）。
- **暂停**：`state.paused` 表盘继续走但不响铃（`is-paused` 类降饱和度）。

### 后台提醒（核心能力，**零授权**）

目标：挂着这个 tab，切到别的网站也能收到提醒，且**不弹任何授权框**。

- **驱动方式（关键）**：逻辑由 `setInterval(tick, 1000)` 驱动，**不能靠 rAF**——rAF 在隐藏标签页会被完全暂停，旧版一后台就彻底静音。rAF 现在只负责可见时的平滑秒针。
- **三条零授权感知通道**（`fireAlert` 同时触发）：
  1. **声音**：WebAudio 三音叮当（E6→B6→E7），弹窗未关每 25s 重响、最多 2 次（≈50s 可听见窗口）。后台标签页声音照常播放。
  2. **Tab 标题闪烁**：`BASE_TITLE` ↔ `⏰ 到点啦 · 复习提醒`，每 1.1s 切换。
  3. **Favicon 变色**：canvas 画图标，告警时整枚转朱砂红（16px 下比小红点可见），关弹窗还原黄铜。
- **声音解锁**：Chrome 要求一次真实交互才允许 AudioContext 出声 → 未解锁时显示底部 `.gate` 提示条「点一下页面任意位置」，任意 pointerdown/keydown 即解锁，**这不是授权**。
- **系统通知（可选）**：`Notification` API 需要授权，按钮 `开通知权限` 只在 permission=default 时有用，granted 后自动隐藏。**主路径不依赖它**。
- **使用纪律**：标签页不能关；建议右键标签 →「固定」。系统休眠 = 全停（10 分钟 GRACE 内可补响）。

### 表盘几何（12 小时制座钟，**勿回退 24h**）

- 12 在上(北) / 3 在右(东) / 6 在下(南) / 9 在左(西)，时针一天转两圈。`rad(h) = h/12 * 360°`，`h ∈ [0,12)`，0 = 正上方。
- **09:00 锚点的映射**：09:00 ↔ 位置 9，13:00 ↔ 1，17:00 ↔ 5，21:00 ↔ 9（12h 表盘一天两轮）。
- 眼保健操每 4h（9/13/17）→ 菱形标记落在 **9 / 1 / 5** 三个位置（暖琥珀色 `#c48a3e`，不再用朱砂红）。
- 3 个扇区（9-13 / 13-17 / 17-21）按**用户所选 3 科色**编码（色随 `todaySubjects(now)` 取，即用户点选 3 科 + 轮转补齐的结果）。当前时段扇区 25% 不透明度高亮，其余 10%。`renderSector(now)` 每 tick 动态重设 fill（跨午夜底色自动更新）。**改科目后必须先把 `lastSector` 复位（置 -1）再调 `renderSector`**——否则 `if(cur===lastSector) return` 早退，扇区色不更新。
- 进度弧：外圈 `arcDay`（黄铜，当日总进度）+ 内圈 `arcHour`（科目色，当前时段进度）。
- 指针：时 104 / 分 152 / 秒 186（秒针带 34 尾），`setHand(len, tail, deg)`。
- 数字：12/3/6/9 大号 17px 700，其余 12px 400。60 个分钟刻度，整点加粗。

### 交互

- **今日科目点选**（v2.3.0，插在 restbar 与 ledger 之间）：`#picks` 区 = `#picksGrid` 6 个 `.pchip` chip + `#pickCount` 计数（n/3）+ `#btnRot`「用轮转建议」。点未选中的第 4 科 → 拒绝 + toast「今日 3 科已满」；点已选中的 → 移除（空槽自动由轮转补齐）；「用轮转建议」→ 清掉当天选择回到轮转默认。**改完必须 `lastSector=-1` 复位再 `renderSector`**，否则扇区色不更新。
- 按钮：`暂停提醒` / `🔔 提示音` / `开通知权限`（v2.0 删除了 `预览提醒` / `后台测试` 按钮 + T/N 快捷键）
- 快捷键：`空格`=暂停，`Esc`=关弹窗
- 弹窗：「知道了」（停铃+标记进行中）/「稍后提醒」（15min 后重弹，toast 内 8s 窗口可撤销改为知道了），无 ✓ 按钮
- 数字读数：24h 制 `HH:MM:SS · 周X · M月D日`（表盘是 12h，数字读数用 24h 消歧 AM/PM）
- 窗口外 `body.is-off` 显示 `🌙 非提醒时段 21:00–09:00 · 表盘照走，不响铃`

### 视觉系统

深夜自习室·黄铜座钟：`--ink #100c08` 墨黑 + `--brass #c9a227` 黄铜金 + `--parch #f4ecd9` 羊皮纸 + `--cinnabar #b03a2b` 朱砂红。**六科各有专色，真身在 JS `SUBJECTS[].color`**（经 `slotDisplay()` 派生后动态应用到扇区 / 进度弧 / 账本格子 / 弹窗项，不靠 CSS 变量）：语文 `#c14438`（朱砂红）/ 数学 `#8b7ab8`（紫罗兰）/ 英语 `#7c8fb0`（靛青）/ 政治 `#6f9c8f`（铜绿）/ 物理 `#b86a85`（玫瑰红）/ 化学 `#8a9a3c`（橄榄黄绿）；眼操 `EYE_COLOR #c48a3e`（暖琥珀）。扇区色随**用户所选 3 科**变化（`todaySubjects(now)` 取用户点选 3 科 + 轮转补齐）。⚠️ CSS 里的 `--c-cn/--c-en/--c-pol` 是遗留定义、实测**未被 `var()` 消费**（只有 `--c-eye` 被用 2 次）——**加新科目只改 `SUBJECTS` 数组，不要新建 `--c-xx` 变量**。字体系统回退（PingFang SC / Songti SC / Georgia / Courier New）。详见记忆 `review-reminder-visual-system`。

**不要回退**：① 24h 表盘（数字反直觉）；② 圆形进度环/滴定管（旧版，已废弃）；③ 朱砂红铺面（仅签名位）；④ 用 rAF 驱动提醒逻辑（后台必然静音）；⑤ 午夜锚点（现在是 09:00 锚点 + 21:00 收工）；⑥ 旧 TASKS 数组结构（现在是 SLOTS + SUBJECTS + `todaySubjects()`/`todayWriteEnds()` 派生）；⑦ **自动轮转替用户决定今日科目**（v2.2.0 那版被用户明确否定：6 科全显示，科目由用户自己点选 3 个，轮转只作「今日建议」默认值）；⑧ 给新科目新建 `--c-xx` CSS 变量（真身在 JS `SUBJECTS[].color`）。

### 验证（确定性，不靠看图）

- `chrome --headless --dump-dom --virtual-time-budget=2000 http://127.0.0.1:PORT/rr_v4.html` → grep `#nums` 里 text 内容应为 `1 2 3 4 5 6 7 8 9 10 11 12`。
- 边界必查：09:00 锚点下 4h 任务应为 9/13/17；**21:00 时 `lastBoundary()` 必须返回 `null`（不许响）**。
- 后台可用性必查：确认主循环是 `setInterval` 而不是 rAF；隐藏标签页下 `setInterval` 被节流到 ≥1s 属正常（小时级提醒无影响）。
- rAF 平滑秒针必查：grep `requestAnimationFrame(frame)` ≥1 确认 rAF 循环已落地；`checkFire` 必须在 `setInterval(tick, 1000)` 内（不在 `frame()` 内），否则后台标签页 rAF 暂停会导致提醒静音。
- 毫秒精度必查：`renderHands` 和 `renderArcs` 均含 `getMilliseconds()`；`renderText` 有 `elClock.textContent!==s` 防护（避免 60fps 冗余 DOM 写入）。
- 三态必查：`getSlotState()` 返回 `pend`/`prog`/`done`；`rr_prog` localStorage 键存在且可读写。
- 弹窗必查：弹窗有「知道了」和「稍后提醒」两个按钮，无 ✓ 按钮；稍后提醒 toast 有「改为知道了」撤销按钮（`undo-btn` 类，8s 自动消失）。
- **点选区必查**（v2.3.0）：grep `#picks`、`#picksGrid`、`.pchip`（6 个）、`#pickCount`、`#btnRot` 全部命中；`rr_pick` localStorage 键存在且形如 `{ 'YYYY-MM-DD': ['cn','ma','en'] }`。
- **3 科上限必查**：点未选中的第 4 科被拒绝 + toast「今日 3 科已满」；`todaySubjects(now)` 在任何点选状态下都恰好返回 3 科（少于 3 时由轮转补齐）。
- **扇区色更新必查**：改科目后代码里 `lastSector` 被复位（置 -1）再调 `renderSector`，否则 `if(cur===lastSector) return` 早退导致色不更新。
- 页脚 / 按钮文案改完 grep 一遍 `Test Run|TODO|FIXME|预览提醒|后台测试|每周必刷` 确认无残留旧话术。

---

## 错题学习工作流

⚠️ **本节已迁出**：错题学习工作流（五步循环：交底 → 诊断错因 → 第一性原理推导 → 归纳套路 → 变式检验）及方法论基座（费曼学习法 / 十字路口提问法 / 双导图）、错题本索引，均迁至 `kuangketongxue/gaokao-to-tsinghua` 的 `projects/gaokao-learn/`（`CLAUDE.md`「错题学习工作流」段 + `错题本.md` + `资料/如何高效构建知识体系.md`）。本仓不再承载考试内容。

---

## 已完成事项

- [x] 部署到 GitHub 私有仓库 `kuangketongxue/hourly-reminder`（含 `index.html` + `背景图片.jpg` + `CLAUDE.md` + README + README_zh + LICENSE + .pagesignore + CHANGELOG + deploy.yml；私有仓不公开源码）
- [x] 部署到 Cloudflare Pages `hourly-reminder.pages.dev`（GitHub Actions + `CLOUDFLARE_API_TOKEN` repo secret；wrangler 在 runner 上跑，本机不装）
- [x] 线上验证 + 删本地文件夹 `OneDrive\Desktop\复习提醒\`（2026-09-11；对抗性审查确认云端严格 ≥ 本地，本地是过期副本）
- [x] ~~背景图片版权确认~~ — 用户取消：「背景图片不需要管」（2026-09-11）
- [x] v2.0.0 任务结构重构：「每周必刷」→「每 4h 写一科」（语文/英语/政治），眼操改 3 组可点击复选框，提示音规则重构（知道了/稍后提醒/25s×2），删除预览/后台测试/T/N（2026-09-11）
- [x] v2.1.1 稍后提醒误触可撤销：toast「改为知道了」8s 撤销窗口（2026-09-11）
- [x] v2.1.2 秒针平滑扫动：rAF 驱动视觉 + getMilliseconds 毫秒精度 + 主循环拆分 setInterval/rAF + 删死变量 lastTick（2026-09-12；commit e772324046b0）
- [x] v2.2.0 6 科轮转 + 钟表裁顶修复：科目 3→6（语文/数学/英语/政治/物理/化学）+ 日历轮转（6 天一周期，每日 3 科，每科出现 3 次）+ 写作 slot 改存 subIdx 由 slotDisplay 动态解析（修跨午夜科目名陈旧）+ WRITE_ENDS 硬编码改 todayWriteEnds 派生 + .stage justify-content:safe center 修钟表裁顶（2026-09-12）
- [x] v2.3.0 今日科目点选（决定权交还用户）：6 科全部常驻可点选（`#picks` + `#picksGrid` 6 个 `.pchip` + `#pickCount` n/3 + `#btnRot`「用轮转建议」）、用户自选 3 科、轮转降级为「今日建议」默认值（`rotationSubjects` 生成 / `todaySubjects` 点选优先 + 轮转补齐）、`rr_pick` 按 `YYYY-MM-DD` 持久化（3 天滚动清理、跨午夜自动回落轮转默认）、点第 4 科拒绝「今日 3 科已满」、改科目后 `lastSector` 复位再 `renderSector`、页头 sub「每4h一科·你选3科」+ 表盘中央「6科自选 · 每日3科 · 12H」（2026-09-12；commit 待回填）
- [ ] 小红书文章发布后，链接回填到 README「已发布文章」索引
