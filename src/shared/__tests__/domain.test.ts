import { describe, expect, it } from 'vitest';
import {
  cookieMatchesRootDomain,
  evaluateTabAccess,
  getSiteScope,
} from '../domain';

describe('domain scope and reverse boundaries', () => {
  it('extracts registrable root domain for standard and multi-part TLDs', () => {
    expect(getSiteScope('https://mail.google.com/mail/u/0/')).toEqual({
      origin: 'https://mail.google.com',
      hostname: 'mail.google.com',
      rootDomain: 'google.com',
      protocol: 'https:',
    });

    expect(getSiteScope('https://chatgpt.com/c/123')).toEqual({
      origin: 'https://chatgpt.com',
      hostname: 'chatgpt.com',
      rootDomain: 'chatgpt.com',
      protocol: 'https:',
    });

    expect(getSiteScope('https://mail.aliyun.com.cn/inbox')).toEqual({
      origin: 'https://mail.aliyun.com.cn',
      hostname: 'mail.aliyun.com.cn',
      rootDomain: 'aliyun.com.cn',
      protocol: 'https:',
    });
  });

  it('falls back to hostname for localhost and IP addresses', () => {
    expect(getSiteScope('http://localhost:3000/login')?.rootDomain).toBe(
      'localhost',
    );
    expect(getSiteScope('http://127.0.0.1:8080/app')?.rootDomain).toBe(
      '127.0.0.1',
    );
  });

  it('rejects browser internal pages and non-HTTP protocols', () => {
    expect(getSiteScope('edge://extensions')).toBeNull();
    expect(getSiteScope('chrome://settings')).toBeNull();
    expect(getSiteScope('chrome-extension://abc/popup.html')).toBeNull();
    expect(getSiteScope('extension://abc/popup.html')).toBeNull();
    expect(getSiteScope('about:blank')).toBeNull();
    expect(getSiteScope('file:///C:/test.html')).toBeNull();
    expect(getSiteScope('not-a-url')).toBeNull();
  });

  it('blocks incognito windows and restricted pages via evaluateTabAccess', () => {
    expect(
      evaluateTabAccess({
        id: 1,
        url: 'https://chatgpt.com/',
        incognito: true,
      }),
    ).toMatchObject({ allowed: false, reason: 'incognito' });

    expect(
      evaluateTabAccess({
        id: 2,
        url: 'edge://newtab',
        incognito: false,
      }),
    ).toMatchObject({ allowed: false, reason: 'restricted_url' });

    expect(evaluateTabAccess(undefined)).toMatchObject({
      allowed: false,
      reason: 'no_active_tab',
    });

    expect(
      evaluateTabAccess({
        id: 3,
        url: 'https://outlook.live.com/mail/0/',
        incognito: false,
      }),
    ).toEqual({
      allowed: true,
      tabId: 3,
      url: 'https://outlook.live.com/mail/0/',
      scope: {
        origin: 'https://outlook.live.com',
        hostname: 'outlook.live.com',
        rootDomain: 'live.com',
        protocol: 'https:',
      },
    });
  });

  it('matches root and subdomain cookies accurately without suffix spoofing', () => {
    expect(cookieMatchesRootDomain('.google.com', 'google.com')).toBe(true);
    expect(cookieMatchesRootDomain('mail.google.com', 'google.com')).toBe(true);
    expect(cookieMatchesRootDomain('google.com', 'google.com')).toBe(true);
    expect(cookieMatchesRootDomain('evilgoogle.com', 'google.com')).toBe(false);
  });
});
