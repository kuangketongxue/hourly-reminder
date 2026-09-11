# 每小时复习提醒 (hourly-reminder)

> 高三复习提醒工具 — 09:00~21:00 边界触发，深夜自习室黄铜座钟视觉

## 功能

| 任务 | 频率 | 每日次数 |
|------|------|---------|
| 英语一轮复习书 | 每 1h | 12 |
| 英语听说 | 每 1h | 12 |
| 每周必刷 | 每 2h | 6 |
| 眼保健操 | 每 4h | 3 |

## 技术

- 单文件 HTML，零依赖
- localStorage 数据持久化（每天自动重置）
- WebAudio 三音叮当 + Tab 标题闪烁 + Favicon 变色
- Cloudflare Pages 部署，GitHub Actions 自动 CI/CD

## 在线访问

https://hourly-reminder.pages.dev/

---

Made with coffee by [宾珑](https://github.com/kuangketongxue)
