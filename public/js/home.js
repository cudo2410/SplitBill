import { apiGet, apiPost, apiPut, apiPatch, apiDelete } from './api.js';
import { startBusy, playLeave } from './busy.js';
import { VIETNAM_BANKS, buildVietQrUrl } from './banks.js';
import { initThemeToggle, transitionTheme, getPreferredTheme } from './theme.js';
import { enhanceDialog, openModal, closeModal } from './dialog.js';
import { renderUserMenu } from './user-menu.js';
import { formatVnd } from './calculator.js';
import { createDateRangePicker } from './date-range-picker.js';
import { ensureServerReady } from './warmup.js';
import { initFriendsModule } from './friends.js';

const VALID_TABS = ['home', 'trips', 'friends', 'debts'];
const TAB_TITLES = {
  home: 'SplitBill - Chia hóa đơn nhóm, quét hóa đơn & VietQR miễn phí',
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
const tripsSortSelect = document.getElementById('trips-sort-select');
const tripsRoleSelect = document.getElementById('trips-role-select');
const tripsSearchInput = document.getElementById('trips-search-input');
const tripsDateFilterBtn = document.getElementById('trips-date-filter-btn');
const tripsDateDot = document.getElementById('trips-date-dot');
const tripsDatePopover = document.getElementById('trips-date-popover');
const tripsDatePickerRoot = document.getElementById('trips-date-picker-root');
const tripsLoading = document.getElementById('trips-loading');
const tripsGrid = document.getElementById('trips-grid');
const tripsEmpty = document.getElementById('trips-empty');

// Dialogs
const createDialog = enhanceDialog(document.getElementById('create-trip-dialog'));
const createForm = document.getElementById('create-trip-form');
const tripTitleInput = document.getElementById('trip-title-input');
const tripMembersInput = document.getElementById('trip-members-input');
const createGroupsPicker = document.getElementById('create-groups-picker');
const createGroupsList = document.getElementById('create-groups-list');
const createFriendsPicker = document.getElementById('create-friends-picker');
const createFriendsList = document.getElementById('create-friends-list');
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

const toastEl = document.getElementById('toast');

let currentAccount = null;
let authResolved = false;
let toastTimer = null;
let permSyncTimer = null;
let lastConfirmedPerm = null;

let activeTab = 'home';
let allTrips = [];
let tripsLoaded = false;
let initialHydrationDone = false;
let roleFilter = 'all';
let sortBy = 'newest';
let searchQuery = '';
let filterDateFrom = '';
let filterDateTo = '';
let createPermission = 'view';
let activeShareTrip = null;
let pendingDeleteTrip = null;

initThemeToggle(themeToggleBtn);

function revealElement(el, forceAnimate = false) {
  if (!el) return;
  const wasHidden = el.classList.contains('hidden');
  el.classList.remove('hidden');
  if (wasHidden || forceAnimate) {
    el.classList.remove('reveal-fade-in');
    void el.offsetWidth;
    el.classList.add('reveal-fade-in');
  }
}

function showToast(message, type = 'ok') {
  toastEl.textContent = String(message || '').trim().replace(/\.+$/, '');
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

function openTripPage(url) {
  if (typeof window.__splitbillNavigate === 'function') {
    window.__splitbillNavigate(url, 'forward');
    return;
  }
  window.location.href = url;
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
  } else if (target === 'friends') {
    if (authResolved && currentAccount) {
      friendsModule.loadFriends();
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
      if (deduped.length >= 10) break;
    }
    return deduped;
  } catch {
    return [];
  }
}

function readRawRecentViewed() {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_VIEWED_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function removeFromRecentViewed({ trip_id = '', trip_code = '' } = {}) {
  try {
    const codeUpper = String(trip_code || '').trim().toUpperCase();
    const raw = readRawRecentViewed();
    const next = raw.filter((item) => {
      if (!item) return false;
      const matchId = trip_id && item.trip_id === trip_id;
      const matchCode = codeUpper && String(item.trip_code || '').trim().toUpperCase() === codeUpper;
      return !(matchId || matchCode);
    });
    localStorage.setItem(RECENT_VIEWED_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
  renderRecentViewed();
}

// Cuộc vui của chính tài khoản đã bị xóa ở nơi khác thì gỡ khỏi Đã xem gần đây
function pruneDeletedRecentViewed(trips) {
  try {
    const validIds = new Set(trips.map((t) => t.trip_id).filter(Boolean));
    const validCodes = new Set(
      trips.map((t) => String(t.trip_code || '').trim().toUpperCase()).filter(Boolean),
    );
    const raw = readRawRecentViewed();
    const next = raw.filter((item) => {
      if (!item || item.role !== 'owner') return true;
      const code = String(item.trip_code || '').trim().toUpperCase();
      return validIds.has(item.trip_id) || validCodes.has(code);
    });
    if (next.length === raw.length) return;
    localStorage.setItem(RECENT_VIEWED_KEY, JSON.stringify(next));
    renderRecentViewed();
  } catch {
    // Ignore storage errors
  }
}

function renderRecentViewed() {
  const items = readRecentViewed();
  recentViewedList.replaceChildren();

  if (items.length === 0) {
    recentViewedSection.classList.add('hidden');
    return;
  }

  // Before initial hydration the section stays hidden; it is revealed together with the rest of the page
  if (initialHydrationDone) recentViewedSection.classList.remove('hidden');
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
    detail.textContent = `${item.member_count || 0} người`;
    if (timeText) {
      // Tách riêng để mobile đưa giờ và ngày xuống chung một dòng
      const sep = document.createElement('span');
      sep.className = 'recent-chip-sep';
      sep.textContent = ' - ';
      const time = document.createElement('span');
      time.className = 'recent-chip-time';
      time.textContent = timeText;
      detail.append(sep, time);
    }
    meta.appendChild(spent);
    meta.appendChild(detail);

    link.appendChild(top);
    link.appendChild(meta);
    recentViewedList.appendChild(link);
  });
}

function initRecentDragScroll() {
  if (!recentViewedList) return;
  let isDown = false;
  let startX = 0;
  let startScrollLeft = 0;
  let hasDragged = false;
  let suppressClick = false;

  const onMouseMove = (event) => {
    if (!isDown) return;
    const dx = event.clientX - startX;
    if (Math.abs(dx) > 6) {
      hasDragged = true;
      recentViewedList.classList.add('is-dragging');
    }
    if (hasDragged) {
      recentViewedList.scrollLeft = startScrollLeft - dx;
    }
  };

  const onMouseUp = () => {
    if (!isDown) return;
    isDown = false;
    recentViewedList.classList.remove('is-dragging');
    window.removeEventListener('mousemove', onMouseMove);
    window.removeEventListener('mouseup', onMouseUp);
    if (hasDragged) {
      suppressClick = true;
      setTimeout(() => {
        suppressClick = false;
      }, 0);
    }
  };

  recentViewedList.addEventListener('mousedown', (event) => {
    if (event.button !== 0) return;
    isDown = true;
    hasDragged = false;
    startX = event.clientX;
    startScrollLeft = recentViewedList.scrollLeft;
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
  });

  recentViewedList.addEventListener(
    'click',
    (event) => {
      if (suppressClick) {
        event.preventDefault();
        event.stopPropagation();
        suppressClick = false;
      }
    },
    true
  );

  recentViewedList.addEventListener('dragstart', (event) => {
    event.preventDefault();
  });
}

clearRecentBtn.addEventListener('click', () => {
  try {
    localStorage.removeItem(RECENT_VIEWED_KEY);
  } catch {
    // Ignore storage errors
  }
  renderRecentViewed();
  showToast('Đã xóa lịch sử xem gần đây');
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

// Cùng điều kiện với mobile.css
const PHONE_QUERY = '(max-width: 719px) and (pointer: coarse)';

// Bản tóm tắt gọn thay cho 4 ô số liệu, CSS chỉ hiện trên mobile
function buildTripCompact(trip, summary) {
  const wrap = document.createElement('div');
  wrap.className = 'trip-compact';

  const total = document.createElement('span');
  total.className = 'trip-compact-total';
  total.textContent = formatVnd(summary.totalSpent || 0);

  const members = summary.memberCount || 0;
  const meta = document.createElement('span');
  meta.className = 'trip-compact-meta';
  meta.textContent = `${members} người - ${summary.itemCount || 0} món - ${trip.isOwner ? 'chủ phòng' : 'tham gia'}`;

  const status = document.createElement('span');
  const settled = summary.settledCount || 0;
  if (!summary.itemCount) {
    status.className = 'trip-compact-status';
    status.textContent = 'Chưa có món';
  } else if (settled >= members) {
    status.className = 'trip-compact-status is-done';
    status.textContent = '✓ Đủ';
  } else {
    status.className = 'trip-compact-status is-due';
    status.textContent = `${settled}/${members} đã trả`;
  }

  wrap.append(total, meta, status);
  return wrap;
}

function createTripSummaryCard(trip) {
  const card = document.createElement('article');
  card.className = 'trip-summary-card';
  card.dataset.tripCode = trip.trip_code;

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
  permBadge.textContent = isEdit ? 'Chỉnh sửa' : 'Chỉ xem';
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

  const tripUrl = `/trip.html?code=${encodeURIComponent(trip.trip_code)}`;
  card.tabIndex = 0;
  card.setAttribute('role', 'link');
  card.setAttribute('aria-label', `Mở cuộc vui ${trip.title || trip.trip_code}`);
  // Mobile: chủ phòng chạm thẻ thì mở hộp thoại chia sẻ (có nút Sửa và Xóa)
  const openCard = () => {
    if (trip.isOwner && window.matchMedia(PHONE_QUERY).matches) openShareModal(trip);
    else openTripPage(tripUrl);
  };
  card.addEventListener('click', (event) => {
    if (event.target.closest('button, a')) return;
    openCard();
  });
  card.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && event.target === card) {
      event.preventDefault();
      openCard();
    }
  });

  if (trip.isOwner) {
    const shareBtn = document.createElement('button');
    shareBtn.type = 'button';
    shareBtn.className = 'btn btn-primary btn-sm';
    shareBtn.textContent = 'Chia sẻ';
    shareBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      openShareModal(trip);
    });
    actions.appendChild(shareBtn);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-danger-ghost btn-sm';
    delBtn.textContent = 'Xóa';
    delBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      openDeleteModal(trip);
    });
    actions.appendChild(delBtn);

  }

  foot.appendChild(timeEl);
  foot.appendChild(actions);

  card.appendChild(head);
  card.appendChild(buildTripCompact(trip, summary));
  card.appendChild(statsStrip);
  card.appendChild(foot);
  return card;
}

function toLocalYmd(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getTripEffectiveDate(trip) {
  const title = String(trip?.title || '');
  let day = null;
  let month = null;
  let year = null;

  const rangeMatch = title.match(/\b(\d{1,2})\s*-\s*\d{1,2}\/(\d{1,2})\/(\d{4})\b/);
  if (rangeMatch) {
    day = Number(rangeMatch[1]);
    month = Number(rangeMatch[2]);
    year = Number(rangeMatch[3]);
  } else {
    const singleMatch = title.match(/\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})\b/);
    if (singleMatch) {
      day = Number(singleMatch[1]);
      month = Number(singleMatch[2]);
      year = Number(singleMatch[3]);
    }
  }

  if (year && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
    const parsed = new Date(year, month - 1, day);
    if (
      !Number.isNaN(parsed.getTime()) &&
      parsed.getFullYear() === year &&
      parsed.getMonth() === month - 1 &&
      parsed.getDate() === day
    ) {
      return parsed;
    }
  }

  const fallback = new Date(trip?.updated_at || trip?.created_at || 0);
  return Number.isNaN(fallback.getTime()) ? new Date(0) : fallback;
}

// Thời điểm tạo thật của cuộc vui, dùng để sắp xếp Mới nhất / Cũ nhất
function getTripCreatedTime(trip) {
  return Date.parse(trip?.created_at || trip?.updated_at || '') || 0;
}

function syncDateFilterIndicator() {
  const hasFilter = Boolean(filterDateFrom || filterDateTo);
  tripsDateFilterBtn?.classList.toggle('is-active', hasFilter);
  tripsDateDot?.classList.toggle('hidden', !hasFilter);
}

function setDatePopoverOpen(open) {
  if (!tripsDatePopover || !tripsDateFilterBtn) return;
  tripsDatePopover.classList.toggle('hidden', !open);
  tripsDateFilterBtn.setAttribute('aria-expanded', String(open));
  if (open) {
    // Popover must be visible before the picker measures it; draft starts from the applied filter
    tripsDatePicker?.open({ from: filterDateFrom, to: filterDateTo });
  } else {
    tripsDatePicker?.close();
  }
}

const tripsDatePicker = tripsDatePickerRoot
  ? createDateRangePicker(tripsDatePickerRoot, {
      popover: tripsDatePopover,
      onApply: ({ from, to }) => {
        filterDateFrom = from;
        filterDateTo = to;
        setDatePopoverOpen(false);
        renderTrips({ animateCards: true });
      },
      onCancel: () => setDatePopoverOpen(false),
    })
  : null;

function updateRoleSelectOptions(allCount, ownedCount, joinedCount) {
  if (!tripsRoleSelect) return;
  const optAll = tripsRoleSelect.querySelector('option[value="all"]');
  const optOwned = tripsRoleSelect.querySelector('option[value="owned"]');
  const optJoined = tripsRoleSelect.querySelector('option[value="joined"]');
  if (optAll) optAll.textContent = `Tất cả (${allCount})`;
  if (optOwned) optOwned.textContent = `Tôi tạo (${ownedCount})`;
  if (optJoined) optJoined.textContent = `Tham gia (${joinedCount})`;
}

function renderTrips({ animateCards = false } = {}) {
  const ownedCount = allTrips.filter((t) => t.isOwner).length;
  const joinedCount = allTrips.filter((t) => !t.isOwner).length;
  updateRoleSelectOptions(allTrips.length, ownedCount, joinedCount);
  syncDateFilterIndicator();

  const qNorm = normalizeSearch(searchQuery);
  const filtered = allTrips.filter((trip) => {
    if (roleFilter === 'owned' && !trip.isOwner) return false;
    if (roleFilter === 'joined' && trip.isOwner) return false;
    if (qNorm) {
      const hay = normalizeSearch(`${trip.title || ''} ${trip.trip_code || ''}`);
      if (!hay.includes(qNorm)) return false;
    }
    if (filterDateFrom || filterDateTo) {
      const ymd = toLocalYmd(getTripEffectiveDate(trip));
      if (filterDateFrom && ymd < filterDateFrom) return false;
      if (filterDateTo && ymd > filterDateTo) return false;
    }
    return true;
  });

  filtered.sort((a, b) => {
    if (sortBy === 'oldest') {
      return getTripCreatedTime(a) - getTripCreatedTime(b);
    }
    if (sortBy === 'spent_desc') {
      return (b.summary?.totalSpent || 0) - (a.summary?.totalSpent || 0);
    }
    if (sortBy === 'spent_asc') {
      return (a.summary?.totalSpent || 0) - (b.summary?.totalSpent || 0);
    }
    return getTripCreatedTime(b) - getTripCreatedTime(a);
  });

  const wasLoadingVisible = !tripsLoading.classList.contains('hidden');
  tripsGrid.replaceChildren();
  tripsLoading.classList.add('hidden');

  if (filtered.length === 0) {
    tripsGrid.classList.add('hidden');
    if (wasLoadingVisible) revealElement(tripsEmpty);
    else tripsEmpty.classList.remove('hidden');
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
  if (wasLoadingVisible) revealElement(tripsGrid);
  else tripsGrid.classList.remove('hidden');

  const shouldStagger = animateCards || wasLoadingVisible;
  filtered.forEach((trip, idx) => {
    const card = createTripSummaryCard(trip);
    if (shouldStagger) {
      card.classList.add('is-entering');
      card.style.setProperty('--stagger-delay', `${Math.min(idx, 7) * 40}ms`);
    }
    tripsGrid.appendChild(card);
  });
}

tripsSortSelect?.addEventListener('change', () => {
  sortBy = tripsSortSelect.value || 'newest';
  renderTrips({ animateCards: true });
});

tripsRoleSelect?.addEventListener('change', () => {
  roleFilter = tripsRoleSelect.value || 'all';
  renderTrips({ animateCards: true });
});

tripsSearchInput.addEventListener('input', () => {
  searchQuery = tripsSearchInput.value;
  renderTrips();
});

tripsDateFilterBtn?.addEventListener('click', (event) => {
  event.stopPropagation();
  const isHidden = tripsDatePopover.classList.contains('hidden');
  setDatePopoverOpen(isHidden);
});

document.addEventListener('click', (event) => {
  if (!tripsDatePopover || tripsDatePopover.classList.contains('hidden')) return;
  if (
    !tripsDatePopover.contains(event.target) &&
    !tripsDateFilterBtn?.contains(event.target)
  ) {
    setDatePopoverOpen(false);
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && tripsDatePopover && !tripsDatePopover.classList.contains('hidden')) {
    setDatePopoverOpen(false);
    tripsDateFilterBtn?.focus();
  }
});

async function fetchTripsData() {
  const data = await apiGet('/api/trips');
  const owned = (Array.isArray(data.owned) ? data.owned : []).map((t) => ({ ...t, isOwner: true }));
  const recent = (Array.isArray(data.recent) ? data.recent : []).map((t) => ({ ...t, isOwner: false }));
  allTrips = [...owned, ...recent].sort((a, b) => getTripCreatedTime(b) - getTripCreatedTime(a));
  pruneDeletedRecentViewed(allTrips);
  tripsLoaded = true;
}

// Manual reload (after initial hydration): shows the inline trips skeleton
async function loadTrips() {
  if (!currentAccount) return;
  tripsLoading.classList.remove('hidden');
  tripsGrid.classList.add('hidden');
  tripsEmpty.classList.add('hidden');

  try {
    await fetchTripsData();
    renderTrips({ animateCards: true });
  } catch (err) {
    tripsLoading.classList.add('hidden');
    showToast(err.message || 'Không thể tải danh sách cuộc vui', 'error');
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

let availableFriends = [];
let availableGroups = [];
let friendsPickerLoaded = false;
let friendsPickerLoading = false;
const selectedFriendKeys = new Set();

function getFriendKey(friend) {
  if (!friend) return '';
  if (friend.account_id && friend.type !== 'manual') return `acc:${friend.account_id}`;
  return `man:${friend.id || String(friend.name || '').trim().toLowerCase()}`;
}

function buildFriendAvatar(name, avatarUrl) {
  const wrap = document.createElement('span');
  wrap.className = 'friend-chip-avatar';
  const initial = (String(name || '?').trim()[0] || '?').toUpperCase();
  if (avatarUrl) {
    const img = document.createElement('img');
    img.src = avatarUrl;
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => {
      wrap.textContent = initial;
    });
    wrap.appendChild(img);
  } else {
    wrap.textContent = initial;
  }
  return wrap;
}

function renderCreateGroupsPicker() {
  if (!createGroupsPicker || !createGroupsList) return;
  createGroupsList.replaceChildren();
  const nonEmptyGroups = availableGroups.filter(
    (g) => Array.isArray(g.members) && g.members.length > 0
  );
  if (!currentAccount || nonEmptyGroups.length === 0) {
    createGroupsPicker.classList.add('hidden');
    return;
  }
  createGroupsPicker.classList.remove('hidden');
  nonEmptyGroups.forEach((group) => {
    const memberKeys = group.members.map(getFriendKey).filter(Boolean);
    const allSelected =
      memberKeys.length > 0 && memberKeys.every((key) => selectedFriendKeys.has(key));
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'group-chip';
    chip.setAttribute('aria-pressed', String(allSelected));
    const nameEl = document.createElement('span');
    nameEl.textContent = group.name;
    const countEl = document.createElement('span');
    countEl.className = 'group-chip-count';
    countEl.textContent = `${memberKeys.length}`;
    chip.append(nameEl, countEl);
    chip.addEventListener('click', () => {
      if (allSelected) {
        memberKeys.forEach((key) => selectedFriendKeys.delete(key));
      } else {
        memberKeys.forEach((key) => selectedFriendKeys.add(key));
      }
      renderCreateGroupsPicker();
      renderCreateFriendsPicker();
    });
    createGroupsList.appendChild(chip);
  });
}

function renderCreateFriendsPicker() {
  if (!createFriendsPicker || !createFriendsList) return;
  createFriendsList.replaceChildren();
  if (!currentAccount || availableFriends.length === 0) {
    createFriendsPicker.classList.add('hidden');
    return;
  }
  createFriendsPicker.classList.remove('hidden');
  availableFriends.forEach((friend) => {
    const key = getFriendKey(friend);
    if (!key) return;
    const isSelected = selectedFriendKeys.has(key);
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'friend-chip';
    chip.setAttribute('aria-pressed', String(isSelected));
    const displayName = friend.display_name || friend.name || 'Thành viên';
    chip.appendChild(buildFriendAvatar(displayName, friend.avatar_url));
    const label = document.createElement('span');
    label.textContent = displayName;
    chip.appendChild(label);
    if (isSelected) {
      const check = document.createElement('span');
      check.className = 'friend-chip-check';
      check.setAttribute('aria-hidden', 'true');
      check.textContent = '✓';
      chip.appendChild(check);
    }
    chip.addEventListener('click', () => {
      if (selectedFriendKeys.has(key)) {
        selectedFriendKeys.delete(key);
      } else {
        selectedFriendKeys.add(key);
      }
      renderCreateGroupsPicker();
      renderCreateFriendsPicker();
    });
    createFriendsList.appendChild(chip);
  });
}

function syncCreatePickerData(friends, groups) {
  availableFriends = Array.isArray(friends) ? friends : [];
  availableGroups = Array.isArray(groups) ? groups : [];
  friendsPickerLoaded = true;
  renderCreateGroupsPicker();
  renderCreateFriendsPicker();
}

async function loadFriendsForCreateModal() {
  if (!currentAccount || friendsPickerLoading) return;
  if (friendsModule.isLoaded()) {
    const st = friendsModule.getState();
    syncCreatePickerData(st.friends, st.groups);
    return;
  }
  if (friendsPickerLoaded) return;
  friendsPickerLoading = true;
  try {
    const [overview, suggested] = await Promise.all([
      apiGet('/api/friends').catch(() => null),
      apiGet('/api/auth/friends').catch(() => null),
    ]);
    const merged = [];
    const seenKeys = new Set();
    const savedList = Array.isArray(overview?.friends) ? overview.friends : [];
    const suggestedList = Array.isArray(suggested?.friends) ? suggested.friends : [];
    for (const f of [...savedList, ...suggestedList]) {
      const k = getFriendKey(f);
      if (!k || seenKeys.has(k)) continue;
      seenKeys.add(k);
      merged.push(f);
    }
    merged.sort((a, b) => (a.display_name || a.name).localeCompare(b.display_name || b.name, 'vi'));
    syncCreatePickerData(merged, overview?.groups || []);
  } finally {
    friendsPickerLoading = false;
  }
}

function openCreateTripModal(presetGroup = null) {
  createForm.reset();
  selectedFriendKeys.clear();
  if (presetGroup && Array.isArray(presetGroup.members)) {
    presetGroup.members.forEach((m) => {
      const key = getFriendKey(m);
      if (key) selectedFriendKeys.add(key);
    });
  }
  setCreatePermission('view');
  renderCreateGroupsPicker();
  renderCreateFriendsPicker();
  openModal(createDialog);
  loadFriendsForCreateModal();
  tripTitleInput.focus();
}

heroCreateBtn.addEventListener('click', () => openCreateTripModal());
openCreateBtn.addEventListener('click', () => openCreateTripModal());

createForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const title = tripTitleInput.value.trim();
  if (!title) return;

  const memberNames = tripMembersInput.value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const linkedAccountIds = [];
  const manualMembers = [];
  availableFriends.forEach((f) => {
    const key = getFriendKey(f);
    if (!key || !selectedFriendKeys.has(key)) return;
    if (f.account_id && f.type !== 'manual') {
      linkedAccountIds.push(f.account_id);
    } else {
      manualMembers.push({
        name: f.display_name || f.name || '',
        bank_bin: f.bank_bin || '',
        bank_account: f.bank_account || '',
        bank_owner: f.bank_owner || '',
      });
    }
  });

  const done = startBusy(createSubmitBtn, 'Đang tạo');
  try {
    const res = await apiPost('/api/trips', {
      title,
      share_permission: createPermission,
      member_names: memberNames,
      linked_account_ids: linkedAccountIds,
      manual_members: manualMembers,
    });
    closeModal(createDialog);
    tripsLoaded = false;

    if (res?.trip?.trip_code) {
      openTripPage(`/trip.html?code=${encodeURIComponent(res.trip.trip_code)}`);
      return;
    }

    showToast('Đã tạo cuộc vui mới');
    await loadTrips();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    done();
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
          ? 'Đã chuyển sang chế độ Chỉnh sửa'
          : 'Đã chuyển sang chế độ Chỉ xem'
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
    showToast('Đã sao chép mã cuộc vui');
  } catch {
    showToast('Không thể sao chép', 'error');
  }
});

copyShareLinkBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(shareLinkValue.value);
    showToast('Đã sao chép liên kết chia sẻ');
  } catch {
    showToast('Không thể sao chép', 'error');
  }
});

// ===== Delete Trip Modal =====
document.getElementById('share-delete-btn')?.addEventListener('click', () => {
  const trip = activeShareTrip;
  if (!trip) return;
  closeModal(shareDialog);
  openDeleteModal(trip);
});

document.getElementById('share-edit-btn')?.addEventListener('click', () => {
  if (!activeShareTrip) return;
  openTripPage(`/trip.html?code=${encodeURIComponent(activeShareTrip.trip_code)}`);
});

function openDeleteModal(trip) {
  pendingDeleteTrip = trip;
  deleteTripName.textContent = `"${trip.title}" (${trip.trip_code})`;
  openModal(deleteDialog);
}

confirmDeleteBtn.addEventListener('click', async () => {
  if (!pendingDeleteTrip) return;
  const target = pendingDeleteTrip;
  const done = startBusy(confirmDeleteBtn, 'Đang xóa');
  try {
    await apiDelete(`/api/trips/code/${encodeURIComponent(target.trip_code)}`);
    removeFromRecentViewed({ trip_id: target.trip_id, trip_code: target.trip_code });
    closeModal(deleteDialog);
    pendingDeleteTrip = null;

    allTrips = allTrips.filter((t) => {
      if (target.trip_id && t.trip_id) return t.trip_id !== target.trip_id;
      return t.trip_code !== target.trip_code;
    });
    await playLeave(tripsGrid.querySelector(`[data-trip-code="${CSS.escape(target.trip_code)}"]`));
    renderTrips();

    showToast('Đã xóa cuộc vui');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    done();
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
  syncAccountForms();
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
        availableFriends = [];
        availableGroups = [];
        friendsPickerLoaded = false;
        selectedFriendKeys.clear();
        friendsModule.reset();
        showToast('Đã đăng xuất');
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

// ===== Đổi email, mật khẩu =====
const emailForm = document.getElementById('email-form');
const passwordForm = document.getElementById('password-form');
const emailFields = document.getElementById('email-fields');
const emailFormNote = document.getElementById('email-form-note');

function syncAccountForms() {
  const hasPassword = Boolean(currentAccount?.has_password);
  emailForm.reset();
  passwordForm.reset();
  emailFields.disabled = !hasPassword;
  emailFormNote.textContent = hasPassword
    ? 'Sau khi đổi, đăng nhập Google bằng email cũ sẽ tạo tài khoản mới'
    : 'Hãy đặt mật khẩu trước khi đổi email';
  document.getElementById('password-summary').textContent = hasPassword
    ? 'Đổi mật khẩu'
    : 'Đặt mật khẩu';
  document.getElementById('current-password-group').hidden = !hasPassword;
  document.getElementById('current_password').required = hasPassword;
  accountEmailHint.textContent = currentAccount?.email || '';
}

async function submitAccountForm(button, url, body, message) {
  const done = startBusy(button, 'Đang lưu');
  try {
    const res = await apiPut(url, body);
    currentAccount = res.account;
    syncAccountForms();
    showToast(message);
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    done();
  }
}

emailForm.addEventListener('submit', (event) => {
  event.preventDefault();
  submitAccountForm(
    document.getElementById('save-email-btn'),
    '/api/auth/email',
    {
      email: document.getElementById('new_email').value,
      current_password: document.getElementById('email_password').value,
    },
    'Đã đổi email',
  );
});

passwordForm.addEventListener('submit', (event) => {
  event.preventDefault();
  submitAccountForm(
    document.getElementById('save-password-btn'),
    '/api/auth/password',
    {
      current_password: document.getElementById('current_password').value,
      new_password: document.getElementById('new_password').value,
      confirm_password: document.getElementById('confirm_password').value,
    },
    'Đã lưu mật khẩu',
  );
});

profileForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const done = startBusy(saveProfileBtn, 'Đang lưu');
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
    showToast('Đã lưu hồ sơ & ngân hàng VietQR');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    done();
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

  const done = startBusy(joinSubmitBtn, 'Đang mở');
  joinError.classList.add('hidden');
  try {
    await apiGet(`/api/trips/code/${encodeURIComponent(code)}`);
    openTripPage(`/trip.html?code=${encodeURIComponent(code)}`);
  } catch (err) {
    joinError.textContent = err.message || 'Không tìm thấy cuộc vui với mã này.';
    joinError.classList.remove('hidden');
  } finally {
    done();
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

function applyAuthViewState() {
  if (currentAccount) {
    heroGuestCta.classList.add('hidden');
    heroAuthCta.classList.remove('hidden');
    tripsGuestCard.classList.add('hidden');
    tripsGreeting.textContent = `Xin chào, ${currentAccount.display_name || currentAccount.email}`;
    fillProfileForm(currentAccount);
  } else {
    heroAuthCta.classList.add('hidden');
    heroGuestCta.classList.remove('hidden');
    tripsAuthArea.classList.add('hidden');
  }
}

const friendsModule = initFriendsModule({
  getAccount: () => currentAccount,
  openCreateTripWithPreset: (group) => openCreateTripModal(group),
  onDataChanged: ({ friends, groups }) => {
    if (!currentAccount) return;
    syncCreatePickerData(friends, groups);
  },
  showToast,
  openModal,
  closeModal,
  enhanceDialog,
});

// Reveal everything in one synchronous batch: header, skeleton removal and all content
function finishInitialHydration() {
  initialHydrationDone = true;
  document.documentElement.classList.remove('js-booting');
  renderHeader(currentAccount);
  homeLoadingSkeleton?.classList.add('hidden');
  tripsAuthSkeleton?.classList.add('hidden');
  revealElement(homeRealContent, true);
  if (currentAccount) {
    revealElement(tripsAuthArea);
  } else {
    revealElement(tripsGuestCard);
  }
  friendsModule.syncAuthVisibility({
    hydrated: true,
    account: currentAccount,
    revealFn: revealElement,
  });
  if (readRecentViewed().length > 0) {
    revealElement(recentViewedSection);
  }
}

async function loadAuthState() {
  const isInitial = !initialHydrationDone;
  let failure = null;

  if (isInitial) await ensureServerReady();

  try {
    const data = await apiGet('/api/auth/me');
    currentAccount = data.authenticated ? data.account : null;
  } catch (err) {
    currentAccount = null;
    failure = err;
  }
  authResolved = true;
  applyAuthViewState();

  const needTrips = Boolean(currentAccount) && activeTab === 'trips' && !tripsLoaded;
  const needFriends = Boolean(currentAccount) && activeTab === 'friends' && !friendsModule.isLoaded();

  if (isInitial) {
    // Keep header + skeletons up until trips/friends settle too; no second inline skeleton flash
    if (needTrips) {
      try {
        await fetchTripsData();
      } catch (err) {
        failure = failure || err;
      }
      tripsLoading.classList.add('hidden');
      renderTrips();
    }
    if (needFriends) {
      try {
        await friendsModule.fetchFriendsData();
      } catch (err) {
        failure = failure || err;
      }
    }
    await new Promise((resolve) => requestAnimationFrame(resolve));
    finishInitialHydration();
  } else {
    renderHeader(currentAccount);
    if (currentAccount) {
      revealElement(tripsAuthArea);
      if (needTrips) await loadTrips();
      if (needFriends) await friendsModule.loadFriends();
    } else {
      tripsAuthArea.classList.add('hidden');
      revealElement(tripsGuestCard);
    }
    friendsModule.syncAuthVisibility({
      hydrated: true,
      account: currentAccount,
      revealFn: revealElement,
    });
  }

  if (failure) showToast(failure.message || 'Không thể tải dữ liệu', 'error');

  if (currentAccount) {
    const params = new URLSearchParams(window.location.search);
    const openTarget = params.get('open');
    if (openTarget === 'profile' || openTarget === 'settings') {
      params.delete('open');
      const nextQuery = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}`);
      if (openTarget === 'profile') openProfileModal();
      else openSettingsModal();
    }
  }
}

// Init
populateBanks();
showAuthErrorFromUrl();
renderRecentViewed();
initRecentDragScroll();
switchTab(getTabFromUrl(), { pushUrl: false, animateIndicator: false });
loadAuthState();
