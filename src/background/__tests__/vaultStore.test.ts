import { describe, expect, it } from 'vitest';
import type { SessionPayload } from '../../shared/types';
import {
  createVaultStore,
  SESSION_KEY_STORAGE_KEY,
  VAULT_STORAGE_KEY,
  type StorageAreaLike,
} from '../vaultStore';

function createMemoryStorage(): {
  area: StorageAreaLike;
  raw: Map<string, unknown>;
} {
  const raw = new Map<string, unknown>();
  const area: StorageAreaLike = {
    async get(keys) {
      const keyList = Array.isArray(keys) ? keys : [keys];
      const result: Record<string, unknown> = {};
      for (const k of keyList) {
        if (raw.has(k)) {
          result[k] = raw.get(k);
        }
      }
      return result;
    },
    async set(items) {
      for (const [k, v] of Object.entries(items)) {
        raw.set(k, structuredClone(v));
      }
    },
    async remove(keys) {
      const keyList = Array.isArray(keys) ? keys : [keys];
      for (const k of keyList) {
        raw.delete(k);
      }
    },
  };
  return { area, raw };
}

function makeSampleSession(token: string): SessionPayload {
  return {
    cookies: [
      {
        name: 'session_id',
        value: token,
        domain: '.chatgpt.com',
        hostOnly: false,
        path: '/',
        secure: true,
        httpOnly: true,
        sameSite: 'lax',
        session: false,
        expirationDate: 1999999999,
      },
    ],
    localStorage: { auth_token: token },
    sessionStorage: { tab_state: `state-${token}` },
    capturedOrigin: 'https://chatgpt.com',
    capturedAt: 1700000000000,
  };
}

describe('vaultStore', () => {
  it('handles master password setup, unlock, lock, browser-close session clear, and reset', async () => {
    const local = createMemoryStorage();
    const session = createMemoryStorage();
    const store = createVaultStore({
      local: local.area,
      session: session.area,
      iterations: 10_000,
    });

    expect(await store.getVaultStatus()).toBe('uninitialized');
    await expect(store.setupMasterPassword('123')).rejects.toThrow('至少需要 4 位');

    await store.setupMasterPassword('my-secret-pass');
    expect(await store.getVaultStatus()).toBe('unlocked');

    // Lock clears session key
    await store.lock();
    expect(await store.getVaultStatus()).toBe('locked');
    expect(session.raw.has(SESSION_KEY_STORAGE_KEY)).toBe(false);
    await expect(store.listAccounts('chatgpt.com')).rejects.toThrow('已锁定');

    // Wrong password rejected
    await expect(store.unlock('wrong-pass')).rejects.toThrow('主密码错误');
    expect(await store.getVaultStatus()).toBe('locked');

    // Right password unlocks
    await store.unlock('my-secret-pass');
    expect(await store.getVaultStatus()).toBe('unlocked');

    // Simulate browser close (session storage wiped) -> locked automatically
    session.raw.clear();
    expect(await store.getVaultStatus()).toBe('locked');

    // Reset wipes vault completely
    await store.resetVault();
    expect(await store.getVaultStatus()).toBe('uninitialized');
    expect(local.raw.has(VAULT_STORAGE_KEY)).toBe(false);
  });

  it('encrypts session payloads in local storage with zero plaintext leakage and supports CRUD', async () => {
    const local = createMemoryStorage();
    const session = createMemoryStorage();
    let tick = 1000;
    const store = createVaultStore({
      local: local.area,
      session: session.area,
      iterations: 10_000,
      now: () => (tick += 100),
    });

    await store.setupMasterPassword('vault-pass-99');

    const work = await store.saveAccount({
      rootDomain: 'chatgpt.com',
      origin: 'https://chatgpt.com',
      label: '工作 ChatGPT',
      group: '工作',
      session: makeSampleSession('SENSITIVE-WORK-COOKIE-XYZ'),
    });

    const life = await store.saveAccount({
      rootDomain: 'chatgpt.com',
      origin: 'https://chatgpt.com',
      label: '个人 ChatGPT',
      group: '生活',
      session: makeSampleSession('SENSITIVE-LIFE-COOKIE-ABC'),
    });

    // Verify local storage contains no plaintext credentials or password
    const serializedLocal = JSON.stringify(local.raw.get(VAULT_STORAGE_KEY));
    expect(serializedLocal).not.toContain('SENSITIVE-WORK-COOKIE-XYZ');
    expect(serializedLocal).not.toContain('SENSITIVE-LIFE-COOKIE-ABC');
    expect(serializedLocal).not.toContain('vault-pass-99');

    // List accounts scoped to domain
    const listed = await store.listAccounts('chatgpt.com');
    expect(listed.accounts.map((a) => a.id)).toEqual([life.id, work.id]);
    expect(listed.activeAccountId).toBe(life.id);

    // Decrypt restores exact cookies, localStorage, and sessionStorage
    const decryptedWork = await store.getDecryptedSession(work.id);
    expect(decryptedWork.session.cookies[0]?.value).toBe(
      'SENSITIVE-WORK-COOKIE-XYZ',
    );
    expect(decryptedWork.session.localStorage.auth_token).toBe(
      'SENSITIVE-WORK-COOKIE-XYZ',
    );
    expect(decryptedWork.session.sessionStorage.tab_state).toBe(
      'state-SENSITIVE-WORK-COOKIE-XYZ',
    );

    // Update meta and snapshot explicitly
    await store.updateAccountMeta(work.id, '公司主号', '团队');
    await store.updateAccountSnapshot(
      work.id,
      'https://chatgpt.com',
      makeSampleSession('UPDATED-TOKEN-2'),
    );
    const updated = await store.getDecryptedSession(work.id);
    expect(updated.account.label).toBe('公司主号');
    expect(updated.account.group).toBe('团队');
    expect(updated.session.cookies[0]?.value).toBe('UPDATED-TOKEN-2');

    // Delete account
    await store.deleteAccount(work.id);
    const afterDelete = await store.listAccounts('chatgpt.com');
    expect(afterDelete.accounts).toHaveLength(1);
    expect(afterDelete.accounts[0]?.id).toBe(life.id);
  });
});
