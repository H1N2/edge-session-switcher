import { APP_NAME } from '../shared/constants';
import {
  DEFAULT_GROUP_TAGS,
  type AccountSummary,
  type BackgroundRequest,
  type BackgroundResponse,
  type PopupInitState,
  type SwitchResult,
} from '../shared/types';

interface SwitchResponseData {
  state: PopupInitState;
  switchResult: SwitchResult;
}

interface BannerNotice {
  kind: 'error' | 'success' | 'info';
  text: string;
}

interface UiState {
  data: PopupInitState | null;
  busy: boolean;
  busyLabel: string;
  notice: BannerNotice | null;
  selectedGroup: string;
  showSaveForm: boolean;
  saveLabel: string;
  saveGroup: string;
  editingAccountId: string | null;
  editLabel: string;
  editGroup: string;
  confirmDeleteId: string | null;
  confirmReset: boolean;
  confirmClearSession: boolean;
}

const ui: UiState = {
  data: null,
  busy: false,
  busyLabel: '',
  notice: null,
  selectedGroup: '全部',
  showSaveForm: false,
  saveLabel: '',
  saveGroup: DEFAULT_GROUP_TAGS[0],
  editingAccountId: null,
  editLabel: '',
  editGroup: '',
  confirmDeleteId: null,
  confirmReset: false,
  confirmClearSession: false,
};

const rootEl = document.querySelector<HTMLElement>('#app');

async function sendRequest<T>(
  request: BackgroundRequest,
): Promise<BackgroundResponse<T>> {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(request, (response: unknown) => {
      const runtimeError = chrome.runtime.lastError;
      if (runtimeError) {
        resolve({
          ok: false,
          error: runtimeError.message || '与后台服务通信失败，请重试。',
        });
        return;
      }
      if (!response || typeof response !== 'object' || !('ok' in response)) {
        resolve({ ok: false, error: '后台返回格式异常。' });
        return;
      }
      resolve(response as BackgroundResponse<T>);
    });
  });
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function formatTime(timestamp: number): string {
  const date = new Date(timestamp);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getMonth() + 1}/${date.getDate()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatCapturedPath(capturedUrl: string | undefined): string {
  if (!capturedUrl) {
    return '未记录路径（建议点“更新快照”）';
  }
  try {
    const parsed = new URL(capturedUrl);
    const path = `${parsed.pathname}${parsed.search}`;
    return path.length > 42 ? `${path.slice(0, 42)}…` : path;
  } catch {
    return capturedUrl;
  }
}

function setNotice(kind: BannerNotice['kind'], text: string): void {
  ui.notice = { kind, text };
}

async function runAction(
  busyLabel: string,
  action: () => Promise<void>,
): Promise<void> {
  if (ui.busy) {
    return;
  }
  ui.busy = true;
  ui.busyLabel = busyLabel;
  render();
  try {
    await action();
  } finally {
    ui.busy = false;
    ui.busyLabel = '';
    render();
  }
}

async function loadState(): Promise<void> {
  const res = await sendRequest<PopupInitState>({ type: 'GET_STATE' });
  if (!res.ok) {
    setNotice('error', res.error);
    return;
  }
  ui.data = res.data;
  if (
    res.data.vaultStatus === 'unlocked' &&
    res.data.tabState.allowed &&
    res.data.accounts.length === 0
  ) {
    ui.showSaveForm = true;
  }
}

function renderHeader(state: PopupInitState | null): HTMLElement {
  const header = el('header', 'header');
  const brand = el('div', 'brand');
  brand.appendChild(el('h1', 'brand-title', APP_NAME));

  let badgeText = '正在读取当前标签页...';
  if (state) {
    if (state.tabState.allowed) {
      badgeText = `${state.tabState.scope.rootDomain} (${state.tabState.scope.origin})`;
    } else if (state.tabState.reason === 'incognito') {
      badgeText = '无痕窗口（不接管）';
    } else {
      badgeText = '受限页面（不接管）';
    }
  }
  const badge = el('span', 'domain-badge', badgeText);
  badge.title = badgeText;
  brand.appendChild(badge);
  header.appendChild(brand);

  if (state?.vaultStatus === 'unlocked') {
    const actions = el('div', 'header-actions');
    const lockBtn = el('button', 'btn btn-sm', '锁定');
    lockBtn.type = 'button';
    lockBtn.disabled = ui.busy;
    lockBtn.addEventListener('click', () => {
      void runAction('正在锁定...', async () => {
        const res = await sendRequest<PopupInitState>({ type: 'LOCK_VAULT' });
        if (!res.ok) {
          setNotice('error', res.error);
          return;
        }
        ui.data = res.data;
        ui.showSaveForm = false;
        ui.editingAccountId = null;
        ui.confirmDeleteId = null;
        setNotice('info', '保险库已锁定。');
      });
    });
    actions.appendChild(lockBtn);
    header.appendChild(actions);
  }

  return header;
}

function renderSetupView(): HTMLElement {
  const card = el('section', 'card');
  card.appendChild(el('h2', 'card-title', '设置本地主密码'));
  card.appendChild(
    el(
      'p',
      'muted',
      '会话凭证仅加密存放在本机浏览器中。主密码在浏览器本次会话期间保持解锁，关闭浏览器后自动锁定；遗忘无法找回。',
    ),
  );

  const form = el('form', 'field');
  form.style.gap = '10px';

  const passField = el('div', 'field');
  const passLabel = el('label', undefined, '主密码（至少 4 位）');
  const passInput = el('input', 'input');
  passInput.type = 'password';
  passInput.autocomplete = 'new-password';
  passInput.placeholder = '请输入主密码';
  passInput.disabled = ui.busy;
  passField.append(passLabel, passInput);

  const confirmField = el('div', 'field');
  const confirmLabel = el('label', undefined, '确认主密码');
  const confirmInput = el('input', 'input');
  confirmInput.type = 'password';
  confirmInput.autocomplete = 'new-password';
  confirmInput.placeholder = '请再次输入主密码';
  confirmInput.disabled = ui.busy;
  confirmField.append(confirmLabel, confirmInput);

  const submitBtn = el(
    'button',
    'btn btn-primary',
    ui.busy ? ui.busyLabel : '创建保险库并解锁',
  );
  submitBtn.type = 'submit';
  submitBtn.disabled = ui.busy;

  form.append(passField, confirmField, submitBtn);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const password = passInput.value;
    const confirm = confirmInput.value;
    if (password.length < 4) {
      setNotice('error', '主密码至少需要 4 位字符。');
      render();
      return;
    }
    if (password !== confirm) {
      setNotice('error', '两次输入的主密码不一致。');
      render();
      return;
    }
    void runAction('正在初始化保险库...', async () => {
      const res = await sendRequest<PopupInitState>({
        type: 'SETUP_MASTER_PASSWORD',
        password,
      });
      if (!res.ok) {
        setNotice('error', res.error);
        return;
      }
      ui.data = res.data;
      ui.showSaveForm =
        res.data.tabState.allowed && res.data.accounts.length === 0;
      setNotice('success', '主密码已设置并解锁。');
    });
  });

  card.appendChild(form);
  return card;
}

function renderLockedView(): HTMLElement {
  const card = el('section', 'card');
  card.appendChild(el('h2', 'card-title', '保险库已锁定'));
  card.appendChild(
    el('p', 'muted', '输入主密码解锁后即可查看并一键切换已保存的账号会话。'),
  );

  const form = el('form', 'field');
  form.style.gap = '10px';

  const passField = el('div', 'field');
  const passLabel = el('label', undefined, '主密码');
  const passInput = el('input', 'input');
  passInput.type = 'password';
  passInput.autocomplete = 'current-password';
  passInput.placeholder = '请输入主密码';
  passInput.disabled = ui.busy;
  passField.append(passLabel, passInput);

  const unlockBtn = el(
    'button',
    'btn btn-primary',
    ui.busy ? ui.busyLabel : '解锁',
  );
  unlockBtn.type = 'submit';
  unlockBtn.disabled = ui.busy;

  form.append(passField, unlockBtn);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const password = passInput.value;
    if (!password) {
      setNotice('error', '请输入主密码。');
      render();
      return;
    }
    void runAction('正在验证主密码...', async () => {
      const res = await sendRequest<PopupInitState>({
        type: 'UNLOCK_VAULT',
        password,
      });
      if (!res.ok) {
        setNotice('error', res.error);
        return;
      }
      ui.data = res.data;
      ui.confirmReset = false;
      ui.showSaveForm =
        res.data.tabState.allowed && res.data.accounts.length === 0;
      ui.notice = null;
    });
  });

  card.appendChild(form);

  if (!ui.confirmReset) {
    const forgotBtn = el('button', 'btn-link', '忘记主密码？重置并清空全部会话');
    forgotBtn.type = 'button';
    forgotBtn.disabled = ui.busy;
    forgotBtn.addEventListener('click', () => {
      ui.confirmReset = true;
      render();
    });
    card.appendChild(forgotBtn);
  } else {
    const confirmBox = el('div', 'confirm-box');
    confirmBox.appendChild(
      el(
        'p',
        undefined,
        '警告：重置将永久清空本地所有已保存的账号会话且不可恢复，是否确认？',
      ),
    );
    const btnRow = el('div', 'btn-row');
    const confirmBtn = el('button', 'btn btn-danger btn-sm', '确认清空并重置');
    confirmBtn.type = 'button';
    confirmBtn.disabled = ui.busy;
    confirmBtn.addEventListener('click', () => {
      void runAction('正在重置保险库...', async () => {
        const res = await sendRequest<PopupInitState>({ type: 'RESET_VAULT' });
        if (!res.ok) {
          setNotice('error', res.error);
          return;
        }
        ui.data = res.data;
        ui.confirmReset = false;
        setNotice('info', '已清空全部会话，请重新设置主密码。');
      });
    });

    const cancelBtn = el('button', 'btn btn-sm', '取消');
    cancelBtn.type = 'button';
    cancelBtn.disabled = ui.busy;
    cancelBtn.addEventListener('click', () => {
      ui.confirmReset = false;
      render();
    });

    btnRow.append(confirmBtn, cancelBtn);
    confirmBox.appendChild(btnRow);
    card.appendChild(confirmBox);
  }

  return card;
}

function renderRestrictedView(message: string): HTMLElement {
  const card = el('section', 'card');
  card.appendChild(el('h2', 'card-title', '当前页面不支持接管'));
  card.appendChild(el('p', 'muted', message));
  card.appendChild(
    el(
      'p',
      'muted',
      '请切换到普通窗口下的常规网页（如邮箱、ChatGPT 等 HTTP/HTTPS 站点）后再使用。',
    ),
  );
  return card;
}

function renderGroupInputRow(
  groups: string[],
  currentGroup: string,
  onChange: (nextGroup: string) => void,
): HTMLElement {
  const wrapper = el('div', 'field');
  wrapper.appendChild(el('label', undefined, '分组标签'));

  const chips = el('div', 'chips');
  const uniqueGroups = Array.from(new Set([...DEFAULT_GROUP_TAGS, ...groups]));
  for (const tag of uniqueGroups) {
    const chip = el(
      'button',
      `chip ${currentGroup === tag ? 'chip-active' : ''}`,
      tag,
    );
    chip.type = 'button';
    chip.disabled = ui.busy;
    chip.addEventListener('click', () => {
      onChange(tag);
      render();
    });
    chips.appendChild(chip);
  }

  const customInput = el('input', 'input');
  customInput.type = 'text';
  customInput.placeholder = '或输入自定义分组名（如 团队、测试）';
  customInput.value = currentGroup;
  customInput.maxLength = 24;
  customInput.disabled = ui.busy;
  customInput.addEventListener('input', () => {
    onChange(customInput.value);
  });

  wrapper.append(chips, customInput);
  return wrapper;
}

function renderSaveForm(state: PopupInitState): HTMLElement {
  const card = el('section', 'card');
  card.appendChild(el('h2', 'card-title', '保存当前登录态快照'));

  const form = el('form', 'field');
  form.style.gap = '10px';

  const labelField = el('div', 'field');
  labelField.appendChild(el('label', undefined, '账号备注名'));
  const labelInput = el('input', 'input');
  labelInput.type = 'text';
  labelInput.placeholder = '例如：工作邮箱 / 个人 ChatGPT';
  labelInput.value = ui.saveLabel;
  labelInput.maxLength = 60;
  labelInput.disabled = ui.busy;
  labelInput.addEventListener('input', () => {
    ui.saveLabel = labelInput.value;
  });
  labelField.appendChild(labelInput);

  const groupField = renderGroupInputRow(
    state.groups,
    ui.saveGroup,
    (nextGroup) => {
      ui.saveGroup = nextGroup;
    },
  );

  const btnRow = el('div', 'btn-row');
  const submitBtn = el(
    'button',
    'btn btn-primary',
    ui.busy ? ui.busyLabel : '保存当前会话',
  );
  submitBtn.type = 'submit';
  submitBtn.disabled = ui.busy;

  const cancelBtn = el('button', 'btn', '收起');
  cancelBtn.type = 'button';
  cancelBtn.disabled = ui.busy;
  cancelBtn.addEventListener('click', () => {
    ui.showSaveForm = false;
    render();
  });

  btnRow.append(submitBtn, cancelBtn);
  form.append(labelField, groupField, btnRow);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const trimmedLabel = ui.saveLabel.trim();
    if (!trimmedLabel) {
      setNotice('error', '请填写账号备注名。');
      render();
      return;
    }
    void runAction('正在保存会话快照...', async () => {
      const res = await sendRequest<PopupInitState>({
        type: 'SAVE_CURRENT_SESSION',
        label: trimmedLabel,
        group: ui.saveGroup.trim() || DEFAULT_GROUP_TAGS[0],
      });
      if (!res.ok) {
        setNotice('error', res.error);
        return;
      }
      ui.data = res.data;
      ui.saveLabel = '';
      ui.showSaveForm = false;
      setNotice('success', `已加密保存「${trimmedLabel}」会话快照。`);
    });
  });

  card.appendChild(form);
  return card;
}

function renderAccountCard(
  account: AccountSummary,
  state: PopupInitState,
): HTMLElement {
  const isActive = state.activeAccountId === account.id;
  const card = el(
    'article',
    `account-card ${isActive ? 'account-card-active' : ''}`,
  );

  if (ui.editingAccountId === account.id) {
    const form = el('form', 'field');
    form.style.gap = '8px';

    const labelInput = el('input', 'input');
    labelInput.type = 'text';
    labelInput.value = ui.editLabel;
    labelInput.maxLength = 60;
    labelInput.disabled = ui.busy;
    labelInput.addEventListener('input', () => {
      ui.editLabel = labelInput.value;
    });

    const groupField = renderGroupInputRow(
      state.groups,
      ui.editGroup,
      (nextGroup) => {
        ui.editGroup = nextGroup;
      },
    );

    const row = el('div', 'btn-row');
    const saveBtn = el('button', 'btn btn-primary btn-sm', '保存修改');
    saveBtn.type = 'submit';
    saveBtn.disabled = ui.busy;

    const cancelBtn = el('button', 'btn btn-sm', '取消');
    cancelBtn.type = 'button';
    cancelBtn.disabled = ui.busy;
    cancelBtn.addEventListener('click', () => {
      ui.editingAccountId = null;
      render();
    });

    row.append(saveBtn, cancelBtn);
    form.append(labelInput, groupField, row);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const trimmed = ui.editLabel.trim();
      if (!trimmed) {
        setNotice('error', '账号备注名不能为空。');
        render();
        return;
      }
      void runAction('正在保存修改...', async () => {
        const res = await sendRequest<PopupInitState>({
          type: 'UPDATE_ACCOUNT_META',
          accountId: account.id,
          label: trimmed,
          group: ui.editGroup.trim() || DEFAULT_GROUP_TAGS[0],
        });
        if (!res.ok) {
          setNotice('error', res.error);
          return;
        }
        ui.data = res.data;
        ui.editingAccountId = null;
        setNotice('success', '账号信息已更新。');
      });
    });

    card.appendChild(form);
    return card;
  }

  const top = el('div', 'account-top');
  const info = el('div', 'account-info');
  const titleRow = el('div', 'account-title-row');
  titleRow.appendChild(el('span', 'account-label', account.label));
  titleRow.appendChild(el('span', 'tag', account.group));
  if (isActive) {
    titleRow.appendChild(el('span', 'tag tag-active', '当前'));
  }

  info.appendChild(titleRow);
  info.appendChild(
    el(
      'span',
      'account-meta',
      `快照更新：${formatTime(account.updatedAt)} · ${formatCapturedPath(account.capturedUrl)}`,
    ),
  );

  const switchBtn = el(
    'button',
    'btn btn-primary btn-sm',
    ui.busy ? '处理中...' : '一键切换',
  );
  switchBtn.type = 'button';
  switchBtn.disabled = ui.busy;
  switchBtn.addEventListener('click', () => {
    void runAction(`正在切换至「${account.label}」...`, async () => {
      const res = await sendRequest<SwitchResponseData>({
        type: 'SWITCH_ACCOUNT',
        accountId: account.id,
      });
      if (!res.ok) {
        setNotice('error', res.error);
        return;
      }
      ui.data = res.data.state;
      const r = res.data.switchResult;
      const suffix =
        r.failedCookies > 0 ? `（另有 ${r.failedCookies} 项受限 Cookie 跳过）` : '';
      const navHint = r.navigatedUrl
        ? `并跳转至 ${formatCapturedPath(r.navigatedUrl)}`
        : '并刷新页面';
      setNotice(
        'success',
        `已切换至「${account.label}」${navHint}：Cookie ${r.restoredCookies} / LS ${r.restoredLocalStorage} / SS ${r.restoredSessionStorage}${suffix}`,
      );
    });
  });

  top.append(info, switchBtn);
  card.appendChild(top);

  const actionRow = el('div', 'btn-row');
  const updateBtn = el('button', 'btn btn-sm', '更新快照');
  updateBtn.type = 'button';
  updateBtn.title = '用当前页面登录态覆盖此账号快照';
  updateBtn.disabled = ui.busy;
  updateBtn.addEventListener('click', () => {
    void runAction('正在更新快照...', async () => {
      const res = await sendRequest<PopupInitState>({
        type: 'UPDATE_ACCOUNT_SNAPSHOT',
        accountId: account.id,
      });
      if (!res.ok) {
        setNotice('error', res.error);
        return;
      }
      ui.data = res.data;
      setNotice('success', `已更新「${account.label}」的登录快照。`);
    });
  });

  const editBtn = el('button', 'btn btn-sm', '编辑');
  editBtn.type = 'button';
  editBtn.disabled = ui.busy;
  editBtn.addEventListener('click', () => {
    ui.editingAccountId = account.id;
    ui.editLabel = account.label;
    ui.editGroup = account.group;
    ui.confirmDeleteId = null;
    render();
  });

  const delBtn = el('button', 'btn btn-danger btn-sm', '删除');
  delBtn.type = 'button';
  delBtn.disabled = ui.busy;
  delBtn.addEventListener('click', () => {
    ui.confirmDeleteId = account.id;
    render();
  });

  actionRow.append(updateBtn, editBtn, delBtn);
  card.appendChild(actionRow);

  if (ui.confirmDeleteId === account.id) {
    const confirmBox = el('div', 'confirm-box');
    confirmBox.appendChild(
      el('p', undefined, `确认删除「${account.label}」的本地快照？`),
    );
    const confirmRow = el('div', 'btn-row');
    const yesBtn = el('button', 'btn btn-danger btn-sm', '确认删除');
    yesBtn.type = 'button';
    yesBtn.disabled = ui.busy;
    yesBtn.addEventListener('click', () => {
      void runAction('正在删除...', async () => {
        const res = await sendRequest<PopupInitState>({
          type: 'DELETE_ACCOUNT',
          accountId: account.id,
        });
        if (!res.ok) {
          setNotice('error', res.error);
          return;
        }
        ui.data = res.data;
        ui.confirmDeleteId = null;
        setNotice('info', `已删除「${account.label}」。`);
      });
    });

    const noBtn = el('button', 'btn btn-sm', '取消');
    noBtn.type = 'button';
    noBtn.disabled = ui.busy;
    noBtn.addEventListener('click', () => {
      ui.confirmDeleteId = null;
      render();
    });

    confirmRow.append(yesBtn, noBtn);
    confirmBox.appendChild(confirmRow);
    card.appendChild(confirmBox);
  }

  return card;
}

function renderUnlockedSiteView(state: PopupInitState): HTMLElement {
  const container = el('div', 'field');
  container.style.gap = '10px';

  // Toolbar: save button + clear local session button
  const toolbar = el('div', 'toolbar');
  toolbar.appendChild(
    el(
      'span',
      'muted',
      `当前域名共 ${state.accounts.length} 个已保存账号`,
    ),
  );
  const toolbarActions = el('div', 'btn-row');
  const clearBtn = el('button', 'btn btn-sm', '清空本地会话');
  clearBtn.type = 'button';
  clearBtn.title = '不触发网站退出登录，仅清空本地登录态以便登录新账号';
  clearBtn.disabled = ui.busy;
  clearBtn.addEventListener('click', () => {
    ui.confirmClearSession = !ui.confirmClearSession;
    render();
  });

  const toggleSaveBtn = el(
    'button',
    'btn btn-primary btn-sm',
    ui.showSaveForm ? '收起表单' : '+ 保存当前会话',
  );
  toggleSaveBtn.type = 'button';
  toggleSaveBtn.disabled = ui.busy;
  toggleSaveBtn.addEventListener('click', () => {
    ui.showSaveForm = !ui.showSaveForm;
    render();
  });
  toolbarActions.append(clearBtn, toggleSaveBtn);
  toolbar.appendChild(toolbarActions);
  container.appendChild(toolbar);

  if (ui.confirmClearSession) {
    const confirmBox = el('div', 'confirm-box');
    confirmBox.appendChild(
      el(
        'p',
        undefined,
        '仅清空本机浏览器当前域名的登录态并刷新，不会触发网站服务端退出（已保存快照保持有效）。清空后可直接登录其他账号并保存。',
      ),
    );
    const confirmRow = el('div', 'btn-row');
    const yesBtn = el('button', 'btn btn-danger btn-sm', '确认清空并刷新');
    yesBtn.type = 'button';
    yesBtn.disabled = ui.busy;
    yesBtn.addEventListener('click', () => {
      void runAction('正在清空当前本地会话...', async () => {
        const res = await sendRequest<PopupInitState>({
          type: 'CLEAR_CURRENT_SESSION',
        });
        if (!res.ok) {
          setNotice('error', res.error);
          return;
        }
        ui.data = res.data;
        ui.confirmClearSession = false;
        setNotice(
          'info',
          '已清空当前域名本地会话并刷新页面，现在可安全登录其他账号再保存快照。',
        );
      });
    });

    const noBtn = el('button', 'btn btn-sm', '取消');
    noBtn.type = 'button';
    noBtn.disabled = ui.busy;
    noBtn.addEventListener('click', () => {
      ui.confirmClearSession = false;
      render();
    });

    confirmRow.append(yesBtn, noBtn);
    confirmBox.appendChild(confirmRow);
    container.appendChild(confirmBox);
  }

  if (ui.showSaveForm) {
    container.appendChild(renderSaveForm(state));
  }

  // Group filter bar
  const filterBar = el('div', 'chips');
  const domainGroups = new Set<string>(DEFAULT_GROUP_TAGS);
  for (const acc of state.accounts) {
    domainGroups.add(acc.group);
  }
  const filters = ['全部', ...Array.from(domainGroups)];
  if (!filters.includes(ui.selectedGroup)) {
    ui.selectedGroup = '全部';
  }

  for (const groupName of filters) {
    const count =
      groupName === '全部'
        ? state.accounts.length
        : state.accounts.filter((a) => a.group === groupName).length;
    const chip = el(
      'button',
      `chip ${ui.selectedGroup === groupName ? 'chip-active' : ''}`,
      `${groupName} (${count})`,
    );
    chip.type = 'button';
    chip.disabled = ui.busy;
    chip.addEventListener('click', () => {
      ui.selectedGroup = groupName;
      render();
    });
    filterBar.appendChild(chip);
  }
  container.appendChild(filterBar);

  // Filtered accounts list
  const visibleAccounts =
    ui.selectedGroup === '全部'
      ? state.accounts
      : state.accounts.filter((a) => a.group === ui.selectedGroup);

  if (visibleAccounts.length === 0) {
    const empty = el('div', 'empty-state');
    empty.appendChild(
      el(
        'strong',
        undefined,
        state.accounts.length === 0
          ? '该站点暂无保存的账号'
          : `「${ui.selectedGroup}」分组下暂无账号`,
      ),
    );
    empty.appendChild(
      el(
        'span',
        undefined,
        '在网页中完成登录后，点击“+ 保存当前会话”即可保存快照；切换时不会静默覆盖原快照。',
      ),
    );
    container.appendChild(empty);
  } else {
    const list = el('div', 'account-list');
    for (const account of visibleAccounts) {
      list.appendChild(renderAccountCard(account, state));
    }
    container.appendChild(list);
  }

  return container;
}

function render(): void {
  if (!rootEl) {
    return;
  }
  rootEl.replaceChildren();

  rootEl.appendChild(renderHeader(ui.data));

  if (ui.notice) {
    const banner = el('div', `banner banner-${ui.notice.kind}`, ui.notice.text);
    rootEl.appendChild(banner);
  }

  if (!ui.data) {
    rootEl.appendChild(el('div', 'card', '正在加载...'));
    return;
  }

  if (ui.data.vaultStatus === 'uninitialized') {
    rootEl.appendChild(renderSetupView());
    return;
  }

  if (ui.data.vaultStatus === 'locked') {
    rootEl.appendChild(renderLockedView());
    return;
  }

  if (!ui.data.tabState.allowed) {
    rootEl.appendChild(renderRestrictedView(ui.data.tabState.message));
    return;
  }

  rootEl.appendChild(renderUnlockedSiteView(ui.data));
}

void runAction('正在加载...', loadState);
