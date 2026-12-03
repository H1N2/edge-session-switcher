import { parse } from 'tldts';
import { isRestrictedUrl } from './constants';
import type { SiteScope, TabAccessState } from './types';

export { isRestrictedUrl, RESTRICTED_URL_PREFIXES } from './constants';

export interface TabLike {
  id?: number;
  url?: string;
  incognito?: boolean;
}

export function getSiteScope(rawUrl: string): SiteScope | null {
  const trimmed = rawUrl.trim();
  if (!trimmed || isRestrictedUrl(trimmed)) {
    return null;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    return null;
  }

  const hostname = parsedUrl.hostname.toLowerCase();
  if (!hostname) {
    return null;
  }

  const tldInfo = parse(hostname);
  const rootDomain =
    tldInfo.isIp || !tldInfo.domain ? hostname : tldInfo.domain.toLowerCase();

  return {
    origin: parsedUrl.origin,
    hostname,
    rootDomain,
    protocol: parsedUrl.protocol,
  };
}

export function evaluateTabAccess(tab: TabLike | undefined): TabAccessState {
  if (!tab || typeof tab.id !== 'number') {
    return {
      allowed: false,
      reason: 'no_active_tab',
      message: '未检测到当前活动标签页。',
    };
  }

  if (tab.incognito === true) {
    return {
      allowed: false,
      reason: 'incognito',
      message: '无痕（InPrivate）窗口默认不接管，无法保存或切换会话。',
    };
  }

  if (!tab.url) {
    return {
      allowed: false,
      reason: 'restricted_url',
      message: '当前页面无法获取地址，不支持保存或切换会话。',
    };
  }

  const scope = getSiteScope(tab.url);
  if (!scope) {
    return {
      allowed: false,
      reason: 'restricted_url',
      message: '当前页面为浏览器内置页或受限协议，不支持保存或切换会话。',
    };
  }

  return {
    allowed: true,
    tabId: tab.id,
    url: tab.url,
    scope,
  };
}

export function cookieMatchesRootDomain(
  cookieDomain: string,
  rootDomain: string,
): boolean {
  const normalizedCookie = cookieDomain.replace(/^\./, '').toLowerCase();
  const normalizedRoot = rootDomain.toLowerCase();
  return (
    normalizedCookie === normalizedRoot ||
    normalizedCookie.endsWith(`.${normalizedRoot}`)
  );
}
