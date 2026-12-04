# Microsoft Edge Add-ons 上架资料包（可直接复制粘贴）

> 提交后台地址：https://partner.microsoft.com/dashboard/microsoftedge  
> 发布包生成命令：`npm run zip` → 产物位于 `release/edge-session-switcher-v0.1.0.zip`

---

## 一、Properties（基础属性）

- **Category（分类）**：`Productivity`（效率工具）
- **Privacy Policy URL（隐私政策链接）**：  
  `https://github.com/H1N2/edge-session-switcher/blob/main/PRIVACY.md`
- **Website URL（项目主页）**：  
  `https://github.com/H1N2/edge-session-switcher`
- **Support / Contact URL（支持链接）**：  
  `https://github.com/H1N2/edge-session-switcher/issues`

---

## 二、Store Listings — 中文（zh-CN）

- **Display Name（名称）**：`Session Switcher - 多账号会话切换`
- **Short Description（简短描述，≤132 字）**：  
  `按域名保存工作与生活多个账号的登录会话，主密码纯本地加密，一键切换免重复登录与二次验证。`
- **Search Terms（搜索关键词，最多 7 个）**：  
  `多账号`, `会话切换`, `Session`, `Cookie`, `工作生活隔离`, `账号切换`, `隐私加密`
- **Description（详细介绍）**：
```text
Session Switcher 是一款轻量、纯本地加密的 Edge 多账号会话切换扩展，帮助你在工作账号与生活账号之间快速切换，告别频繁退出、重新输入密码和二次验证。

【核心功能】
1. 按域名通用管理：不限于邮箱，支持 ChatGPT、Gemini、Gmail、Outlook 及各类办公/常规 HTTP(S) 网站。
2. 完整会话快照：一键保存与恢复目标站点的 Cookies（含 CHIPS 分片 Cookie）、localStorage 与 sessionStorage。
3. 兼容两种登录模式：
   - 独立单会话站点（如 ChatGPT、各类邮箱）：提供“清空本地会话”按钮，仅清本地浏览器状态、不触发网站服务端登出，避免原账号 Token 失效；
   - 多账号路径站点（如 Gemini / Gmail 的 /u/0、/u/1）：自动记录快照路径并在同根域下安全跳转。
4. 工作/生活分组管理：支持自定义备注名与分组标签（默认“工作”“生活”，可自定义）快速筛选；切换前绝不静默覆盖已有快照。
5. 纯本地加密保护：
   - 零后端、零网络上传、零统计埋点；
   - 使用浏览器原生 Web Crypto API（PBKDF2-SHA256 + AES-256-GCM）本地加密落盘；
   - 解锁态仅存内存会话（chrome.storage.session），关闭浏览器自动重新锁定；
   - 默认不接管 InPrivate 无痕窗口及浏览器内置页面。
```

---

## 三、Store Listings — English（en-US）

- **Display Name**：`Session Switcher - Multi-Account Vault`
- **Short Description (≤132 chars)**：  
  `Save and switch multiple work & personal website sessions per domain with local AES-256-GCM encryption—no repeated sign-ins.`
- **Search Terms**：  
  `session switcher`, `multi account`, `account switcher`, `cookie manager`, `work personal`, `vault`, `productivity`
- **Description**：
```text
Session Switcher is a lightweight, 100% local multi-account session manager for Microsoft Edge. Keep your work and personal accounts organized per domain and switch between them in one click—without repeated sign-ins or 2FA prompts.

Key Features:
- Works on any standard HTTP(S) site (webmail, AI tools like ChatGPT & Gemini, workspaces, etc.), organized by registrable root domain.
- Captures and restores Cookies (including __Host-, hostOnly, SameSite, and CHIPS partitioned cookies), localStorage, and sessionStorage.
- Clean Local Session Reset: Clear only local browser storage/cookies without triggering server-side logout, keeping previously saved sessions valid while signing into a second account.
- Multi-login URL Support: Remembers the captured URL path (e.g., /u/0 vs /u/1) and navigates safely within the same root domain when switching.
- Lightweight Labels & Groups: Organize snapshots with custom names and group tags (Work, Life, or custom tags). Switching never silently overwrites existing snapshots.
- Privacy & Local Encryption First:
  - Zero backend servers, zero telemetry, zero external network requests.
  - Encrypted locally in chrome.storage.local using native Web Crypto API (PBKDF2-SHA256 250,000 iterations + AES-256-GCM).
  - Unlock key lives only in chrome.storage.session (TRUSTED_CONTEXTS) and locks automatically when the browser closes.
  - Never operates on InPrivate windows or browser internal pages.
```

---

## 四、Notes for Certification（直接粘贴给微软审核员）

```text
Thank you for reviewing Edge Session Switcher!

1. Purpose & Pure Local Architecture:
- Edge Session Switcher allows users to save encrypted login session snapshots (Cookies, localStorage, sessionStorage) per domain and switch between multiple accounts (e.g., work vs. personal) with one click.
- The extension is 100% local with zero remote servers, zero analytics, and zero external network calls. All credentials are encrypted locally via Web Crypto API (PBKDF2-SHA256 + AES-256-GCM) in chrome.storage.local, and the unlock key is kept only in chrome.storage.session (TRUSTED_CONTEXTS).

2. Permission Justifications:
- "cookies": Read, clear, and restore cookies for the active tab's registrable root domain strictly upon explicit user click (Save / Clear Local Session / Switch).
- "scripting": On-demand chrome.scripting.executeScript call strictly when the user clicks Save, Clear Local Session, or Switch, solely to read/write window.localStorage and window.sessionStorage on the active tab. No persistent content scripts are injected.
- "tabs": Read the active tab URL/domain, block InPrivate and restricted pages (edge://, chrome://, about:, extension://), and reload or navigate within the same root domain after switching.
- "storage": Store encrypted vault records in chrome.storage.local and temporary session unlock state in chrome.storage.session.
- "http://*/*" and "https://*/*": Required because this is a domain-agnostic multi-account tool that works on any website chosen by the user.

3. How to Test:
a) Open any regular website (e.g., https://example.com or a demo login site), click the extension icon, and set a local master password (4+ characters).
b) Click "+ 保存当前会话" (Save current session), enter a label (e.g., "Work") and group tag, and save.
c) Click "清空本地会话" (Clear local session) and confirm to reset only local browser cookies/storage without server logout, then save a second snapshot (e.g., "Personal").
d) Click "一键切换" (Switch) on either account card to restore its encrypted snapshot and reload/navigate.
e) Open an InPrivate window or edge://extensions and click the extension icon to verify it displays a clear "not supported" notice and disables all actions.
```

---

## 五、商店美术与截图清单

- **扩展图标（已自动打包进 `dist/icons/`）**：`16×16`、`32×32`、`48×48`、`128×128` PNG
- **商店大图标（已准备）**：`docs/store-assets/store-logo-300.png`（`300×300` PNG，直接在 Partner Center 的 Store listings 上传）
- **商店截图（需你在本地 Edge 截取 2–3 张 `1280×800` PNG，注意遮挡个人真实邮箱/头像）**：
  1. 首次设置主密码 / 锁定解锁界面
  2. 正常站点下的多账号列表与「工作 / 生活」分组筛选
  3. 点击「一键切换」后的绿色成功提示与「清空本地会话」确认框
