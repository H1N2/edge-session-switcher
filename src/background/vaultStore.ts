import {
  bytesToBase64,
  createVerifier,
  decryptJson,
  deriveRawKeyBytes,
  encryptJson,
  generateSalt,
  importAesKey,
  importAesKeyFromBase64,
  PBKDF2_ITERATIONS,
  verifyKey,
} from '../shared/crypto';
import {
  DEFAULT_GROUP_TAGS,
  type AccountRecord,
  type AccountSummary,
  type SessionPayload,
  type VaultData,
  type VaultStatus,
} from '../shared/types';

export const VAULT_STORAGE_KEY = 'ess_vault_v1';
export const ACTIVE_ACCOUNT_STORAGE_KEY = 'ess_active_accounts_v1';
export const SESSION_KEY_STORAGE_KEY = 'ess_session_key_v1';
const MIN_PASSWORD_LENGTH = 4;

export interface StorageAreaLike {
  get(keys: string | string[]): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

export interface VaultStoreDeps {
  local: StorageAreaLike;
  session: StorageAreaLike;
  iterations?: number;
  now?: () => number;
  generateId?: () => string;
}

function toSummary(record: AccountRecord): AccountSummary {
  const summary: AccountSummary = {
    id: record.id,
    rootDomain: record.rootDomain,
    origin: record.origin,
    label: record.label,
    group: record.group,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
  if (record.capturedUrl) {
    summary.capturedUrl = record.capturedUrl;
  }
  return summary;
}

function normalizeLabel(label: string): string {
  const trimmed = label.trim();
  if (!trimmed) {
    throw new Error('账号备注名不能为空。');
  }
  return trimmed.slice(0, 60);
}

function normalizeGroup(group: string): string {
  const trimmed = group.trim();
  return trimmed ? trimmed.slice(0, 24) : DEFAULT_GROUP_TAGS[0];
}

function isVaultData(value: unknown): value is VaultData {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Partial<VaultData>;
  return (
    candidate.version === 1 &&
    typeof candidate.salt === 'string' &&
    typeof candidate.iterations === 'number' &&
    typeof candidate.verifier === 'object' &&
    candidate.verifier !== null &&
    Array.isArray(candidate.accounts)
  );
}

function isActiveMap(value: unknown): value is Record<string, string> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

export function createVaultStore(deps?: Partial<VaultStoreDeps>) {
  const local: StorageAreaLike = deps?.local ?? chrome.storage.local;
  const session: StorageAreaLike = deps?.session ?? chrome.storage.session;
  const iterations = deps?.iterations ?? PBKDF2_ITERATIONS;
  const now = deps?.now ?? (() => Date.now());
  const generateId = deps?.generateId ?? (() => globalThis.crypto.randomUUID());

  async function readVault(): Promise<VaultData | null> {
    const data = await local.get(VAULT_STORAGE_KEY);
    const raw = data[VAULT_STORAGE_KEY];
    return isVaultData(raw) ? raw : null;
  }

  async function writeVault(vault: VaultData): Promise<void> {
    await local.set({ [VAULT_STORAGE_KEY]: vault });
  }

  async function readActiveMap(): Promise<Record<string, string>> {
    const data = await local.get(ACTIVE_ACCOUNT_STORAGE_KEY);
    const raw = data[ACTIVE_ACCOUNT_STORAGE_KEY];
    return isActiveMap(raw) ? { ...raw } : {};
  }

  async function writeActiveMap(map: Record<string, string>): Promise<void> {
    await local.set({ [ACTIVE_ACCOUNT_STORAGE_KEY]: map });
  }

  async function getUnlockedKey(vault: VaultData): Promise<CryptoKey | null> {
    const sessionData = await session.get(SESSION_KEY_STORAGE_KEY);
    const rawKeyBase64 = sessionData[SESSION_KEY_STORAGE_KEY];
    if (typeof rawKeyBase64 !== 'string' || !rawKeyBase64) {
      return null;
    }
    try {
      const key = await importAesKeyFromBase64(rawKeyBase64);
      const valid = await verifyKey(key, vault.verifier);
      if (!valid) {
        await session.remove(SESSION_KEY_STORAGE_KEY);
        return null;
      }
      return key;
    } catch {
      await session.remove(SESSION_KEY_STORAGE_KEY);
      return null;
    }
  }

  async function requireUnlocked(): Promise<{ vault: VaultData; key: CryptoKey }> {
    const vault = await readVault();
    if (!vault) {
      throw new Error('请先设置主密码。');
    }
    const key = await getUnlockedKey(vault);
    if (!key) {
      throw new Error('保险库已锁定，请先输入主密码解锁。');
    }
    return { vault, key };
  }

  async function getVaultStatus(): Promise<VaultStatus> {
    const vault = await readVault();
    if (!vault) {
      return 'uninitialized';
    }
    const key = await getUnlockedKey(vault);
    return key ? 'unlocked' : 'locked';
  }

  async function setupMasterPassword(password: string): Promise<void> {
    const existing = await readVault();
    if (existing) {
      throw new Error('主密码已设置，请直接解锁或先重置保险库。');
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      throw new Error(`主密码至少需要 ${MIN_PASSWORD_LENGTH} 位字符。`);
    }

    const salt = generateSalt();
    const rawKeyBytes = await deriveRawKeyBytes(password, salt, iterations);
    const key = await importAesKey(rawKeyBytes);
    const verifier = await createVerifier(key);

    const vault: VaultData = {
      version: 1,
      salt,
      iterations,
      verifier,
      accounts: [],
    };
    await writeVault(vault);
    await session.set({ [SESSION_KEY_STORAGE_KEY]: bytesToBase64(rawKeyBytes) });
  }

  async function unlock(password: string): Promise<void> {
    const vault = await readVault();
    if (!vault) {
      throw new Error('尚未设置主密码，请先初始化。');
    }
    if (!password) {
      throw new Error('请输入主密码。');
    }

    const rawKeyBytes = await deriveRawKeyBytes(
      password,
      vault.salt,
      vault.iterations,
    );
    const key = await importAesKey(rawKeyBytes);
    const valid = await verifyKey(key, vault.verifier);
    if (!valid) {
      throw new Error('主密码错误，请重试。');
    }
    await session.set({ [SESSION_KEY_STORAGE_KEY]: bytesToBase64(rawKeyBytes) });
  }

  async function lock(): Promise<void> {
    await session.remove(SESSION_KEY_STORAGE_KEY);
  }

  async function resetVault(): Promise<void> {
    await local.remove([VAULT_STORAGE_KEY, ACTIVE_ACCOUNT_STORAGE_KEY]);
    await session.remove(SESSION_KEY_STORAGE_KEY);
  }

  async function listAccounts(rootDomain: string): Promise<{
    accounts: AccountSummary[];
    groups: string[];
    activeAccountId: string | null;
  }> {
    const { vault } = await requireUnlocked();
    const matched = vault.accounts
      .filter((item) => item.rootDomain === rootDomain)
      .sort((a, b) => b.updatedAt - a.updatedAt);

    const groupSet = new Set<string>(DEFAULT_GROUP_TAGS);
    for (const item of vault.accounts) {
      if (item.group) {
        groupSet.add(item.group);
      }
    }

    const activeMap = await readActiveMap();
    const candidateActive = activeMap[rootDomain] ?? null;
    const activeAccountId =
      candidateActive && matched.some((item) => item.id === candidateActive)
        ? candidateActive
        : null;

    return {
      accounts: matched.map(toSummary),
      groups: Array.from(groupSet),
      activeAccountId,
    };
  }

  async function saveAccount(params: {
    rootDomain: string;
    origin: string;
    capturedUrl?: string;
    label: string;
    group: string;
    session: SessionPayload;
  }): Promise<AccountSummary> {
    const { vault, key } = await requireUnlocked();
    const label = normalizeLabel(params.label);
    const group = normalizeGroup(params.group);
    const timestamp = now();
    const encryptedSession = await encryptJson(key, params.session);

    const record: AccountRecord = {
      id: generateId(),
      rootDomain: params.rootDomain,
      origin: params.origin,
      label,
      group,
      createdAt: timestamp,
      updatedAt: timestamp,
      encryptedSession,
    };
    const capturedUrl = params.capturedUrl ?? params.session.capturedUrl;
    if (capturedUrl) {
      record.capturedUrl = capturedUrl;
    }

    const nextVault: VaultData = {
      ...vault,
      accounts: [...vault.accounts, record],
    };
    await writeVault(nextVault);

    const activeMap = await readActiveMap();
    activeMap[params.rootDomain] = record.id;
    await writeActiveMap(activeMap);

    return toSummary(record);
  }

  async function updateAccountSnapshot(
    accountId: string,
    origin: string,
    sessionPayload: SessionPayload,
  ): Promise<AccountSummary> {
    const { vault, key } = await requireUnlocked();
    const index = vault.accounts.findIndex((item) => item.id === accountId);
    if (index < 0) {
      throw new Error('目标账号不存在或已被删除。');
    }

    const existing = vault.accounts[index]!;
    const encryptedSession = await encryptJson(key, sessionPayload);
    const updated: AccountRecord = {
      ...existing,
      origin,
      updatedAt: now(),
      encryptedSession,
    };
    if (sessionPayload.capturedUrl) {
      updated.capturedUrl = sessionPayload.capturedUrl;
    }

    const accounts = [...vault.accounts];
    accounts[index] = updated;
    await writeVault({ ...vault, accounts });

    const activeMap = await readActiveMap();
    activeMap[updated.rootDomain] = updated.id;
    await writeActiveMap(activeMap);

    return toSummary(updated);
  }

  async function updateAccountMeta(
    accountId: string,
    label: string,
    group: string,
  ): Promise<AccountSummary> {
    const { vault } = await requireUnlocked();
    const index = vault.accounts.findIndex((item) => item.id === accountId);
    if (index < 0) {
      throw new Error('目标账号不存在或已被删除。');
    }

    const existing = vault.accounts[index]!;
    const updated: AccountRecord = {
      ...existing,
      label: normalizeLabel(label),
      group: normalizeGroup(group),
      updatedAt: now(),
    };

    const accounts = [...vault.accounts];
    accounts[index] = updated;
    await writeVault({ ...vault, accounts });

    return toSummary(updated);
  }

  async function deleteAccount(accountId: string): Promise<void> {
    const { vault } = await requireUnlocked();
    const target = vault.accounts.find((item) => item.id === accountId);
    if (!target) {
      return;
    }

    const accounts = vault.accounts.filter((item) => item.id !== accountId);
    await writeVault({ ...vault, accounts });

    const activeMap = await readActiveMap();
    if (activeMap[target.rootDomain] === accountId) {
      delete activeMap[target.rootDomain];
      await writeActiveMap(activeMap);
    }
  }

  async function getDecryptedSession(accountId: string): Promise<{
    account: AccountSummary;
    session: SessionPayload;
  }> {
    const { vault, key } = await requireUnlocked();
    const target = vault.accounts.find((item) => item.id === accountId);
    if (!target) {
      throw new Error('目标账号不存在或已被删除。');
    }

    const decrypted = await decryptJson<SessionPayload>(
      key,
      target.encryptedSession,
    );
    return {
      account: toSummary(target),
      session: decrypted,
    };
  }

  async function setActiveAccount(
    rootDomain: string,
    accountId: string,
  ): Promise<void> {
    const activeMap = await readActiveMap();
    activeMap[rootDomain] = accountId;
    await writeActiveMap(activeMap);
  }

  async function clearActiveAccount(rootDomain: string): Promise<void> {
    const activeMap = await readActiveMap();
    if (rootDomain in activeMap) {
      delete activeMap[rootDomain];
      await writeActiveMap(activeMap);
    }
  }

  return {
    getVaultStatus,
    setupMasterPassword,
    unlock,
    lock,
    resetVault,
    listAccounts,
    saveAccount,
    updateAccountSnapshot,
    updateAccountMeta,
    deleteAccount,
    getDecryptedSession,
    setActiveAccount,
    clearActiveAccount,
  };
}

export type VaultStore = ReturnType<typeof createVaultStore>;
