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

The visual is a **12-hour brass desk clock** — the hour hand makes two full rotations per day, as a **3D brass body you can drag to spin 360°**, with a **12-segment activity ring**: **purple** for the recitation class (card recitation + English paper, 09:00–15:00) and **teal** for the Chinese paper (16:00–20:00). Green lives on the single eye-exercise diamond outside the ring, at 20:00; grey is the idle tick the ledger keeps at 21:00. The current segment is highlighted, and a "now" readout under the dial tells you exactly what to do this hour. Built as a single HTML file with zero dependencies, it works fully offline.

| Status | Notes |
|---|---|
| Version | v3.37.0 (see [Releases](https://github.com/kuangketongxue/hourly-reminder/releases)) |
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

The clock runs 09:00–21:00 as **hourly buckets**: one bucket per hour (09–10, 10–11, … 20–21), one activity per bucket. All twelve buckets are filled — **09:00–15:00 is English paper\* type-1 (7 slots)**, **16:00–20:00 is Chinese paper\* type-1 (5 slots)**. Activities are colour-coded **purple** (recitation class: card recitation + English paper), **teal** (Chinese paper) and **rose** (knowledge-note task); green is reserved for the eye-exercise diamond and grey for the single idle tick, both on the ledger. The same palette drives the dial's activity ring, the ledger timeline, the alert modal, and the "now" bar. Card recitation sits outside the hourly rotation (it fires at 6:30 / 8:30 / 20:30):

| Time | Activity | Color |
|------|----------|-------|
| 09:00 – 10:00 | English paper\* type-1 (first of seven) | Purple `#8d7ad6` |
| 10:00 – 11:00 | English paper\* type-1 | Purple |
| 11:00 – 12:00 | English paper\* type-1 | Purple |
| 12:00 – 13:00 | English paper\* type-1 | Purple |
| 13:00 – 14:00 | English paper\* type-1 | Purple |
| 14:00 – 15:00 | English paper\* type-1 | Purple |
| 15:00 – 16:00 | English paper\* type-1 (last) | Purple |
| 16:00 – 17:00 | Chinese paper\* type-1 | Teal `#5b8c9e` |
| 17:00 – 18:00 | Chinese paper\* type-1 | Teal |
| 18:00 – 19:00 | Chinese paper\* type-1 | Teal |
| 19:00 – 20:00 | Chinese paper\* type-1 | Teal |
| 20:00 – 21:00 | Chinese paper\* type-1 (last) **+ knowledge notes at 20:00 + eye exercises at 20:00** | Teal |

**Three moments do not sit on an hour boundary**: **6:30 / 8:30 / 20:30 card recitation** (morning / mid-morning / evening, one each). They fall outside the hourly rotation, so they **do not occupy a bucket on the dial's activity ring**, but `checkFire` has no window gate — **they still ring at their exact clock time** and count toward the daily score. **Nothing fires at or after 21:00** (v3.33.0).

**Ticked-off tasks never ring** (v3.34.0): all three reminder paths — the on-time scan, the wake-up catch-up, and the snooze re-fire — read the done table first, so a task you finished ahead of time is never reminded at its bell. Untick it inside the grace window and the reminder comes back (it is pending again); when several things share a minute (20:00), only the unfinished ones pop up.

**Eye exercises** are a single set at **20:00**, landing on the same minute as the last Chinese paper. Since v3.23.0 it **does have a checkbox** (you can tick it off), but it is deliberately kept out of `ALL` — **not counted** in the daily total, because an eye break should not dilute what "100% completion" means. The dial marks it with one green diamond just outside the ring.

**Knowledge notes** (v3.33.0) are one slot at **20:00**, on every day **except Saturday**, and the subject rotates with the weekday: **Mon Chinese / Tue Maths / Wed English / Thu Physics / Fri Chemistry / Sun Politics**. It carries a normal checkbox in rose `#c2748f`, it does fire its own reminder, and it is **kept out of `ALL`** as well (same rule as the eye break: a thing to do, not a thing that dilutes the completion rate). Its `.ics` export is **split into six per-weekday events** — one `VEVENT` can only carry one summary, so exporting it as a single weekly event would claim you do the same subject every day.

**Category celebrations** (v3.33.0): tick a whole category — **English paper 7 types / Chinese paper 5 types / recitation 3 slots / that day's knowledge notes** — and a congratulation card pops up on top of everything (`z-index 230`) saying *go tick it off in your planner*, with a short rising fanfare. It fires on the transition from "not complete" to "complete", so it never repeats by itself.

> **Retired layers, for the record:** three-subject dictation (13:30) was removed in v3.24.0; English listening and word breakout were merged into the English paper in v3.15.0; the error-refinement and subject-writing layers are gone (v3.3.0 / v3.5.0). Earlier revisions of this README described them as current — that drift is exactly what `tools/docs_gate.py` now checks for.

By task:

| Task | Frequency | Checkboxes | Counted |
|------|-----------|------------|---|
| **English paper\* type-1** | **09:00 – 15:00, every hour** | **7** | yes |
| **Chinese paper\* type-1** | **16:00 – 20:00, every hour** | **5** | yes |
| Card recitation | **6:30 / 8:30 / 20:30** | 3 | yes |
| Knowledge notes | **20:00**, one slot, by weekday (not Saturday) | 1 | **no** |
| Eye exercises | **20:00**, one set | 1 | **no** |

**15 checkboxes count toward the daily score** — **12 on the hourly rotation** (7 English + 5 Chinese) plus **3 recitation slots**. The knowledge-note and eye-exercise boxes are tickable but uncounted, so **the ledger shows 17 boxes on 18 axis rows** on a weekday (one row is the 21:00 idle tick, which has no checkbox; on Saturday the knowledge-note slot is absent, so 16 boxes on 17 rows) while the progress bar keeps **15 notches** at all times.
Since v3.8.0 everything sits on **one vertical 09:00–21:00 timeline**: each row reads time → task name → checkbox, and the groups are interleaved by clock time so the order you see is the order of your day. Whole hours with nothing scheduled (21:00) stay on the axis as empty ticks — no checkbox, not counted.

**Since v3.16.0 the row spacing on that axis follows real elapsed time** instead of being uniform: same-minute pairs are tightest, 30-minute gaps are tight (6:30 → 8:30 apart from the two-hour case), hour-to-hour gaps are standard, and the **two-hour gap (06:30 → 08:30)** is the widest. So *how long since the previous row* is readable straight off the layout. Whole hours also get a short horizontal tick on the axis (half hours do not), and a brass **"now" line** tracks the real clock — the dial tells you the time, the timeline tells you which stretch of the day you are in.

The **rest break** is not a task and is not part of those 15. It arrives **every 20 minutes by default** (configurable 10 / 15 / 20 / 30) and lasts **20 seconds** (configurable 10–60 s) across the whole day **up to 21:00** — resting is a physical need, not a study task, so it is not tied to the study window, but since v3.33.0 it stops at 21:00 together with everything else (**no reminder of any kind fires after 21:00**). With notification permission granted you get a **silent desktop card** (*move around / rest your eyes / drink water*) **plus a floating countdown pill** in the corner, so the page still shows how long the break lasts; without permission it falls back to an in-page full-screen ring countdown, so the reminder is never silently lost. Dismissing it early means **"skip"**: the next break is deferred by a full interval, and the subtitle chip always shows **when the next one lands** (`下一档 HH:MM`). Next to it, **"稍后" (snooze, v3.34.0)** defers only **5 minutes** — for "not now, but soon" — while skip still means a full fresh interval. When the countdown runs out on its own you get a quiet confirmation ("✓ this break is done · next one HH:MM", v3.35.0), so a finished break feels finished — skip and snooze deliberately stay silent about it. The card itself carries **progress** (v3.36.0): its last line reads "today's break #N · M more until wrap-up" (the day's last one says so), counted from the day's break log, so thirty cards a day stop being thirty identical cards. Rest days **stop the card too** (v3.37.0 — "no electronics all Saturday", 2026-10-17; the break timer renews silently underneath so the next workday does not open with a backlog burst). This reverses the v3.27.0 rule that the break keeps firing on rest days.

### Rotating the clock

- **Drag to rotate**: drag horizontally for a full **360°** spin, vertically to tilt (up to ±72°); **double-click to reset** to the front. Spin it around and the brass back plate shows the digital time and current activity.
- **Activity ring**: 12 arcs on the outer dial, one per hourly bucket, coloured by whatever lands at `:00` (purple for the recitation class and the English paper, teal for the Chinese paper). The **current bucket is thickened and highlighted**, the rest are dimmed.
- **Eye-exercise marker**: one green diamond just outside the ring, at 20:00; it scales up and lights up when it is due.
- **Now bar**: directly under the dial — what this hour is for, its time range, and a live `MM:SS` countdown, tinted with the current bucket's color.
- **Progress arcs**: outer brass arc = today's overall progress; inner arc = current bucket progress (colored by the current activity).
- The dial is **12-hour** (the hour hand wraps twice a day); the digital readout below uses 24-hour time to disambiguate.

### Rest days

Saturdays are the **default** rest day — no **task** reminders, no work. The clock shows a "休息日" banner, the ledger is dimmed, and the dial is desaturated. Since v3.0.0 the rest days are **configurable** in Settings (any combination of the seven weekdays), and the ledger **stays clickable** so you can still tick things off by hand. What still happens on a rest day: **nothing** — since v3.37.0 the rest break does not fire either (the point of the day is to stay off screens; its timer renews silently so Monday does not open with a burst). This reverses the v3.27.0 "resting is a physical need" rule. The daily settlement does **not** open by itself on a rest day, and if you open it by hand it says the page is not scored.

**Features:**
- 🔮 **3D clock**: a brass body with real thickness you can drag to spin 360° (pure CSS 3D — no dependencies, works offline)
- 🔔 Boundary-triggered reminders with a 10-min grace window — one alert per boundary; when several tasks land on the same boundary they merge into a single alert
- 🕰️ 12-hour brass clock with a 12-segment activity ring (purple English / teal Chinese — yellow and the third colour left the ring when those layers were retired), current segment highlighted
- 🎯 "Now" bar: tells you what this hour is for and how much of it is left
- ✅ Checkboxes with **overdue highlighting**: pending → in-progress (pulsing) → done, and since v3.6.0 any slot whose time has passed but is still unticked turns **cinnabar** (frame + corner dot + screen-reader label), so "not yet due" and "due but not done" are told apart at a glance (**15** counted: **7 English paper\* type-1 + 5 Chinese paper\* type-1** + 3 recitation, laid out on one vertical 09:00–21:00 timeline since v3.8.0 — the knowledge-note box and the 1 eye-exercise box are tickable but not counted)
- 🎉 **Category celebrations** (v3.33.0): finish a whole category — English paper 7 / Chinese paper 5 / recitation 3 / that day's knowledge notes — and a congratulation card pops on top saying *go tick it off in your planner*, with a short fanfare. Fires once per completion, at the moment you tick the last box
- 📄 **Knowledge-note task** (v3.33.0): one checkbox at **20:00**, subject by weekday (Mon Chinese / Tue Maths / Wed English / Thu Physics / Fri Chemistry / Sun Politics; none on Saturday), kept out of the daily total
- 🧾 **Daily settlement at 21:00**: a read-only receipt of the day — a **15-tick ruler** (done / due-but-missed / not-yet-due), per-group subtotals, and one plain-language line. It never writes anything. Opens by itself at 21:00 (yields to the reminder modal if one fires at the same minute; **not on rest days** — the footer button still works then) and any time from the footer. Toggleable in Settings
- ⏳ **Rest break**: every **20 minutes by default** (10 / 15 / 20 / 30 in Settings), **around the clock** rather than only inside the study window, and it also fires on rest days. Silent desktop card + corner countdown pill (or an in-page full-screen ring countdown when notifications are not granted); the break lasts **20 s by default** (10–60 s). Skipping it **defers a full interval**, and the subtitle chip always shows the next one
- 🔔 Alert modal: "Got it" (stops chime, marks in-progress) + "Remind later" (configurable snooze — 5/10/15/30 min, default 15; undoable within 8s)
- 🛌 Configurable rest days (default: Saturday) — no reminders, but the ledger stays clickable
- ⚙️ **Settings drawer** (right side, 3 tabs): pause / sound / volume / snooze length / rest countdown / notification permission / rest days / retention / calendar scope — all persisted
- 📊 **History & traceability**: **completion-rate first** (today / 14-day / missed items / valid streak ≥60%), 14-day bars scaled by rate, per-event stream — every tick / undo / alert / "got it" / rest break is written to a local log (`rr_log`, 90-day retention). Net done = ticks − undos; rest days are excluded from the denominator
- 💾 localStorage persistence (`rr_fired`, `rr_prog`, `rr_done`, `rr_rest_on`, `rr_log`, `rr_vol`, `rr_snooze`, `rr_keep`, `rr_offdays`, `rr_audio_unlocked`, `rr_ics_scope`, `rr_report_on`, `rr_last_backup`; 3-day rolling cleanup for the tick state)
- 📤 Export JSON (full backup) / CSV (event log), import (merge mode)
- 📅 **Export the schedule as `.ics`**: import it into your phone/desktop calendar and reminders fire **even with the tab closed** — zero permissions, no backend, weekly recurrence with rest days excluded. Three scopes: **11 / 21 / 22 events** (minimal = eye exercise + recitation + English paper; standard adds the Chinese paper and the six per-weekday knowledge-note events; full adds everything that fires). The calendar can't know what you ticked, so the default scope only carries the must-be-there slots
- 🔄 **Multi-tab safe**: state is persisted one checkbox at a time and the page listens for `storage` events, so two tabs no longer overwrite each other's ticks (settings are deliberately not synced)
- 💾 **Stale-backup nudge**: settings warn once no export is older than 7 days (any export format resets it)
- 🧾 In-app changelog with collapsible per-version entries and 新增 / 改进 / 修复 / 文档 tags
- 🔊 WebAudio three-tone chime (E6→B6→E7), repeats every 25s up to 2×
- ⌨️ Keyboard shortcuts: Space (pause — ignored while focus is on a button/link/input, and while the drawer is open), Esc (closes settlement → rest overlay → drawer → alert, in that order)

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
