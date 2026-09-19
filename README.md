<div align="center">
  <h1>🕰️ Hourly Reminder</h1>
  <p><strong>A boundary-triggered study reminder for high school seniors — brass clock face, 09:00–21:00</strong></p>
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

**Hourly Reminder** is a single-file HTML study reminder tool designed for high school seniors preparing for the Gaokao. Unlike countdown timers, it uses a **boundary-triggered** model: 09:00–21:00 is split into **12 hourly slots**, one activity per slot — not triggered after elapsed time.

The visual is a **12-hour brass desk clock** — the hour hand makes two full rotations per day, as a **3D brass body you can drag to spin 360°**, with a **12-segment activity ring** using **red / yellow / green** for subject writing / English listening / eye exercises, plus **grey** for the idle hour. The current segment is highlighted, and a "now" readout under the dial tells you exactly what to do this hour. Built as a single HTML file with zero dependencies, it works fully offline.

| Status | Notes |
|---|---|
| Version | v3.3.1 (see [Releases](https://github.com/kuangketongxue/hourly-reminder/releases)) |
| License | MIT |
| Deployment | Cloudflare Pages (auto-deploy via GitHub Actions) |

### Built With

- Vanilla HTML / CSS / JavaScript — no frameworks, no build step
- Web Audio API for notification sounds
- localStorage for daily state persistence
- Cloudflare Pages + GitHub Actions CI/CD

<p align="right">(<a href="#about">back to top</a>)</p>

## Getting Started

### Prerequisites

- A modern web browser (Chrome, Firefox, Edge, Safari)

### Installation

```bash
git clone https://github.com/kuangketongxue/hourly-reminder.git
cd hourly-reminder
```

Then open `public/index.html` in your browser. Or visit the [live site](https://hourly-reminder.pages.dev/) directly.

<p align="right">(<a href="#getting-started">back to top</a>)</p>

## Usage

The clock runs 09:00–21:00 as **hourly buckets**: one bucket per hour (09–10, 10–11, … 20–21), one activity per bucket. The three activity types are colour-coded **red / yellow / green**, plus a grey **idle** colour for "nothing scheduled". The same palette drives the dial's activity ring, the ledger rows, the alert modal, and the "now" bar:

| Time | Activity | Color |
|------|----------|-------|
| 09:00 – 10:00 | **Idle** · just arrived / settle in / prep — no writing, listening or drill | Grey `#8a7d66` |
| 10:00 – 11:00 | Subject writing #1 · Chinese | Red `#c14438` |
| 11:00 – 12:00 | English listening #2 *(hourly layer)* | Yellow `#d9a520` |
| 12:00 – 13:00 | Subject writing #2 · Math | Red |
| 13:00 – 14:00 | Eye exercises, set 1 | Green `#5f9e5a` |
| 14:00 – 15:00 | Subject writing #3 · English | Red |
| 15:00 – 16:00 | English listening #6 *(hourly layer)* | Yellow |
| 16:00 – 17:00 | Subject writing #4 · Politics | Red |
| 17:00 – 18:00 | Eye exercises, set 2 | Green |
| 18:00 – 19:00 | Subject writing #5 · Physics | Red |
| 19:00 – 20:00 | English listening #10 *(hourly layer)* | Yellow |
| 20:00 – 21:00 | Subject writing #6 · Chemistry | Red |
| **21:00** | Eye exercises, set 3 (wrapping up) | Green |

**English listening runs every hour** (10:00, 11:00, … 20:00 — 11 sessions) as a *parallel layer*, not a
bucket activity. An hour can therefore carry both a bucket activity and a listening session — they arrive
in the same alert. The dial ring still shows the bucket colour, so those three yellow segments stay put.

By task:

| Task | Frequency | Checkboxes |
|------|-----------|------------|
| Subject writing | One every 2 hours, 6 per day | 6 (Chinese / Math / English / Politics / Physics / Chemistry, one each) |
| English listening | **Every hour, 10:00–20:00** (parallel layer) | 11 |
| Eye exercises | 13:00 / 17:00 / 21:00 (always after your eyes have worked) | 3 |
| Card recitation | 06:00 / 13:05 / 18:00 / 20:30 (fixed-time layer) | 4 |
| Dictation | 10:00, three subjects (Chinese classics / Politics key points / English essay templates) | 3 |

**27 checkboxes in total** — 20 on the hourly-bucket wall (6 writing + 11 listening + 3 eye exercises; 09:00–10:00 is idle — no writing or listening), plus 7 fixed-time recitation/dictation slots (4 recite + 3 dictate).

### Rotating the clock

- **Drag to rotate**: drag horizontally for a full **360°** spin, vertically to tilt (up to ±72°); **double-click to reset** to the front. Spin it around and the brass back plate shows the digital time and current activity.
- **Activity ring**: 12 arcs on the outer dial, one per hourly bucket, coloured by activity (red writing / yellow listening / green eye exercises / grey idle). The **current bucket is thickened and highlighted**, the rest are dimmed.
- **Eye-exercise markers**: green diamonds sit just outside the ring at 13:00 / 17:00 / 21:00; the one that is due scales up and lights up.
- **Now bar**: directly under the dial — what this hour is for, its time range, and a live `MM:SS` countdown, tinted with the current bucket's color.
- **Progress arcs**: outer brass arc = today's overall progress; inner arc = current bucket progress (colored by the current activity).
- The dial is **12-hour** (the hour hand wraps twice a day); the digital readout below uses 24-hour time to disambiguate.

### Rest days

Wednesdays and Saturdays are **default** rest days — no reminders, no work. The clock shows a "休息日" banner, the ledger is dimmed, and the dial is desaturated. Since v3.0.0 the rest days are **configurable** in Settings (any combination of the seven weekdays), and the ledger **stays clickable** so you can still tick things off by hand.

**Features:**
- 🔮 **3D clock**: a brass body with real thickness you can drag to spin 360° (pure CSS 3D — no dependencies, works offline)
- 🔔 Boundary-triggered reminders with a 10-min grace window — one alert per boundary; when several tasks land on the same boundary they merge into a single alert
- 🕰️ 12-hour brass clock with a 12-segment four-colour activity ring, current segment highlighted
- 🎯 "Now" bar: tells you what this hour is for and how much of it is left
- ✅ Three-state checkboxes: pending → in-progress (pulsing) → done (**27** total: 6 writing + 11 listening + 3 eye exercises + 4 recite + 3 dictation, laid out as 5 ledger rows)
- ⏳ **Rest countdown**: every 20 minutes from 09:00–21:00 the screen is fully covered by a 20-second ring countdown that dismisses itself until the next slot (toggleable in Settings, Esc to skip)
- 🔔 Alert modal: "Got it" (stops chime, marks in-progress) + "Remind later" (configurable snooze — 5/10/15/30 min, default 15; undoable within 8s)
- 🛌 Configurable rest days (default Wed/Sat) — no reminders, but the ledger stays clickable
- ⚙️ **Settings drawer** (right side, 3 tabs): pause / sound / volume / snooze length / rest countdown / notification permission / rest days / retention / calendar scope — all persisted
- 📊 **History & traceability**: **completion-rate first** (today / 14-day / missed items / valid streak ≥60%), 14-day bars scaled by rate, per-event stream — every tick / undo / alert / "got it" / rest break is written to a local log (`rr_log`, 90-day retention). Net done = ticks − undos; rest days are excluded from the denominator
- 💾 localStorage persistence (`rr_fired`, `rr_prog`, `rr_done`, `rr_rest_on`, `rr_log`, `rr_vol`, `rr_snooze`, `rr_keep`, `rr_offdays`, `rr_audio_unlocked`, `rr_ics_scope`, `rr_last_backup`; 3-day rolling cleanup for the tick state)
- 📤 Export JSON (full backup) / CSV (event log), import (merge mode)
- 📅 **Export the schedule as `.ics`**: import it into your phone/desktop calendar and reminders fire **even with the tab closed** — zero permissions, no backend, weekly recurrence with rest days excluded. Three scopes: 7 / 16 / 27 events. The calendar can't know what you ticked, so the default scope only carries the must-be-there slots
- 🔄 **Multi-tab safe**: state is persisted one checkbox at a time and the page listens for `storage` events, so two tabs no longer overwrite each other's ticks (settings are deliberately not synced)
- 💾 **Stale-backup nudge**: settings warn once no export is older than 7 days (any export format resets it)
- 🧾 In-app changelog with collapsible per-version entries and 新增 / 改进 / 修复 / 文档 tags
- 🔊 WebAudio three-tone chime (E6→B6→E7), repeats every 25s up to 2×
- ⌨️ Keyboard shortcuts: Space (pause — ignored while focus is on a button/link/input, and while the drawer is open), Esc (closes rest overlay → drawer → alert, in that order)

## Roadmap

- [ ] PWA support for true offline use
- [ ] Customizable active window / slot length

See [CHANGELOG.md](CHANGELOG.md) for what has shipped.

<p align="right">(<a href="#roadmap">back to top</a>)</p>

## Contributing

Contributions are welcome!

1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the Branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

### Contributors

<a href="https://github.com/kuangketongxue/hourly-reminder/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=kuangketongxue/hourly-reminder" alt="contributors" />
</a>

<p align="right">(<a href="#contributing">back to top</a>)</p>

## License

Distributed under the **MIT License**. See [`LICENSE`](LICENSE) for more information.

<p align="right">(<a href="#license">back to top</a>)</p>

<div align="center">
  <b>If this project helped you, a ⭐ is appreciated.</b>
</div>
