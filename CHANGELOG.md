# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-09-11

### Added

- 12-hour brass desk clock visual (hour hand makes two rotations per day)
- Boundary-triggered reminder model (not countdown) with 2-min grace window
- English review task (every 1h, 09:00–21:00, 12 daily)
- Eye exercise task (every 4h, 3 daily)
- Completion checkboxes with daily statistics (N reminders · X done · Y%)
- Quiet hours (23:00–07:00, no reminders, 🌙 indicator)
- 20-20-20 eye rest rule (every 20 min, 20 sec, look 20 ft away)
- WebAudio three-tone chime (E6→B6→E7), repeats every 18s up to 5×
- localStorage persistence (`rr_done` key, daily auto-reset, 3-day rolling cleanup)
- Keyboard shortcuts: Space (pause), Esc (close), T (preview), N (notifications)
- Cloudflare Pages deployment via GitHub Actions (auto-deploy on push to main)
- System font stack (PingFang SC / Songti SC / Microsoft YaHei / SimSun / Georgia / Courier New)
- Background image support (`背景图片.jpg`)

### Technical

- Single-file HTML, zero external dependencies
- Visibility change / focus event re-check (handles tab switching)
- Favicon color change + tab title flash on trigger
- `.pagesignore` excludes CLAUDE.md / README.md / LICENSE / .gitignore / .github / .pagesignore from deployment
