import { APP_NAME } from '../shared/constants';

chrome.runtime.onInstalled.addListener(() => {
  // Minimal MV3 service worker entry; business logic will be added after Plan approval.
  void APP_NAME;
});
