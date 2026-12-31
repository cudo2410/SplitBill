import { apiGet, apiPost, apiPut, apiPatch, apiDelete } from './api.js';
import { VIETNAM_BANKS, buildVietQrUrl } from './banks.js';
import { initThemeToggle, transitionTheme, getPreferredTheme } from './theme.js';
import { enhanceDialog, openModal, closeModal } from './dialog.js';
import { renderUserMenu } from './user-menu.js';
import { formatVnd } from './calculator.js';

const VALID_TABS = ['home', 'trips', 'friends', 'debts'];
const TAB_TITLES = {
  home: 'SplitBill - Chia hóa đơn mua sắm',
  trips: 'Cuộc vui của bạn - SplitBill',
  friends: 'Hội chí cốt - SplitBill',
  debts: 'Sổ nợ - SplitBill',
};
const RECENT_VIEWED_KEY = 'splitbill_recent_viewed_trips';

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
  hasDriveOAuthRefreshToken: 'Token Drive OAuth (upload ảnh)',
  hasGeminiApiKey: 'Biến GEMINI_API_KEY',
};

const topbarEl = document.querySelector('header.topbar');
const brandHomeLink = document.getElementById('brand-home-link');
const topbarNav = document.getElementById('topbar-nav');
const navPillIndicator = document.getElementById('nav-pill-indicator');
const navButtons = Array.from(document.querySelectorAll('[data-nav-tab]'));
const switchTabButtons = Array.from(document.querySelectorAll('[data-switch-tab]'));
const views = Array.from(document.querySelectorAll('[data-view]'));

const themeToggleBtn = document.getElementById('theme-toggle');
const headerAuth = document.getElementById('header-auth');
const authErrorBanner = document.getElementById('auth-error-banner');

// Home elements
const joinForm = document.getElementById('join-form');
const joinCodeInput = document.getElementById('join-code-input');
const joinSubmitBtn = document.getElementById('join-submit-btn');
const joinError = document.getElementById('join-error');
const homeLoadingSkeleton = document.getElementById('home-loading-skeleton');
const homeRealContent = document.getElementById('home-real-content');
const heroAuthCta = document.getElementById('hero-auth-cta');
const heroGuestCta = document.getElementById('hero-guest-cta');
const heroCreateBtn = document.getElementById('hero-create-btn');

// Trips view elements
const recentViewedSection = document.getElementById('recent-viewed-section');
const recentViewedList = document.getElementById('recent-viewed-list');
const clearRecentBtn = document.getElementById('clear-recent-btn');
const tripsAuthSkeleton = document.getElementById('trips-auth-skeleton');
const tripsGuestCard = document.getElementById('trips-guest-card');
const tripsAuthArea = document.getElementById('trips-auth-area');
const tripsGreeting = document.getElementById('trips-greeting');
const openCreateBtn = document.getElementById('open-create-btn');
const pillCountAll = document.getElementById('pill-count-all');
const pillCountOwned = document.getElementById('pill-count-owned');
const pillCountJoined = document.getElementById('pill-count-joined');
const roleFilterButtons = Array.from(document.querySelectorAll('[data-role-filter]'));
const tripsSearchInput = document.getElementById('trips-search-input');
const tripsLoading = document.getElementById('trips-loading');
const tripsGrid = document.getElementById('trips-grid');
const tripsEmpty = document.getElementById('trips-empty');

// Dialogs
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

// Health check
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
let authResolved = false;
let currentSaEmail = '';
let toastTimer = null;
let permSyncTimer = null;
let lastConfirmedPerm = null;

let activeTab = 'home';
let allTrips = [];
let tripsLoaded = false;
let roleFilter = 'all';
let searchQuery = '';
let createPermission = 'view';
let activeShareTrip = null;
let pendingDeleteTrip = null;

initThemeToggle(themeToggleBtn);

function showToast(message, type = 'ok') {
  toastEl.textContent = message;
  toastEl.className = `toast ${type}`;
  try {
    if (typeof toastEl.showPopover === 'function' && !toastEl.matches(':popover-open')) {
      toastEl.showPopover();
    }
  } catch {
    // Fallback for browsers without Popover API
  }
  requestAnimationFrame(() => {
    toastEl.className = `toast show ${type}`;
  });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.className = 'toast';
    setTimeout(() => {
      if (!toastEl.classList.contains('show')) {
        try {
          if (typeof toastEl.hidePopover === 'function' && toastEl.matches(':popover-open')) {
            toastEl.hidePopover();
          }
        } catch {
          // Ignore
        }
      }
    }, 220);
  }, 2800);
}

function removeVietnameseDiacritics(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

function normalizeSearch(str) {
  return removeVietnameseDiacritics(str).toLowerCase().trim();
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

document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
  btn.addEventListener('click', () => closeModal(btn.closest('dialog')));
});

// ===== Persistent Header & Smooth Sliding Blue Pill Indicator =====
function getTabFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const tab = String(params.get('tab') || 'home').toLowerCase();
  return VALID_TABS.includes(tab) ? tab : 'home';
}

function positionNavIndicator({ animate = true } = {}) {
  const activeBtn = navButtons.find((btn) => btn.dataset.navTab === activeTab);
  if (!activeBtn || !topbarNav || !navPillIndicator) return;

  const rectWidth = activeBtn.offsetWidth;
  if (rectWidth <= 0) {
    navPillIndicator.classList.remove('is-ready');
    topbarNav.classList.remove('has-indicator');
    return;
  }

  if (!animate) {
    navPillIndicator.classList.add('no-anim');
  } else {
    navPillIndicator.classList.remove('no-anim');
  }

  topbarNav.classList.add('has-indicator');
  navPillIndicator.style.width = `${rectWidth}px`;
  navPillIndicator.style.transform = `translateX(${activeBtn.offsetLeft}px)`;
  navPillIndicator.classList.add('is-ready');

  if (!animate) {
    void navPillIndicator.offsetWidth;
    navPillIndicator.classList.remove('no-anim');
  }
}

function switchTab(nextTab, { pushUrl = true, animateIndicator = true } = {}) {
  const target = VALID_TABS.includes(nextTab) ? nextTab : 'home';
  const changed = target !== activeTab;
  activeTab = target;

  navButtons.forEach((btn) => {
    if (btn.dataset.navTab === target) {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  });

  positionNavIndicator({ animate: animateIndicator });

  views.forEach((viewEl) => {
    const isMatch = viewEl.dataset.view === target;
    viewEl.classList.toggle('hidden', !isMatch);
    if (isMatch && changed) {
      viewEl.style.animation = 'none';
      void viewEl.offsetWidth;
      viewEl.style.animation = '';
    }
  });

  document.title = TAB_TITLES[target] || TAB_TITLES.home;

  if (pushUrl) {
    const nextUrl = target === 'home' ? '/' : `/?tab=${encodeURIComponent(target)}`;
    if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
      window.history.pushState({ tab: target }, '', nextUrl);
    }
  }

  if (target === 'trips') {
    renderRecentViewed();
    if (authResolved && currentAccount && !tripsLoaded) {
      loadTrips();
    }
  }
}

navButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    switchTab(btn.dataset.navTab, { pushUrl: true, animateIndicator: true });
  });
});

switchTabButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    switchTab(btn.dataset.switchTab, { pushUrl: true, animateIndicator: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
});

brandHomeLink.addEventListener('click', (event) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  switchTab('home', { pushUrl: true, animateIndicator: true });
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

window.addEventListener('popstate', () => {
  switchTab(getTabFromUrl(), { pushUrl: false, animateIndicator: true });
});

window.addEventListener('resize', () => {
  positionNavIndicator({ animate: false });
});

if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => positionNavIndicator({ animate: false }));
}

// ===== Recently Viewed Trips (localStorage) =====
function readRecentViewed() {
  try {
    const raw = localStorage.getItem(RECENT_VIEWED_KEY);
    const parsed = JSON.parse(raw || '[]');
    if (!Array.isArray(parsed)) return [];
    const seen = new Set();
    const deduped = [];
    for (const item of parsed) {
      if (!item || (!item.trip_id && !item.trip_code)) continue;
      const key = item.trip_id ? `id:${item.trip_id}` : `code:${item.trip_code}`;
      if (seen.has(key)) continue;
      seen.add(key);
      deduped.push(item);
      if (deduped.length >= 6) break;
    }
    return deduped;
  } catch {
    return [];
  }
}

function renderRecentViewed() {
  const items = readRecentViewed();
  recentViewedList.replaceChildren();

  if (items.length === 0) {
    recentViewedSection.classList.add('hidden');
    return;
  }

  recentViewedSection.classList.remove('hidden');
  items.forEach((item) => {
    const link = document.createElement('a');
    link.className = 'recent-chip-card';
    link.href = `/trip.html?code=${encodeURIComponent(item.trip_code)}`;

    const top = document.createElement('div');
    top.className = 'recent-chip-top';
    const title = document.createElement('span');
    title.className = 'recent-chip-title';
    title.textContent = item.title || item.trip_code;
    const code = document.createElement('span');
    code.className = 'code-pill';
    code.textContent = item.trip_code;
    top.appendChild(title);
    top.appendChild(code);

    const meta = document.createElement('div');
    meta.className = 'recent-chip-meta';
    const spent = document.createElement('span');
    spent.className = 'recent-chip-spent';
    spent.textContent = formatVnd(item.total_spent || 0);
    const detail = document.createElement('span');
    const timeText = formatDateTime(item.viewed_at);
    detail.textContent = `${item.member_count || 0} người${timeText ? ` - ${timeText}` : ''}`;
    meta.appendChild(spent);
    meta.appendChild(detail);

    link.appendChild(top);
    link.appendChild(meta);
    recentViewedList.appendChild(link);
  });
}

clearRecentBtn.addEventListener('click', () => {
  try {
    localStorage.removeItem(RECENT_VIEWED_KEY);
  } catch {
    // Ignore storage errors
  }
  renderRecentViewed();
  showToast('Đã xóa lịch sử xem gần đây.');
});

// ===== Trips View Cards, Filter & Search =====
function createStatBox(labelText, valueText, isMoney = false) {
  const box = document.createElement('div');
  box.className = 'trip-stat-box';
  const label = document.createElement('span');
  label.className = 'trip-stat-label';
  label.textContent = labelText;
  const val = document.createElement('span');
  val.className = `trip-stat-val${isMoney ? ' is-money' : ''}`;
  val.textContent = valueText;
  box.appendChild(label);
  box.appendChild(val);
  return box;
}

function createTripSummaryCard(trip) {
  const card = document.createElement('article');
  card.className = 'trip-summary-card';

  const summary = trip.summary || {
    totalSpent: 0,
    memberCount: 0,
    itemCount: 0,
    payerClusterCount: 0,
    settledCount: 0,
  };

  const head = document.createElement('div');
  head.className = 'trip-summary-head';

  const titleRow = document.createElement('div');
  titleRow.className = 'trip-summary-title-row';

  const title = document.createElement('h3');
  title.className = 'trip-summary-title';
  title.textContent = trip.title || 'Cuộc vui chưa đặt tên';
  const codePill = document.createElement('span');
  codePill.className = 'code-pill';
  codePill.textContent = trip.trip_code;
  titleRow.appendChild(title);
  titleRow.appendChild(codePill);

  const badgesRow = document.createElement('div');
  badgesRow.className = 'trip-meta';

  const roleBadge = document.createElement('span');
  roleBadge.className = `badge ${trip.isOwner ? 'ok' : 'neutral'}`;
  roleBadge.textContent = trip.isOwner ? 'Chủ phòng' : 'Tham gia';
  badgesRow.appendChild(roleBadge);

  const permBadge = document.createElement('span');
  const isEdit = trip.share_permission === 'edit';
  permBadge.className = `badge ${isEdit ? 'info' : 'neutral'}`;
  permBadge.textContent = isEdit ? 'Link: Chỉnh sửa' : 'Link: Chỉ xem';
  badgesRow.appendChild(permBadge);

  head.appendChild(titleRow);
  head.appendChild(badgesRow);

  const statsStrip = document.createElement('div');
  statsStrip.className = 'trip-stat-strip';
  statsStrip.appendChild(createStatBox('Tổng chi tiêu', formatVnd(summary.totalSpent || 0), true));
  statsStrip.appendChild(createStatBox('Thành viên', String(summary.memberCount || 0)));
  statsStrip.appendChild(createStatBox('Mặt hàng', String(summary.itemCount || 0)));
  statsStrip.appendChild(createStatBox('Thanh toán', `${summary.settledCount || 0}/${summary.memberCount || 0}`));

  const foot = document.createElement('div');
  foot.className = 'trip-summary-foot';

  const timeEl = document.createElement('span');
  timeEl.className = 'trip-summary-time';
  const updatedText = formatDateTime(trip.updated_at);
  timeEl.textContent = updatedText ? `Cập nhật ${updatedText}` : '';

  const actions = document.createElement('div');
  actions.className = 'trip-summary-actions';

  const openLink = document.createElement('a');
  openLink.className = 'btn btn-primary btn-sm';
  openLink.href = `/trip.html?code=${encodeURIComponent(trip.trip_code)}`;
  openLink.textContent = 'Mở';
  actions.appendChild(openLink);

  if (trip.isOwner) {
    const shareBtn = document.createElement('button');
    shareBtn.type = 'button';
    shareBtn.className = 'btn btn-sm';
    shareBtn.textContent = 'Chia sẻ';
    shareBtn.addEventListener('click', () => openShareModal(trip));
    actions.appendChild(shareBtn);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-danger-ghost btn-sm';
    delBtn.textContent = 'Xóa';
    delBtn.addEventListener('click', () => openDeleteModal(trip));
    actions.appendChild(delBtn);
  }

  foot.appendChild(timeEl);
  foot.appendChild(actions);

  card.appendChild(head);
  card.appendChild(statsStrip);
  card.appendChild(foot);
  return card;
}

function renderTrips() {
  const ownedCount = allTrips.filter((t) => t.isOwner).length;
  const joinedCount = allTrips.filter((t) => !t.isOwner).length;
  pillCountAll.textContent = String(allTrips.length);
  pillCountOwned.textContent = String(ownedCount);
  pillCountJoined.textContent = String(joinedCount);

  const qNorm = normalizeSearch(searchQuery);
  const filtered = allTrips.filter((trip) => {
    if (roleFilter === 'owned' && !trip.isOwner) return false;
    if (roleFilter === 'joined' && trip.isOwner) return false;
    if (qNorm) {
      const hay = normalizeSearch(`${trip.title || ''} ${trip.trip_code || ''}`);
      if (!hay.includes(qNorm)) return false;
    }
    return true;
  });

  tripsGrid.replaceChildren();
  tripsLoading.classList.add('hidden');

  if (filtered.length === 0) {
    tripsGrid.classList.add('hidden');
    tripsEmpty.classList.remove('hidden');
    if (allTrips.length === 0) {
      tripsEmpty.textContent = 'Bạn chưa có cuộc vui nào. Bấm "+ Tạo cuộc vui" để bắt đầu.';
    } else if (roleFilter === 'joined') {
      tripsEmpty.textContent = 'Chưa có cuộc vui nào của bạn bè mà bạn tham gia.';
    } else {
      tripsEmpty.textContent = 'Không tìm thấy cuộc vui phù hợp với bộ lọc hiện tại.';
    }
    return;
  }

  tripsEmpty.classList.add('hidden');
  tripsGrid.classList.remove('hidden');
  filtered.forEach((trip) => {
    tripsGrid.appendChild(createTripSummaryCard(trip));
  });
}

roleFilterButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    roleFilter = btn.dataset.roleFilter || 'all';
    roleFilterButtons.forEach((b) => {
      b.setAttribute('aria-pressed', String(b === btn));
    });
    renderTrips();
  });
});

tripsSearchInput.addEventListener('input', () => {
  searchQuery = tripsSearchInput.value;
  renderTrips();
});

async function loadTrips() {
  if (!currentAccount) return;
  tripsLoading.classList.remove('hidden');
  tripsGrid.classList.add('hidden');
  tripsEmpty.classList.add('hidden');

  try {
    const data = await apiGet('/api/trips');
    const owned = (Array.isArray(data.owned) ? data.owned : []).map((t) => ({ ...t, isOwner: true }));
    const recent = (Array.isArray(data.recent) ? data.recent : []).map((t) => ({ ...t, isOwner: false }));
    allTrips = [...owned, ...recent].sort((a, b) => {
      const tA = Date.parse(a.updated_at || '') || 0;
      const tB = Date.parse(b.updated_at || '') || 0;
      return tB - tA;
    });
    tripsLoaded = true;
    renderTrips();
  } catch (err) {
    tripsLoading.classList.add('hidden');
    showToast(err.message || 'Không thể tải danh sách cuộc vui.', 'error');
  }
}

// ===== Create Trip Modal =====
function setCreatePermission(perm) {
  createPermission = perm === 'edit' ? 'edit' : 'view';
  createPermButtons.forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.createPerm === createPermission));
  });
}

createPermButtons.forEach((btn) => {
  btn.addEventListener('click', () => setCreatePermission(btn.dataset.createPerm));
});

function openCreateTripModal() {
  createForm.reset();
  setCreatePermission('view');
  openModal(createDialog);
  tripTitleInput.focus();
}

heroCreateBtn.addEventListener('click', openCreateTripModal);
openCreateBtn.addEventListener('click', openCreateTripModal);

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
    const res = await apiPost('/api/trips', {
      title,
      share_permission: createPermission,
      member_names: memberNames,
    });
    closeModal(createDialog);
    tripsLoaded = false;

    if (activeTab === 'home' && res?.trip?.trip_code) {
      window.location.href = `/trip.html?code=${encodeURIComponent(res.trip.trip_code)}`;
      return;
    }

    showToast('Đã tạo cuộc vui mới.');
    await loadTrips();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    createSubmitBtn.disabled = false;
  }
});

// ===== Share Modal =====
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
  activeShareTrip = trip;
  lastConfirmedPerm = trip.share_permission;
  syncShareModalUI();
  openModal(shareDialog);
}

function handlePermissionChange(nextPerm) {
  if (!activeShareTrip || activeShareTrip.share_permission === nextPerm) return;
  const targetTrip = activeShareTrip;
  if (lastConfirmedPerm === null) {
    lastConfirmedPerm = targetTrip.share_permission;
  }

  targetTrip.share_permission = nextPerm;
  syncShareModalUI();
  renderTrips();

  clearTimeout(permSyncTimer);
  permSyncTimer = setTimeout(async () => {
    const desired = targetTrip.share_permission;
    const prev = lastConfirmedPerm;
    try {
      const res = await apiPatch(
        `/api/trips/code/${encodeURIComponent(targetTrip.trip_code)}/share`,
        { share_permission: desired }
      );
      lastConfirmedPerm = res.share_permission;
      if (targetTrip.share_permission === desired) {
        targetTrip.share_permission = res.share_permission;
        syncShareModalUI();
        renderTrips();
      }
      showToast(
        res.share_permission === 'edit'
          ? 'Đã chuyển sang chế độ Chỉnh sửa.'
          : 'Đã chuyển sang chế độ Chỉ xem.'
      );
    } catch (err) {
      if (prev) {
        targetTrip.share_permission = prev;
        syncShareModalUI();
        renderTrips();
      }
      showToast(err.message, 'error');
    }
  }, 250);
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

// ===== Delete Trip Modal =====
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

// ===== Banks & Profile / Settings =====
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
        tripsLoaded = false;
        allTrips = [];
        showToast('Đã đăng xuất.');
        await loadAuthState();
      } catch (err) {
        showToast(err.message, 'error');
      }
    },
    loginHref: '/login.html',
    registerHref: '/register.html',
  });
  topbarEl?.classList.remove('is-loading');
  positionNavIndicator({ animate: false });
}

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
    tripsGreeting.textContent = `Xin chào, ${res.account.display_name || res.account.email}`;
    showToast('Đã lưu hồ sơ & ngân hàng VietQR.');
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

// ===== Join by code (no login required) =====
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

// ===== Auth & Health =====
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
    authResolved = true;
    homeLoadingSkeleton?.classList.add('hidden');
    homeRealContent?.classList.remove('hidden');
    tripsAuthSkeleton?.classList.add('hidden');
    renderHeader(currentAccount);

    if (currentAccount) {
      heroGuestCta.classList.add('hidden');
      heroAuthCta.classList.remove('hidden');
      tripsGuestCard.classList.add('hidden');
      tripsAuthArea.classList.remove('hidden');
      tripsGreeting.textContent = `Xin chào, ${currentAccount.display_name || currentAccount.email}`;
      fillProfileForm(currentAccount);

      if (activeTab === 'trips' && !tripsLoaded) {
        await loadTrips();
      }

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
      heroAuthCta.classList.add('hidden');
      heroGuestCta.classList.remove('hidden');
      tripsAuthArea.classList.add('hidden');
      tripsGuestCard.classList.remove('hidden');
    }
  } catch (err) {
    currentAccount = null;
    authResolved = true;
    homeLoadingSkeleton?.classList.add('hidden');
    homeRealContent?.classList.remove('hidden');
    tripsAuthSkeleton?.classList.add('hidden');
    renderHeader(null);
    heroAuthCta.classList.add('hidden');
    heroGuestCta.classList.remove('hidden');
    tripsAuthArea.classList.add('hidden');
    tripsGuestCard.classList.remove('hidden');
    showToast(err.message, 'error');
  }
}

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
    const driveModeLabel = drive.authMode === 'oauth_user'
      ? 'OAuth 5TB/Cá nhân'
      : 'Service Account - chỉ đọc/tạo thư mục';
    checksList.appendChild(
      createStatusRow(
        'Google Drive',
        drive.ok ? 'Kết nối OK' : 'Chưa kết nối',
        drive.ok ? 'ok' : 'err',
        drive.ok
          ? `Thư mục: ${drive.folderName} - Chế độ: ${driveModeLabel} - Quyền ghi: ${drive.canAddChildren ? 'Có' : 'Không'}`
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

// Init
populateBanks();
showAuthErrorFromUrl();
renderRecentViewed();
switchTab(getTabFromUrl(), { pushUrl: false, animateIndicator: false });
loadAuthState();
loadHealth();
