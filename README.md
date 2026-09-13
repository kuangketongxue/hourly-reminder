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

The visual is a **12-hour brass desk clock** — the hour hand makes two full rotations per day, with a **12-segment activity ring** using **red / yellow / green** for subject writing / English listening / eye exercises. The current segment is highlighted, and a "now" readout under the dial tells you exactly what to do this hour. Built as a single HTML file with zero dependencies, it works fully offline.

| Status | Notes |
|---|---|
| Version | v2.4.0 (see [Releases](https://github.com/kuangketongxue/hourly-reminder/releases)) |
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

Then open `index.html` in your browser. Or visit the [live site](https://hourly-reminder.pages.dev/) directly.

<p align="right">(<a href="#getting-started">back to top</a>)</p>

## Usage

The clock runs from 09:00 to 21:00 as **12 hourly slots** — seamless, one activity per slot. The three activity types are colour-coded **red / yellow / green** across the dial's activity ring, the ledger rows, the alert modal and the "now" bar:

| Time | Activity | Color |
|------|----------|-------|
| 09:00 | Eye exercises, set 1 | Green `#5f9e5a` |
| 10:00 | Subject writing #1 · Chinese | Red `#c14438` |
| 11:00 | English listening #1 | Yellow `#d9a520` |
| 12:00 | Subject writing #2 · Math | Red |
| 13:00 | Eye exercises, set 2 | Green |
| 14:00 | Subject writing #3 · English | Red |
| 15:00 | English listening #2 | Yellow |
| 16:00 | Subject writing #4 · Politics | Red |
| 17:00 | Eye exercises, set 3 | Green |
| 18:00 | Subject writing #5 · Physics | Red |
| 19:00 | English listening #3 | Yellow |
| 20:00 | Subject writing #6 · Chemistry | Red |

By task:

| Task | Frequency | Checkboxes |
|------|-----------|------------|
| Subject writing | One every 2 hours, 6 per day | 6 (Chinese / Math / English / Politics / Physics / Chemistry, one each) |
| English listening | One every 4 hours (11:00 / 15:00 / 19:00) | 3 |
| Eye exercises | One every 4 hours (09:00 / 13:00 / 17:00, fixed) | 3 |

**Total: 12 checkboxes.**

### Reading the clock

- **Activity ring**: 12 arcs on the outer dial, one per hour, coloured by activity (red writing / yellow listening / green eye exercises). The **current segment is thickened and highlighted**, the rest are dimmed.
- **Now bar**: directly under the dial — the current activity, its time range, and a live `MM:SS` countdown, tinted with the current segment's color.
- **Legend**: a three-colour key under the dial.
- **Progress arcs**: outer brass arc = today's overall progress; inner arc = current slot progress (colored by the current activity).
- The dial is **12-hour** (the hour hand wraps twice a day); the digital readout below uses 24-hour time to disambiguate.

### Rest days

Wednesdays and Saturdays are automatic rest days — no reminders, no work. The clock shows a "休息日" banner, the ledger is dimmed, and the dial is desaturated.

**Features:**
- 🔔 Hourly boundary-triggered reminders with a 10-min grace window — exactly one slot per hour
- 🕰️ 12-hour brass clock with a 12-segment three-colour activity ring, current segment highlighted
- 🎯 "Now" bar: tells you what this hour is for and how much of it is left
- ✅ Three-state checkboxes: pending → in-progress (pulsing) → done (12 total)
- 🔔 Alert modal: "Got it" (stops chime, marks in-progress) + "Remind later" (15-min snooze, undoable within 8s)
- 🛌 Rest days (Wed/Sat auto-sleep, no reminders)
- 💾 localStorage persistence (`rr_fired`, `rr_prog`, `rr_done` keys, 3-day rolling cleanup)
- 🔊 WebAudio three-tone chime (E6→B6→E7), repeats every 25s up to 2×
- ⌨️ Keyboard shortcuts: Space (pause), Esc (close)

<p align="right">(<a href="#usage">back to top</a>)</p>

## Roadmap

- [ ] PWA support for true offline use
- [ ] Customizable rest days / active window / slot length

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
