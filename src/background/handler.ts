import { evaluateTabAccess, type TabLike } from '../shared/domain';
import {
  DEFAULT_GROUP_TAGS,
  type BackgroundRequest,
  type BackgroundResponse,
  type PopupInitState,
  type SwitchResult,
} from '../shared/types';
import type { SessionService } from './sessionService';
import type { VaultStore } from './vaultStore';

export interface MessageHandlerDeps {
  vaultStore: VaultStore;
  sessionService: SessionService;
  getActiveTab: () => Promise<TabLike | undefined>;
}

export interface SwitchResponseData {
  state: PopupInitState;
  switchResult: SwitchResult;
}

export function createMessageHandler(deps: MessageHandlerDeps) {
  const { vaultStore, sessionService, getActiveTab } = deps;

  async function buildState(): Promise<PopupInitState> {
    const [tab, vaultStatus] = await Promise.all([
      getActiveTab(),
      vaultStore.getVaultStatus(),
    ]);
    const tabState = evaluateTabAccess(tab);

    if (vaultStatus === 'unlocked' && tabState.allowed) {
      const { accounts, groups, activeAccountId } = await vaultStore.listAccounts(
        tabState.scope.rootDomain,
      );
      return {
        vaultStatus,
        tabState,
        accounts,
        groups,
        activeAccountId,
      };
    }

    return {
      vaultStatus,
      tabState,
      accounts: [],
      groups: [...DEFAULT_GROUP_TAGS],
      activeAccountId: null,
    };
  }

  async function requireAllowedTab() {
    const tab = await getActiveTab();
    const tabState = evaluateTabAccess(tab);
    if (!tabState.allowed) {
      throw new Error(tabState.message);
    }
    return tabState;
  }

  async function handle(
    request: BackgroundRequest,
  ): Promise<BackgroundResponse<PopupInitState | SwitchResponseData>> {
    try {
      switch (request.type) {
        case 'GET_STATE': {
          return { ok: true, data: await buildState() };
        }

        case 'SETUP_MASTER_PASSWORD': {
          await vaultStore.setupMasterPassword(request.password);
          return { ok: true, data: await buildState() };
        }

        case 'UNLOCK_VAULT': {
          await vaultStore.unlock(request.password);
          return { ok: true, data: await buildState() };
        }

        case 'LOCK_VAULT': {
          await vaultStore.lock();
          return { ok: true, data: await buildState() };
        }

        case 'RESET_VAULT': {
          await vaultStore.resetVault();
          return { ok: true, data: await buildState() };
        }

        case 'SAVE_CURRENT_SESSION': {
          const tabState = await requireAllowedTab();
          const snapshot = await sessionService.captureSession(
            tabState.tabId,
            tabState.scope,
            tabState.url,
          );
          await vaultStore.saveAccount({
            rootDomain: tabState.scope.rootDomain,
            origin: tabState.scope.origin,
            capturedUrl: tabState.url,
            label: request.label,
            group: request.group,
            session: snapshot,
          });
          return { ok: true, data: await buildState() };
        }

        case 'CLEAR_CURRENT_SESSION': {
          const tabState = await requireAllowedTab();
          await sessionService.clearCurrentSession(
            tabState.tabId,
            tabState.scope,
          );
          await vaultStore.clearActiveAccount(tabState.scope.rootDomain);
          return { ok: true, data: await buildState() };
        }

        case 'UPDATE_ACCOUNT_SNAPSHOT': {
          const tabState = await requireAllowedTab();
          const existing = await vaultStore.getDecryptedSession(request.accountId);
          if (existing.account.rootDomain !== tabState.scope.rootDomain) {
            throw new Error('当前站点域名与目标账号不匹配，无法更新快照。');
          }
          const snapshot = await sessionService.captureSession(
            tabState.tabId,
            tabState.scope,
            tabState.url,
          );
          await vaultStore.updateAccountSnapshot(
            request.accountId,
            tabState.scope.origin,
            snapshot,
          );
          return { ok: true, data: await buildState() };
        }

        case 'UPDATE_ACCOUNT_META': {
          await vaultStore.updateAccountMeta(
            request.accountId,
            request.label,
            request.group,
          );
          return { ok: true, data: await buildState() };
        }

        case 'DELETE_ACCOUNT': {
          await vaultStore.deleteAccount(request.accountId);
          return { ok: true, data: await buildState() };
        }

        case 'SWITCH_ACCOUNT': {
          const tabState = await requireAllowedTab();
          const { account, session } = await vaultStore.getDecryptedSession(
            request.accountId,
          );
          if (account.rootDomain !== tabState.scope.rootDomain) {
            throw new Error('当前站点域名与目标账号不匹配，已阻止跨站切换。');
          }
          const applied = await sessionService.applySessionAndReload(
            tabState.tabId,
            tabState.scope,
            session,
            tabState.url,
          );
          await vaultStore.setActiveAccount(tabState.scope.rootDomain, account.id);
          const state = await buildState();
          return {
            ok: true,
            data: {
              state,
              switchResult: {
                accountId: account.id,
                ...applied,
              },
            },
          };
        }

        default: {
          const exhaustive: never = request;
          throw new Error(`未知操作类型: ${String(exhaustive)}`);
        }
      }
    } catch (error) {
      const message =
        error instanceof Error && error.message
          ? error.message
          : '操作失败，请稍后重试。';
      return { ok: false, error: message };
    }
  }

  return { handle };
}
