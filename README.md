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
| Version | v5.9.15 — the only source of truth is `CFG.version` in `public/index.html` (see [Releases](https://github.com/kuangketongxue/hourly-reminder/releases)) |
| License | MIT |
| Deployment | Cloudflare Pages (auto-deploy via GitHub Actions) |
| Data | `localStorage` only — there is no backend |

## The whole schedule, in one table

| Item | Value | Notes |
|---|---|---|
| Weekly quiz | **09:00 / 13:30** (2 slots · 2 checkboxes, one article each — one slot per window: 09:00–10:30 and 13:30–15:00; you can tick any time — inside its window counts as normal, outside it is recorded as 补做 / made-up work) | Normal days only; modal + desktop card + checkbox |
| Eye exercises | **19:00** (1 slot) | Same, green |
| Break reminder | **every 20 min, 09:00–21:00 on normal days; 12:00–21:00 on Wednesday / Saturday**, 20 s each | **A dialog pops up** (not a 20-second pill that disappears while you are in another window): it says which slot this is, how many are left, and offers “start the 20 s break” / “+5 min” / “skip this one”. When a break and a task (or a topic-hour reminder) land on the same minute, **only one dialog and one desktop card** are sent — both items are written into it. All reminders share one notification tag, so there is never more than one card on the desktop. |
| Topic days | **Wednesday / Saturday** | No longer silent: breaks from 12:00–21:00, plus one reminder at every full hour 13:00–21:00. Wednesday: reading 60 min + catch up on unfinished weekly tasks. Saturday: cleaning, laundry, stretching + reading 60 min. Regular checklist slots are not scheduled, but the list stays visible and **ticks still count** |
| Work timer | 12 h daily target | Manual start / pause, session-interval model. The wind-down hour is adjustable (18–23); segments after it are drawn in a cool colour beside a wind-down marker — that is "longer than planned", not a violation |
| Catch-up window | 30 min | Opening the page late still fires the slot you just missed |

- The brass dial on top marks every busy hour; the second hand runs, and the readout below shows
  “now / countdown / next slot”.
- **Today's tasks**: 3 rows, tap to tick; slots you missed turn amber.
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

## Settings

`≡` in the top-right corner opens the settings drawer:

- **Desktop notifications** — permission state and the enable button;
- **Break reminder** — master switch, interval (5–60 min, 5-minute steps), break length (10–60 s);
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

Timing uses a **session-interval model**: every statistic is Σ(session ∩ range), so crossing midnight,
a week or a month is automatically correct. While running, a heartbeat is persisted every 10 s.
On reopen, if the heartbeat is older than 2 minutes the gap is attributed to a day:
**a gap within the same day still counts** (screen lock / sleep / switching away usually means the user
really kept studying — dropping it would throw the work away; a toast explains it on return), and
**only an overnight gap** is cut at the last heartbeat, which is what prevents a whole night of phantom time.

## Development

```bash
# Behaviour assertions (jsdom runs the real page script, 588 checks, ~2 s)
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
