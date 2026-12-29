<div align="center">
  <h1>🕰️ Hourly Reminder</h1>
  <p><strong>Time-triggered study reminders + work-hour tracking · one HTML file, zero dependencies, works offline</strong></p>
</div>

<p align="center">
  <a href="https://github.com/kuangketongxue/hourly-reminder/releases"><img src="https://img.shields.io/github/v/release/kuangketongxue/hourly-reminder?label=release&color=blue" alt="release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/kuangketongxue/hourly-reminder?color=green" alt="license"></a>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/changelog-Keep%20a%20Changelog-orange" alt="changelog"></a>
  <a href="https://hourly-reminder.pages.dev/"><img src="https://img.shields.io/website?url=https://hourly-reminder.pages.dev/&label=website" alt="website"></a>
</p>

<br/>

<p align="center">
  🌐 <a href="README_zh.md">中文</a> ·
  <a href="https://hourly-reminder.pages.dev/">Live Site</a> ·
  <a href="https://github.com/kuangketongxue/hourly-reminder/releases">Releases</a>
</p>

<br/>

## About

A single-file HTML page that **reminds you at fixed clock times** and **tracks how long you sat**.
When a slot comes due it pops a card and a desktop notification; one click ticks it off.
No framework, no build step, no external requests — it runs offline.

> **Since v4.0.0 this app keeps only the core.** The v3 hourly-bucket ledger, recitation cards,
> Chinese paper, knowledge-note task, daily settlement, CSV / `.ics` export and event log are gone.
> See `CHANGELOG.md` and the git history if you want the archaeology.

| Status | Notes |
|---|---|
| Version | v6.17.2 — the only source of truth is `CFG.version` in `public/index.html` (see [Releases](https://github.com/kuangketongxue/hourly-reminder/releases)) |
| License | MIT |
| Deployment | Cloudflare Pages (auto-deploy via GitHub Actions) |
| Data | `localStorage` only — there is no backend |

## The whole schedule, in one table

| Item | Value | Notes |
|---|---|---|
| Weekly quiz | **— · 0 slots** (no checklist at all since v5.9.27: the daily task card was removed) | The `quizMin` / `eyeMin` fields stay in `CFG` because other scripts read them by name, but they are empty, so no task, no checkbox, no dial arc is derived from them |
| Eye exercises | **19:00** (1 slot) | Same, green |
| Break reminder | **every hour on the hour — xx:00 only** — 09:00–21:00 on normal days; **15:00–21:00 on both Wednesday and Saturday** (v6.12.0: Wednesday used to start at 19:00); 20 s each (eye exercises · stand up and stretch neck & thighs · fetch water and drink · 20 s with your eyes off the screen) | **A dialog pops up** (not a 20-second pill that disappears while you are in another window) and it now runs a fixed three-step flow: **① eye exercises** (the clip is docked on the right side of the page — see below — so the dialog never blocks it) → **② a random song** the moment you tap “eye exercises done · start the break” → **③ do this hour's tasks while the song plays**. The song comes from your Bilibili favourites (72 tracks), **each track plays at most once per day** (the list reshuffles only after the whole round is played), and it plays in a small **in-page player at the bottom-right** instead of a new tab — so it stops by itself when the track ends and you can stop it with one tap. A break lands on the hour, and the routine-hour nudge lands there too — the two merge into **one dialog** (its sub-line lists that hour's tasks). All reminders share one notification tag, so there is never more than one card on the desktop. |
| Routine hours | **10:00–20:00, every full hour except 17:00** | v5.9.25: at the top of each hour a desktop card plus an in-page nudge say **背诵卡片笔记 · 英语听说训练 · 今日英语单词复习**. It is a pure reminder layer — it never enters the checklist, the denominator or the dial arc, and there is nothing to tick. 21:00 is treated as clock-out, so the last nudge is 20:00. If a task slot lands on the same full hour (10:00 weekly paper, 19:00 eye exercise), only the task dialog opens and the hour nudge is marked as delivered then and there — closing the task dialog does not fire a second popup. |
| Topic days | **Wednesday / Saturday** | Only two things, and since v6.12.0 **both days share one clock**: breaks hourly **15:00–20:00 (6 slots)**, plus a countdown progress bar **15:00–20:50** for "知识点文档补全" (one reminder at the window start). Wednesday no longer runs 19:00–21:00. Regular checklist slots are not scheduled, but the list stays visible and **ticks still count** |
| Work timer | 12 h daily target | Manual start / pause, session-interval model. The wind-down hour is adjustable (18–23); segments after it are drawn in a cool colour beside a wind-down marker — that is "longer than planned", not a violation |
| Catch-up window | 30 min | Opening the page late still fires the slot you just missed |
| Efficiency log | **v6.14.0** | A notebook for “what I did between what time and what time, and how much”. Three category levels mirroring the Feishu 「时间负债」 Base: **management dimension** (收入管理 / 时间管理 / 项目管理) → **level-1 category**, which filters by dimension (时间管理 gives 工作 / 生活 / 学习 / 娱乐 / 休息 / 运动; 收入管理 gives the four income types; 项目管理 gives 生产型 / 学习型项目) → **level-2 project** (7 fixed items: 日常学习 / 通勤 / 跑步 / 阅读 / 健身 / 睡觉 / 人情活动). Add start and end times down to the second, the amount and its unit — the page computes **efficiency = minutes ÷ amount**, i.e. minutes per unit (e.g. 4 pages in 90 min = 22.5 min/page, lower is better), matching all 46 real records in that Base. Kept per day in `hr4_eff`, last 60 days; every day starts blank and yesterday never leaks in. The daily-review script reads it through `window.__hr4.effSummary()`. |

- The brass dial on top marks every busy hour; the second hand runs, and the readout below shows
  “now / countdown / next slot”.
- **Today's tasks**: **0 rows** — no quiz / eye-exercise checklist (v5.9.27). The separate **ROUTINE** grid (v5.9.29, 10:00–21:00) keeps its own ticks and does not feed the work-hour denominator. Since **v6.12.0** its rows run in this order, top to bottom: **眼保健操 → 休息 → 背诵卡片笔记 → 今日英语单词复习 → 英语听说训练 → 中英错句本复习 → 英语卷+动笔写作文**, and every break cell carries the note 「站起来拉伸+打水喝水」 under its checkbox. Ticks, makeup marks and hour-level auto-tick are unchanged.
- **Last 14 days** bar chart: dashed target line, bars above it turn gold, today is outlined.
- Tap the version in the footer to open the changelog.

## Getting Started

Just open <https://hourly-reminder.pages.dev/>. To run it locally:

```bash
git clone https://github.com/kuangketongxue/hourly-reminder.git
cd hourly-reminder
# the only artifact is public/index.html — open it directly, no npm install needed
```

### Making reminders reach you

1. Click “开启桌面提醒” (enable desktop notifications) at the top of the page;
2. Keep the tab pinned on a second screen or on your phone — **closing the page stops reminders**,
   which is a hard limit of a front-end-only app;
3. On iOS, notifications only work after “Add to Home Screen”.

### The eye-exercise clip, docked on the right

The eye-exercise clip used to be embedded **inside** the break dialog, in a 180 px-high iframe.
That squeezed the Bilibili player's own controls (progress, volume, full screen) out of reach, and
closing the dialog — by hand or by the 60-second auto-skip — stopped the video mid-routine. It now
lives in a panel docked to the right edge of the page (`#eyeDock`), completely independent of any
dialog:

- three widths (300 / 380 / 480 px, remembered across visits), full screen, replay, close;
- the eye button in the header opens it and starts playing right away; pressing it again closes it;
- **every time you start it, it plays from the beginning** — the eye routine is one sequence of
  movements, so resuming from where you stopped would be pointless. `playEyeVideo()` unloads the
  iframe (`about:blank`) before re-pointing it; merely re-assigning the same URL would leave the
  picture where it was;
- while it is playing, the break dialog no longer auto-dismisses after 60 s (up to 8 minutes);
- if the player cannot load, the panel footer links straight to the video on Bilibili.

## Settings

`≡` in the top-right corner opens the settings drawer:

- **Desktop notifications** — permission state and the enable button;
- **Break reminder** — master switch, eye-rest length (10–60 s; the interval is fixed to the top of the hour);
- **Sound** — a three-note chime synthesised with Web Audio (no audio files);
- **Daily target** — 1–20 hours;
- **Clear today's ticks and timer** (the JSON export is gone as of v5.2.0 — nobody used it).

## Data

| Key | Contents |
|---|---|
| `hr4_done` | `{'2026-10-15|quiz600': 1}` ticks |
| `hr4_fired` | Same shape, slots already announced (dedupe) |
| `hr4_sess` | `[[start, end|null, heartbeat], …]` timing sessions |
| `hr4_cfg` | `{goalH, winEndH, restOn, step, sec, sound}` |
| `hr4_last_rest` | `'2026-10-15|600'` last break |
| `hr4_permooff` | `1` = the user dismissed the “enable notifications” banner |
| `hr4_eff` | `{ '2026-12-28': [ {id, st, en, c1, c2, c3, txt, amt, unit, min, eff} ] }` — the efficiency log, one array per day, `efPrune()` keeps the last 60 days |

Timing uses a **session-interval model**: every statistic is Σ(session ∩ range), so crossing midnight,
a week or a month is automatically correct. While running, a heartbeat is persisted every 10 s.
On reopen, if the heartbeat is older than 2 minutes the gap is attributed to a day:
**a gap within the same day still counts** (screen lock / sleep / switching away usually means the user
really kept studying — dropping it would throw the work away; a toast explains it on return), and
**only an overnight gap** is cut at the last heartbeat, which is what prevents a whole night of phantom time.

## Development

```bash
# Behaviour assertions (jsdom runs the real page script, 776 checks, ~2 s)
NODE_PATH=<your node_modules> node tools/check.js

# Accessibility (axe-core, 2 viewports × 9 states, ~110 s)
NODE_PATH=<your node_modules> node tools/axe_audit.js public/index.html --gate
```

- The schedule has exactly one source of truth: `CFG` in `public/index.html`
  (`quizMin` / `eyeMin` / `offDays` / `planHours` / `restStep` …). The task table, the denominator and every
  time string are derived from it — **never write a second copy of the timetable**.
- Invariants and the “do not regress” list live in [`CLAUDE.md`](CLAUDE.md).
- `tools/verify_hourly.py` / `verify2_hourly.py` belong to v3 and are retired; `docs_gate.py` and
  `smoke.js` are **live gates** — run both after changing the schedule.

## Deployment

Pushing to `main` triggers `wrangler pages deploy public` via GitHub Actions. The eight ~909-byte files
under `public/` (`CLAUDE.md` / `CHANGELOG.md` / `README*.md` / `LICENSE` / `.gitignore` / `.pagesignore`)
are cache guards for stale edge caches — leave them alone.

## License

[MIT](LICENSE)
