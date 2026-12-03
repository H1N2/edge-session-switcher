export const APP_NAME = 'Session Switcher';

export const RESTRICTED_URL_PREFIXES = [
  'edge://',
  'chrome://',
  'chrome-extension://',
  'extension://',
  'about:',
] as const;

export function isRestrictedUrl(url: string): boolean {
  const normalized = url.trim().toLowerCase();
  return RESTRICTED_URL_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}
