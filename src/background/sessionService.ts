import { cookieMatchesRootDomain } from '../shared/domain';
import type {
  CookieSnapshot,
  SessionPayload,
  SiteScope,
  StorageMap,
  SwitchResult,
} from '../shared/types';

export interface WebStorageBundle {
  localStorage: StorageMap;
  sessionStorage: StorageMap;
}

export interface SessionServiceDeps {
  cookies: {
    getAll(details: chrome.cookies.GetAllDetails): Promise<chrome.cookies.Cookie[]>;
    set(details: chrome.cookies.SetDetails): Promise<chrome.cookies.Cookie | null>;
    remove(
      details: chrome.cookies.CookieDetails,
    ): Promise<chrome.cookies.CookieDetails | null>;
  };
  readWebStorage: (tabId: number) => Promise<WebStorageBundle>;
  writeWebStorage: (tabId: number, storage: WebStorageBundle) => Promise<void>;
  reloadTab: (tabId: number) => Promise<void>;
  now?: () => number;
}

export function buildCookieUrl(
  cookie: Pick<CookieSnapshot, 'domain' | 'path' | 'secure'>,
): string {
  const protocol = cookie.secure ? 'https:' : 'http:';
  const host = cookie.domain.replace(/^\./, '');
  const path = cookie.path.startsWith('/') ? cookie.path : `/${cookie.path}`;
  return `${protocol}//${host}${path}`;
}

export function normalizeCookieForSet(
  cookie: CookieSnapshot,
): chrome.cookies.SetDetails {
  const isHostPrefix = cookie.name.startsWith('__Host-');
  const isSecurePrefix = cookie.name.startsWith('__Secure-');
  const mustBeSecure =
    cookie.secure ||
    isHostPrefix ||
    isSecurePrefix ||
    cookie.sameSite === 'no_restriction';
  const path = isHostPrefix ? '/' : cookie.path || '/';
  const omitDomain = isHostPrefix || cookie.hostOnly;

  const details: chrome.cookies.SetDetails = {
    url: buildCookieUrl({
      domain: cookie.domain,
      path,
      secure: mustBeSecure,
    }),
    name: cookie.name,
    value: cookie.value,
    path,
    secure: mustBeSecure,
    httpOnly: cookie.httpOnly,
    sameSite: cookie.sameSite,
  };

  if (!omitDomain) {
    details.domain = cookie.domain;
  }
  if (!cookie.session && typeof cookie.expirationDate === 'number') {
    details.expirationDate = cookie.expirationDate;
  }
  if (cookie.storeId) {
    details.storeId = cookie.storeId;
  }
  if (cookie.partitionKey) {
    details.partitionKey = cookie.partitionKey;
  }

  return details;
}

function toCookieSnapshot(cookie: chrome.cookies.Cookie): CookieSnapshot {
  const snapshot: CookieSnapshot = {
    name: cookie.name,
    value: cookie.value,
    domain: cookie.domain,
    hostOnly: cookie.hostOnly,
    path: cookie.path,
    secure: cookie.secure,
    httpOnly: cookie.httpOnly,
    sameSite: cookie.sameSite,
    session: cookie.session,
    storeId: cookie.storeId,
  };
  if (typeof cookie.expirationDate === 'number') {
    snapshot.expirationDate = cookie.expirationDate;
  }
  if (cookie.partitionKey) {
    snapshot.partitionKey = cookie.partitionKey;
  }
  return snapshot;
}

function cookieDedupKey(cookie: chrome.cookies.Cookie): string {
  const partition = cookie.partitionKey?.topLevelSite ?? '';
  return `${cookie.storeId}|${cookie.domain}|${cookie.path}|${cookie.name}|${partition}`;
}

async function defaultReadWebStorage(tabId: number): Promise<WebStorageBundle> {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    func: (): WebStorageBundle => {
      const readArea = (area: Storage): Record<string, string> => {
        const out: Record<string, string> = {};
        try {
          for (let i = 0; i < area.length; i += 1) {
            const key = area.key(i);
            if (key !== null) {
              const val = area.getItem(key);
              if (val !== null) {
                out[key] = val;
              }
            }
          }
        } catch {
          // Ignore storage access errors on restricted frames.
        }
        return out;
      };
      return {
        localStorage: readArea(window.localStorage),
        sessionStorage: readArea(window.sessionStorage),
      };
    },
  });

  const payload = results[0]?.result;
  if (!payload) {
    return { localStorage: {}, sessionStorage: {} };
  }
  return payload;
}

async function defaultWriteWebStorage(
  tabId: number,
  storage: WebStorageBundle,
): Promise<void> {
  await chrome.scripting.executeScript({
    target: { tabId },
    args: [storage],
    func: (bundle: WebStorageBundle): void => {
      const writeArea = (area: Storage, entries: Record<string, string>) => {
        try {
          area.clear();
          for (const [k, v] of Object.entries(entries)) {
            area.setItem(k, v);
          }
        } catch {
          // Ignore quota or storage security errors.
        }
      };
      writeArea(window.localStorage, bundle.localStorage);
      writeArea(window.sessionStorage, bundle.sessionStorage);
    },
  });
}

async function defaultReloadTab(tabId: number): Promise<void> {
  await chrome.tabs.reload(tabId);
}

export function createSessionService(deps?: Partial<SessionServiceDeps>) {
  const cookiesApi = deps?.cookies ?? chrome.cookies;
  const readWebStorage = deps?.readWebStorage ?? defaultReadWebStorage;
  const writeWebStorage = deps?.writeWebStorage ?? defaultWriteWebStorage;
  const reloadTab = deps?.reloadTab ?? defaultReloadTab;
  const now = deps?.now ?? (() => Date.now());

  async function collectDomainCookies(
    scope: SiteScope,
  ): Promise<chrome.cookies.Cookie[]> {
    const [byDomain, byUrl] = await Promise.all([
      cookiesApi.getAll({ domain: scope.rootDomain }),
      cookiesApi.getAll({ url: scope.origin }),
    ]);

    const seen = new Map<string, chrome.cookies.Cookie>();
    for (const cookie of [...byDomain, ...byUrl]) {
      if (cookieMatchesRootDomain(cookie.domain, scope.rootDomain)) {
        seen.set(cookieDedupKey(cookie), cookie);
      }
    }
    return Array.from(seen.values());
  }

  async function captureSession(
    tabId: number,
    scope: SiteScope,
  ): Promise<SessionPayload> {
    const [domainCookies, storage] = await Promise.all([
      collectDomainCookies(scope),
      readWebStorage(tabId),
    ]);

    return {
      cookies: domainCookies.map(toCookieSnapshot),
      localStorage: storage.localStorage,
      sessionStorage: storage.sessionStorage,
      capturedOrigin: scope.origin,
      capturedAt: now(),
    };
  }

  async function applySessionAndReload(
    tabId: number,
    scope: SiteScope,
    session: SessionPayload,
  ): Promise<Omit<SwitchResult, 'accountId'>> {
    // 1. Remove current cookies for this root domain.
    const existingCookies = await collectDomainCookies(scope);
    for (const cookie of existingCookies) {
      const removeDetails: chrome.cookies.CookieDetails = {
        url: buildCookieUrl(cookie),
        name: cookie.name,
        storeId: cookie.storeId,
      };
      if (cookie.partitionKey) {
        removeDetails.partitionKey = cookie.partitionKey;
      }
      try {
        await cookiesApi.remove(removeDetails);
      } catch {
        // Continue clearing remaining cookies.
      }
    }

    // 2. Restore snapshot cookies with MV3 constraint normalization.
    let restoredCookies = 0;
    let failedCookies = 0;
    for (const cookie of session.cookies) {
      try {
        const setResult = await cookiesApi.set(normalizeCookieForSet(cookie));
        if (setResult) {
          restoredCookies += 1;
        } else {
          failedCookies += 1;
        }
      } catch {
        failedCookies += 1;
      }
    }

    // 3. Replace localStorage & sessionStorage on the active tab.
    await writeWebStorage(tabId, {
      localStorage: session.localStorage,
      sessionStorage: session.sessionStorage,
    });

    // 4. Reload tab immediately so the site boots with the new session.
    await reloadTab(tabId);

    return {
      restoredCookies,
      failedCookies,
      restoredLocalStorage: Object.keys(session.localStorage).length,
      restoredSessionStorage: Object.keys(session.sessionStorage).length,
    };
  }

  return {
    captureSession,
    applySessionAndReload,
  };
}

export type SessionService = ReturnType<typeof createSessionService>;
