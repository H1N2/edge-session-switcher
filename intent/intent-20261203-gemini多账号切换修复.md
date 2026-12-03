---
status: accepted
---
# Intent-Lite：修复 Gemini 多账号切换停留在原账号并补齐清空本地会话

日期：2026-12-03　关联提交：本轮修复提交（`fix: support multi-login URL navigation, CHIPS cookies, and local session clear`）

- **现象**：用户于 2026-12-03 实测已同时登录多个 Google 账号的 Gemini 时，点击“一键切换”弹窗提示绿色成功且页面刷新，但仍停留在原账号；同时针对 ChatGPT 等单会话站点缺少不触发服务端退出的本地清态入口。
- **根因**：Google 多账号共用同一份 `.google.com` Cookie 并靠 URL 路径（如 `/u/0/app`、`/u/1/app`）区分账号，原 `sessionService.ts` 未记录 `capturedUrl` 且切换仅执行 `tabs.reload()`；另 `chrome.cookies.getAll` 未传 `partitionKey: {}` 会漏采 Edge 119+ CHIPS 分片 Cookie。
- **修复与验证**：补齐 `capturedUrl` 采集、同根域安全校验跳转（`tabs.update`）与老快照兼容回退；`collectDomainCookies` 启用 `partitionKey: {}` 自动降级；新增 `CLEAR_CURRENT_SESSION` 与弹窗“清空本地会话”二次确认入口。先写复现失败测试确认红灯（`capturedUrl` 为 `undefined`），修复后 `npm run check` 全绿（Vitest 6 文件 22 用例全通，Vite 419ms 产出新 `dist/`）。
- **流程缺口与沉淀**：初版验收只测了“独立 Cookie 互切”未覆盖 Google 多登同 Cookie 场景；已将回归测试固化进 `handler.test.ts` 与 `sessionService.test.ts`，并将 CHIPS `partitionKey` 与多登 URL 跳转约束沉淀入 `CLAUDE.md` 与 `AGENTS.md`。
