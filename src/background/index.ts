import type { BackgroundRequest } from '../shared/types';
import { createMessageHandler } from './handler';
import { createSessionService } from './sessionService';
import { createVaultStore } from './vaultStore';

async function configureSessionAccessLevel(): Promise<void> {
  try {
    if (typeof chrome.storage.session.setAccessLevel === 'function') {
      await chrome.storage.session.setAccessLevel({
        accessLevel: 'TRUSTED_CONTEXTS',
      });
    }
  } catch {
    // Ignore on browsers that do not support setAccessLevel.
  }
}

void configureSessionAccessLevel();
chrome.runtime.onInstalled.addListener(() => {
  void configureSessionAccessLevel();
});

const vaultStore = createVaultStore();
const sessionService = createSessionService();

const handler = createMessageHandler({
  vaultStore,
  sessionService,
  getActiveTab: async () => {
    const tabs = await chrome.tabs.query({
      active: true,
      currentWindow: true,
    });
    return tabs[0];
  },
});

chrome.runtime.onMessage.addListener(
  (message: unknown, _sender, sendResponse) => {
    if (!message || typeof message !== 'object' || !('type' in message)) {
      return false;
    }
    void handler
      .handle(message as BackgroundRequest)
      .then((response) => sendResponse(response))
      .catch(() =>
        sendResponse({ ok: false, error: '后台服务处理异常，请重试。' }),
      );
    return true;
  },
);
