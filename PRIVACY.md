# Privacy Policy / 隐私政策

**Extension / 扩展名称**：Edge Session Switcher  
**Last Updated / 更新日期**：2026-12-04  
**Repository / 项目仓库**：https://github.com/H1N2/edge-session-switcher

---

## English

### 1. Summary
**Edge Session Switcher** is a 100% local browser extension. We **do not collect, transmit, sell, or share** any user data, browsing history, cookies, tokens, storage contents, or master passwords. The extension operates entirely on your local device with **zero backend servers and zero analytics/telemetry**.

### 2. Data Stored Locally on Your Device
Only when you explicitly click to save an account session snapshot, the extension reads and stores the following data **locally inside your browser's `chrome.storage.local`**:
- Cookies for the current site's registrable domain (`rootDomain`), along with `localStorage` and `sessionStorage` for the current page origin.
- User-entered metadata: account display label, group tag (e.g., Work / Life), domain/origin, and captured page URL path.

All session payloads (Cookies, `localStorage`, `sessionStorage`) are **encrypted locally before storage** using the browser's native Web Crypto API (`PBKDF2-SHA256`, 250,000 iterations + `AES-256-GCM` with a unique random IV per encryption).

While your vault is unlocked, the derived session key is kept strictly in browser memory via `chrome.storage.session` (`TRUSTED_CONTEXTS`) and is automatically cleared when you click **Lock** or close the browser.

### 3. How Permissions Are Used
- `cookies`: Read, clear, and restore cookies for the active site's root domain only when you explicitly save, clear, or switch an account.
- `scripting`: Execute a short on-demand script on the active tab only when you explicitly save, clear, or switch a session to read or restore `localStorage` and `sessionStorage`. No persistent content scripts are injected.
- `tabs`: Identify the active tab's URL/domain, block restricted or InPrivate tabs, and reload or navigate within the same root domain after switching.
- `storage`: Persist the encrypted local vault (`chrome.storage.local`) and temporary in-memory unlock state (`chrome.storage.session`).
- `http://*/*` & `https://*/*`: Required because users choose any standard webmail, AI, or workspace site they wish to manage; the extension does not run automatically in the background on visited pages.

### 4. Reverse Boundaries
The extension does **not** operate on Microsoft Edge InPrivate (incognito) windows or browser internal pages (`edge://`, `chrome://`, `extension://`, `about:`).

### 5. Data Control & Deletion
You remain in full control of all locally stored data at any time:
- Delete individual account snapshots inside the extension popup.
- Use **Reset Vault** on the lock screen to permanently erase all saved snapshots and master password metadata.
- Uninstalling the extension removes all extension storage managed by the browser.

### 6. Contact
If you have any questions about this privacy policy, please open an issue at:  
https://github.com/H1N2/edge-session-switcher/issues

---

## 中文

### 1. 隐私承诺
**Edge Session Switcher** 是一款 100% 本地运行的浏览器扩展。我们**不会收集、上传、出售或共享**任何用户数据、浏览记录、Cookie、Token、网页存储内容或主密码。本扩展**无任何远程后端服务器，无任何埋点或统计分析**。

### 2. 本地存储的数据与加密保护
仅在您主动点击保存账号会话快照时，扩展才会读取并将以下数据**仅保存在您本机浏览器的 `chrome.storage.local` 中**：
- 当前站点根域（`rootDomain`）的 Cookies，以及当前页面 origin 的 `localStorage` 与 `sessionStorage`。
- 您自行填写的账号备注名、分组标签（如“工作”“生活”）、站点域名与快照页面 URL。

所有会话数据在写入本地前均通过浏览器原生 Web Crypto API（`PBKDF2-SHA256` 250,000 次迭代 + `AES-256-GCM` 独立随机 IV）进行**本地加密**。解锁密钥仅在本次浏览器会话期间存放在内存型 `chrome.storage.session`（`TRUSTED_CONTEXTS`）中，手动锁定或关闭浏览器后自动清除。

### 3. 权限用途说明
- `cookies`：仅在您主动保存、清空或切换账号时，读取、清理并恢复当前站点根域下的 Cookie。
- `scripting`：仅在您主动触发保存、清空或切换时，按需在当前活动标签页读写 `localStorage` 与 `sessionStorage`，不注入常驻内容脚本。
- `tabs`：读取当前标签页 URL/域名、拦截无痕窗口与内置页，并在切换完成后刷新或同根域跳转至目标账号路径。
- `storage`：本地保存加密保险库（`chrome.storage.local`）及会话级解锁状态（`chrome.storage.session`）。
- `http://*/*` 与 `https://*/*`：本扩展支持用户对任意自选网页（如邮箱、AI 工具、办公系统等）保存与切换账号，不会在后台自动抓取或监控您浏览的网页。

### 4. 不接管范围
本扩展默认**不接管** Edge 无痕（InPrivate）窗口及浏览器内置页面（`edge://`、`chrome://`、`extension://`、`about:`）。

### 5. 数据控制与删除
您随时可以完全删除本地保存的数据：
- 在弹窗中删除单个账号快照；
- 在锁定页通过“重置并清空全部会话”永久清除全部密文与主密码配置；
- 卸载扩展后，浏览器将自动清除全部扩展存储数据。

### 6. 联系方式
如对本隐私政策有任何疑问，请通过 GitHub Issues 联系：  
https://github.com/H1N2/edge-session-switcher/issues
