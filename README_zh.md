<div align="center">
  <h1>🕰️ 复习提醒 · 自习座钟</h1>
  <p><strong>到点提醒 + 工时统计 · 单文件、零依赖、离线可用</strong></p>
</div>

<p align="center">
  <a href="https://github.com/kuangketongxue/hourly-reminder/releases"><img src="https://img.shields.io/github/v/release/kuangketongxue/hourly-reminder?label=release&color=blue" alt="release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/kuangketongxue/hourly-reminder?color=green" alt="license"></a>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/changelog-Keep%20a%20Changelog-orange" alt="changelog"></a>
  <a href="https://hourly-reminder.pages.dev/"><img src="https://img.shields.io/website?url=https://hourly-reminder.pages.dev/&label=website" alt="website"></a>
</p>

<br/>

<p align="center">
  🌐 <a href="README.md">English</a> ·
  <a href="https://hourly-reminder.pages.dev/">在线站点</a> ·
  <a href="https://github.com/kuangketongxue/hourly-reminder/releases">版本发布</a>
</p>

<br/>

## 关于

一个单文件 HTML 的**到点提醒 + 工时统计**页面：一天里哪几个钟点该做哪件事，到点弹卡片、发桌面通知；
顺手记下今天坐了几小时。零框架、零构建、零外部请求，断网也能开。

> **v4.0.0 起只保留核心功能。** v3 的 12 个整点桶、5 组账本、背诵卡片、语文卷、知识点文档、
> 今日结算、完成庆祝、CSV / `.ics` 导出已整体删除（要考古请看 git 历史与 `CHANGELOG.md`）。

| 状态 | 说明 |
|---|---|
| 当前版本 | v6.13.0（唯一真源是 `public/index.html` 里的 `CFG.version`；见 [Releases](https://github.com/kuangketongxue/hourly-reminder/releases)） |
| 开源协议 | MIT |
| 部署方式 | Cloudflare Pages（GitHub Actions 自动部署） |
| 数据 | 只存在本机 `localStorage`，没有后端 |

## 一张表看完全部作息

| 项目 | 现值 | 说明 |
|---|---|---|
| 每周必刷 | **— · 0 档**（v5.9.27 起打卡任务整层撤掉，用户原话「原本的今日任务删了」） | `quizMin` / `eyeMin` 字段仍留在 `CFG` 里（跨仓脚本按字段名读），但值为空 ⇒ 不派生出任何任务、没有勾、没有表盘弧 |
| 眼保健操一组 | **19:00**（1 档） | 同上，绿色 |
| 休息提醒 | **每个整点一档（只有 xx:00）**；工作日 09:00–21:00，**周三与周六都是 15:00–21:00**（v6.12.0 起周三不再提前到晚上），每次 20 秒（眼保健操 · 站起来拉伸脖子和大腿 · 接水喝水 · 闭眼或看远处） | **到点弹窗走固定三步**：① 先做眼保健操（视频就在弹窗里放，不用跳网页）→ ② 点「眼操做完了 · 开始休息」，随机播一首歌 → ③ 一边听歌一边把这一档的任务做完。歌从你 B 站收藏夹「流程」的 72 首里随机挑，**同一天同一首只放一次**（整轮放完才重新洗牌），改成页面右下角的小条内嵌播放，不再弹新标签页，所以播完自己停、也能一键停掉。休息只在整点，而整点本来就有常规任务提醒 —— 两者按「同刻只弹一次」并进**同一个弹窗**（副行写这一档的任务），不再接力弹第二次。桌面卡片全局共用一个 tag，永远最多一张。没人理它，10 分钟后自己收起 |
| 常规任务整点 | **10:00–20:00 每个整点** | v5.9.25：每个整点发一张桌面卡 + 页内轻提示，内容是 **背诵卡片笔记 · 英语听说训练 · 今日英语单词复习**。它是纯提醒层 —— 不进清单、不进分母、不进表盘弧，也没有勾可打。21:00 算收工，所以最后一响是 20:00。任务卡撤掉后不会再有任务窗与整点撞车；这条「同刻让位」的保护代码留着，将来重新配任务时仍然生效 |
| 专题日 | **周三 / 周六** | 只做两件事；**v6.12.0 起两天同一套时刻**：15:00–20:00 每个整点休息 20 秒（共 6 档）；15:00–20:50「知识点文档补全」倒计时进度条（15:00 提醒一次）。周三不再走 19:00–21:00。常规打卡任务今天不排，清单照常显示、**打勾与计时照常能记** |
| 工作时长 | 12 小时目标 | 手动开始 / 暂停 + **本段读数 / 今日分段条 / ±15 分钟补记**，会话区间模型。
  收工时刻可在设置里调（18–23 点）；收工后继续学的段在分段条上染冷色并画一条收工参考线 —— 那是「比计划长」，不是违约 |
| 补响窗口 | 30 分钟 | 打开页面时补一次刚错过的档 |
| 效率本 | **v6.13.0** | 记「几点到几点做了什么、做了多少」。大类三选一（高考 / 赚钱 / 投资），再填二级、三级分类，开始与结束时间精确到秒，加上任务量和单位 —— 页面当场算 **效率 = 任务量 ÷ 分钟数**（如 4 页 ÷ 90 分钟 = 0.0444 页/分钟）。按天存在 `hr4_eff`，只留最近 60 天；每天打开都是空白的，昨天的不会混进来，历史点「前一天」能翻。每日复盘脚本通过 `window.__hr4.effSummary()` 读它。 |

- 页面顶部是**两台仪器并排**：左边黄铜表盘（外圈弧段标出每个有事做的钟点，秒针在走，
  下面是「此刻 / 倒计时 / 下一档 / 下次休息」），右边工时计（今日累计、目标进度、本段读数、
  今日分段条、开始/暂停与 ±15 分钟补记）。
- **今日任务** 0 行 —— v5.9.27 起没有可勾的东西了（用户原话「原本的今日任务删了」）。休息网格与工时记录不受影响；10:00–20:00 每个整点的常规任务只是轻提示，没有勾。
- **整点任务清单**（v5.9.29）：10:00–21:00 每个整点一档（21:00 那档叫「收工」），到点前标「未到点」，打完勾记一次；过点没勾的标「补做」，补上照样算数。每档右侧可以「挂起」到右侧待办，清单与待办共用同一个勾，不占工时分母。
- **记录卡**：最近 14 天柱状图（虚线是目标线，过线的柱子变金色，今天那根加描边）+ 本周 / 本月展开明细。
- 点页脚版本号可以直接打开更新记录。

## 快速开始

直接打开 <https://hourly-reminder.pages.dev/> 就能用。想本地跑：

```bash
git clone https://github.com/kuangketongxue/hourly-reminder.git
cd hourly-reminder
# 唯一的产物就是 public/index.html，双击打开即可（不需要 npm install）
```

### 挂在后台也能提醒

1. 点页面顶部「开启桌面提醒」授权；
2. 把标签页固定在第二个窗口或手机上常驻（**页面关掉后不会再提醒**，这是纯前端的硬限制）；
3. iOS 需要「添加到主屏幕」后才支持通知。

## 设置

页面右上角 `≡` 打开设置抽屉：

- **桌面通知**的授权状态与开启按钮；
- **休息提醒**总开关、眼睛休息秒数（10–60 秒；间隔固定为每整点，不再可调）；
- **提示音**（Web Audio 合成三音，无音频文件）；
- **每日目标** 1–20 小时；
- **清空今天打勾与计时**（v5.2.0 起「导出全部数据（JSON）」已删，实测从未产生过导出文件）。

## 数据

| 键 | 内容 |
|---|---|
| `hr4_done` | `{'2026-10-15|quiz540': 1}` 打勾（值 1 = 时段内正常记，2 = 时段外补做） |
| `hr4_fired` | 同上结构，已提醒过的档（防重复响） |
| `hr4_sess` | `[[起点, 终点|null, 心跳], …]` 计时会话 |
| `hr4_cfg` | `{goalH, winEndH, restOn, step, sec, sound}` |
| `hr4_last_rest` | `'2026-10-15|600'` 最后一次休息 |
| `hr4_permooff` | `1` = 用户把「开启桌面提醒」提示条关掉了 |
| `hr4_eff` | `{ '2026-12-28': [ {id, st, en, c1, c2, c3, txt, amt, unit, min, eff} ] }` —— 效率本，每天一个数组，`efPrune()` 只留最近 60 天 |

计时是**会话区间模型**：所有统计 = Σ(会话 ∩ 查询区间)，所以跨午夜、跨周、跨月自动正确。
运行中每 10 秒落一次心跳。重新打开时若心跳已超过 2 分钟，看这段空档落在哪一天：
**同一天内照算**（锁屏 / 休眠 / 切走那会儿人往往真的在学，砍掉等于白干，回来会用一条提示说明），
**只有跨天的空档**才把终点截在最后心跳 —— 防的是隔夜忘了关、虚增一整夜。

## 开发

```bash
# 行为断言（jsdom 真跑页面脚本，701 条断言，约 2s）
NODE_PATH=<你的 node_modules> node tools/check.js

# 无障碍（axe-core，两档视口 × 9 个状态，约 110s）
NODE_PATH=<你的 node_modules> node tools/axe_audit.js public/index.html --gate
```

- 作息真源只有一处：`public/index.html` 里的 `CFG`（`quizMin` / `eyeMin` / `offDays` / `planHours` / `restStep` …）。
  任务表、分母、文案里的时刻全部由它派生，**不要在任何地方再写第二遍时刻表**。
- 开发规范见 [`CLAUDE.md`](CLAUDE.md)（不变量与「不要回退」清单）。
- `tools/verify_hourly.py` / `verify2_hourly.py` 属于 v3，已退役；`docs_gate.py` 与 `smoke.js` 是**现役门禁**，
  改作息后必须一起跑（前者对账文档，后者秒级查启动）。

## 部署

推 `main` 后由 GitHub Actions 跑 `wrangler pages deploy public`。`public/` 下那 8 个约 909 字节的
`CLAUDE.md` / `CHANGELOG.md` / `README*.md` / `LICENSE` / `.gitignore` / `.pagesignore` 是缓存守卫占位，
删了会漏旧边缘缓存 —— 不要动它们。

## 开源协议

[MIT](LICENSE)
