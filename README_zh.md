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

**每小时复习提醒** 是一个单文件 HTML 学习提醒工具，专为高三学生设计。与倒计时器不同，它采用**边界触发**模型：09:00–21:00 每个整点一段、一天 **12 段**，每段只做一件事——而非按累计时间触发。

视觉是**12 小时黄铜座钟**——表盘是一枚**有厚度、可拖拽 360° 旋转的 3D 黄铜实体**（纯 CSS 3D，零依赖），时针每天转两圈；表盘外圈是 **12 段活动环**，用**红 / 黄 / 绿 / 灰**四色区分科目写作 / 英语听说 / 眼保健操 / 空档；当前段加粗高亮，配上表盘下方的「现在做什么」读数条，一眼看清这一小时该干什么。单文件 HTML，零依赖，完全离线可用。

| 状态 | 说明 |
|---|---|
| 当前版本 | v3.2.1（见 [Releases](https://github.com/kuangketongxue/hourly-reminder/releases)） |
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

然后打开 `public/index.html`，或直接访问 [在线站点](https://hourly-reminder.pages.dev/)。

<p align="right">(<a href="#快速开始">回到顶部</a>)</p>

## 使用

座钟在 09:00~21:00 运行，**整点桶制**：09:00 起每整点一个桶（09–10 / 10–11 / … / 20–21），一桶只做一件事。三类活动用**红 / 黄 / 绿**，再加一个"什么都不排"的**空档灰**，同一套色贯穿表盘活动环、账本行、弹窗与「现在」条：

| 时间 | 活动 | 颜色 |
|------|------|------|
| 09:00 – 10:00 | **空档** · 刚到 / 安顿 / 准备（**写作 / 听说 / 错题都不排**） | 灰 `#8a7d66` |
| 10:00 – 11:00 | 科目写作 第 1 篇 · 语文 | 红 `#c14438` |
| 11:00 – 12:00 | 英语听说训练 第 2 段 *（每小时层）* | 黄 `#d9a520` |
| 12:00 – 13:00 | 科目写作 第 2 篇 · 数学 | 红 |
| 13:00 – 14:00 | 眼保健操 第 1 组 | 绿 `#5f9e5a` |
| 14:00 – 15:00 | 科目写作 第 3 篇 · 英语 | 红 |
| 15:00 – 16:00 | 英语听说训练 第 6 段 *（每小时层）* | 黄 |
| 16:00 – 17:00 | 科目写作 第 4 篇 · 政治 | 红 |
| 17:00 – 18:00 | 眼保健操 第 2 组 | 绿 |
| 18:00 – 19:00 | 科目写作 第 5 篇 · 物理 | 红 |
| 19:00 – 20:00 | 英语听说训练 第 10 段 *（每小时层）* | 黄 |
| 20:00 – 21:00 | 科目写作 第 6 篇 · 化学 | 红 |
| **21:00** | 眼保健操 第 3 组（收工时刻） | 绿 |

**英语听说训练是每小时一段**（**10:00**、11:00、…、20:00，共 11 段），走**平行层**、不占整点桶：
同一个整点可能既有整点桶任务、又有听说那一段，两者会合并到同一个弹窗里。表盘活动环仍按整点桶上色，
所以 11:00 / 15:00 / 19:00 这三段黄保持不变。

按任务看：

| 任务 | 频率 | 复选框 |
|------|------|--------|
| 科目写作 | 每 2 小时一篇，共 6 篇 | 6（语 / 数 / 英 / 政 / 物 / 化 每天各一篇） |
| 英语听说训练 | **10:00–20:00 每小时一段**（平行层） | 11 |
| 眼保健操 | 13:00 / 17:00 / 21:00（都在用过眼睛之后） | 3 |
| 错题精炼 | 10:00–20:30 每 30 分钟一格（平行层，不限次数） | 22 |
| 背诵卡片笔记 | 06:00 / 13:05 / 18:00 / 20:30（固定时刻层） | 4 |
| 默写 | 10:00 一次三样（语文古诗文 / 政治知识点 / 英语作文模板） | 3 |

**合计 49 个复选框** —— 整点层 20（写作 6 + 听说 11 + 眼操 3；09:00–10:00 是空档，**写作 / 听说 / 错题都不排**），平行层「错题精炼」22 格，固定时刻层「背诵默写」7 格（背诵 4 + 默写 3）。

### 时钟怎么看

- **拖动旋转**：按住表盘横向拖动可 **360° 转**，纵向拖动可俯仰（±72°）；**双击复位**回正面。转到背面能看到黄铜背板上的数字时间与当前活动
- **活动环**：表盘外圈 12 段弧，每段 = 一个整点桶，按活动上色（红写作 / 黄听说 / 绿眼操 / 灰空档）；**当前桶加粗高亮**，其余压暗
- **眼保健操菱形**：13:00 / 17:00 / 21:00 三点在环外沿有绿色菱形，到点那枚会放大点亮
- **现在条**：表盘下方直接写「这一小时该干什么 · 起止时间 · 还剩 MM:SS」，颜色随当前桶变化
- **进度弧**：外圈黄铜 = 今日总进度，内圈 = 当前桶进度（颜色 = 当前活动色）
- 表盘是 **12 小时制**（时针一天转两圈），下方数字读数用 24h 制消歧

### 休息日

周三和周六是**默认**休息日——不提醒、不工作。表盘显示「休息日」横幅，账本灰化，表盘去饱和。
v3.0.0 起休息日**可以在设置里改**（七天任意组合），且账本**保持可点击**——休息日照样能打勾、能补记。

**功能：**
- 🔮 **3D 座钟**：有厚度的黄铜实体，可拖拽 360° 旋转（纯 CSS 3D，零依赖、离线可用）
- 🔔 边界触发提醒（非倒计时），10 分钟宽限窗口；同一分钟到点的多件事**合并成一个弹窗**（错题精炼每 30 分钟一档）
- 🕰️ 12 小时黄铜座钟 + 12 段四色活动环，当前段高亮
- 🎯「现在」条：直接告诉你这一小时该干什么 + 还剩多久
- ✅ 三态复选框：待办 → 进行中（脉冲动画）→ 完成（整点层 **20** 个 = 写作 6 + 听说 11 + 眼操 3；错题 22 格、背诵 4 格、默写 3 格各自单独一行）
- ⏳ **休息倒计时**：09:00–21:00 每 20 分钟整屏盖 20 秒环形倒计时，走完自动消失直到下一档（设置里可关，Esc 可跳出）
- 🔔 弹窗：「知道了」（停铃+标记进行中）+「稍后提醒」（15 分钟后重弹，8 秒内可撤销）
- 🛌 可配置休息日（默认周三/周六，不提醒，但账本仍可点击打勾）
- ⚙️ **设置抽屉**（右侧三标签页）：暂停 / 提示音 / 音量 / 稍后时长 / 错题开关 / 休息倒计时 / 通知权限 / 休息日 / 数据保留期，全部持久化
- 📊 **历史与追溯**：连续天数 · 今日完成 · 留存内累计 · 近 14 天柱状图 · 逐条事件流；每次打勾 / 撤销 / 提醒 / 知道了 / 补记都写进本地日志（`rr_log`，默认保留 90 天）
- 💾 localStorage 持久化（`rr_fired` / `rr_prog` / `rr_done` / `rr_err_on` / `rr_rest_on` / `rr_errextra` / `rr_log` / `rr_vol` / `rr_snooze` / `rr_keep` / `rr_offdays` / `rr_audio_unlocked`，打勾状态 3 天滚动清理）
- 📤 导出 JSON 全量备份 / 导出 CSV 事件日志 / 导入备份（合并模式，不覆盖）
- 🧾 应用内更新日志：每版一条可折叠，带「新增 / 改进 / 修复」分类标签
- 🔊 WebAudio 三音叮当（E6→B6→E7），每 25s 重响、最多 2 次
- 🔁 错题提醒可单独关掉，不影响整点提醒（`🔁 错题提醒` 按钮）
- ⌨️ 快捷键：空格（暂停；焦点在按钮上时交还给控件）、Esc（关闭）

## 路线图

- [ ] PWA 离线支持
- [ ] 自定义活跃时段 / 单段时长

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
