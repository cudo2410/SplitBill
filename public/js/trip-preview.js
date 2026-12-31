import { apiGet, apiPost, apiPut, apiPatch } from './api.js';
import { initThemeToggle } from './theme.js';
import { enhanceDialog, openModal, closeModal } from './dialog.js';
import { renderUserMenu } from './user-menu.js';

const themeToggleBtn = document.getElementById('theme-toggle');
const headerAuth = document.getElementById('header-auth');
const loadingCard = document.getElementById('loading-card');
const errorCard = document.getElementById('error-card');
const errorMessage = document.getElementById('error-message');
const tripContent = document.getElementById('trip-content');

const tripTitle = document.getElementById('trip-title');
const tripCodePill = document.getElementById('trip-code-pill');
const roleBadge = document.getElementById('role-badge');
const shareBadge = document.getElementById('share-badge');
const tripUpdated = document.getElementById('trip-updated');
const openShareBtn = document.getElementById('open-share-btn');
const readonlyNotice = document.getElementById('readonly-notice');

const memberCount = document.getElementById('member-count');
const memberList = document.getElementById('member-list');
const addMemberForm = document.getElementById('add-member-form');
const newMemberInput = document.getElementById('new-member-input');
const addMemberBtn = document.getElementById('add-member-btn');

const shareDialog = enhanceDialog(document.getElementById('share-dialog'));
const sharePermViewBtn = document.getElementById('share-perm-view');
const sharePermEditBtn = document.getElementById('share-perm-edit');
const shareCodeValue = document.getElementById('share-code-value');
const shareLinkValue = document.getElementById('share-link-value');
const copyShareCodeBtn = document.getElementById('copy-share-code-btn');
const copyShareLinkBtn = document.getElementById('copy-share-link-btn');
const regenCodeBtn = document.getElementById('regen-code-btn');

const toastEl = document.getElementById('toast');

let toastTimer = null;
let currentCode = '';
let currentTrip = null;

initThemeToggle(themeToggleBtn);

function showToast(message, type = 'ok') {
  toastEl.textContent = message;
  toastEl.className = `toast show ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.className = 'toast';
  }, 2800);
}

function buildShareLink(code) {
  return `${window.location.origin}/trip.html?code=${encodeURIComponent(code)}`;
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

document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
  btn.addEventListener('click', () => {
    closeModal(btn.closest('dialog'));
  });
});

function renderHeader(account) {
  const returnTo = encodeURIComponent(`${window.location.pathname}${window.location.search}`);
  renderUserMenu(headerAuth, account, {
    onProfile: () => {
      window.location.href = '/?open=profile';
    },
    onSettings: () => {
      window.location.href = '/?open=settings';
    },
    onLogout: async () => {
      try {
        await apiPost('/api/auth/logout');
        window.location.reload();
      } catch (err) {
        showToast(err.message, 'error');
      }
    },
    loginHref: `/login.html?returnTo=${returnTo}`,
    registerHref: `/register.html?returnTo=${returnTo}`,
  });
}

function showError(msg) {
  loadingCard.classList.add('hidden');
  tripContent.classList.add('hidden');
  errorMessage.textContent = msg;
  errorCard.classList.remove('hidden');
}

function renderTrip() {
  if (!currentTrip) return;
  const access = currentTrip.access || {};
  const role = access.role || 'viewer';
  const canEdit = Boolean(access.canEdit);
  const isOwner = Boolean(access.isOwner);
  const sharePerm = currentTrip.share_permission === 'edit' ? 'edit' : 'view';

  document.title = `${currentTrip.title} - SplitBill`;
  tripTitle.textContent = currentTrip.title || 'Cuộc vui chưa đặt tên';
  tripCodePill.textContent = currentTrip.trip_code;

  if (role === 'owner') {
    roleBadge.className = 'badge ok';
    roleBadge.textContent = 'Chủ phòng';
  } else if (role === 'editor') {
    roleBadge.className = 'badge info';
    roleBadge.textContent = 'Được sửa';
  } else {
    roleBadge.className = 'badge neutral';
    roleBadge.textContent = 'Chỉ xem';
  }

  shareBadge.className = `badge ${sharePerm === 'edit' ? 'info' : 'neutral'}`;
  shareBadge.textContent = sharePerm === 'edit' ? 'Link: Chỉnh sửa' : 'Link: Chỉ xem';

  const updatedText = formatDateTime(currentTrip.updated_at);
  tripUpdated.textContent = updatedText ? `Cập nhật ${updatedText}` : '';

  openShareBtn.classList.toggle('hidden', !isOwner);
  readonlyNotice.classList.toggle('hidden', canEdit);
  addMemberForm.classList.toggle('hidden', !canEdit);

  const members = Array.isArray(currentTrip.data?.members) ? currentTrip.data.members : [];
  memberCount.textContent = String(members.length);
  memberList.replaceChildren();

  if (members.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'muted';
    empty.textContent = 'Chưa có thành viên nào.';
    memberList.appendChild(empty);
  } else {
    members.forEach((m) => {
      const row = document.createElement('div');
      row.className = 'member-row';

      const info = document.createElement('div');
      info.className = 'member-info';

      const avatar = document.createElement('div');
      avatar.className = 'avatar-fallback';
      avatar.textContent = String(m.name || '?').trim().charAt(0).toUpperCase();
      info.appendChild(avatar);

      const name = document.createElement('span');
      name.className = 'member-name';
      name.textContent = m.name || 'Thành viên';
      info.appendChild(name);

      const tags = document.createElement('div');
      tags.className = 'tag-row';

      if (m.is_owner) {
        const ownerTag = document.createElement('span');
        ownerTag.className = 'badge ok';
        ownerTag.textContent = 'Chủ phòng';
        tags.appendChild(ownerTag);
      } else if (m.linked_account_id) {
        const linkedTag = document.createElement('span');
        linkedTag.className = 'badge info';
        linkedTag.textContent = 'Đã liên kết';
        tags.appendChild(linkedTag);
      }

      if (m.bank_bin && m.bank_account) {
        const qrTag = document.createElement('span');
        qrTag.className = 'badge neutral';
        qrTag.textContent = 'Có VietQR';
        tags.appendChild(qrTag);
      }

      row.appendChild(info);
      row.appendChild(tags);
      memberList.appendChild(row);
    });
  }

  loadingCard.classList.add('hidden');
  errorCard.classList.add('hidden');
  tripContent.classList.remove('hidden');
}

function syncShareModalUI() {
  if (!currentTrip) return;
  shareCodeValue.value = currentTrip.trip_code;
  shareLinkValue.value = buildShareLink(currentTrip.trip_code);
  const isEdit = currentTrip.share_permission === 'edit';
  sharePermViewBtn.setAttribute('aria-pressed', String(!isEdit));
  sharePermEditBtn.setAttribute('aria-pressed', String(isEdit));
}

openShareBtn.addEventListener('click', () => {
  syncShareModalUI();
  openModal(shareDialog);
});

async function handlePermissionChange(nextPerm) {
  if (!currentTrip || currentTrip.share_permission === nextPerm) return;
  sharePermViewBtn.disabled = true;
  sharePermEditBtn.disabled = true;
  try {
    const res = await apiPatch(`/api/trips/code/${encodeURIComponent(currentTrip.trip_code)}/share`, {
      share_permission: nextPerm,
    });
    currentTrip.share_permission = res.share_permission;
    currentTrip.access = res.access || currentTrip.access;
    syncShareModalUI();
    renderTrip();
    showToast(
      res.share_permission === 'edit'
        ? 'Đã chuyển mã/link sang chế độ Chỉnh sửa.'
        : 'Đã chuyển mã/link sang chế độ Chỉ xem.'
    );
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    sharePermViewBtn.disabled = false;
    sharePermEditBtn.disabled = false;
  }
}

sharePermViewBtn.addEventListener('click', () => handlePermissionChange('view'));
sharePermEditBtn.addEventListener('click', () => handlePermissionChange('edit'));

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
  if (!currentTrip) return;
  regenCodeBtn.disabled = true;
  try {
    const res = await apiPost(
      `/api/trips/code/${encodeURIComponent(currentTrip.trip_code)}/regenerate-code`
    );
    currentCode = res.trip_code;
    currentTrip.trip_code = res.trip_code;
    window.history.replaceState({}, '', `/trip.html?code=${encodeURIComponent(res.trip_code)}`);
    syncShareModalUI();
    renderTrip();
    showToast(`Đã đổi sang mã mới: ${res.trip_code}`);
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    regenCodeBtn.disabled = false;
  }
});

addMemberForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!currentTrip) return;
  const name = newMemberInput.value.trim();
  if (!name) return;

  const existingMembers = Array.isArray(currentTrip.data?.members) ? currentTrip.data.members : [];
  const exists = existingMembers.some((m) => String(m.name || '').trim().toLowerCase() === name.toLowerCase());
  if (exists) {
    showToast('Thành viên này đã có trong danh sách.', 'error');
    return;
  }

  const nextMembers = [
    ...existingMembers,
    {
      id: `m_${Math.random().toString(16).slice(2, 10)}`,
      name,
      linked_account_id: '',
      bank_bin: '',
      bank_account: '',
      bank_owner: '',
      is_settled: false,
      is_owner: false,
    },
  ];

  addMemberBtn.disabled = true;
  try {
    const res = await apiPut(`/api/trips/code/${encodeURIComponent(currentTrip.trip_code)}/data`, {
      ...currentTrip.data,
      members: nextMembers,
    });
    currentTrip = res.trip;
    newMemberInput.value = '';
    renderTrip();
    showToast(`Đã thêm "${name}".`);
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    addMemberBtn.disabled = false;
  }
});

async function init() {
  const params = new URLSearchParams(window.location.search);
  currentCode = String(params.get('code') || '')
    .replace(/\s+/g, '')
    .trim()
    .toUpperCase();

  try {
    const authData = await apiGet('/api/auth/me');
    renderHeader(authData.authenticated ? authData.account : null);
  } catch {
    renderHeader(null);
  }

  if (!currentCode) {
    showError('Thiếu mã cuộc vui trên đường dẫn.');
    return;
  }

  try {
    const res = await apiGet(`/api/trips/code/${encodeURIComponent(currentCode)}`);
    currentTrip = res.trip;
    renderTrip();
  } catch (err) {
    showError(err.message || 'Không tìm thấy cuộc vui với mã này.');
  }
}

init();
