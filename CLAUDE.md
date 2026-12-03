# Edge Session Switcher

> 本文件与 [AGENTS.md](./AGENTS.md) 保持内容一致，修改任一文件须同步更新另一份。
> 开发流程遵循仓库内权威技能 `.claude/skills/ai-native-sdlc/SKILL.md`（v1.5.0）。

## 构建 / 测试 / Lint
- 安装依赖：`npm install`（若命中陈旧本地缓存报 ETARGET，改用 `npm install --prefer-online`）
- 本地监听构建：`npm run dev`（持续输出至 `dist/`，在 Edge `edge://extensions` 开启开发人员模式后"加载解压缩的扩展"指向 `dist/`）
- 单测：`npm test`（执行 `vitest run`，正常输出 `Test Files X passed (X)`、`Tests Y passed (Y)`；禁止跳过或删除失败用例）
- Lint：`npm run lint`（执行 `eslint .`，正常无输出且退出码为 0）
- 生产构建：`npm run build`（执行 `tsc --noEmit && vite build`，正常输出 `✓ built in ...ms` 并产出 `dist/manifest.json`、`dist/popup.html`、`dist/background.js`）
- 统一全量校验：`npm run check`（依次执行 `lint → test → build`，提交前必须全绿）

## 硬性约定
- 技术栈：Node v22 + TypeScript 5（strict）+ Vite 6 + Vitest 3 + Edge Manifest V3，**禁止新增 `any` 类型**（ESLint 强制报错）。
- 安全红线：会话凭证仅存 `chrome.storage.local` 并由主密码加密；禁止硬编码密钥/Token；禁止在日志或控制台输出明文 Cookie/Token/主密码。
- 测试约定：新增共享逻辑或核心服务必须配 Vitest 单测，放在同级 `__tests__/` 目录下。
- SDLC 门槛与仓库约定：
  - 预估超半天需求先在 `intent/` 建 `intent-YYYYMMDD-简述.md`（正文 ≤30 行）；采纳/否决直接改文件头 `status: accepted` / `rejected`（不移目录）。
  - 改动 ≥3 文件或涉及接口/数据结构变化前，先走 Plan Mode 并获确认，确认前禁止修改业务代码。
  - 当前为单人本地开发，采用"规范化提交（含上线待办、intent 链接、计划要点、测试证据、四态 checklist）+ 版本 tag"；引入协作者或远程仓库后立即恢复 PR 流程。

## 架构速览
- `public/manifest.json` & `popup.html`：Edge MV3 扩展清单与弹窗模板
- `src/popup/`：扩展弹窗 UI 与交互逻辑
- `src/background/`：MV3 Service Worker 后台入口
- `src/shared/`：跨上下文共享的类型、常量与纯工具函数（单测置于 `__tests__/`）
- `intent/`：需求意图文档与模板（`template.md`）
- `.claude/skills/ai-native-sdlc/`：仓库内唯一权威 SDLC 技能副本

## Claude 常犯的错误（只录经过验证的真实踩坑）
- 仓库 `package.json` 启用 `"type": "module"`，配置文件（如 `vite.config.ts`）中禁止使用 `__dirname`，须使用 `fileURLToPath(new URL(..., import.meta.url))`（依据：ESM 运行时无 `__dirname`）。
- Edge 本地调试必须加载构建产物目录 `dist/`，而非仓库根目录（依据：`public/manifest.json` 指向构建产出的 `background.js` 与 `popup.html`）。
- 切换会话不可只做 `chrome.tabs.reload()`，必须保存并校验同根域 `capturedUrl` 后在路径不同时用 `chrome.tabs.update()` 跳转；采集/清理 Cookie 时须传 `partitionKey: {}`（含降级兜底）以覆盖 CHIPS 分片 Cookie（依据：2026-12-03 Gemini 多账号 `/u/0`↔`/u/1` 实测复盘，见 `intent/intent-20261203-gemini多账号切换修复.md`）。
