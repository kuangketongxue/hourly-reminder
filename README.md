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

**Hourly Reminder** is a single-file HTML study reminder tool designed for high school seniors preparing for the Gaokao. Unlike countdown timers, it uses a **boundary-triggered** model: reminders fire at fixed hourly boundaries — English review and listening every hour, subject writing and eye exercises every 4 hours — not after elapsed time.

The visual is a **12-hour brass desk clock** — the hour hand makes two full rotations per day, with color-coded sectors showing which subject is active. Built as a single HTML file with zero dependencies, it works fully offline.

| Status | Notes |
|---|---|
| Version | v2.3.0 (see [Releases](https://github.com/kuangketongxue/hourly-reminder/releases)) |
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

The clock runs from 09:00 to 21:00. Reminders fire on a **1h + 4h hybrid schedule**:

### Hourly tasks (every 1h, 12 checkboxes each)

| Task | Frequency | Checkboxes | Color |
|------|-----------|------------|-------|
| English Review (英语一轮) | Every 1h, 09:00–21:00 | 12 | Brass gold `#c9a227` |
| English Listening (英语听说) | Every 1h, 09:00–21:00 | 12 | Antique brass `#a0863e` |

### 4-hour tasks (every 4h, 3 checkboxes each)

| Task | Time | Subject | Color |
|------|------|---------|-------|
| Subject Writing #1 | 09:00 – 13:00 | today's 1st subject | today's 1st subject color |
| Subject Writing #2 | 13:00 – 17:00 | today's 2nd subject | today's 2nd subject color |
| Subject Writing #3 | 17:00 – 21:00 | today's 3rd subject | today's 3rd subject color |
| Eye Exercises (3 groups) | 09:00 / 13:00 / 17:00 | — | Amber `#c48a3e` |

**6 subjects, you pick 3:** All six — Chinese / Math / English / Politics / Physics / Chemistry — are always shown as tappable chips. **You choose the 3 subjects for today** (max 3: one per writing slot); the tool no longer decides for you. The 6-day rotation (`rotationSubjects`, each subject appearing exactly 3 times per cycle) is kept only as a **default suggestion** — it fills the remaining slots when you haven't picked yet, and the "use rotation suggestion" button restores it. Picking a 4th subject is refused. Writing slots' names and colors resolve dynamically from today's 3 subjects, so they roll over cleanly at midnight (`rr_pick` is stored per date, so an open tab lands on the new day's rotation default automatically):

| Subject | Color |
|---------|-------|
| 语文 Chinese | Cinnabar `#c14438` |
| 数学 Math | Violet `#8b7ab8` |
| 英语 English | Indigo `#7c8fb0` |
| 政治 Politics | Verdigris `#6f9c8f` |
| 物理 Physics | Rose `#b86a85` |
| 化学 Chemistry | Olive `#8a9a3c` |

**Total: 30 checkboxes** (12 + 12 + 3 + 3).

### Write-subject start/end alerts

At each subject boundary, a popup reminds you what's starting and what's ending (names are today's 1st/2nd/3rd subject):
- 09:00 — 1st subject starts
- 13:00 — 1st subject ends, 2nd subject starts
- 17:00 — 2nd subject ends, 3rd subject starts
- 21:00 — 3rd subject ends (daily writing complete)

### Rest days

Wednesdays and Saturdays are automatic rest days — no reminders, no work. The clock shows a "休息日" banner, the ledger is dimmed, and the dial is desaturated.

**Features:**
- 🔔 1h+4h hybrid boundary-triggered reminders with 10-min grace window
- 🕰️ 12-hour brass clock with sectors colored by the 3 subjects you picked (6 subjects always shown, you pick 3: cinnabar / violet / indigo / verdigris / rose / olive)
- 🎯 Pick your own 3 subjects for the day (6 always visible, max 3; the 6-day rotation is kept only as a default suggestion)
- ✅ Three-state checkboxes: pending → in-progress (pulsing) → done (30 total)
- 🔔 Alert modal: "Got it" (stops chime, marks in-progress) + "Remind later" (15-min snooze, undoable within 8s)
- 📢 Write-subject start/end alerts (no checkbox, popup only)
- 🛌 Rest days (Wed/Sat auto-sleep, no reminders)
- 🔇 Quiet hours (23:00–07:00, no reminders)
- 💾 localStorage persistence (`rr_fired`, `rr_prog`, `rr_done`, `rr_pick` keys, 3-day rolling cleanup)
- 🔊 WebAudio three-tone chime (E6→B6→E7), repeats every 25s up to 2×
- ⌨️ Keyboard shortcuts: Space (pause), Esc (close)

<p align="right">(<a href="#usage">back to top</a>)</p>

## Roadmap

- [ ] PWA support for true offline use
- [ ] Customizable rest days / active window / rotation phase (per-day subject choice already shipped in v2.3.0)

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
