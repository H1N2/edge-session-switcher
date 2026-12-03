import { describe, expect, it, vi } from 'vitest';
import type { CookieSnapshot, SessionPayload, SiteScope } from '../../shared/types';
import {
  buildCookieUrl,
  createSessionService,
  normalizeCookieForSet,
  resolveNavigationTarget,
} from '../sessionService';

const SCOPE: SiteScope = {
  origin: 'https://mail.google.com',
  hostname: 'mail.google.com',
  rootDomain: 'google.com',
  protocol: 'https:',
};

describe('sessionService cookie normalization', () => {
  it('omits domain and forces secure + root path for __Host- cookies', () => {
    const cookie: CookieSnapshot = {
      name: '__Host-next-auth.csrf-token',
      value: 'csrf-val',
      domain: 'chatgpt.com',
      hostOnly: false,
      path: '/custom',
      secure: false,
      httpOnly: true,
      sameSite: 'lax',
      session: true,
      storeId: '0',
    };

    const details = normalizeCookieForSet(cookie);
    expect(details.domain).toBeUndefined();
    expect(details.secure).toBe(true);
    expect(details.path).toBe('/');
    expect(details.url).toBe('https://chatgpt.com/');
    expect(details.expirationDate).toBeUndefined();
  });

  it('omits domain for hostOnly cookies and enforces secure for SameSite=no_restriction', () => {
    const cookie: CookieSnapshot = {
      name: 'prefs',
      value: '1',
      domain: 'mail.google.com',
      hostOnly: true,
      path: '/mail',
      secure: false,
      httpOnly: false,
      sameSite: 'no_restriction',
      session: false,
      expirationDate: 1900000000,
    };

    const details = normalizeCookieForSet(cookie);
    expect(details.domain).toBeUndefined();
    expect(details.secure).toBe(true);
    expect(details.url).toBe('https://mail.google.com/mail');
    expect(details.expirationDate).toBe(1900000000);
  });

  it('keeps domain for non-hostOnly domain cookies', () => {
    const cookie: CookieSnapshot = {
      name: 'SID',
      value: 'abc',
      domain: '.google.com',
      hostOnly: false,
      path: '/',
      secure: true,
      httpOnly: true,
      sameSite: 'lax',
      session: false,
      expirationDate: 1900000000,
    };

    const details = normalizeCookieForSet(cookie);
    expect(details.domain).toBe('.google.com');
    expect(buildCookieUrl(cookie)).toBe('https://google.com/');
  });
});

describe('sessionService capture and switch seam', () => {
  it('captures deduplicated root+subdomain cookies together with localStorage and sessionStorage', async () => {
    const rootCookie: chrome.cookies.Cookie = {
      name: 'SID',
      value: 'sid-1',
      domain: '.google.com',
      hostOnly: false,
      path: '/',
      secure: true,
      httpOnly: true,
      sameSite: 'lax',
      session: false,
      expirationDate: 1900000000,
      storeId: '0',
    };
    const unrelatedCookie: chrome.cookies.Cookie = {
      ...rootCookie,
      name: 'OTHER',
      domain: 'evilgoogle.com',
    };

    const service = createSessionService({
      cookies: {
        getAll: vi.fn(async (details) =>
          details.domain ? [rootCookie, unrelatedCookie] : [rootCookie],
        ),
        set: vi.fn(),
        remove: vi.fn(),
      },
      readWebStorage: vi.fn(async () => ({
        localStorage: { theme: 'dark' },
        sessionStorage: { draft: 'hello' },
      })),
      writeWebStorage: vi.fn(),
      reloadTab: vi.fn(),
      now: () => 1700000001000,
    });

    const snapshot = await service.captureSession(42, SCOPE);
    expect(snapshot.cookies).toHaveLength(1);
    expect(snapshot.cookies[0]?.name).toBe('SID');
    expect(snapshot.localStorage).toEqual({ theme: 'dark' });
    expect(snapshot.sessionStorage).toEqual({ draft: 'hello' });
    expect(snapshot.capturedOrigin).toBe('https://mail.google.com');
  });

  it('executes switch in strict order: remove cookies -> set cookies -> write storage -> reload tab', async () => {
    const order: string[] = [];
    const oldCookie: chrome.cookies.Cookie = {
      name: 'OLD_SID',
      value: 'old',
      domain: '.google.com',
      hostOnly: false,
      path: '/',
      secure: true,
      httpOnly: true,
      sameSite: 'lax',
      session: true,
      storeId: '0',
    };

    const targetSession: SessionPayload = {
      cookies: [
        {
          name: '__Host-auth',
          value: 'new-token',
          domain: 'mail.google.com',
          hostOnly: true,
          path: '/',
          secure: true,
          httpOnly: true,
          sameSite: 'lax',
          session: true,
          storeId: '0',
        },
        {
          name: 'BAD_COOKIE',
          value: 'fail-me',
          domain: '.google.com',
          hostOnly: false,
          path: '/',
          secure: true,
          httpOnly: false,
          sameSite: 'lax',
          session: true,
        },
      ],
      localStorage: { account: 'work' },
      sessionStorage: { step: 'inbox' },
      capturedOrigin: 'https://mail.google.com',
      capturedAt: 1700000002000,
    };

    const service = createSessionService({
      cookies: {
        getAll: vi.fn(async () => [oldCookie]),
        remove: vi.fn(async (details) => {
          order.push(`remove:${details.name}`);
          return details;
        }),
        set: vi.fn(async (details) => {
          order.push(`set:${details.name}`);
          if (details.name === 'BAD_COOKIE') {
            throw new Error('rejected');
          }
          return oldCookie;
        }),
      },
      readWebStorage: vi.fn(),
      writeWebStorage: vi.fn(async (_tabId, bundle) => {
        order.push(
          `storage:${bundle.localStorage.account}:${bundle.sessionStorage.step}`,
        );
      }),
      reloadTab: vi.fn(async (tabId) => {
        order.push(`reload:${tabId}`);
      }),
    });

    const result = await service.applySessionAndReload(99, SCOPE, targetSession);

    expect(order).toEqual([
      'remove:OLD_SID',
      'set:__Host-auth',
      'set:BAD_COOKIE',
      'storage:work:inbox',
      'reload:99',
    ]);
    expect(result).toEqual({
      restoredCookies: 1,
      failedCookies: 1,
      restoredLocalStorage: 1,
      restoredSessionStorage: 1,
    });
  });

  it('guards navigation target to same rootDomain and rejects cross-domain or restricted URLs', () => {
    expect(
      resolveNavigationTarget(
        'https://gemini.google.com/u/1/app',
        SCOPE,
        'https://gemini.google.com/u/0/app',
      ),
    ).toBe('https://gemini.google.com/u/1/app');

    expect(
      resolveNavigationTarget(
        'https://mail.google.com/mail/u/0/',
        SCOPE,
        'https://mail.google.com/mail/u/0/',
      ),
    ).toBeNull();

    expect(
      resolveNavigationTarget(
        'https://evil.example.com/steal',
        SCOPE,
        'https://mail.google.com/',
      ),
    ).toBeNull();

    expect(
      resolveNavigationTarget('edge://settings', SCOPE, 'https://mail.google.com/'),
    ).toBeNull();
  });

  it('captures CHIPS partitioned cookies with partitionKey:{} and falls back gracefully if unsupported', async () => {
    const chipsCookie: chrome.cookies.Cookie = {
      name: '__Secure-CHIPS',
      value: 'chips-val',
      domain: '.google.com',
      hostOnly: false,
      path: '/',
      secure: true,
      httpOnly: true,
      sameSite: 'no_restriction',
      session: true,
      storeId: '0',
      partitionKey: { topLevelSite: 'https://google.com' },
    };

    const getAllSpy = vi.fn(async (details: chrome.cookies.GetAllDetails) => {
      if (details.partitionKey) {
        return [chipsCookie];
      }
      return [];
    });

    const service = createSessionService({
      cookies: {
        getAll: getAllSpy,
        set: vi.fn(),
        remove: vi.fn(),
      },
      readWebStorage: async () => ({ localStorage: {}, sessionStorage: {} }),
      writeWebStorage: vi.fn(),
      reloadTab: vi.fn(),
      navigateTab: vi.fn(),
    });

    const captured = await service.captureSession(
      1,
      SCOPE,
      'https://mail.google.com/mail/u/1/',
    );
    expect(captured.cookies).toHaveLength(1);
    expect(captured.cookies[0]?.partitionKey).toEqual({
      topLevelSite: 'https://google.com',
    });
    expect(captured.capturedUrl).toBe('https://mail.google.com/mail/u/1/');

    // Fallback when partitionKey throws
    const fallbackService = createSessionService({
      cookies: {
        getAll: vi.fn(async (details) => {
          if (details.partitionKey) {
            throw new Error('partitionKey unsupported');
          }
          return [{ ...chipsCookie, partitionKey: undefined }];
        }),
        set: vi.fn(),
        remove: vi.fn(),
      },
      readWebStorage: async () => ({ localStorage: {}, sessionStorage: {} }),
      writeWebStorage: vi.fn(),
      reloadTab: vi.fn(),
      navigateTab: vi.fn(),
    });
    const fallbackCaptured = await fallbackService.captureSession(1, SCOPE);
    expect(fallbackCaptured.cookies).toHaveLength(1);
  });

  it('clears local domain cookies, localStorage, sessionStorage and reloads tab', async () => {
    const removeSpy = vi.fn(async (details) => details);
    const writeSpy = vi.fn(async () => undefined);
    const reloadSpy = vi.fn(async () => undefined);
    const service = createSessionService({
      cookies: {
        getAll: vi.fn(async () => [
          {
            name: 'SID',
            value: 'val',
            domain: '.google.com',
            hostOnly: false,
            path: '/',
            secure: true,
            httpOnly: true,
            sameSite: 'lax' as const,
            session: true,
            storeId: '0',
          },
        ]),
        set: vi.fn(),
        remove: removeSpy,
      },
      readWebStorage: vi.fn(),
      writeWebStorage: writeSpy,
      reloadTab: reloadSpy,
      navigateTab: vi.fn(),
    });

    const res = await service.clearCurrentSession(55, SCOPE);
    expect(res.clearedCookies).toBe(1);
    expect(removeSpy).toHaveBeenCalledTimes(1);
    expect(writeSpy).toHaveBeenCalledWith(55, {
      localStorage: {},
      sessionStorage: {},
    });
    expect(reloadSpy).toHaveBeenCalledWith(55);
  });
});
