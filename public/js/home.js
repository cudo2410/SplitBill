import { apiGet, apiPost, apiPut, apiPatch, apiDelete } from './api.js';
import { VIETNAM_BANKS, buildVietQrUrl } from './banks.js';
import { initThemeToggle, transitionTheme, getPreferredTheme } from './theme.js';
import { enhanceDialog, openModal, closeModal } from './dialog.js';
import { renderUserMenu } from './user-menu.js';

const AUTH_ERROR_MESSAGES = {
  oauth_denied: 'Bạn đã hủy đăng nhập Google.',
  invalid_state: 'Phiên xác thực OAuth không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.',
  missing_email: 'Không lấy được địa chỉ email từ tài khoản Google.',
  callback_failed:
    'Đăng nhập Google thất bại. Vui lòng kiểm tra Authorized redirect URIs trên Google Cloud Console và thử lại.',
};

const CONFIG_LABELS = {
  hasServiceAccountFile: 'File Service Account JSON',
  hasOAuthClientFile: 'File Google OAuth Client JSON',
  hasSpreadsheetId: 'Biến SPREADSHEET_ID',
  hasDriveRootFolderId: 'Biến DRIVE_ROOT_FOLDER_ID',
  hasGeminiApiKey: 'Biến GEMINI_API_KEY',
};

const themeToggleBtn = document.getElementById('theme-toggle');
const headerAuth = document.getElementById('header-auth');
const authErrorBanner = document.getElementById('auth-error-banner');
const guestJoinHint = document.getElementById('guest-join-hint');
const workspaceSection = document.getElementById('workspace-section');
const workspaceGreeting = document.getElementById('workspace-greeting');

const joinForm = document.getElementById('join-form');
const joinCodeInput = document.getElementById('join-code-input');
const joinSubmitBtn = document.getElementById('join-submit-btn');
const joinError = document.getElementById('join-error');

const openCreateBtn = document.getElementById('open-create-btn');

const tabOwned = document.getElementById('tab-owned');
const tabRecent = document.getElementById('tab-recent');
const panelOwned = document.getElementById('panel-owned');
const panelRecent = document.getElementById('panel-recent');
const countOwned = document.getElementById('count-owned');
const countRecent = document.getElementById('count-recent');
const ownedList = document.getElementById('owned-list');
const recentList = document.getElementById('recent-list');

const createDialog = enhanceDialog(document.getElementById('create-trip-dialog'));
const createForm = document.getElementById('create-trip-form');
const tripTitleInput = document.getElementById('trip-title-input');
const tripMembersInput = document.getElementById('trip-members-input');
const createSubmitBtn = document.getElementById('create-submit-btn');
const createPermButtons = Array.from(document.querySelectorAll('[data-create-perm]'));

const shareDialog = enhanceDialog(document.getElementById('share-dialog'));
const shareTripName = document.getElementById('share-trip-name');
const sharePermViewBtn = document.getElementById('share-perm-view');
const sharePermEditBtn = document.getElementById('share-perm-edit');
const shareCodeValue = document.getElementById('share-code-value');
const shareLinkValue = document.getElementById('share-link-value');
const copyShareCodeBtn = document.getElementById('copy-share-code-btn');
const copyShareLinkBtn = document.getElementById('copy-share-link-btn');
const regenCodeBtn = document.getElementById('regen-code-btn');

const deleteDialog = enhanceDialog(document.getElementById('delete-trip-dialog'));
const deleteTripName = document.getElementById('delete-trip-name');
const confirmDeleteBtn = document.getElementById('confirm-delete-btn');

const profileDialog = enhanceDialog(document.getElementById('profile-dialog'));
const settingsDialog = enhanceDialog(document.getElementById('settings-dialog'));
const settingsEmailValue = document.getElementById('settings-email-value');
const settingsAccountId = document.getElementById('settings-account-id');
const settingsOpenProfileBtn = document.getElementById('settings-open-profile-btn');
const themeChoiceButtons = Array.from(document.querySelectorAll('[data-theme-choice]'));
const profileForm = document.getElementById('profile-form');
const displayNameInput = document.getElementById('display_name');
const bankBinSelect = document.getElementById('bank_bin');
const bankAccountInput = document.getElementById('bank_account');
const bankOwnerInput = document.getElementById('bank_owner');
const saveProfileBtn = document.getElementById('save-profile-btn');
const accountEmailHint = document.getElementById('account-email-hint');
const qrEmpty = document.getElementById('qr-empty');
const qrPlate = document.getElementById('qr-plate');
const qrPreview = document.getElementById('qr-preview');
const qrCaption = document.getElementById('qr-caption');

const overallBadge = document.getElementById('overall-badge');
const checkedAt = document.getElementById('checked-at');
const oauthRedirectUriEl = document.getElementById('oauth-redirect-uri');
const copyUriBtn = document.getElementById('copy-uri-btn');
const saEmailEl = document.getElementById('sa-email');
const copyBtn = document.getElementById('copy-btn');
const configList = document.getElementById('config-list');
const checksList = document.getElementById('checks-list');
const refreshBtn = document.getElementById('refresh-btn');
const toastEl = document.getElementById('toast');

let currentAccount = null;
let currentSaEmail = '';
let toastTimer = null;
let createPermission = 'view';
let activeShareTrip = null;
let pendingDeleteTrip = null;

initThemeToggle(themeToggleBtn);

function showToast(message, type = 'ok') {
  toastEl.textContent = message;
  toastEl.className = `toast show ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.className = 'toast';
  }, 2800);
}

function formatDateTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function buildShareLink(code) {
  return `${window.location.origin}/trip.html?code=${encodeURIComponent(code)}`;
}

// Wire close buttons inside all dialogs
document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const dlg = btn.closest('dialog');
    closeModal(dlg);
  });
});

// Accessible Tabs (supports focusgroup + fallback keyboard arrow navigation + hidden="until-found")
const tabPairs = [
  { tab: tabOwned, panel: panelOwned },
  { tab: tabRecent, panel: panelRecent },
];

function selectTab(targetTab, { focus = false } = {}) {
  for (const { tab, panel } of tabPairs) {
    const isSelected = tab === targetTab;
    tab.setAttribute('aria-selected', String(isSelected));
    tab.toggleAttribute('focusgroupstart', isSelected);
    tab.tabIndex = isSelected ? 0 : -1;
    if (isSelected) {
      panel.removeAttribute('hidden');
      panel.setAttribute('tabindex', '0');
    } else {
      panel.setAttribute('hidden', 'until-found');
      panel.removeAttribute('tabindex');
    }
  }
  targetTab.scrollIntoView({ block: 'nearest', inline: 'nearest', container: 'nearest' });
  if (focus) targetTab.focus();
}

tabPairs.forEach(({ tab, panel }, index) => {
  tab.addEventListener('click', () => selectTab(tab));
  panel.addEventListener('beforematch', () => selectTab(tab));

  if (!Object.hasOwn(HTMLElement.prototype, 'focusGroup')) {
    tab.addEventListener('keydown', (event) => {
      let nextIdx = null;
      if (event.key === 'ArrowRight') nextIdx = (index + 1) % tabPairs.length;
      else if (event.key === 'ArrowLeft') nextIdx = (index - 1 + tabPairs.length) % tabPairs.length;
      else if (event.key === 'Home') nextIdx = 0;
      else if (event.key === 'End') nextIdx = tabPairs.length - 1;
      if (nextIdx !== null) {
        event.preventDefault();
        selectTab(tabPairs[nextIdx].tab, { focus: true });
      }
    });
  }
});

// Banks & VietQR preview
function populateBanks() {
  VIETNAM_BANKS.forEach((bank) => {
    const option = document.createElement('option');
    option.value = bank.bin;
    option.textContent = `${bank.name} (${bank.code})`;
    bankBinSelect.appendChild(option);
  });
}

function updateQrPreview() {
  const url = buildVietQrUrl({
    bankBin: bankBinSelect.value,
    bankAccount: bankAccountInput.value,
    bankOwner: bankOwnerInput.value,
    amount: 50000,
    addInfo: 'SplitBill test QR',
  });

  if (!url) {
    qrPreview.removeAttribute('src');
    qrPlate.classList.add('hidden');
    qrCaption.classList.add('hidden');
    qrEmpty.classList.remove('hidden');
    return;
  }

  qrPreview.src = url;
  qrEmpty.classList.add('hidden');
  qrPlate.classList.remove('hidden');
  qrCaption.classList.remove('hidden');
}

function fillProfileForm(account) {
  displayNameInput.value = account.display_name || '';
  bankBinSelect.value = account.bank_bin || '';
  bankAccountInput.value = account.bank_account || '';
  bankOwnerInput.value = account.bank_owner || '';
  accountEmailHint.textContent = account.email || '';
  updateQrPreview();
}

// Header rendering (hover/click dropdown with Profile, Settings, red Logout)
function openProfileModal() {
  if (currentAccount) fillProfileForm(currentAccount);
  openModal(profileDialog);
}

function syncSettingsThemeButtons(theme) {
  const current = theme || document.documentElement.getAttribute('data-theme') || getPreferredTheme();
  themeChoiceButtons.forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.themeChoice === current));
  });
}

function openSettingsModal() {
  if (currentAccount) {
    settingsEmailValue.textContent = currentAccount.email || '';
    settingsAccountId.textContent = currentAccount.account_id || '';
  }
  syncSettingsThemeButtons();
  openModal(settingsDialog);
}

themeChoiceButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    transitionTheme(btn.dataset.themeChoice, btn);
    syncSettingsThemeButtons(btn.dataset.themeChoice);
  });
});

window.addEventListener('splitbill:themechange', (event) => {
  syncSettingsThemeButtons(event.detail?.theme);
});

settingsOpenProfileBtn.addEventListener('click', () => {
  closeModal(settingsDialog);
  openProfileModal();
});

function renderHeader(account) {
  renderUserMenu(headerAuth, account, {
    onProfile: openProfileModal,
    onSettings: openSettingsModal,
    onLogout: async () => {
      try {
        await apiPost('/api/auth/logout');
        showToast('Đã đăng xuất.');
        await loadAuthState();
      } catch (err) {
        showToast(err.message, 'error');
      }
    },
    loginHref: '/login.html',
    registerHref: '/register.html',
  });
}

// Trip cards rendering
function createTripCard(trip, isOwner) {
  const card = document.createElement('article');
  card.className = 'trip-card';

  const main = document.createElement('div');
  main.className = 'trip-card-main';

  const title = document.createElement('h3');
  title.className = 'trip-card-title';
  title.textContent = trip.title || 'Cuộc vui chưa đặt tên';
  main.appendChild(title);

  const meta = document.createElement('div');
  meta.className = 'trip-meta';

  const codePill = document.createElement('span');
  codePill.className = 'code-pill';
  codePill.textContent = trip.trip_code;
  meta.appendChild(codePill);

  const permBadge = document.createElement('span');
  const isEdit = trip.share_permission === 'edit';
  permBadge.className = `badge ${isEdit ? 'info' : 'neutral'}`;
  permBadge.textContent = isEdit ? 'Chỉnh sửa' : 'Chỉ xem';
  meta.appendChild(permBadge);

  const updatedText = formatDateTime(trip.updated_at);
  if (updatedText) {
    const timeEl = document.createElement('span');
    timeEl.textContent = updatedText;
    meta.appendChild(timeEl);
  }

  main.appendChild(meta);

  const actions = document.createElement('div');
  actions.className = 'trip-card-actions';

  const openLink = document.createElement('a');
  openLink.className = 'btn btn-primary btn-sm';
  openLink.href = `/trip.html?code=${encodeURIComponent(trip.trip_code)}`;
  openLink.textContent = 'Mở';
  actions.appendChild(openLink);

  if (isOwner) {
    const shareBtn = document.createElement('button');
    shareBtn.type = 'button';
    shareBtn.className = 'btn btn-sm';
    shareBtn.textContent = 'Chia sẻ';
    shareBtn.addEventListener('click', () => openShareModal(trip));
    actions.appendChild(shareBtn);

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'btn btn-danger-ghost btn-sm';
    deleteBtn.textContent = 'Xóa';
    deleteBtn.addEventListener('click', () => openDeleteModal(trip));
    actions.appendChild(deleteBtn);
  }

  card.appendChild(main);
  card.appendChild(actions);
  return card;
}

function renderTripList(container, trips, isOwner, emptyMessage) {
  container.replaceChildren();
  if (!trips || trips.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = emptyMessage;
    container.appendChild(empty);
    return;
  }
  trips.forEach((trip) => {
    container.appendChild(createTripCard(trip, isOwner));
  });
}

async function loadTrips() {
  if (!currentAccount) return;
  try {
    const data = await apiGet('/api/trips');
    const owned = Array.isArray(data.owned) ? data.owned : [];
    const recent = Array.isArray(data.recent) ? data.recent : [];
    countOwned.textContent = String(owned.length);
    countRecent.textContent = String(recent.length);
    renderTripList(
      ownedList,
      owned,
      true,
      'Bạn chưa tạo cuộc vui nào. Bấm "+ Tạo cuộc vui" để bắt đầu.'
    );
    renderTripList(
      recentList,
      recent,
      false,
      'Chưa có cuộc vui nào của bạn bè mà bạn tham gia.'
    );
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// Create Trip Modal
function setCreatePermission(perm) {
  createPermission = perm === 'edit' ? 'edit' : 'view';
  createPermButtons.forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.createPerm === createPermission));
  });
}

createPermButtons.forEach((btn) => {
  btn.addEventListener('click', () => setCreatePermission(btn.dataset.createPerm));
});

openCreateBtn.addEventListener('click', () => {
  createForm.reset();
  setCreatePermission('view');
  openModal(createDialog);
  tripTitleInput.focus();
});

createForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const title = tripTitleInput.value.trim();
  if (!title) return;

  const memberNames = tripMembersInput.value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  createSubmitBtn.disabled = true;
  try {
    await apiPost('/api/trips', {
      title,
      share_permission: createPermission,
      member_names: memberNames,
    });
    closeModal(createDialog);
    showToast('Đã tạo cuộc vui mới.');
    await loadTrips();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    createSubmitBtn.disabled = false;
  }
});

// Share Modal
function syncShareModalUI() {
  if (!activeShareTrip) return;
  shareTripName.textContent = activeShareTrip.title || activeShareTrip.trip_code;
  shareCodeValue.value = activeShareTrip.trip_code;
  shareLinkValue.value = buildShareLink(activeShareTrip.trip_code);
  const isEdit = activeShareTrip.share_permission === 'edit';
  sharePermViewBtn.setAttribute('aria-pressed', String(!isEdit));
  sharePermEditBtn.setAttribute('aria-pressed', String(isEdit));
}

function openShareModal(trip) {
  activeShareTrip = { ...trip };
  syncShareModalUI();
  openModal(shareDialog);
}

async function handleSharePermissionChange(nextPerm) {
  if (!activeShareTrip || activeShareTrip.share_permission === nextPerm) return;
  sharePermViewBtn.disabled = true;
  sharePermEditBtn.disabled = true;
  try {
    const res = await apiPatch(`/api/trips/code/${encodeURIComponent(activeShareTrip.trip_code)}/share`, {
      share_permission: nextPerm,
    });
    activeShareTrip.share_permission = res.share_permission;
    syncShareModalUI();
    showToast(
      res.share_permission === 'edit'
        ? 'Đã chuyển mã/link sang chế độ Chỉnh sửa.'
        : 'Đã chuyển mã/link sang chế độ Chỉ xem.'
    );
    await loadTrips();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    sharePermViewBtn.disabled = false;
    sharePermEditBtn.disabled = false;
  }
}

sharePermViewBtn.addEventListener('click', () => handleSharePermissionChange('view'));
sharePermEditBtn.addEventListener('click', () => handleSharePermissionChange('edit'));

copyShareCodeBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(shareCodeValue.value);
    showToast('Đã sao chép mã cuộc vui.');
  } catch {
    showToast('Không thể sao chép.', 'error');
  }
});

copyShareLinkBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(shareLinkValue.value);
    showToast('Đã sao chép liên kết chia sẻ.');
  } catch {
    showToast('Không thể sao chép.', 'error');
  }
});

regenCodeBtn.addEventListener('click', async () => {
  if (!activeShareTrip) return;
  regenCodeBtn.disabled = true;
  try {
    const res = await apiPost(
      `/api/trips/code/${encodeURIComponent(activeShareTrip.trip_code)}/regenerate-code`
    );
    activeShareTrip.trip_code = res.trip_code;
    syncShareModalUI();
    showToast(`Đã đổi sang mã mới: ${res.trip_code}`);
    await loadTrips();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    regenCodeBtn.disabled = false;
  }
});

// Delete Trip Modal
function openDeleteModal(trip) {
  pendingDeleteTrip = trip;
  deleteTripName.textContent = `"${trip.title}" (${trip.trip_code})`;
  openModal(deleteDialog);
}

confirmDeleteBtn.addEventListener('click', async () => {
  if (!pendingDeleteTrip) return;
  confirmDeleteBtn.disabled = true;
  try {
    await apiDelete(`/api/trips/code/${encodeURIComponent(pendingDeleteTrip.trip_code)}`);
    closeModal(deleteDialog);
    pendingDeleteTrip = null;
    showToast('Đã xóa cuộc vui.');
    await loadTrips();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    confirmDeleteBtn.disabled = false;
  }
});

// Join by code (no login required)
joinCodeInput.addEventListener('input', () => {
  joinCodeInput.value = joinCodeInput.value.replace(/\s+/g, '').toUpperCase();
  joinError.classList.add('hidden');
});

joinForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const code = joinCodeInput.value.replace(/\s+/g, '').trim().toUpperCase();
  if (!code) {
    joinError.textContent = 'Vui lòng nhập mã cuộc vui.';
    joinError.classList.remove('hidden');
    return;
  }

  joinSubmitBtn.disabled = true;
  joinError.classList.add('hidden');
  try {
    await apiGet(`/api/trips/code/${encodeURIComponent(code)}`);
    window.location.href = `/trip.html?code=${encodeURIComponent(code)}`;
  } catch (err) {
    joinError.textContent = err.message || 'Không tìm thấy cuộc vui với mã này.';
    joinError.classList.remove('hidden');
  } finally {
    joinSubmitBtn.disabled = false;
  }
});

// Profile dialog form

profileForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  saveProfileBtn.disabled = true;
  try {
    const res = await apiPut('/api/auth/profile', {
      display_name: displayNameInput.value.trim(),
      bank_bin: bankBinSelect.value,
      bank_account: bankAccountInput.value.trim(),
      bank_owner: bankOwnerInput.value.trim().toUpperCase(),
    });
    currentAccount = res.account;
    fillProfileForm(res.account);
    renderHeader(res.account);
    workspaceGreeting.textContent = `Xin chào, ${res.account.display_name || res.account.email}`;
    showToast('Đã lưu hồ sơ ngân hàng VietQR.');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    saveProfileBtn.disabled = false;
  }
});

[bankBinSelect, bankAccountInput, bankOwnerInput].forEach((el) => {
  el.addEventListener('input', updateQrPreview);
  el.addEventListener('change', updateQrPreview);
});

// Auth & Error Banner
function showAuthErrorFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const errCode = params.get('auth_error');
  if (!errCode) return;
  authErrorBanner.textContent = AUTH_ERROR_MESSAGES[errCode] || `Lỗi đăng nhập: ${errCode}`;
  authErrorBanner.classList.remove('hidden');
  params.delete('auth_error');
  const nextUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}`;
  window.history.replaceState({}, '', nextUrl);
}

async function loadAuthState() {
  try {
    const data = await apiGet('/api/auth/me');
    if (data.oauthRedirectUri) {
      oauthRedirectUriEl.textContent = data.oauthRedirectUri;
    }
    currentAccount = data.authenticated ? data.account : null;
    renderHeader(currentAccount);

    if (currentAccount) {
      guestJoinHint.classList.add('hidden');
      workspaceSection.classList.remove('hidden');
      workspaceGreeting.textContent = `Xin chào, ${currentAccount.display_name || currentAccount.email}`;
      fillProfileForm(currentAccount);
      await loadTrips();

      const params = new URLSearchParams(window.location.search);
      const openTarget = params.get('open');
      if (openTarget === 'profile' || openTarget === 'settings') {
        params.delete('open');
        const nextQuery = params.toString();
        window.history.replaceState({}, '', `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}`);
        if (openTarget === 'profile') openProfileModal();
        else openSettingsModal();
      }
    } else {
      workspaceSection.classList.add('hidden');
      guestJoinHint.classList.remove('hidden');
    }
  } catch (err) {
    currentAccount = null;
    renderHeader(null);
    workspaceSection.classList.add('hidden');
    guestJoinHint.classList.remove('hidden');
    showToast(err.message, 'error');
  }
}

// Health check
function createStatusRow(label, badgeText, badgeClass, detailText) {
  const row = document.createElement('div');
  row.className = 'row';

  const left = document.createElement('div');
  const title = document.createElement('div');
  title.className = 'row-title';
  title.textContent = label;
  left.appendChild(title);

  if (detailText) {
    const detail = document.createElement('div');
    detail.className = 'row-detail';
    detail.textContent = detailText;
    left.appendChild(detail);
  }

  const badge = document.createElement('span');
  badge.className = `badge ${badgeClass}`;
  badge.textContent = badgeText;

  row.appendChild(left);
  row.appendChild(badge);
  return row;
}

async function loadHealth() {
  overallBadge.className = 'badge warn';
  overallBadge.textContent = 'Đang kiểm tra...';

  try {
    const data = await apiGet('/api/health');
    const isOk = data.status === 'ok';
    overallBadge.className = `badge ${isOk ? 'ok' : 'warn'}`;
    overallBadge.textContent = isOk ? 'Sẵn sàng' : 'Chưa đủ cấu hình';
    checkedAt.textContent = `Cập nhật: ${new Date(data.timestamp).toLocaleString('vi-VN')}`;

    currentSaEmail = data.serviceAccountEmail || '';
    saEmailEl.textContent = currentSaEmail || 'Không tìm thấy file Service Account JSON';
    copyBtn.disabled = !currentSaEmail;

    configList.replaceChildren();
    Object.entries(CONFIG_LABELS).forEach(([key, label]) => {
      const ok = Boolean(data.config?.[key]);
      configList.appendChild(createStatusRow(label, ok ? 'Đã có' : 'Thiếu', ok ? 'ok' : 'warn'));
    });

    checksList.replaceChildren();
    const sheets = data.checks?.sheets || {};
    checksList.appendChild(
      createStatusRow(
        'Google Sheets',
        sheets.ok ? 'Kết nối OK' : 'Chưa kết nối',
        sheets.ok ? 'ok' : 'err',
        sheets.ok
          ? `File: ${sheets.title} - Tabs: ${(sheets.tabs || []).join(', ')}`
          : sheets.message || sheets.reason || 'Lỗi không xác định'
      )
    );

    const drive = data.checks?.drive || {};
    checksList.appendChild(
      createStatusRow(
        'Google Drive',
        drive.ok ? 'Kết nối OK' : 'Chưa kết nối',
        drive.ok ? 'ok' : 'err',
        drive.ok
          ? `Thư mục: ${drive.folderName} - Quyền ghi: ${drive.canAddChildren ? 'Có' : 'Không'}`
          : drive.message || drive.reason || 'Lỗi không xác định'
      )
    );
  } catch (err) {
    overallBadge.className = 'badge err';
    overallBadge.textContent = 'Lỗi API';
    checkedAt.textContent = err.message;
  }
}

copyUriBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(oauthRedirectUriEl.textContent || '');
    showToast('Đã sao chép OAuth Callback URI.');
  } catch {
    showToast('Không thể sao chép.', 'error');
  }
});

copyBtn.addEventListener('click', async () => {
  if (!currentSaEmail) return;
  try {
    await navigator.clipboard.writeText(currentSaEmail);
    showToast('Đã sao chép Service Account Email.');
  } catch {
    showToast('Không thể sao chép.', 'error');
  }
});

refreshBtn.addEventListener('click', loadHealth);

populateBanks();
showAuthErrorFromUrl();
loadAuthState();
loadHealth();
