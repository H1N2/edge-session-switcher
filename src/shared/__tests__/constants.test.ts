import { describe, expect, it } from 'vitest';
import { APP_NAME, isRestrictedUrl } from '../constants';

describe('scaffold smoke test', () => {
  it('exposes application name', () => {
    expect(APP_NAME).toBe('Session Switcher');
  });

  it('identifies browser internal URLs as restricted', () => {
    expect(isRestrictedUrl('edge://extensions')).toBe(true);
    expect(isRestrictedUrl('chrome://settings')).toBe(true);
    expect(isRestrictedUrl('about:blank')).toBe(true);
    expect(isRestrictedUrl('https://mail.google.com/')).toBe(false);
  });
});
