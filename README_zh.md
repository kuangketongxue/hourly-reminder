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

**每小时复习提醒** 是一个单文件 HTML 学习提醒工具，专为高考复读生设计。与倒计时器不同，它采用**边界触发**模型：提醒在固定的整点边界触发（如每 1 小时英语复习、每 4 小时眼保健操），而非按累计时间触发。

视觉是**12 小时黄铜座钟**——时针每天转两圈，任务标记落在各自位置。单文件 HTML，零依赖，完全离线可用。

| 状态 | 说明 |
|---|---|
| 当前版本 | v1.0.0（见 [Releases](https://github.com/kuangketongxue/hourly-reminder/releases)） |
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

座钟在 09:00~21:00 运行。到每个边界时，弹窗+提示音提醒：

| 任务 | 频率 | 每日次数 |
|------|------|---------|
| 英语一轮复习（阅读+听说） | 每 1h | 12 |
| 眼保健操 | 每 4h | 3 |

**功能：**
- 🔔 边界触发提醒（非倒计时），2 分钟宽限窗口
- 🕰️ 12 小时黄铜座钟表盘，任务标记+进度弧
- ✅ 完成勾选+每日统计
- 🔇 静默时段（23:00~07:00 不响）
- 👁️ 20-20-20 护眼（每 20 分钟休息 20 秒）
- 💾 localStorage 持久化（每天自动重置）
- 🔊 WebAudio 三音叮当（E6→B6→E7），每 18s 重响、最多 5 次
- ⌨️ 快捷键：空格（暂停）、Esc（关闭）、T（预览）、N（通知权限）

<p align="right">(<a href="#使用">回到顶部</a>)</p>

## 路线图

- [ ] 背景图片隐私审查
- [ ] PWA 离线支持
- [ ] 自定义任务计划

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
