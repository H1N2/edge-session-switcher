import { describe, expect, it, vi } from 'vitest';
import type { TabLike } from '../../shared/domain';
import type { PopupInitState } from '../../shared/types';
import { createMessageHandler, type SwitchResponseData } from '../handler';
import { createSessionService, type WebStorageBundle } from '../sessionService';
import { createVaultStore, type StorageAreaLike } from '../vaultStore';

function createMemoryStorage(): {
  area: StorageAreaLike;
  raw: Map<string, unknown>;
} {
  const raw = new Map<string, unknown>();
  return {
    raw,
    area: {
      async get(keys) {
        const list = Array.isArray(keys) ? keys : [keys];
        const out: Record<string, unknown> = {};
        for (const k of list) {
          if (raw.has(k)) {
            out[k] = raw.get(k);
          }
        }
        return out;
      },
      async set(items) {
        for (const [k, v] of Object.entries(items)) {
          raw.set(k, structuredClone(v));
        }
      },
      async remove(keys) {
        const list = Array.isArray(keys) ? keys : [keys];
        for (const k of list) {
          raw.delete(k);
        }
      },
    },
  };
}

describe('background message handler end-to-end seam', () => {
  it('saves Account A & B, switches A <-> B without overwriting snapshots, and enforces cold-start lock & reverse boundaries', async () => {
    const local = createMemoryStorage();
    const session = createMemoryStorage();
    const vaultStore = createVaultStore({
      local: local.area,
      session: session.area,
      iterations: 10_000,
    });

    // Simulate live browser cookie jar + tab web storage
    let liveCookies: chrome.cookies.Cookie[] = [
      {
        name: 'auth',
        value: 'WORK_ACCOUNT_COOKIE',
        domain: '.chatgpt.com',
        hostOnly: false,
        path: '/',
        secure: true,
        httpOnly: true,
        sameSite: 'lax',
        session: false,
        expirationDate: 1999999999,
        storeId: '0',
      },
    ];
    let liveStorage: WebStorageBundle = {
      localStorage: { user: 'work@corp.com' },
      sessionStorage: { draft: 'work-prompt' },
    };
    const reloadSpy = vi.fn(async () => undefined);

    let currentTab: TabLike = {
      id: 7,
      url: 'https://chatgpt.com/',
      incognito: false,
    };

    const sessionService = createSessionService({
      cookies: {
        getAll: async () => [...liveCookies],
        remove: async (details) => {
          liveCookies = liveCookies.filter((c) => c.name !== details.name);
          return details;
        },
        set: async (details) => {
          const added: chrome.cookies.Cookie = {
            name: details.name ?? '',
            value: details.value ?? '',
            domain: details.domain ?? 'chatgpt.com',
            hostOnly: !details.domain,
            path: details.path ?? '/',
            secure: Boolean(details.secure),
            httpOnly: Boolean(details.httpOnly),
            sameSite: details.sameSite ?? 'unspecified',
            session: typeof details.expirationDate !== 'number',
            expirationDate: details.expirationDate,
            storeId: details.storeId ?? '0',
          };
          liveCookies.push(added);
          return added;
        },
      },
      readWebStorage: async () => structuredClone(liveStorage),
      writeWebStorage: async (_tabId, bundle) => {
        liveStorage = structuredClone(bundle);
      },
      reloadTab: reloadSpy,
    });

    const handler = createMessageHandler({
      vaultStore,
      sessionService,
      getActiveTab: async () => currentTab,
    });

    // 1. Cold start -> uninitialized
    const initRes = await handler.handle({ type: 'GET_STATE' });
    expect(initRes.ok).toBe(true);
    if (!initRes.ok) throw new Error('expected ok');
    expect((initRes.data as PopupInitState).vaultStatus).toBe('uninitialized');

    // 2. Setup master password & save Account A (Work)
    await handler.handle({
      type: 'SETUP_MASTER_PASSWORD',
      password: 'master-password',
    });
    const saveWorkRes = await handler.handle({
      type: 'SAVE_CURRENT_SESSION',
      label: '工作 ChatGPT',
      group: '工作',
    });
    expect(saveWorkRes.ok).toBe(true);
    const workAccount = (
      (saveWorkRes as { ok: true; data: PopupInitState }).data
    ).accounts[0]!;

    // 3. Simulate user logging into Account B (Life) and saving Account B
    liveCookies = [
      {
        ...liveCookies[0]!,
        value: 'LIFE_ACCOUNT_COOKIE',
      },
    ];
    liveStorage = {
      localStorage: { user: 'life@gmail.com' },
      sessionStorage: { draft: 'life-prompt' },
    };
    const saveLifeRes = await handler.handle({
      type: 'SAVE_CURRENT_SESSION',
      label: '生活 ChatGPT',
      group: '生活',
    });
    expect(saveLifeRes.ok).toBe(true);
    const lifeAccount = (
      (saveLifeRes as { ok: true; data: PopupInitState }).data
    ).accounts.find((a) => a.label === '生活 ChatGPT')!;

    // 4. Modify live storage to simulate dirty/expired state before switching
    liveStorage.localStorage.user = 'expired-temp-user';

    // 5. Switch to Work Account -> restores Work snapshot & reloads; Life snapshot stays untouched!
    const switchWorkRes = await handler.handle({
      type: 'SWITCH_ACCOUNT',
      accountId: workAccount.id,
    });
    expect(switchWorkRes.ok).toBe(true);
    const switchData = (
      switchWorkRes as { ok: true; data: SwitchResponseData }
    ).data;
    expect(switchData.switchResult.restoredCookies).toBe(1);
    expect(switchData.switchResult.restoredLocalStorage).toBe(1);
    expect(switchData.switchResult.restoredSessionStorage).toBe(1);
    expect(liveCookies[0]?.value).toBe('WORK_ACCOUNT_COOKIE');
    expect(liveStorage.localStorage.user).toBe('work@corp.com');
    expect(liveStorage.sessionStorage.draft).toBe('work-prompt');
    expect(reloadSpy).toHaveBeenCalledWith(7);

    // 6. Switch back to Life Account -> proves switching did NOT silently overwrite Life snapshot
    await handler.handle({
      type: 'SWITCH_ACCOUNT',
      accountId: lifeAccount.id,
    });
    expect(liveCookies[0]?.value).toBe('LIFE_ACCOUNT_COOKIE');
    expect(liveStorage.localStorage.user).toBe('life@gmail.com');
    expect(liveStorage.sessionStorage.draft).toBe('life-prompt');

    // 7. Reverse boundary: Incognito tab blocks save & switch
    currentTab = { id: 8, url: 'https://chatgpt.com/', incognito: true };
    const incogRes = await handler.handle({
      type: 'SWITCH_ACCOUNT',
      accountId: workAccount.id,
    });
    expect(incogRes.ok).toBe(false);
    if (!incogRes.ok) {
      expect(incogRes.error).toContain('无痕');
    }

    // 8. Simulate cold browser restart (storage.session cleared) -> locked
    currentTab = { id: 7, url: 'https://chatgpt.com/', incognito: false };
    session.raw.clear();
    const coldState = await handler.handle({ type: 'GET_STATE' });
    expect(coldState.ok).toBe(true);
    if (coldState.ok) {
      expect((coldState.data as PopupInitState).vaultStatus).toBe('locked');
      expect((coldState.data as PopupInitState).accounts).toEqual([]);
    }
  });

  it('reproduces Gemini multi-login bug: switching between /u/0/app and /u/1/app must navigate to target account URL', async () => {
    const local = createMemoryStorage();
    const session = createMemoryStorage();
    const vaultStore = createVaultStore({
      local: local.area,
      session: session.area,
      iterations: 10_000,
    });

    // Both Gemini accounts share the same Google multi-login cookie jar
    let liveCookies: chrome.cookies.Cookie[] = [
      {
        name: '__Secure-1PSID',
        value: 'SHARED_GOOGLE_MULTILOGIN_SID',
        domain: '.google.com',
        hostOnly: false,
        path: '/',
        secure: true,
        httpOnly: true,
        sameSite: 'unspecified',
        session: false,
        expirationDate: 1999999999,
        storeId: '0',
      },
    ];
    let currentTab: TabLike = {
      id: 11,
      url: 'https://gemini.google.com/u/0/app',
      incognito: false,
    };
    const navigateSpy = vi.fn(async (_tabId: number, url: string) => {
      currentTab = { ...currentTab, url };
    });
    const reloadSpy = vi.fn(async () => undefined);

    const sessionService = createSessionService({
      cookies: {
        getAll: async () => [...liveCookies],
        remove: async (details) => {
          liveCookies = liveCookies.filter((c) => c.name !== details.name);
          return details;
        },
        set: async (details) => {
          const added: chrome.cookies.Cookie = {
            name: details.name ?? '',
            value: details.value ?? '',
            domain: details.domain ?? 'google.com',
            hostOnly: !details.domain,
            path: details.path ?? '/',
            secure: Boolean(details.secure),
            httpOnly: Boolean(details.httpOnly),
            sameSite: details.sameSite ?? 'unspecified',
            session: typeof details.expirationDate !== 'number',
            expirationDate: details.expirationDate,
            storeId: details.storeId ?? '0',
          };
          liveCookies.push(added);
          return added;
        },
      },
      readWebStorage: async () => ({ localStorage: {}, sessionStorage: {} }),
      writeWebStorage: async () => undefined,
      reloadTab: reloadSpy,
      navigateTab: navigateSpy,
    });

    const handler = createMessageHandler({
      vaultStore,
      sessionService,
      getActiveTab: async () => currentTab,
    });

    await handler.handle({ type: 'SETUP_MASTER_PASSWORD', password: 'pass-1234' });

    // Save Account 0 at /u/0/app
    const save0 = await handler.handle({
      type: 'SAVE_CURRENT_SESSION',
      label: 'Gemini 账号 0',
      group: '工作',
    });
    expect(save0.ok).toBe(true);

    // User switches in Google UI to /u/1/app and saves Account 1
    currentTab = {
      id: 11,
      url: 'https://gemini.google.com/u/1/app',
      incognito: false,
    };
    const save1 = await handler.handle({
      type: 'SAVE_CURRENT_SESSION',
      label: 'Gemini 账号 1',
      group: '生活',
    });
    expect(save1.ok).toBe(true);
    const accounts = (save1 as { ok: true; data: PopupInitState }).data.accounts;
    const acc0 = accounts.find((a) => a.label === 'Gemini 账号 0')!;
    const acc1 = accounts.find((a) => a.label === 'Gemini 账号 1')!;

    // Snapshot records distinct account URLs
    expect(acc0.capturedUrl).toBe('https://gemini.google.com/u/0/app');
    expect(acc1.capturedUrl).toBe('https://gemini.google.com/u/1/app');

    // Switch from /u/1/app -> Account 0 must navigate tab to /u/0/app
    const sw0 = await handler.handle({
      type: 'SWITCH_ACCOUNT',
      accountId: acc0.id,
    });
    expect(sw0.ok).toBe(true);
    expect(navigateSpy).toHaveBeenCalledWith(
      11,
      'https://gemini.google.com/u/0/app',
    );
    expect(currentTab.url).toBe('https://gemini.google.com/u/0/app');

    // Switch back from /u/0/app -> Account 1 must navigate tab to /u/1/app
    const sw1 = await handler.handle({
      type: 'SWITCH_ACCOUNT',
      accountId: acc1.id,
    });
    expect(sw1.ok).toBe(true);
    expect(navigateSpy).toHaveBeenCalledWith(
      11,
      'https://gemini.google.com/u/1/app',
    );
    expect(currentTab.url).toBe('https://gemini.google.com/u/1/app');

    // Clear current local session wipes live cookies without altering saved snapshots
    const clearRes = await handler.handle({ type: 'CLEAR_CURRENT_SESSION' });
    expect(clearRes.ok).toBe(true);
    expect(liveCookies).toHaveLength(0);
    expect(reloadSpy).toHaveBeenCalledWith(11);
    const clearState = (clearRes as { ok: true; data: PopupInitState }).data;
    expect(clearState.activeAccountId).toBeNull();
    expect(clearState.accounts).toHaveLength(2);
  });
});
