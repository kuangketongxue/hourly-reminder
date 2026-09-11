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

**Hourly Reminder** is a single-file HTML study reminder tool designed for high school seniors preparing for the Gaokao. Unlike countdown timers, it uses a **boundary-triggered** model: reminders fire at fixed 4-hour boundaries — one subject per slot (Chinese / English / Politics), plus eye exercises — not after elapsed time.

The visual is a **12-hour brass desk clock** — the hour hand makes two full rotations per day, with color-coded sectors showing which subject is active. Built as a single HTML file with zero dependencies, it works fully offline.

| Status | Notes |
|---|---|
| Version | v2.0.0 (see [Releases](https://github.com/kuangketongxue/hourly-reminder/releases)) |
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

The clock runs from 09:00 to 21:00, divided into three 4-hour slots. At each boundary, a reminder popup appears with a sound chime:

| Slot | Time | Subject |
|------|------|---------|
| 1 | 09:00 – 13:00 | Chinese (语文) |
| 2 | 13:00 – 17:00 | English (英语) |
| 3 | 17:00 – 21:00 | Politics (政治) |

Eye exercises (3 groups) share the same 4-hour boundaries.

**Features:**
- 🔔 Boundary-triggered reminders (not countdown) with 10-min grace window
- 🕰️ 12-hour brass clock with color-coded subject sectors (cinnabar / indigo / verdigris)
- ✅ Three-state checkboxes: pending → in-progress (pulsing) → done
- 🔔 Alert modal: "Got it" (stops chime, marks in-progress) + "Remind later" (15-min snooze)
- 🔇 Quiet hours (23:00–07:00, no reminders)
- 💾 localStorage persistence (`rr_fired`, `rr_prog`, `rr_done` keys, 3-day rolling cleanup)
- 🔊 WebAudio three-tone chime (E6→B6→E7), repeats every 25s up to 2×
- ⌨️ Keyboard shortcuts: Space (pause), Esc (close)

<p align="right">(<a href="#usage">back to top</a>)</p>

## Roadmap

- [ ] PWA support for true offline use
- [ ] Customizable subject schedule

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
