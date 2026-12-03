export const DEFAULT_GROUP_TAGS = ['工作', '生活'] as const;

export type DefaultGroupTag = (typeof DEFAULT_GROUP_TAGS)[number];

export interface SiteScope {
  /** Page origin, e.g. https://mail.google.com */
  origin: string;
  /** Hostname without port, e.g. mail.google.com */
  hostname: string;
  /** Registrable root domain (eTLD+1), e.g. google.com, or hostname for IP/localhost */
  rootDomain: string;
  /** Protocol: http: or https: */
  protocol: 'http:' | 'https:';
}

export interface CookieSnapshot {
  name: string;
  value: string;
  domain: string;
  hostOnly: boolean;
  path: string;
  secure: boolean;
  httpOnly: boolean;
  sameSite: chrome.cookies.SameSiteStatus;
  session: boolean;
  expirationDate?: number;
  storeId?: string;
  partitionKey?: chrome.cookies.CookiePartitionKey;
}

export interface StorageMap {
  [key: string]: string;
}

export interface SessionPayload {
  cookies: CookieSnapshot[];
  localStorage: StorageMap;
  sessionStorage: StorageMap;
  capturedOrigin: string;
  /** Full page URL when snapshot was captured (e.g. https://gemini.google.com/u/1/app) */
  capturedUrl?: string;
  capturedAt: number;
}

export interface EncryptedBlob {
  /** Base64-encoded 12-byte AES-GCM IV */
  iv: string;
  /** Base64-encoded AES-GCM ciphertext + auth tag */
  ciphertext: string;
}

export interface AccountRecord {
  id: string;
  rootDomain: string;
  origin: string;
  capturedUrl?: string;
  label: string;
  group: string;
  createdAt: number;
  updatedAt: number;
  /** Encrypted JSON of SessionPayload */
  encryptedSession: EncryptedBlob;
}

export interface AccountSummary {
  id: string;
  rootDomain: string;
  origin: string;
  capturedUrl?: string;
  label: string;
  group: string;
  createdAt: number;
  updatedAt: number;
}

export interface VaultData {
  version: 1;
  /** Base64-encoded 16-byte PBKDF2 salt */
  salt: string;
  iterations: number;
  /** Encrypted known sentinel used to verify master password */
  verifier: EncryptedBlob;
  accounts: AccountRecord[];
}

export type VaultStatus = 'uninitialized' | 'locked' | 'unlocked';

export type TabAccessState =
  | { allowed: true; tabId: number; url: string; scope: SiteScope }
  | { allowed: false; reason: 'no_active_tab' | 'incognito' | 'restricted_url'; message: string };

export interface PopupInitState {
  vaultStatus: VaultStatus;
  tabState: TabAccessState;
  accounts: AccountSummary[];
  groups: string[];
  activeAccountId: string | null;
}

export interface SwitchResult {
  accountId: string;
  restoredCookies: number;
  failedCookies: number;
  restoredLocalStorage: number;
  restoredSessionStorage: number;
  navigatedUrl?: string;
}

export type BackgroundRequest =
  | { type: 'GET_STATE' }
  | { type: 'SETUP_MASTER_PASSWORD'; password: string }
  | { type: 'UNLOCK_VAULT'; password: string }
  | { type: 'LOCK_VAULT' }
  | { type: 'RESET_VAULT' }
  | { type: 'SAVE_CURRENT_SESSION'; label: string; group: string }
  | { type: 'CLEAR_CURRENT_SESSION' }
  | { type: 'UPDATE_ACCOUNT_SNAPSHOT'; accountId: string }
  | { type: 'UPDATE_ACCOUNT_META'; accountId: string; label: string; group: string }
  | { type: 'DELETE_ACCOUNT'; accountId: string }
  | { type: 'SWITCH_ACCOUNT'; accountId: string };

export type BackgroundResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string };
