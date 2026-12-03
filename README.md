# Edge Session Switcher

> 一款轻量、纯本地加密的 Microsoft Edge（Manifest V3）通用多账号会话切换扩展。  
> 按域名保存工作/生活多个账号的登录快照，一键切换无需重复登录与二次验证。

## 核心特性

- **按域名通用切换**：不限于邮箱，适用于 ChatGPT、Gemini、Gmail、Outlook 等常规 HTTP(S) 站点（基于 `tldts` 按 eTLD+1 根域聚合）。
- **完整会话快照**：同时捕获并恢复目标站点的 **Cookies**（含 `__Host-` / `hostOnly` / `SameSite` / CHIPS 分片 Cookie）、**`localStorage`** 与 **`sessionStorage`**。
- **兼容两种多账号场景**：
  - **独立单会话站点（如 ChatGPT、邮箱）**：提供 **「清空本地会话」** 按钮，仅清本地登录态、不触发网站服务端登出，避免原账号 Token 被吊销。
  - **多账号共存站点（如 Gemini / Gmail `/u/0`、`/u/1`）**：自动记录快照 URL 并在同根域下安全跳转至对应账号路径。
- **纯本地主密码加密**：会话凭证仅存 `chrome.storage.local`，使用浏览器原生 Web Crypto API（`PBKDF2-SHA256` 250,000 次迭代 + `AES-256-GCM` 独立随机 IV）加密；解锁密钥仅缓存在 `chrome.storage.session`（`TRUSTED_CONTEXTS`），关闭浏览器自动锁定。
- **轻量分组与防误操作**：支持账号备注名与分组标签（默认「工作」「生活」，支持自定义）筛选；切换账号前绝不静默覆盖原快照，更新需手动触发。
- **严格反向边界**：Edge 无痕（InPrivate）窗口及 `edge://`、`chrome://`、`extension://`、`about:` 等内置受限页面默认不接管。

## 安装与本地构建

环境要求：**Node.js v22+**、**Microsoft Edge**（或其他 Chromium MV3 浏览器）。

```bash
# 1. 安装依赖（若本地 npm 缓存陈旧报 ETARGET，改用 npm install --prefer-online）
npm install

# 2. 生产构建（产出至 dist/）
npm run build
```

加载扩展到 Edge：
1. 打开 Edge，在地址栏输入 `edge://extensions`。
2. 开启左下角 **开发人员模式**。
3. 点击 **加载解压缩的扩展**，选择本项目生成的 **`dist/`** 目录（注意不是仓库根目录）。

## 使用指南

### 1. 初始化保险库
首次点击扩展图标后设置本地主密码（至少 4 位）。遗忘主密码无法找回，仅可在锁定页通过二次确认 **重置并清空全部会话**。

### 2. 场景 A：独立账号站点（如 ChatGPT、邮箱）
1. 在目标网站登录 **账号 A** → 打开扩展点击 **「+ 保存当前会话」**（填写备注名与分组，如 `工作`）。
2. **不要点网站自带的「退出登录」**（否则服务端会吊销账号 A 的会话），改为点击扩展工具栏中的 **「清空本地会话」**。
3. 页面刷新变为未登录态后，登录 **账号 B** → 点击 **「+ 保存当前会话」**（如分组 `生活`）。
4. 后续在弹窗中点击任意账号的 **「一键切换」** 即可秒切。

### 3. 场景 B：支持多账号路径的站点（如 Gemini、Gmail）
1. 切换到账号 1 页面（如 `/app` 或 `/u/0/app`）→ 点击 **「+ 保存当前会话」**。
2. 切换到账号 2 页面（如 `/u/1/app`）→ 点击 **「+ 保存当前会话」**。
3. 后续直接点击 **「一键切换」**，扩展会自动恢复会话并跳转至目标账号路径。

## 安全与隐私说明

- **零网络上传**：本扩展无任何后端服务，不会向第三方发送任何 Cookie、Token、存储数据或主密码。
- **密文落盘**：`chrome.storage.local` 仅保存加密密文、随机盐值、IV 与口令校验密文；不输出包含凭证的控制台日志。
- **会话级自动锁定**：解锁密钥仅存在于 `chrome.storage.session` 内存中，点击「锁定」或关闭浏览器后自动清除。
- **最小权限声明**：仅申请 `cookies`、`storage`、`scripting`、`tabs` 及 `http://*/*`、`https://*/*` 主机权限。

## 开发与校验

```bash
npm run dev    # 监听构建至 dist/
npm run lint   # ESLint 严格检查（禁止 any）
npm test       # Vitest 单元测试与端到端接缝测试
npm run build  # TypeScript 类型检查 + Vite 生产构建
npm run check  # 依次执行 lint -> test -> build
```

## 目录结构

```text
├── public/manifest.json   # Edge MV3 扩展清单
├── popup.html             # 扩展弹窗模板
├── src/
│   ├── popup/             # 弹窗 UI 与交互
│   ├── background/        # MV3 Service Worker、加密保险库与会话切换服务
│   └── shared/            # 共享类型、域名守卫与 Web Crypto 加解密模块
├── intent/                # 需求意图与复盘文档
└── .claude/skills/        # 仓库内 SDLC 规范技能
```

## License

[MIT](./LICENSE)
