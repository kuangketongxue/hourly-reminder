<div align="center">
  <h1>🕰️ 每小时复习提醒</h1>
  <p><strong>高三复习提醒工具 — 09:00~21:00 边界触发，深夜自习室黄铜座钟视觉</strong></p>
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

**每小时复习提醒** 是一个单文件 HTML 学习提醒工具，专为高考复读生设计。与倒计时器不同，它采用**边界触发**模型：英语一轮+听说每小时触发，科目写作+眼操每 4 小时触发——而非按累计时间触发。

视觉是**12 小时黄铜座钟**——时针每天转两圈，表盘扇区按**你选的 3 科色**编码，一眼看清当前该写什么。单文件 HTML，零依赖，完全离线可用。

| 状态 | 说明 |
|---|---|
| 当前版本 | v2.3.0（见 [Releases](https://github.com/kuangketongxue/hourly-reminder/releases)） |
| 开源协议 | MIT |
| 部署方式 | Cloudflare Pages（GitHub Actions 自动部署） |

### 技术栈

- 原生 HTML / CSS / JavaScript — 无框架、无构建步骤
- Web Audio API 提示音
- localStorage 每日状态持久化
- Cloudflare Pages + GitHub Actions CI/CD

<p align="right">(<a href="#关于">回到顶部</a>)</p>

## 快速开始

### 前置要求

- 现代浏览器（Chrome、Firefox、Edge、Safari）

### 安装

```bash
git clone https://github.com/kuangketongxue/hourly-reminder.git
cd hourly-reminder
```

然后打开 `index.html`，或直接访问 [在线站点](https://hourly-reminder.pages.dev/)。

<p align="right">(<a href="#快速开始">回到顶部</a>)</p>

## 使用

座钟在 09:00~21:00 运行，采用 **1h + 4h 混合触发**：

### 每小时任务（每 1h，各 12 个复选框）

| 任务 | 频率 | 复选框 | 颜色 |
|------|------|--------|------|
| 英语一轮复习书 | 每小时，09:00–21:00 | 12 | 黄铜金 `#c9a227` |
| 英语听说训练 | 每小时，09:00–21:00 | 12 | 旧黄铜 `#a0863e` |

### 每 4 小时任务（各 3 个复选框）

| 任务 | 时间 | 科目 | 颜色 |
|------|------|------|------|
| 科目写作 #1 | 09:00 – 13:00 | 今日第 1 科 | 今日第 1 科色 |
| 科目写作 #2 | 13:00 – 17:00 | 今日第 2 科 | 今日第 2 科色 |
| 科目写作 #3 | 17:00 – 21:00 | 今日第 3 科 | 今日第 3 科色 |
| 眼保健操（3 组） | 09:00 / 13:00 / 17:00 | — | 暖琥珀 `#c48a3e` |

**6 科自选 3 科**：语文 / 数学 / 英语 / 政治 / 物理 / 化学 **6 科全部常驻显示为可点选卡片，你自己圈 3 个当今日计划**（上限 3 科 = 3 个写作时段各写一科），工具不再替你决定。6 天一周期轮转（每科每周期恰好出现 3 次）保留为**「今日建议」默认值**——你还没选过时用它补齐空槽，点「用轮转建议」可一键还原；点第 4 科会被拒绝。写作槽的科目名与颜色按今日 3 科动态解析，跨午夜自动滚到新一天（`rr_pick` 按日期存，开着的旧标签页自动落到新日期的轮转默认值）：

| 科目 | 颜色 |
|------|------|
| 语文 | 朱砂红 `#c14438` |
| 数学 | 紫罗兰 `#8b7ab8` |
| 英语 | 靛青 `#7c8fb0` |
| 政治 | 铜绿 `#6f9c8f` |
| 物理 | 玫瑰红 `#b86a85` |
| 化学 | 橄榄黄绿 `#8a9a3c` |

**合计 30 个复选框**（12 + 12 + 3 + 3）。

### 写一科开始/结束提醒

每个科目边界弹窗提醒开始和结束（科目名按今日第 1/2/3 科解析）：
- 09:00 — 第一科开始
- 13:00 — 第一科结束，第二科开始
- 17:00 — 第二科结束，第三科开始
- 21:00 — 第三科结束（今日科目写作完成）

### 休息日

周三和周六自动休息——不提醒、不工作。表盘显示「休息日」横幅，账本灰化不可点击，表盘去饱和。

**功能：**
- 🔔 1h+4h 混合边界触发提醒（非倒计时），10 分钟宽限窗口
- 🕰️ 12 小时黄铜座钟，扇区按你选的 3 科色编码（6 科全部显示、你自选 3 科：朱砂红/紫罗兰/靛青/铜绿/玫瑰红/橄榄黄绿）
- 🎯 今日科目自选：6 科全部常驻可点选，自己圈 3 个（上限 3 科），6 天轮转只作「今日建议」默认值
- ✅ 三态复选框：待办 → 进行中（脉冲动画）→ 完成（共 30 个）
- 🔔 弹窗：「知道了」（停铃+标记进行中）+「稍后提醒」（15 分钟后重弹）
- 📢 写一科开始/结束弹窗提醒（无复选框，仅弹窗）
- 🛌 休息日（周三/周六自动休眠，不提醒）
- 🔇 静默时段（23:00~07:00 不响）
- 💾 localStorage 持久化（`rr_fired`/`rr_prog`/`rr_done`/`rr_pick`，3 天滚动清理）
- 🔊 WebAudio 三音叮当（E6→B6→E7），每 25s 重响、最多 2 次
- ⌨️ 快捷键：空格（暂停）、Esc（关闭）

<p align="right">(<a href="#使用">回到顶部</a>)</p>

## 路线图

- [ ] PWA 离线支持
- [ ] 自定义休息日 / 活跃时段 / 轮转相位（每日科目自选已在 v2.3.0 上线）

已发布内容见 [CHANGELOG.md](CHANGELOG.md)。

<p align="right">(<a href="#路线图">回到顶部</a>)</p>

## 参与贡献

欢迎贡献！

1. Fork 本仓库
2. 创建特性分支 (`git checkout -b feature/AmazingFeature`)
3. 提交改动 (`git commit -m 'Add some AmazingFeature'`)
4. 推送分支 (`git push origin feature/AmazingFeature`)
5. 发起 Pull Request

### 贡献者

<a href="https://github.com/kuangketongxue/hourly-reminder/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=kuangketongxue/hourly-reminder" alt="contributors" />
</a>

<p align="right">(<a href="#参与贡献">回到顶部</a>)</p>

## 开源协议

基于 **MIT License** 发行，详见 [`LICENSE`](LICENSE)。

<p align="right">(<a href="#开源协议">回到顶部</a>)</p>

<div align="center">
  <b>如果这个项目对你有帮助，欢迎点个 ⭐。</b>
</div>
