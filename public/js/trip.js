import { apiGet, apiPost, apiPut, apiPatch, apiDelete } from './api.js';
import { startBusy, playLeave } from './busy.js';
import { initThemeToggle } from './theme.js';
import { enhanceDialog, openModal, closeModal } from './dialog.js';
import { renderUserMenu } from './user-menu.js';
import { VIETNAM_BANKS, buildVietQrUrl, findBankByBin } from './banks.js';
import {
  calculateTripSummary,
  calculateItemTotal,
  formatVnd,
  toNumber,
} from './calculator.js';
import { compressReceiptImage } from './image-compress.js';
import { ensureServerReady } from './warmup.js';

const AUTO_SAVE_DELAY_MS = 1200;
const SPLIT_STORAGE_KEY = 'splitbill_trip_split_pct';
const RECENT_VIEWED_KEY = 'splitbill_recent_viewed_trips';
const DEFAULT_SPLIT_PCT = 62;
const MIN_SPLIT_PCT = 38;
const MAX_SPLIT_PCT = 76;

const VN_SURNAMES = new Set([
  'nguyen',
  'tran',
  'le',
  'pham',
  'hoang',
  'huynh',
  'phan',
  'vu',
  'vo',
  'dang',
  'bui',
  'do',
  'ho',
  'ngo',
  'duong',
  'ly',
  'dao',
  'doan',
  'vuong',
  'trinh',
  'dinh',
  'lam',
  'phung',
  'mai',
  'to',
  'ta',
  'truong',
  'cao',
  'luu',
  'chu',
  'quach',
  'trieu',
  'ha',
  'thai',
  'tong',
  'khong',
  'la',
  'kieu',
]);

const topbarEl = document.querySelector('header.topbar');
const tripTitle = document.getElementById('trip-title');
const editTripTitleBtn = document.getElementById('edit-trip-title-btn');
const editTripTitleForm = document.getElementById('edit-trip-title-form');
const editTripTitleInput = document.getElementById('edit-trip-title-input');
const tripTitleWrap = editTripTitleBtn?.closest('.trip-title-wrap') || null;
const tripCodePill = document.getElementById('trip-code-pill');
const roleBadge = document.getElementById('role-badge');
const openShareBtn = document.getElementById('open-share-btn');
const themeToggleBtn = document.getElementById('theme-toggle');
const headerAuth = document.getElementById('header-auth');

const loadingCard = document.getElementById('loading-card');
const errorCard = document.getElementById('error-card');
const errorMessage = document.getElementById('error-message');
const tripContent = document.getElementById('trip-content');

const tripUpdated = document.getElementById('trip-updated');
const readonlyNotice = document.getElementById('readonly-notice');

const tripGrid = document.getElementById('trip-grid');
const splitResizer = document.getElementById('split-resizer');

const saveStatusBadge = document.getElementById('save-status-badge');
const retrySaveBtn = document.getElementById('retry-save-btn');
const expenseSearchInput = document.getElementById('expense-search-input');
const payerFilterSelect = document.getElementById('payer-filter-select');
const consumerFilterSelect = document.getElementById('consumer-filter-select');
const filterSummary = document.getElementById('filter-summary');
const filterSummaryText = document.getElementById('filter-summary-text');
const clearFilterBtn = document.getElementById('clear-filter-btn');
const expenseTbody = document.getElementById('expense-tbody');
const tableActionsBar = document.getElementById('table-actions-bar');
const addItemRowBtn = document.getElementById('add-item-row-btn');
const addPayerRowBtn = document.getElementById('add-payer-row-btn');
const tableHelperNote = document.getElementById('table-helper-note');

const consumerPopover = document.getElementById('consumer-popover');
const popoverSelectAllBtn = document.getElementById('popover-select-all');
const popoverSelectNoneBtn = document.getElementById('popover-select-none');
const popoverSelectInvertBtn = document.getElementById('popover-select-invert');
const popoverMembersList = document.getElementById('popover-members-list');

const memberCount = document.getElementById('member-count');
const statsMetaBar = document.getElementById('stats-meta-bar');
const settlementTbody = document.getElementById('settlement-tbody');
const settlementTfoot = document.getElementById('settlement-tfoot');
const addMemberForm = document.getElementById('add-member-form');
const newMemberInput = document.getElementById('new-member-input');
const addMemberBtn = document.getElementById('add-member-btn');
const tripFriendsPicker = document.getElementById('trip-friends-picker');
const tripFriendsList = document.getElementById('trip-friends-list');
const transfersContainer = document.getElementById('transfers-container');

const shareDialog = enhanceDialog(document.getElementById('share-dialog'));
const sharePermViewBtn = document.getElementById('share-perm-view');
const sharePermEditBtn = document.getElementById('share-perm-edit');
const shareCodeValue = document.getElementById('share-code-value');
const shareLinkValue = document.getElementById('share-link-value');
const copyShareCodeBtn = document.getElementById('copy-share-code-btn');
const copyShareLinkBtn = document.getElementById('copy-share-link-btn');

const memberBankDialog = enhanceDialog(
  document.getElementById('member-bank-dialog'),
);
const memberBankForm = document.getElementById('member-bank-form');
const memberBankName = document.getElementById('member-bank-name');
const memberBankBin = document.getElementById('member-bank-bin');
const memberBankAccount = document.getElementById('member-bank-account');
const memberBankOwner = document.getElementById('member-bank-owner');
const memberBankSubmit = document.getElementById('member-bank-submit');

const breakdownDialog = enhanceDialog(
  document.getElementById('member-breakdown-dialog'),
);
const breakdownDialogTitle = document.getElementById('breakdown-dialog-title');
const detailMemberAvatar = document.getElementById('detail-member-avatar');
const detailOwnerBadge = document.getElementById('detail-owner-badge');
const detailLinkedBadge = document.getElementById('detail-linked-badge');
const breakdownList = document.getElementById('breakdown-list');
const breakdownTotalVal = document.getElementById('breakdown-total-val');
const detailEditBankBtn = document.getElementById('detail-edit-bank-btn');
const detailDeleteMemberBtn = document.getElementById('detail-delete-member-btn');
const detailBankInfo = document.getElementById('detail-bank-info');
const detailFriendBox = document.getElementById('detail-friend-box');

const vietQrDialog = enhanceDialog(document.getElementById('vietqr-dialog'));
const qrTransferRoute = document.getElementById('qr-transfer-route');
const qrTransferMissing = document.getElementById('qr-transfer-missing');
const qrTransferPlate = document.getElementById('qr-transfer-plate');
const qrTransferImg = document.getElementById('qr-transfer-img');
const qrBankLabel = document.getElementById('qr-bank-label');
const qrAccountLabel = document.getElementById('qr-account-label');
const qrOwnerRow = document.getElementById('qr-owner-row');
const qrOwnerLabel = document.getElementById('qr-owner-label');
const qrAmountLabel = document.getElementById('qr-amount-label');
const markTransferDoneBtn = document.getElementById('mark-transfer-done-btn');

const openReceiptScanBtn = document.getElementById('open-receipt-scan-btn');
const receiptScanDialog = enhanceDialog(
  document.getElementById('receipt-scan-dialog'),
);
const receiptMinimizeBtn = document.getElementById('receipt-minimize-btn');
const receiptCancelBtn = document.getElementById('receipt-cancel-btn');
const receiptMiniWidget = document.getElementById('receipt-mini-widget');
const receiptMiniRing = document.getElementById('receipt-mini-ring');
const receiptMiniPercent = document.getElementById('receipt-mini-percent');
const receiptMiniTitle = document.getElementById('receipt-mini-title');
const receiptMiniSub = document.getElementById('receipt-mini-sub');
const receiptFileInput = document.getElementById('receipt-file-input');
const receiptDropzone = document.getElementById('receipt-dropzone');
const receiptReviewGrid = document.getElementById('receipt-review-grid');
const receiptPreviewImg = document.getElementById('receipt-preview-img');
const receiptThumbsBar = document.getElementById('receipt-thumbs-bar');
const receiptAddMoreBtn = document.getElementById('receipt-add-more-btn');
const receiptPickAnotherBtn = document.getElementById(
  'receipt-pick-another-btn',
);
const receiptScanningState = document.getElementById('receipt-scanning-state');
const receiptScanningText = document.getElementById('receipt-scanning-text');
const receiptScanError = document.getElementById('receipt-scan-error');
const receiptResultsPane = document.getElementById('receipt-results-pane');
const scanStoreInput = document.getElementById('scan-store-input');
const scanPayerSelect = document.getElementById('scan-payer-select');
const scanPrintedTotal = document.getElementById('scan-printed-total');
const scanComputedTotal = document.getElementById('scan-computed-total');
const scanMismatchBanner = document.getElementById('scan-mismatch-banner');
const scanMismatchText = document.getElementById('scan-mismatch-text');
const rescanProBtn = document.getElementById('rescan-pro-btn');
const scanItemsTbody = document.getElementById('scan-items-tbody');
const scanAddRowBtn = document.getElementById('scan-add-row-btn');
const scanApplyBtn = document.getElementById('scan-apply-btn');

const receiptViewerDialog = enhanceDialog(
  document.getElementById('receipt-viewer-dialog'),
);
const receiptViewerTitle = document.getElementById('receipt-viewer-title');
const receiptViewerFrame = document.getElementById('receipt-viewer-frame');
const receiptViewerImg = document.getElementById('receipt-viewer-img');
const receiptViewerLink = document.getElementById('receipt-viewer-link');
const receiptViewerNav = document.getElementById('receipt-viewer-nav');
const viewerPrevBtn = document.getElementById('viewer-prev-btn');
const viewerPageLabel = document.getElementById('viewer-page-label');
const viewerNextBtn = document.getElementById('viewer-next-btn');
const viewerZoomOutBtn = document.getElementById('viewer-zoom-out');
const viewerZoomResetBtn = document.getElementById('viewer-zoom-reset');
const viewerZoomInBtn = document.getElementById('viewer-zoom-in');

const toastEl = document.getElementById('toast');
const claimIdentityBar = document.getElementById('claim-identity-bar');
const claimMemberSelect = document.getElementById('claim-member-select');
const claimMemberBtn = document.getElementById('claim-member-btn');
const detailClaimBox = document.getElementById('detail-claim-box');

let toastTimer = null;
let currentAccount = null;
let currentCode = '';
let currentTrip = null;
let currentSummary = null;
let tableRows = [];
let memberDisplayNames = new Map();
let activePayerFilterId = '';
let activeConsumerFilterId = '';
let activeSearchQuery = '';

let autoSaveTimer = null;
let isSaving = false;
let dirtyWhileSaving = false;
let hasUnsavedChanges = false;

let activePopoverItemId = null;
let activePopoverTrigger = null;

let editingMemberBankId = null;
let activeDetailMember = null;
let activeTransfer = null;
let activeQrPayload = { account: '', amount: '' };
let permSyncTimer = null;
let lastConfirmedPerm = null;
let hasRevealedTrip = false;

initThemeToggle(themeToggleBtn);

function makeId(prefix) {
  return `${prefix}_${Math.random().toString(16).slice(2, 10)}`;
}

function showToast(message, type = 'ok') {
  toastEl.textContent = String(message || '').trim().replace(/\.+$/, '');
  toastEl.className = `toast ${type}`;
  try {
    if (
      typeof toastEl.showPopover === 'function' &&
      !toastEl.matches(':popover-open')
    ) {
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
          if (
            typeof toastEl.hidePopover === 'function' &&
            toastEl.matches(':popover-open')
          ) {
            toastEl.hidePopover();
          }
        } catch {
          // Ignore
        }
      }
    }, 220);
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

function getTodayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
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

// ===== Thousand-Separator Number Formatting (1.000 / -1.800) =====
function formatNumberDots(value) {
  if (value === undefined || value === null || value === '' || value === 0)
    return '';
  const num = Number(value);
  if (!Number.isFinite(num) || num === 0) return '';
  const isNegative = num < 0;
  const absStr = String(Math.abs(num));
  const [intPart, decPart] = absStr.split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${isNegative ? '-' : ''}${formattedInt}${decPart ? `,${decPart}` : ''}`;
}

function formatRawNumericInput(rawStr) {
  const text = String(rawStr || '');
  const trimmed = text.trim();
  if (!trimmed) return { formatted: '', numeric: 0 };
  if (trimmed === '-') return { formatted: '-', numeric: 0 };

  const isNegative = trimmed.startsWith('-');
  const unsigned = trimmed.replace(/[^0-9,]/g, '');
  if (!unsigned) return { formatted: isNegative ? '-' : '', numeric: 0 };

  const commaIdx = unsigned.indexOf(',');
  let intDigits = commaIdx >= 0 ? unsigned.slice(0, commaIdx) : unsigned;
  const decDigits =
    commaIdx >= 0 ? unsigned.slice(commaIdx + 1).replace(/,/g, '') : '';

  intDigits = intDigits.replace(/^0+(?=\d)/, '');
  if (!intDigits) intDigits = '0';

  const formattedInt = intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const formatted = `${isNegative ? '-' : ''}${formattedInt}${commaIdx >= 0 ? `,${decDigits}` : ''}`;
  const numeric = parseNumberDots(formatted);
  return { formatted, numeric };
}

function parseNumberDots(str) {
  const cleaned = String(str || '')
    .trim()
    .replace(/\./g, '')
    .replace(/,/g, '.')
    .replace(/[^0-9.-]/g, '');
  if (!cleaned || cleaned === '-') return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : 0;
}

function countMeaningfulChars(str, endIdx) {
  let count = 0;
  for (let i = 0; i < endIdx && i < str.length; i += 1) {
    if (/[0-9,-]/.test(str[i])) count += 1;
  }
  return count;
}

function findCaretForMeaningfulCount(formatted, targetCount) {
  if (targetCount <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < formatted.length; i += 1) {
    if (/[0-9,-]/.test(formatted[i])) {
      seen += 1;
      if (seen === targetCount) return i + 1;
    }
  }
  return formatted.length;
}

// ===== Smart Vietnamese Short Name Resolver =====
function parseMemberNameParts(fullName) {
  const clean = String(fullName || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean)
    return { full: 'Thành viên', base: 'Thành viên', disambig: 'Thành viên' };

  const parts = clean.split(' ');
  if (parts.length === 1) {
    return { full: clean, base: clean, disambig: clean };
  }

  const firstNorm = normalizeSearch(parts[0]);
  const secondNorm = normalizeSearch(parts[1]);

  // Standard Vietnamese order: Surname Middle Given (e.g. "Nguyễn Văn An")
  if (VN_SURNAMES.has(firstNorm)) {
    const base = parts[parts.length - 1];
    const disambig = `${parts[parts.length - 2]} ${base}`;
    return { full: clean, base, disambig };
  }

  // Reversed Google OAuth order: Given Surname Middle (e.g. "Cường Đỗ Đức")
  if (VN_SURNAMES.has(secondNorm)) {
    const base = parts[0];
    const disambig =
      parts.length >= 3 ? `${parts[parts.length - 1]} ${base}` : clean;
    return { full: clean, base, disambig };
  }

  const base = parts[parts.length - 1];
  const disambig = `${parts[parts.length - 2]} ${base}`;
  return { full: clean, base, disambig };
}

function buildMemberDisplayNameMap(members) {
  const parsed = members.map((m) => ({
    id: m.id,
    ...parseMemberNameParts(m.name),
  }));

  const baseCounts = new Map();
  parsed.forEach((p) => {
    const key = normalizeSearch(p.base);
    baseCounts.set(key, (baseCounts.get(key) || 0) + 1);
  });

  const disambigCounts = new Map();
  parsed.forEach((p) => {
    const key = normalizeSearch(p.disambig);
    disambigCounts.set(key, (disambigCounts.get(key) || 0) + 1);
  });

  const map = new Map();
  parsed.forEach((p) => {
    if ((baseCounts.get(normalizeSearch(p.base)) || 0) <= 1) {
      map.set(p.id, p.base);
    } else if ((disambigCounts.get(normalizeSearch(p.disambig)) || 0) <= 1) {
      map.set(p.id, p.disambig);
    } else {
      map.set(p.id, p.full);
    }
  });
  return map;
}

function getMemberShortName(memberId) {
  if (memberDisplayNames.has(memberId)) return memberDisplayNames.get(memberId);
  const member = getMemberById(memberId);
  return member ? parseMemberNameParts(member.name).base : 'Chưa rõ';
}

// ===== Undo / Redo History & Textarea Auto-Resize =====
const MAX_UNDO_STEPS = 50;
let undoStack = [];
let redoStack = [];

function cloneTableRows(rows) {
  return (Array.isArray(rows) ? rows : []).map((row) => {
    if (row.type === 'item') {
      const cloned = {
        ...row,
        consumers: Array.isArray(row.consumers) ? [...row.consumers] : [],
      };
      if (row.weights && typeof row.weights === 'object') {
        cloned.weights = { ...row.weights };
      }
      return cloned;
    }
    return { ...row };
  });
}

function pushUndoSnapshot(snapshot = null) {
  if (!canUserEdit()) return;
  const entry = snapshot || cloneTableRows(tableRows);
  undoStack.push(entry);
  if (undoStack.length > MAX_UNDO_STEPS) {
    undoStack.shift();
  }
  redoStack = [];
}

function attachInputUndoTracker(inputEl) {
  let focusSnapshot = null;
  let pushedForFocus = false;
  inputEl.addEventListener('focus', () => {
    focusSnapshot = cloneTableRows(tableRows);
    pushedForFocus = false;
  });
  inputEl.addEventListener('input', () => {
    if (!pushedForFocus && focusSnapshot) {
      pushUndoSnapshot(focusSnapshot);
      pushedForFocus = true;
    }
  });
  inputEl.addEventListener('blur', () => {
    focusSnapshot = null;
    pushedForFocus = false;
  });
}

function performUndo() {
  if (!canUserEdit() || undoStack.length === 0) return;
  redoStack.push(cloneTableRows(tableRows));
  tableRows = undoStack.pop();
  closeConsumerPopover();
  renderExpenseTable();
  recomputeLiveSummary();
  scheduleAutoSave();
  showToast('Đã hoàn tác');
}

function performRedo() {
  if (!canUserEdit() || redoStack.length === 0) return;
  undoStack.push(cloneTableRows(tableRows));
  tableRows = redoStack.pop();
  closeConsumerPopover();
  renderExpenseTable();
  recomputeLiveSummary();
  scheduleAutoSave();
  showToast('Đã làm lại');
}

// Nút Hoàn tác và mũi tên sắp xếp trên mobile (mobile.js) gửi sự kiện vào đây
expenseTbody.addEventListener('expense-undo', () => {
  if (undoStack.length === 0) {
    showToast('Không có gì để hoàn tác');
    return;
  }
  performUndo();
});

expenseTbody.addEventListener('expense-redo', () => {
  if (redoStack.length === 0) {
    showToast('Không có gì để làm lại');
    return;
  }
  performRedo();
});

// Giữ và kéo trên điện thoại: chuyển dòng tới ngay trước beforeId (null là cuối bảng)
expenseTbody.addEventListener('row-drop', (event) => {
  if (!canUserEdit() || hasActiveExpenseFilter()) return;
  const { id, beforeId } = event.detail;
  const from = tableRows.findIndex((r) => r.id === id);
  if (from < 0 || id === beforeId) return;
  let to = beforeId ? tableRows.findIndex((r) => r.id === beforeId) : tableRows.length;
  if (to < 0) return;
  if (to > from) to -= 1;
  if (to === from) return;
  pushUndoSnapshot();
  const [moved] = tableRows.splice(from, 1);
  tableRows.splice(to, 0, moved);
  renderExpenseTable();
  recomputeLiveSummary();
  scheduleAutoSave();
});

function autoResizeTextarea(el) {
  if (!el) return;
  el.style.height = 'auto';
  // Cộng thêm viền, nếu không dòng cuối bị cắt mất vài pixel
  const border = el.offsetHeight - el.clientHeight;
  el.style.height = `${Math.max(34, el.scrollHeight + border)}px`;
}

function resizeAllItemTextareas() {
  expenseTbody.querySelectorAll('textarea.cell-textarea').forEach((el) => {
    autoResizeTextarea(el);
  });
}

// Bảng đổi bề rộng (thu cửa sổ, xoay máy, hiện lại tab) thì tính lại chiều cao ô tên
let itemTableWidth = 0;
new ResizeObserver(([entry]) => {
  const width = Math.round(entry.contentRect.width);
  if (!width || width === itemTableWidth) return;
  itemTableWidth = width;
  requestAnimationFrame(resizeAllItemTextareas);
}).observe(expenseTbody.closest('table'));
document.fonts.ready.then(resizeAllItemTextareas);

document.addEventListener('keydown', (event) => {
  if (!canUserEdit()) return;
  if (document.querySelector('dialog[open]')) return;
  const activeEl = document.activeElement;
  if (activeEl === expenseSearchInput || activeEl === newMemberInput) return;

  const isMod = event.ctrlKey || event.metaKey;
  if (!isMod || event.altKey) return;

  const key = String(event.key || '').toLowerCase();
  if (key === 'z' && !event.shiftKey) {
    if (undoStack.length === 0) return;
    event.preventDefault();
    performUndo();
  } else if (key === 'y' || (key === 'z' && event.shiftKey)) {
    if (redoStack.length === 0) return;
    event.preventDefault();
    performRedo();
  }
});

// ===== Split Pane Resizer =====
function applySplitPct(pct) {
  const clamped = Math.max(MIN_SPLIT_PCT, Math.min(MAX_SPLIT_PCT, pct));
  tripGrid.style.setProperty('--split-left', `${clamped}%`);
  return clamped;
}

function initSplitResizer() {
  const savedRaw = Number(localStorage.getItem(SPLIT_STORAGE_KEY));
  const initialPct =
    Number.isFinite(savedRaw) &&
    savedRaw >= MIN_SPLIT_PCT &&
    savedRaw <= MAX_SPLIT_PCT
      ? savedRaw
      : DEFAULT_SPLIT_PCT;
  applySplitPct(initialPct);

  let activePointerId = null;

  splitResizer.addEventListener('pointerdown', (event) => {
    if (window.innerWidth < 1024) return;
    activePointerId = event.pointerId;
    splitResizer.setPointerCapture(event.pointerId);
    document.body.classList.add('is-resizing');
  });

  splitResizer.addEventListener('pointermove', (event) => {
    if (activePointerId !== event.pointerId) return;
    const rect = tripGrid.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((event.clientX - rect.left) / rect.width) * 100;
    const clamped = applySplitPct(pct);
    localStorage.setItem(
      SPLIT_STORAGE_KEY,
      String(Math.round(clamped * 10) / 10),
    );
    resizeAllItemTextareas();
  });

  const endDrag = (event) => {
    if (activePointerId !== event.pointerId) return;
    activePointerId = null;
    document.body.classList.remove('is-resizing');
    resizeAllItemTextareas();
  };

  splitResizer.addEventListener('pointerup', endDrag);
  splitResizer.addEventListener('pointercancel', endDrag);

  splitResizer.addEventListener('dblclick', () => {
    const resetPct = applySplitPct(DEFAULT_SPLIT_PCT);
    localStorage.setItem(SPLIT_STORAGE_KEY, String(resetPct));
    resizeAllItemTextareas();
  });

  splitResizer.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const current =
      Number(localStorage.getItem(SPLIT_STORAGE_KEY)) || DEFAULT_SPLIT_PCT;
    const next = applySplitPct(current + (event.key === 'ArrowRight' ? 2 : -2));
    localStorage.setItem(SPLIT_STORAGE_KEY, String(Math.round(next * 10) / 10));
    resizeAllItemTextareas();
  });
}

initSplitResizer();

function populateBankSelect(selectEl) {
  selectEl.replaceChildren();
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = 'Chọn ngân hàng';
  selectEl.appendChild(placeholder);
  VIETNAM_BANKS.forEach((bank) => {
    const opt = document.createElement('option');
    opt.value = bank.bin;
    opt.textContent = `${bank.name} (${bank.code})`;
    selectEl.appendChild(opt);
  });
}

document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
  btn.addEventListener('click', () => closeModal(btn.closest('dialog')));
});

function renderHeader(account) {
  const returnTo = encodeURIComponent(
    `${window.location.pathname}${window.location.search}`,
  );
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
  topbarEl?.classList.remove('is-loading');
}

function showError(msg) {
  loadingCard.classList.add('hidden');
  tripContent.classList.add('hidden');
  errorMessage.textContent = msg;
  errorCard.classList.remove('hidden');
  errorCard.classList.remove('reveal-fade-in');
  void errorCard.offsetWidth;
  errorCard.classList.add('reveal-fade-in');
}

function getMembers() {
  return Array.isArray(currentTrip?.data?.members)
    ? currentTrip.data.members
    : [];
}

function getMemberById(memberId) {
  return getMembers().find((m) => m.id === memberId) || null;
}

function getValidMemberIdSet() {
  return new Set(getMembers().map((m) => m.id));
}

function getValidConsumers(item) {
  const validSet = getValidMemberIdSet();
  const seen = new Set();
  const result = [];
  const raw = Array.isArray(item?.consumers) ? item.consumers : [];
  for (const id of raw) {
    if (validSet.has(id) && !seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  }
  return result;
}

function canUserEdit() {
  return Boolean(currentTrip?.access?.canEdit);
}

// ===== Save Status & Auto-Save (1.2s debounce) =====
function setSaveStatus(state) {
  if (!canUserEdit()) {
    saveStatusBadge.classList.add('hidden');
    retrySaveBtn.classList.add('hidden');
    return;
  }

  saveStatusBadge.classList.remove('hidden');
  if (state === 'dirty') {
    saveStatusBadge.className = 'save-status-badge dirty';
    saveStatusBadge.textContent = 'Chưa lưu...';
    retrySaveBtn.classList.add('hidden');
  } else if (state === 'saving') {
    saveStatusBadge.className = 'save-status-badge saving';
    saveStatusBadge.textContent = 'Đang lưu...';
    retrySaveBtn.classList.add('hidden');
  } else if (state === 'error') {
    saveStatusBadge.className = 'save-status-badge error';
    saveStatusBadge.textContent = 'Lỗi lưu';
    retrySaveBtn.classList.remove('hidden');
  } else {
    saveStatusBadge.className = 'save-status-badge ok';
    saveStatusBadge.textContent = 'Đã lưu';
    retrySaveBtn.classList.add('hidden');
  }
}

function syncTripUpdatedLabel() {
  const updatedText = formatDateTime(currentTrip?.updated_at);
  tripUpdated.textContent = updatedText ? `Cập nhật ${updatedText}` : '';
}

function scheduleAutoSave() {
  if (!currentTrip || !canUserEdit()) return;
  hasUnsavedChanges = true;
  if (isSaving) {
    dirtyWhileSaving = true;
    setSaveStatus('saving');
    return;
  }
  setSaveStatus('dirty');
  clearTimeout(autoSaveTimer);
  autoSaveTimer = setTimeout(() => {
    flushAutoSave();
  }, AUTO_SAVE_DELAY_MS);
}

async function flushAutoSave({ silent = false } = {}) {
  clearTimeout(autoSaveTimer);
  autoSaveTimer = null;

  if (!currentTrip || !canUserEdit()) return true;
  if (isSaving) {
    dirtyWhileSaving = true;
    return false;
  }

  isSaving = true;
  dirtyWhileSaving = false;
  setSaveStatus('saving');

  currentTrip.data.bills = tableRowsToBills(tableRows);
  const payload = currentTrip.data;

  try {
    const res = await apiPut(
      `/api/trips/code/${encodeURIComponent(currentTrip.trip_code)}/data`,
      payload,
    );
    if (res?.trip?.updated_at) {
      currentTrip.updated_at = res.trip.updated_at;
    }
    if (Array.isArray(res?.trip?.member_account_ids)) {
      currentTrip.member_account_ids = res.trip.member_account_ids;
    }
    syncTripUpdatedLabel();
    hasUnsavedChanges = dirtyWhileSaving;
    setSaveStatus(dirtyWhileSaving ? 'dirty' : 'ok');
    return true;
  } catch (err) {
    hasUnsavedChanges = true;
    setSaveStatus('error');
    if (!silent) showToast(err.message || 'Không thể lưu thay đổi', 'error');
    return false;
  } finally {
    isSaving = false;
    if (dirtyWhileSaving) {
      dirtyWhileSaving = false;
      scheduleAutoSave();
    }
  }
}

async function persistImmediate(nextData, successMessage) {
  if (!currentTrip || !canUserEdit()) return false;
  clearTimeout(autoSaveTimer);
  autoSaveTimer = null;

  if (isSaving) {
    showToast('Đang lưu, vui lòng chờ', 'error');
    return false;
  }

  isSaving = true;
  setSaveStatus('saving');
  try {
    const res = await apiPut(
      `/api/trips/code/${encodeURIComponent(currentTrip.trip_code)}/data`,
      nextData,
    );
    currentTrip = res.trip;
    tableRows = billsToTableRows(currentTrip?.data?.bills);
    hasUnsavedChanges = false;
    dirtyWhileSaving = false;
    setSaveStatus('ok');
    renderAll();
    if (successMessage) showToast(successMessage);
    return true;
  } catch (err) {
    setSaveStatus('error');
    showToast(err.message || 'Không thể lưu thay đổi', 'error');
    return false;
  } finally {
    isSaving = false;
  }
}

retrySaveBtn.addEventListener('click', () => {
  flushAutoSave();
});

window.addEventListener('beforeunload', (event) => {
  if (hasUnsavedChanges || isSaving) {
    event.preventDefault();
    event.returnValue = '';
  }
});

// ===== Flat Table Rows <-> bills[] Conversion =====
function getBillReceiptFileIds(obj) {
  const result = [];
  const seen = new Set();
  const pushId = (raw) => {
    const id = String(raw || '').trim();
    if (!id || seen.has(id)) return;
    seen.add(id);
    result.push(id);
  };
  if (Array.isArray(obj?.receipt_file_ids)) {
    obj.receipt_file_ids.forEach(pushId);
  }
  pushId(obj?.receipt_file_id);
  return result;
}

function billsToTableRows(bills) {
  const list = Array.isArray(bills) ? bills : [];
  const rows = [];

  list.forEach((bill) => {
    const items = Array.isArray(bill?.items) ? bill.items : [];
    items.forEach((item) => {
      rows.push({
        type: 'item',
        id: item.id || makeId('item'),
        name: String(item.name || ''),
        unit_price: toNumber(item.unit_price, 0),
        quantity:
          item.quantity === undefined ||
          item.quantity === null ||
          item.quantity === ''
            ? 1
            : toNumber(item.quantity, 1),
        discount: toNumber(item.discount, 0),
        note: String(item.note || ''),
        consumers: Array.isArray(item.consumers) ? [...item.consumers] : [],
        weights:
          item.weights && typeof item.weights === 'object'
            ? { ...item.weights }
            : undefined,
      });
    });

    const payerId = String(bill?.payer_id || '').trim();
    if (payerId) {
      const receiptIds = getBillReceiptFileIds(bill);
      rows.push({
        type: 'payer',
        id: bill.id || makeId('bill'),
        payer_id: payerId,
        store_name: String(bill.store_name || ''),
        bill_date: String(bill.bill_date || bill.date || ''),
        extra_discount: toNumber(bill.extra_discount, 0),
        extra_fee: toNumber(bill.extra_fee, 0),
        note: String(bill.note || ''),
        receipt_file_id: receiptIds[0] || '',
        receipt_file_ids: receiptIds,
      });
    }
  });

  return rows;
}

function tableRowsToBills(rows) {
  const bills = [];
  let pendingItems = [];

  for (const row of rows) {
    if (row.type === 'item') {
      const itemObj = {
        id: row.id,
        name: String(row.name || '').trim(),
        unit_price: toNumber(row.unit_price, 0),
        quantity: toNumber(row.quantity, 1),
        discount: toNumber(row.discount, 0),
        note: String(row.note || ''),
        consumers: Array.isArray(row.consumers) ? [...row.consumers] : [],
      };
      if (row.weights && typeof row.weights === 'object') {
        itemObj.weights = { ...row.weights };
      }
      pendingItems.push(itemObj);
    } else if (row.type === 'payer') {
      const billObj = {
        id: row.id,
        payer_id: String(row.payer_id || '').trim(),
        store_name: String(row.store_name || ''),
        bill_date: String(row.bill_date || ''),
        extra_discount: toNumber(row.extra_discount, 0),
        extra_fee: toNumber(row.extra_fee, 0),
        note: String(row.note || ''),
        items: pendingItems,
      };
      const receiptIds = getBillReceiptFileIds(row);
      if (receiptIds.length > 0) {
        billObj.receipt_file_id = receiptIds[0];
        if (receiptIds.length > 1) {
          billObj.receipt_file_ids = receiptIds;
        }
      }
      bills.push(billObj);
      pendingItems = [];
    }
  }

  if (pendingItems.length > 0) {
    bills.push({
      id: 'bill_draft_tail',
      payer_id: '',
      store_name: '',
      bill_date: '',
      extra_discount: 0,
      extra_fee: 0,
      note: '',
      items: pendingItems,
    });
  }

  return bills;
}

function computeClusterStats() {
  const stats = new Map();
  let clusterSum = 0;
  let clusterCount = 0;

  for (const row of tableRows) {
    if (row.type === 'item') {
      clusterSum += calculateItemTotal(row);
      clusterCount += 1;
    } else if (row.type === 'payer') {
      stats.set(row.id, {
        subtotal:
          clusterSum +
          toNumber(row.extra_discount, 0) +
          Math.max(0, toNumber(row.extra_fee, 0)),
        itemsSubtotal: clusterSum,
        itemCount: clusterCount,
      });
      clusterSum = 0;
      clusterCount = 0;
    }
  }

  return stats;
}

function renderStatsMetaBar() {
  statsMetaBar.replaceChildren();

  if (currentSummary.unassignedItemsCount > 0) {
    const warnBadge = document.createElement('span');
    warnBadge.className = 'badge warn';
    warnBadge.textContent = `${currentSummary.unassignedItemsCount} chưa chọn người ăn`;
    statsMetaBar.appendChild(warnBadge);
    statsMetaBar.classList.remove('hidden');
  } else {
    statsMetaBar.classList.add('hidden');
  }
}

function recomputeLiveSummary() {
  currentTrip.data.bills = tableRowsToBills(tableRows);
  currentSummary = calculateTripSummary(currentTrip.data);

  renderStatsMetaBar();
  updateFilterSummaryBanner();
  renderSettlementTable();
  renderTransfers();
}

function updatePayerSubtotalsInDom() {
  const clusterStats = computeClusterStats();
  clusterStats.forEach((info, payerRowId) => {
    const subtotalEl = expenseTbody.querySelector(
      `[data-payer-subtotal="${payerRowId}"]`,
    );
    if (subtotalEl) subtotalEl.textContent = formatVnd(info.subtotal);
    const countEl = expenseTbody.querySelector(
      `[data-payer-count="${payerRowId}"]`,
    );
    if (countEl) countEl.textContent = `${info.itemCount} dòng`;
  });
}

function formatConsumerSummaryLabel(item) {
  const members = getMembers();
  const validConsumers = getValidConsumers(item);
  if (validConsumers.length === 0) return 'Chưa chọn';
  if (members.length > 0 && validConsumers.length === members.length) {
    return `Tất cả (${members.length})`;
  }
  const names = validConsumers
    .map((id) => getMemberShortName(id))
    .filter(Boolean);
  if (names.length <= 2) return names.join(', ');
  return `${names[0]}, ${names[1]} +${names.length - 2}`;
}

function updateRowConsumerButtonInDom(item) {
  const btn = expenseTbody.querySelector(
    `[data-consumer-trigger="${item.id}"]`,
  );
  if (!btn) return;
  const labelSpan = btn.querySelector('.consumer-trigger-label');
  const validConsumers = getValidConsumers(item);
  if (labelSpan) labelSpan.textContent = formatConsumerSummaryLabel(item);
  btn.classList.toggle('is-empty', validConsumers.length === 0);

  const tr = btn.closest('tr');
  if (tr) {
    const itemTotal = calculateItemTotal(item);
    tr.classList.toggle(
      'row-unassigned',
      validConsumers.length === 0 && itemTotal !== 0,
    );
  }
}

// ===== Search + Payer & Consumer Dropdown Filters =====
function hasActiveExpenseFilter() {
  return Boolean(
    activePayerFilterId || activeConsumerFilterId || activeSearchQuery.trim(),
  );
}

function isItemVisibleByFilter(row, ownerPayerId) {
  if (activePayerFilterId && ownerPayerId !== activePayerFilterId) {
    return false;
  }
  if (
    activeConsumerFilterId &&
    !getValidConsumers(row).includes(activeConsumerFilterId)
  ) {
    return false;
  }
  if (activeSearchQuery.trim()) {
    const q = normalizeSearch(activeSearchQuery);
    const haystack = normalizeSearch(`${row.name || ''} ${row.note || ''}`);
    if (!haystack.includes(q)) return false;
  }
  return true;
}

function updateFilterSummaryBanner() {
  if (!hasActiveExpenseFilter() || !currentSummary) {
    filterSummary.classList.add('hidden');
    return;
  }

  const parts = [];
  if (activePayerFilterId) {
    parts.push(`Người thanh toán: ${getMemberShortName(activePayerFilterId)}`);
  }
  if (activeConsumerFilterId) {
    const summaryMember = currentSummary.members.find(
      (m) => m.id === activeConsumerFilterId,
    );
    if (summaryMember) {
      parts.push(
        `Người dùng: ${getMemberShortName(summaryMember.id)} (${formatVnd(summaryMember.consumed)})`,
      );
    }
  }
  if (activeSearchQuery.trim()) {
    parts.push(`Từ khóa "${activeSearchQuery.trim()}"`);
  }

  filterSummaryText.textContent = `Đang lọc: ${parts.join(' - ')}`;
  filterSummary.classList.remove('hidden');
}

function populateMemberFilterSelect(selectEl, placeholderText, selectedId) {
  const members = getMembers();
  selectEl.replaceChildren();
  const allOpt = document.createElement('option');
  allOpt.value = '';
  allOpt.textContent = placeholderText;
  selectEl.appendChild(allOpt);

  members.forEach((m) => {
    const opt = document.createElement('option');
    opt.value = m.id;
    opt.textContent = getMemberShortName(m.id);
    if (m.id === selectedId) opt.selected = true;
    selectEl.appendChild(opt);
  });

  selectEl.value = selectedId;
}

function renderFilterDropdown() {
  const members = getMembers();
  if (
    activePayerFilterId &&
    !members.some((m) => m.id === activePayerFilterId)
  ) {
    activePayerFilterId = '';
  }
  if (
    activeConsumerFilterId &&
    !members.some((m) => m.id === activeConsumerFilterId)
  ) {
    activeConsumerFilterId = '';
  }

  // Mục đầu là nhãn của ô, để nguyên nghĩa là tất cả
  populateMemberFilterSelect(
    payerFilterSelect,
    'Người thanh toán',
    activePayerFilterId,
  );
  populateMemberFilterSelect(
    consumerFilterSelect,
    'Người dùng',
    activeConsumerFilterId,
  );
  updateFilterSummaryBanner();
}

function resetExpenseFilters() {
  activePayerFilterId = '';
  activeConsumerFilterId = '';
  activeSearchQuery = '';
  expenseSearchInput.value = '';
  payerFilterSelect.value = '';
  consumerFilterSelect.value = '';
  updateFilterSummaryBanner();
}

expenseSearchInput.addEventListener('input', () => {
  activeSearchQuery = expenseSearchInput.value;
  closeConsumerPopover();
  updateFilterSummaryBanner();
  renderExpenseTable();
});

payerFilterSelect.addEventListener('change', () => {
  activePayerFilterId = payerFilterSelect.value;
  closeConsumerPopover();
  updateFilterSummaryBanner();
  renderExpenseTable();
});

consumerFilterSelect.addEventListener('change', () => {
  activeConsumerFilterId = consumerFilterSelect.value;
  closeConsumerPopover();
  updateFilterSummaryBanner();
  renderExpenseTable();
});

clearFilterBtn.addEventListener('click', () => {
  resetExpenseFilters();
  closeConsumerPopover();
  renderExpenseTable();
});

// ===== Floating Consumer Popover =====
function positionConsumerPopover(triggerBtn) {
  const rect = triggerBtn.getBoundingClientRect();
  const popRect = consumerPopover.getBoundingClientRect();
  const margin = 8;

  let left = rect.left;
  if (left + popRect.width > window.innerWidth - margin) {
    left = Math.max(margin, window.innerWidth - popRect.width - margin);
  }
  if (left < margin) left = margin;

  let top = rect.bottom + 6;
  if (top + popRect.height > window.innerHeight - margin) {
    const flipTop = rect.top - popRect.height - 6;
    top =
      flipTop >= margin
        ? flipTop
        : Math.max(margin, window.innerHeight - popRect.height - margin);
  }

  consumerPopover.style.left = `${Math.round(left)}px`;
  consumerPopover.style.top = `${Math.round(top)}px`;
}

function findItemRow(itemId) {
  return tableRows.find((r) => r.type === 'item' && r.id === itemId) || null;
}

function renderPopoverMembers(item) {
  popoverMembersList.replaceChildren();
  const members = getMembers();

  if (members.length === 0) {
    const hint = document.createElement('div');
    hint.className = 'popover-empty-hint';
    hint.textContent =
      'Chưa có thành viên nào. Hãy thêm thành viên ở bảng bên phải.';
    popoverMembersList.appendChild(hint);
    return;
  }

  const selectedSet = new Set(getValidConsumers(item));

  members.forEach((m) => {
    const label = document.createElement('label');
    label.className = 'popover-member-item';

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = selectedSet.has(m.id);
    checkbox.addEventListener('change', () => {
      pushUndoSnapshot();
      const nextSet = new Set(getValidConsumers(item));
      if (checkbox.checked) nextSet.add(m.id);
      else nextSet.delete(m.id);
      item.consumers = Array.from(nextSet);
      updateRowConsumerButtonInDom(item);
      recomputeLiveSummary();
      scheduleAutoSave();
    });

    const span = document.createElement('span');
    span.textContent = getMemberShortName(m.id);
    span.title = m.name;

    label.appendChild(checkbox);
    label.appendChild(span);
    popoverMembersList.appendChild(label);
  });
}

function openConsumerPopover(itemId, triggerBtn) {
  if (!canUserEdit()) return;
  if (
    activePopoverItemId === itemId &&
    !consumerPopover.classList.contains('hidden')
  ) {
    closeConsumerPopover();
    return;
  }

  const item = findItemRow(itemId);
  if (!item) return;

  activePopoverItemId = itemId;
  activePopoverTrigger = triggerBtn;
  renderPopoverMembers(item);
  consumerPopover.classList.remove('hidden');
  positionConsumerPopover(triggerBtn);
}

function closeConsumerPopover() {
  if (consumerPopover.classList.contains('hidden')) return;
  consumerPopover.classList.add('hidden');
  activePopoverItemId = null;
  activePopoverTrigger = null;
}

function applyPopoverConsumers(nextConsumers) {
  if (!activePopoverItemId) return;
  const item = findItemRow(activePopoverItemId);
  if (!item) return;
  pushUndoSnapshot();
  item.consumers = nextConsumers;
  renderPopoverMembers(item);
  updateRowConsumerButtonInDom(item);
  recomputeLiveSummary();
  scheduleAutoSave();
}

popoverSelectAllBtn.addEventListener('click', () => {
  applyPopoverConsumers(getMembers().map((m) => m.id));
});

popoverSelectNoneBtn.addEventListener('click', () => {
  applyPopoverConsumers([]);
});

popoverSelectInvertBtn.addEventListener('click', () => {
  if (!activePopoverItemId) return;
  const item = findItemRow(activePopoverItemId);
  if (!item) return;
  const currentSet = new Set(getValidConsumers(item));
  const inverted = getMembers()
    .filter((m) => !currentSet.has(m.id))
    .map((m) => m.id);
  applyPopoverConsumers(inverted);
});

document.addEventListener('pointerdown', (event) => {
  if (consumerPopover.classList.contains('hidden')) return;
  if (consumerPopover.contains(event.target)) return;
  if (activePopoverTrigger && activePopoverTrigger.contains(event.target))
    return;
  closeConsumerPopover();
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !consumerPopover.classList.contains('hidden')) {
    const trigger = activePopoverTrigger;
    closeConsumerPopover();
    if (trigger) trigger.focus();
  }
});

window.addEventListener('resize', () => {
  if (!consumerPopover.classList.contains('hidden') && activePopoverTrigger) {
    positionConsumerPopover(activePopoverTrigger);
  }
  resizeAllItemTextareas();
});

// ===== Inline Expense Table Rendering & Drag-and-Drop Reordering =====
let draggingRowId = null;
let dropTargetRowId = null;
let dropPosition = 'before';

function clearDragVisualState() {
  expenseTbody
    .querySelectorAll('tr.is-dragging, tr.drop-before, tr.drop-after')
    .forEach((rowEl) => {
      rowEl.classList.remove('is-dragging', 'drop-before', 'drop-after');
    });
  expenseTbody.querySelectorAll('tr[draggable="true"]').forEach((rowEl) => {
    rowEl.draggable = false;
  });
}

function armRowDrag(tr) {
  tr.draggable = true;
}

document.addEventListener('pointerup', () => {
  if (!draggingRowId) {
    expenseTbody.querySelectorAll('tr[draggable="true"]').forEach((rowEl) => {
      rowEl.draggable = false;
    });
  }
});

expenseTbody.addEventListener('dragstart', (event) => {
  const tr = event.target.closest('tr[data-row-id]');
  if (!tr || !tr.draggable || !canUserEdit() || hasActiveExpenseFilter()) {
    event.preventDefault();
    return;
  }
  draggingRowId = tr.dataset.rowId;
  dropTargetRowId = null;
  tr.classList.add('is-dragging');
  closeConsumerPopover();
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', draggingRowId);
  }
});

expenseTbody.addEventListener('dragover', (event) => {
  if (!draggingRowId || !canUserEdit() || hasActiveExpenseFilter()) return;
  const targetTr = event.target.closest('tr[data-row-id]');
  if (!targetTr) return;
  const targetId = targetTr.dataset.rowId;
  if (!targetId || targetId === draggingRowId) return;

  event.preventDefault();
  if (event.dataTransfer) {
    event.dataTransfer.dropEffect = 'move';
  }

  const rect = targetTr.getBoundingClientRect();
  const nextPos =
    event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';

  if (dropTargetRowId !== targetId || dropPosition !== nextPos) {
    expenseTbody
      .querySelectorAll('tr.drop-before, tr.drop-after')
      .forEach((rowEl) => {
        rowEl.classList.remove('drop-before', 'drop-after');
      });
    dropTargetRowId = targetId;
    dropPosition = nextPos;
    targetTr.classList.add(nextPos === 'before' ? 'drop-before' : 'drop-after');
  }
});

expenseTbody.addEventListener('dragleave', (event) => {
  if (!draggingRowId) return;
  const targetTr = event.target.closest('tr[data-row-id]');
  if (targetTr && !targetTr.contains(event.relatedTarget)) {
    targetTr.classList.remove('drop-before', 'drop-after');
  }
});

expenseTbody.addEventListener('drop', (event) => {
  if (!draggingRowId || !canUserEdit() || hasActiveExpenseFilter()) return;
  const targetTr = event.target.closest('tr[data-row-id]');
  event.preventDefault();

  const sourceId = draggingRowId;
  const targetId = targetTr?.dataset?.rowId || dropTargetRowId;
  const pos = dropPosition;

  clearDragVisualState();
  draggingRowId = null;
  dropTargetRowId = null;

  if (!sourceId || !targetId || sourceId === targetId) return;

  const fromIdx = tableRows.findIndex((r) => r.id === sourceId);
  const targetIdxOriginal = tableRows.findIndex((r) => r.id === targetId);
  if (fromIdx < 0 || targetIdxOriginal < 0) return;

  const [moved] = tableRows.splice(fromIdx, 1);
  let insertIdx = tableRows.findIndex((r) => r.id === targetId);
  if (insertIdx < 0) {
    tableRows.splice(fromIdx, 0, moved);
    return;
  }
  if (pos === 'after') insertIdx += 1;
  tableRows.splice(fromIdx, 0, moved);
  pushUndoSnapshot();
  tableRows.splice(fromIdx, 1);
  tableRows.splice(insertIdx, 0, moved);

  renderExpenseTable();
  recomputeLiveSummary();
  scheduleAutoSave();
});

expenseTbody.addEventListener('dragend', () => {
  clearDragVisualState();
  draggingRowId = null;
  dropTargetRowId = null;
});

function buildItemRowElement(row, sttNumber, canEdit, isLastRow, canReorder) {
  const itemTotal = calculateItemTotal(row);
  const validConsumers = getValidConsumers(row);

  const tr = document.createElement('tr');
  tr.className = 'expense-item-row';
  tr.dataset.rowId = row.id;
  if (validConsumers.length === 0 && itemTotal !== 0) {
    tr.classList.add('row-unassigned');
  }
  if (
    activeConsumerFilterId &&
    validConsumers.includes(activeConsumerFilterId)
  ) {
    tr.classList.add('row-highlighted');
  }

  // STT (centered, drag handle when reorder is allowed)
  const tdStt = document.createElement('td');
  tdStt.className = `col-stt num${canReorder ? ' is-draggable' : ''}`;
  tdStt.textContent = String(sttNumber);
  if (canReorder) {
    tdStt.title = 'Kéo lên/xuống để đổi vị trí dòng';
    tdStt.setAttribute('aria-label', `Dòng ${sttNumber} - kéo để đổi vị trí`);
    tdStt.addEventListener('pointerdown', () => armRowDrag(tr));
    tdStt.addEventListener('mousedown', () => armRowDrag(tr));
  }
  tr.appendChild(tdStt);

  // Mặt hàng (auto-wrapping textarea)
  const tdName = document.createElement('td');
  tdName.className = 'col-name';
  if (canEdit) {
    const nameInput = document.createElement('textarea');
    nameInput.rows = 1;
    nameInput.className = 'cell-input cell-textarea';
    nameInput.dataset.field = 'name';
    nameInput.value = row.name;
    nameInput.placeholder = 'Tên mặt hàng...';
    nameInput.setAttribute('aria-label', `Mặt hàng dòng ${sttNumber}`);
    attachInputUndoTracker(nameInput);
    nameInput.addEventListener('input', () => {
      row.name = nameInput.value;
      autoResizeTextarea(nameInput);
      recomputeLiveSummary();
      scheduleAutoSave();
    });
    nameInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        nameInput.blur();
      }
    });
    tdName.appendChild(nameInput);
  } else {
    const span = document.createElement('span');
    span.className = `cell-readonly-text${row.name ? '' : ' muted'}`;
    span.textContent = row.name || 'Mặt hàng';
    tdName.appendChild(span);
  }
  tr.appendChild(tdName);

  // Đơn giá (centered, auto-formatted with ".")
  const tdPrice = document.createElement('td');
  tdPrice.className = 'col-price num';
  if (canEdit) {
    const priceInput = document.createElement('input');
    priceInput.type = 'text';
    priceInput.inputMode = 'decimal';
    priceInput.autocomplete = 'off';
    priceInput.className = `cell-input num${toNumber(row.unit_price, 0) < 0 ? ' cell-negative' : ''}`;
    priceInput.dataset.field = 'unit_price';
    priceInput.value = formatNumberDots(row.unit_price);
    priceInput.placeholder = '0';
    priceInput.setAttribute('aria-label', `Đơn giá dòng ${sttNumber}`);
    attachInputUndoTracker(priceInput);
    priceInput.addEventListener('input', () => {
      const oldValue = priceInput.value;
      const oldCaret = priceInput.selectionStart ?? oldValue.length;
      const meaningfulBefore = countMeaningfulChars(oldValue, oldCaret);
      const { formatted, numeric } = formatRawNumericInput(oldValue);

      if (priceInput.value !== formatted) {
        priceInput.value = formatted;
        const nextCaret = findCaretForMeaningfulCount(
          formatted,
          meaningfulBefore,
        );
        try {
          priceInput.setSelectionRange(nextCaret, nextCaret);
        } catch {
          // Ignore selection errors
        }
      }

      row.unit_price = numeric;
      priceInput.classList.toggle('cell-negative', numeric < 0);
      const nextTotal = calculateItemTotal(row);
      totalSpan.textContent = formatVnd(nextTotal);
      totalSpan.classList.toggle('is-negative', nextTotal < 0);
      tr.classList.toggle(
        'row-unassigned',
        getValidConsumers(row).length === 0 && nextTotal !== 0,
      );
      updatePayerSubtotalsInDom();
      recomputeLiveSummary();
      scheduleAutoSave();
    });
    tdPrice.appendChild(priceInput);
  } else {
    const span = document.createElement('span');
    span.className = `cell-readonly-text num${toNumber(row.unit_price, 0) < 0 ? ' cell-negative' : ''}`;
    span.textContent = formatVnd(row.unit_price);
    tdPrice.appendChild(span);
  }
  tr.appendChild(tdPrice);

  // Số lượng (centered)
  const tdQty = document.createElement('td');
  tdQty.className = 'col-qty num';
  if (canEdit) {
    const qtyInput = document.createElement('input');
    qtyInput.type = 'number';
    qtyInput.min = '0';
    qtyInput.step = 'any';
    qtyInput.inputMode = 'decimal';
    qtyInput.className = 'cell-input num';
    qtyInput.dataset.field = 'quantity';
    qtyInput.value = String(toNumber(row.quantity, 1));
    qtyInput.setAttribute('aria-label', `Số lượng dòng ${sttNumber}`);
    attachInputUndoTracker(qtyInput);
    qtyInput.addEventListener('input', () => {
      row.quantity = qtyInput.value === '' ? 1 : toNumber(qtyInput.value, 1);
      const nextTotal = calculateItemTotal(row);
      totalSpan.textContent = formatVnd(nextTotal);
      totalSpan.classList.toggle('is-negative', nextTotal < 0);
      tr.classList.toggle(
        'row-unassigned',
        getValidConsumers(row).length === 0 && nextTotal !== 0,
      );
      updatePayerSubtotalsInDom();
      recomputeLiveSummary();
      scheduleAutoSave();
    });
    tdQty.appendChild(qtyInput);
  } else {
    const span = document.createElement('span');
    span.className = 'cell-readonly-text num';
    span.textContent = String(toNumber(row.quantity, 1));
    tdQty.appendChild(span);
  }
  tr.appendChild(tdQty);

  // Tổng (centered, auto-calculated)
  const tdTotal = document.createElement('td');
  tdTotal.className = 'col-total num';
  const totalSpan = document.createElement('span');
  totalSpan.className = `cell-total-text${itemTotal < 0 ? ' is-negative' : ''}`;
  totalSpan.textContent = formatVnd(itemTotal);
  tdTotal.appendChild(totalSpan);
  tr.appendChild(tdTotal);

  // Người dùng (popover trigger)
  const tdConsumers = document.createElement('td');
  tdConsumers.className = 'col-consumers';
  const triggerBtn = document.createElement('button');
  triggerBtn.type = 'button';
  triggerBtn.className = `consumer-trigger-btn${validConsumers.length === 0 ? ' is-empty' : ''}`;
  triggerBtn.dataset.consumerTrigger = row.id;
  triggerBtn.disabled = !canEdit;
  triggerBtn.setAttribute(
    'aria-label',
    `Chọn người dùng cho dòng ${sttNumber}`,
  );

  const labelSpan = document.createElement('span');
  labelSpan.className = 'consumer-trigger-label';
  labelSpan.textContent = formatConsumerSummaryLabel(row);
  triggerBtn.appendChild(labelSpan);

  if (canEdit) {
    const caret = document.createElement('span');
    caret.className = 'consumer-trigger-caret';
    caret.setAttribute('aria-hidden', 'true');
    caret.textContent = '▾';
    triggerBtn.appendChild(caret);
    triggerBtn.addEventListener('click', () =>
      openConsumerPopover(row.id, triggerBtn),
    );
  }
  tdConsumers.appendChild(triggerBtn);
  if (canEdit) tdConsumers.appendChild(buildConsumerChips(row));
  tr.appendChild(tdConsumers);

  // Ghi chú (+ delete row button in edit mode)
  const tdNote = document.createElement('td');
  tdNote.className = 'col-note';
  const noteWrap = document.createElement('div');
  noteWrap.className = 'note-cell-wrap';

  if (canEdit) {
    const noteInput = document.createElement('input');
    noteInput.type = 'text';
    noteInput.className = 'cell-input';
    noteInput.dataset.field = 'note';
    noteInput.value = row.note || '';
    noteInput.placeholder = 'Ghi chú...';
    noteInput.setAttribute('aria-label', `Ghi chú dòng ${sttNumber}`);
    attachInputUndoTracker(noteInput);
    noteInput.addEventListener('input', () => {
      row.note = noteInput.value;
      scheduleAutoSave();
    });
    if (isLastRow) {
      noteInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          addItemRow();
        }
      });
    }
    noteWrap.appendChild(noteInput);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'row-del-btn';
    delBtn.title = 'Xóa dòng';
    delBtn.setAttribute('aria-label', `Xóa dòng ${sttNumber}`);
    delBtn.textContent = '×';
    delBtn.addEventListener('click', () => deleteRow(row.id));
    noteWrap.appendChild(delBtn);
  } else {
    const span = document.createElement('span');
    span.className = `cell-readonly-text${row.note ? '' : ' muted'}`;
    span.textContent = row.note || '-';
    noteWrap.appendChild(span);
  }
  tdNote.appendChild(noteWrap);
  tr.appendChild(tdNote);

  return tr;
}

// Chạm tên để thêm/bớt người dùng (CSS chỉ hiện trên mobile)
function buildConsumerChips(row) {
  const wrap = document.createElement('div');
  wrap.className = 'consumer-chips';
  const selected = new Set(getValidConsumers(row));

  getMembers().forEach((member) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'consumer-chip';
    chip.textContent = getMemberShortName(member.id);
    chip.setAttribute('aria-pressed', String(selected.has(member.id)));
    chip.addEventListener('click', () => {
      pushUndoSnapshot();
      const next = new Set(getValidConsumers(row));
      if (next.has(member.id)) next.delete(member.id);
      else next.add(member.id);
      row.consumers = Array.from(next);
      chip.setAttribute('aria-pressed', String(next.has(member.id)));
      updateRowConsumerButtonInDom(row);
      recomputeLiveSummary();
      scheduleAutoSave();
    });
    wrap.appendChild(chip);
  });

  return wrap;
}

function buildPayerRowElement(row, clusterInfo, canEdit, canReorder) {
  const members = getMembers();
  const tr = document.createElement('tr');
  tr.className = 'expense-payer-row';
  tr.dataset.rowId = row.id;

  const tdLabel = document.createElement('td');
  tdLabel.colSpan = 4;
  const labelWrap = document.createElement('div');
  labelWrap.className = 'payer-label-wrap';

  if (canReorder) {
    const dragHandle = document.createElement('span');
    dragHandle.className = 'payer-drag-handle';
    dragHandle.title = 'Kéo lên/xuống để đổi vị trí dòng người thanh toán';
    dragHandle.setAttribute('aria-hidden', 'true');
    dragHandle.textContent = '⋮⋮';
    dragHandle.addEventListener('pointerdown', () => armRowDrag(tr));
    dragHandle.addEventListener('mousedown', () => armRowDrag(tr));
    labelWrap.appendChild(dragHandle);
  }

  const labelText = document.createElement('span');
  labelText.className = 'payer-label-text';
  labelText.textContent = 'Người thanh toán:';
  labelWrap.appendChild(labelText);

  if (canEdit) {
    const select = document.createElement('select');
    select.className = 'payer-select';
    select.setAttribute(
      'aria-label',
      'Chọn người thanh toán cho cụm dòng phía trên',
    );

    if (members.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'Chưa có thành viên';
      select.appendChild(opt);
    } else {
      members.forEach((m) => {
        const opt = document.createElement('option');
        opt.value = m.id;
        opt.textContent = getMemberShortName(m.id);
        if (m.id === row.payer_id) opt.selected = true;
        select.appendChild(opt);
      });
    }

    select.addEventListener('change', () => {
      pushUndoSnapshot();
      row.payer_id = select.value;
      recomputeLiveSummary();
      scheduleAutoSave();
    });
    labelWrap.appendChild(select);
  } else {
    const nameSpan = document.createElement('span');
    nameSpan.className = 'payer-name-static';
    nameSpan.textContent = row.payer_id
      ? getMemberShortName(row.payer_id)
      : 'Chưa rõ';
    labelWrap.appendChild(nameSpan);
  }

  const countBadge = document.createElement('span');
  countBadge.className = 'payer-cluster-badge';
  countBadge.dataset.payerCount = row.id;
  countBadge.textContent = `${clusterInfo.itemCount} dòng`;
  labelWrap.appendChild(countBadge);

  tdLabel.appendChild(labelWrap);
  tr.appendChild(tdLabel);

  const tdSubtotal = document.createElement('td');
  tdSubtotal.className = 'num';
  const subtotalSpan = document.createElement('span');
  subtotalSpan.className = 'payer-subtotal';
  subtotalSpan.dataset.payerSubtotal = row.id;
  subtotalSpan.textContent = formatVnd(clusterInfo.subtotal);
  tdSubtotal.appendChild(subtotalSpan);
  tr.appendChild(tdSubtotal);

  const tdRight = document.createElement('td');
  tdRight.colSpan = 2;
  const rightWrap = document.createElement('div');
  rightWrap.className = 'payer-right-wrap';

  const hint = document.createElement('span');
  hint.className = 'payer-hint';
  hint.textContent = row.store_name ? row.store_name : 'Tổng cụm trên';
  rightWrap.appendChild(hint);

  const receiptIds = getBillReceiptFileIds(row);
  if (receiptIds.length > 0) {
    const viewReceiptBtn = document.createElement('button');
    viewReceiptBtn.type = 'button';
    viewReceiptBtn.className = 'payer-receipt-btn';
    viewReceiptBtn.textContent =
      receiptIds.length > 1 ? `Xem hóa đơn (${receiptIds.length})` : 'Xem hóa đơn';
    viewReceiptBtn.addEventListener('click', () => openSavedReceiptViewer(row));
    rightWrap.appendChild(viewReceiptBtn);
  }

  if (canEdit) {
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'row-del-btn';
    delBtn.title = 'Xóa dòng người thanh toán';
    delBtn.setAttribute('aria-label', 'Xóa dòng người thanh toán');
    delBtn.textContent = '×';
    delBtn.addEventListener('click', () => deleteRow(row.id));
    rightWrap.appendChild(delBtn);
  }

  tdRight.appendChild(rightWrap);
  tr.appendChild(tdRight);

  return tr;
}

function renderExpenseTable() {
  const canEdit = canUserEdit();
  const clusterStats = computeClusterStats();
  const hasFilter = hasActiveExpenseFilter();
  expenseTbody.replaceChildren();

  if (tableRows.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 7;
    td.className = 'expense-empty-cell';
    td.textContent = canEdit
      ? 'Chưa có mặt hàng nào - bấm "+ Thêm dòng" để bắt đầu nhập.'
      : 'Cuộc vui này chưa có mặt hàng nào.';
    tr.appendChild(td);
    expenseTbody.appendChild(tr);
    return;
  }

  // Map each item row to the payer_id of the payer row closing its cluster
  const itemOwnerPayerMap = new Map();
  let pendingItemIds = [];
  for (const row of tableRows) {
    if (row.type === 'item') {
      pendingItemIds.push(row.id);
    } else if (row.type === 'payer') {
      pendingItemIds.forEach((id) =>
        itemOwnerPayerMap.set(id, row.payer_id || ''),
      );
      pendingItemIds = [];
    }
  }
  pendingItemIds.forEach((id) => itemOwnerPayerMap.set(id, ''));

  const visibleClusterHasItem = new Map();
  if (hasFilter) {
    let pendingItemsMatch = false;
    for (const row of tableRows) {
      if (row.type === 'item') {
        if (isItemVisibleByFilter(row, itemOwnerPayerMap.get(row.id) || '')) {
          pendingItemsMatch = true;
        }
      } else if (row.type === 'payer') {
        const payerMatches =
          !activePayerFilterId || row.payer_id === activePayerFilterId;
        visibleClusterHasItem.set(row.id, payerMatches && pendingItemsMatch);
        pendingItemsMatch = false;
      }
    }
  }

  const canReorder = canEdit && !hasFilter;
  const lastRowIndex = tableRows.length - 1;
  let itemStt = 0;
  let renderedCount = 0;

  tableRows.forEach((row, index) => {
    if (row.type === 'item') {
      itemStt += 1;
      if (
        hasFilter &&
        !isItemVisibleByFilter(row, itemOwnerPayerMap.get(row.id) || '')
      ) {
        return;
      }
      const tr = buildItemRowElement(
        row,
        itemStt,
        canEdit,
        index === lastRowIndex,
        canReorder,
      );
      expenseTbody.appendChild(tr);
      renderedCount += 1;
    } else if (row.type === 'payer') {
      if (hasFilter && !visibleClusterHasItem.get(row.id)) {
        return;
      }
      const info = clusterStats.get(row.id) || { subtotal: 0, itemCount: 0 };
      const tr = buildPayerRowElement(row, info, canEdit, canReorder);
      expenseTbody.appendChild(tr);
      renderedCount += 1;
    }
  });

  if (renderedCount === 0 && hasFilter) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 7;
    td.className = 'expense-empty-cell';
    td.textContent = 'Không tìm thấy mặt hàng phù hợp với bộ lọc hiện tại.';
    tr.appendChild(td);
    expenseTbody.appendChild(tr);
  }

  requestAnimationFrame(resizeAllItemTextareas);
}

function addItemRow() {
  if (!canUserEdit()) return;
  closeConsumerPopover();

  if (hasActiveExpenseFilter()) {
    resetExpenseFilters();
  }

  pushUndoSnapshot();

  const newRow = {
    type: 'item',
    id: makeId('item'),
    name: '',
    unit_price: 0,
    quantity: 1,
    discount: 0,
    note: '',
    consumers: getMembers().map((m) => m.id),
  };

  tableRows.push(newRow);
  renderExpenseTable();
  recomputeLiveSummary();
  scheduleAutoSave();

  expenseTbody.querySelector(`tr[data-row-id="${newRow.id}"]`)?.classList.add('is-new');

  const newInput = expenseTbody.querySelector(
    `tr[data-row-id="${newRow.id}"] [data-field="name"]`,
  );
  if (newInput) newInput.focus();
}

function addPayerRow() {
  if (!canUserEdit()) return;
  closeConsumerPopover();

  const members = getMembers();
  if (members.length === 0) {
    showToast(
      'Hãy thêm ít nhất 1 thành viên trước khi thêm người thanh toán',
      'error',
    );
    newMemberInput.focus();
    return;
  }

  if (hasActiveExpenseFilter()) {
    resetExpenseFilters();
  }

  pushUndoSnapshot();

  const defaultPayerId = members.find((m) => m.is_owner)?.id || members[0].id;
  const newRow = {
    type: 'payer',
    id: makeId('bill'),
    payer_id: defaultPayerId,
    store_name: '',
    bill_date: getTodayIso(),
    extra_discount: 0,
    extra_fee: 0,
    note: '',
  };

  tableRows.push(newRow);
  renderExpenseTable();
  recomputeLiveSummary();
  scheduleAutoSave();

  expenseTbody.querySelector(`tr[data-row-id="${newRow.id}"]`)?.classList.add('is-new');

  const selectEl = expenseTbody.querySelector(
    `tr[data-row-id="${newRow.id}"] select.payer-select`,
  );
  if (selectEl) selectEl.focus();
}

function deleteRow(rowId) {
  if (!canUserEdit()) return;
  if (activePopoverItemId === rowId) closeConsumerPopover();
  pushUndoSnapshot();
  tableRows = tableRows.filter((r) => r.id !== rowId);
  recomputeLiveSummary();
  scheduleAutoSave();

  const tr = expenseTbody.querySelector(`tr[data-row-id="${rowId}"]`);
  playLeave(tr).then(() => {
    // Nếu bảng đã được vẽ lại trong lúc chờ thì không vẽ nữa, tránh mất ô đang nhập
    if (!tr || tr.isConnected) renderExpenseTable();
  });
}

addItemRowBtn.addEventListener('click', addItemRow);
addPayerRowBtn.addEventListener('click', addPayerRow);

// ===== Thống kê Table (Right Column) =====
// Cùng điều kiện với mobile.css
const phoneQuery = window.matchMedia('(max-width: 719px) and (pointer: coarse)');
const openStatRows = new Set();
async function crossfade(node, change) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    change();
    return;
  }
  const out = node.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: 'forwards' });
  await new Promise((resolve) => setTimeout(resolve, 250));
  change();
  out.cancel();
  node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250 });
  await new Promise((resolve) => setTimeout(resolve, 250));
}

function renderSettlementTable() {
  const members = currentSummary.members;
  const canEdit = canUserEdit();
  memberCount.textContent = String(members.length);
  settlementTbody.replaceChildren();
  settlementTfoot.replaceChildren();

  let totalPaid = 0;
  let totalConsumed = 0;
  let settledCount = 0;

  members.forEach((m) => {
    totalPaid += m.paid;
    totalConsumed += m.consumed;
    if (m.is_settled) settledCount += 1;

    const tr = document.createElement('tr');

    const th = document.createElement('th');
    th.scope = 'row';
    const nameWrap = document.createElement('div');
    nameWrap.className = 'member-name-wrap';
    const nameBtn = document.createElement('button');
    nameBtn.type = 'button';
    nameBtn.className = 'member-name-btn';
    nameBtn.textContent = getMemberShortName(m.id);
    nameBtn.title = `${m.name} - Bấm để xem chi tiết`;
    nameBtn.addEventListener('click', () => {
      if (!phoneQuery.matches) openBreakdownModal(m);
    });
    if (phoneQuery.matches) {
      nameBtn.title = '';
      nameBtn.setAttribute('aria-expanded', String(openStatRows.has(m.id)));
      tr.classList.toggle('is-open', openStatRows.has(m.id));
    }
    tr.addEventListener('click', (event) => {
      if (!phoneQuery.matches || event.target.closest('.settle-toggle, .col-detail')) return;
      const open = tr.classList.toggle('is-open');
      nameBtn.setAttribute('aria-expanded', String(open));
      if (open) openStatRows.add(m.id);
      else openStatRows.delete(m.id);
    });
    nameWrap.appendChild(nameBtn);
    if (
      currentAccount &&
      m.linked_account_id &&
      m.linked_account_id === currentAccount.account_id
    ) {
      const meBadge = document.createElement('span');
      meBadge.className = 'me-pill';
      meBadge.textContent = 'Bạn';
      nameWrap.appendChild(meBadge);
    }
    th.appendChild(nameWrap);
    tr.appendChild(th);

    const tdPaid = document.createElement('td');
    tdPaid.className = 'num';
    tdPaid.textContent = formatVnd(m.paid);
    tr.appendChild(tdPaid);

    const tdConsumed = document.createElement('td');
    tdConsumed.className = 'num';
    tdConsumed.textContent = formatVnd(m.consumed);
    tr.appendChild(tdConsumed);

    const tdBalance = document.createElement('td');
    tdBalance.className = 'num';
    const balSpan = document.createElement('span');
    if (m.balance > 0.5) balSpan.className = 'amount-pos';
    else if (m.balance < -0.5) balSpan.className = 'amount-neg';
    else balSpan.className = 'amount-zero';
    balSpan.textContent = formatVnd(m.balance, { signed: true });
    tdBalance.appendChild(balSpan);
    tr.appendChild(tdBalance);

    const tdStatus = document.createElement('td');
    const settleBtn = document.createElement('button');
    settleBtn.type = 'button';
    settleBtn.className = 'settle-toggle';
    settleBtn.setAttribute('aria-pressed', String(Boolean(m.is_settled)));
    settleBtn.textContent = m.is_settled ? 'Đã thanh toán' : 'Chưa thanh toán';
    settleBtn.disabled = !canEdit || Boolean(m.is_auto_settled);
    if (m.is_auto_settled) {
      settleBtn.title = 'Người có số dư dương cao nhất - tự động đánh dấu đã thanh toán';
    }
    if (canEdit && !m.is_auto_settled) {
      settleBtn.addEventListener('click', async () => {
        const shortName = getMemberShortName(m.id);
        // Đổi trạng thái ngay, lưu lỗi thì trả lại. Chữ cũ mờ đi rồi chữ mới hiện ra
        const showState = (settled) =>
          crossfade(settleBtn, () => {
            settleBtn.setAttribute('aria-pressed', String(settled));
            settleBtn.textContent = settled ? 'Đã thanh toán' : 'Chưa thanh toán';
          });
        const next = !m.is_settled;
        const done = startBusy(settleBtn);
        await showState(next);
        // Lấy danh sách sau khi chờ, để không ghi đè người vừa được bấm cùng lúc
        const nextMembers = getMembers().map((orig) =>
          orig.id === m.id ? { ...orig, is_settled: next } : orig,
        );
        const latestBills = tableRowsToBills(tableRows);
        const ok = await persistImmediate(
          { ...currentTrip.data, members: nextMembers, bills: latestBills },
          `${shortName}: ${next ? 'Đã thanh toán' : 'Chưa thanh toán'}`,
        );
        if (!ok) {
          await showState(!next);
          done();
        }
      });
    }
    tdStatus.appendChild(settleBtn);
    tr.appendChild(tdStatus);

    const tdDetail = document.createElement('td');
    tdDetail.className = 'col-detail';
    const detailBtn = document.createElement('button');
    detailBtn.type = 'button';
    detailBtn.className = 'btn btn-sm';
    detailBtn.textContent = 'Món đã dùng và ngân hàng';
    detailBtn.addEventListener('click', () => openBreakdownModal(m));
    tdDetail.appendChild(detailBtn);
    tr.appendChild(tdDetail);

    settlementTbody.appendChild(tr);
  });

  // Footer row: Tổng chi tiêu
  const tfootRow = document.createElement('tr');
  const thTotal = document.createElement('th');
  thTotal.scope = 'row';
  thTotal.textContent = 'Tổng chi tiêu';
  tfootRow.appendChild(thTotal);

  const tdTotalPaid = document.createElement('td');
  tdTotalPaid.className = 'num';
  tdTotalPaid.textContent = formatVnd(totalPaid);
  tfootRow.appendChild(tdTotalPaid);

  const tdTotalConsumed = document.createElement('td');
  tdTotalConsumed.className = 'num';
  tdTotalConsumed.textContent = formatVnd(totalConsumed);
  tfootRow.appendChild(tdTotalConsumed);

  const totalBalance = totalPaid - totalConsumed;
  const tdTotalBalance = document.createElement('td');
  tdTotalBalance.className = 'num';
  tdTotalBalance.textContent =
    Math.abs(totalBalance) <= 0.5
      ? '0đ'
      : formatVnd(totalBalance, { signed: true });
  tfootRow.appendChild(tdTotalBalance);

  const tdTotalStatus = document.createElement('td');
  tdTotalStatus.className = 'status-cell';
  tdTotalStatus.textContent = `${settledCount}/${members.length} xong`;
  tfootRow.appendChild(tdTotalStatus);

  settlementTfoot.appendChild(tfootRow);
}

// ===== Gợi ý chuyển khoản tối ưu (Right Column) =====
function renderTransfers() {
  const transfers = currentSummary.transfers || [];
  transfersContainer.replaceChildren();

  if (transfers.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'muted text-sm';
    empty.textContent =
      currentSummary.totalSpent > 0
        ? 'Mọi người đã cân bằng công nợ, không cần chuyển khoản thêm.'
        : 'Thêm mặt hàng, chọn người dùng và người thanh toán để xem gợi ý chuyển khoản tối ưu.';
    transfersContainer.appendChild(empty);
    return;
  }

  transfers.forEach((t) => {
    const fromShort = getMemberShortName(t.fromId);
    const toShort = getMemberShortName(t.toId);
    const row = document.createElement('div');
    row.className = 'transfer-row';

    const info = document.createElement('div');
    info.className = 'transfer-info';

    const route = document.createElement('div');
    route.className = 'transfer-route';
    route.textContent = `${fromShort} -> ${toShort}`;
    info.appendChild(route);

    const amount = document.createElement('div');
    amount.className = 'transfer-amount';
    amount.textContent = formatVnd(t.amount);
    info.appendChild(amount);

    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'btn btn-primary btn-sm';
    actionBtn.textContent = 'Thực hiện';
    actionBtn.addEventListener('click', () => openVietQrModal(t));

    row.appendChild(info);
    row.appendChild(actionBtn);
    transfersContainer.appendChild(row);
  });
}

function syncRoleBadge(roleLabel, roleClass) {
  roleBadge.className = roleClass;
  roleBadge.textContent = roleLabel;
}

function renderAll() {
  if (!currentTrip) return;

  currentTrip.data.bills = tableRowsToBills(tableRows);
  memberDisplayNames = buildMemberDisplayNameMap(getMembers());
  currentSummary = calculateTripSummary(currentTrip.data);

  const access = currentTrip.access || {};
  const role = access.role || 'viewer';
  const canEdit = canUserEdit();
  const isOwner = Boolean(access.isOwner);

  const titleText = currentTrip.title || 'Cuộc vui chưa đặt tên';
  document.title = `${titleText} - SplitBill`;
  tripTitle.textContent = titleText;
  tripCodePill.textContent = currentTrip.trip_code;

  let roleLabel = 'Chỉ xem';
  let roleClass = 'badge neutral';
  if (role === 'owner') {
    roleLabel = 'Chủ phòng';
    roleClass = 'badge ok';
  } else if (role === 'editor') {
    roleLabel = 'Được sửa';
    roleClass = 'badge info';
  }
  syncRoleBadge(roleLabel, roleClass);

  syncTripUpdatedLabel();

  openShareBtn.classList.toggle('hidden', !isOwner);
  editTripTitleBtn.classList.toggle('hidden', !canEdit);
  if (!canEdit && !editTripTitleForm.classList.contains('hidden')) {
    editTripTitleForm.classList.add('hidden');
    tripTitleWrap?.classList.remove('hidden');
  }
  openReceiptScanBtn.classList.toggle('hidden', !canEdit);
  readonlyNotice.classList.toggle('hidden', canEdit);
  addMemberForm.classList.toggle('hidden', !canEdit);
  tableActionsBar.classList.toggle('hidden', !canEdit);
  tableHelperNote.classList.toggle('hidden', !canEdit);

  setSaveStatus(hasUnsavedChanges ? 'dirty' : 'ok');

  renderFilterDropdown();
  renderStatsMetaBar();
  renderClaimBar();
  renderExpenseTable();
  renderSettlementTable();
  renderTransfers();
  renderTripFriendsPicker();
  if (canEdit && currentAccount) loadTripSuggestedFriends();
  if (currentAccount) loadSavedFriends();

  loadingCard.classList.add('hidden');
  errorCard.classList.add('hidden');
  const shouldReveal = !hasRevealedTrip || tripContent.classList.contains('hidden');
  tripContent.classList.remove('hidden');
  if (shouldReveal) {
    tripContent.classList.remove('reveal-fade-in');
    void tripContent.offsetWidth;
    tripContent.classList.add('reveal-fade-in');
    hasRevealedTrip = true;
  }
}

// ===== Claim Identity ("Tôi là [Tên]") =====
function getCurrentClaimedMember() {
  if (!currentAccount || !currentTrip) return null;
  const accountId = currentAccount.account_id;
  return (
    getMembers().find(
      (m) => String(m?.linked_account_id || '').trim() === accountId,
    ) || null
  );
}

function getUnclaimedMembers() {
  return getMembers().filter(
    (m) => !m.is_owner && !String(m?.linked_account_id || '').trim(),
  );
}

function renderClaimBar() {
  // Khách chưa đăng nhập vẫn thấy khung, bấm xác nhận thì mới phải đăng nhập
  if (!claimIdentityBar || !currentTrip) {
    claimIdentityBar?.classList.add('hidden');
    return;
  }
  const claimed = getCurrentClaimedMember();
  const unclaimed = getUnclaimedMembers();
  if (claimed || unclaimed.length === 0) {
    claimIdentityBar.classList.add('hidden');
    return;
  }

  // Giữ tên đang chọn, kể cả tên đã chọn trước khi chuyển sang đăng nhập
  const picked = claimMemberSelect.value || readClaimPick();

  claimMemberSelect.replaceChildren();
  unclaimed.forEach((m) => {
    const opt = document.createElement('option');
    opt.value = m.id;
    opt.textContent = m.name || getMemberShortName(m.id);
    claimMemberSelect.appendChild(opt);
  });
  if (unclaimed.some((m) => m.id === picked)) claimMemberSelect.value = picked;
  claimIdentityBar.classList.remove('hidden');
}

function claimPickKey() {
  return `splitbill_claim_pick:${currentTrip.trip_code}`;
}

function readClaimPick() {
  try {
    return sessionStorage.getItem(claimPickKey()) || '';
  } catch {
    return '';
  }
}

async function goToLoginForClaim(memberId) {
  try {
    sessionStorage.setItem(claimPickKey(), memberId);
  } catch {
    // Trình duyệt chặn lưu thì sau khi đăng nhập chọn lại tên
  }
  if (hasUnsavedChanges && canUserEdit()) {
    await flushAutoSave({ silent: true });
  }
  const returnTo = encodeURIComponent(`${window.location.pathname}${window.location.search}`);
  window.location.href = `/login.html?returnTo=${returnTo}`;
}

async function claimMemberById(memberId) {
  if (!currentTrip || !currentAccount || !memberId) return false;
  if (hasUnsavedChanges && canUserEdit()) {
    await flushAutoSave({ silent: true });
  }
  const targetMember = getMemberById(memberId);
  try {
    const res = await apiPost(
      `/api/trips/code/${encodeURIComponent(currentTrip.trip_code)}/claim`,
      { member_id: memberId },
    );
    currentTrip = res.trip;
    tableRows = billsToTableRows(currentTrip?.data?.bills);
    renderAll();
    const label = targetMember ? getMemberShortName(targetMember.id) : 'bạn';
    showToast(`Đã liên kết tài khoản với "${label}"`);
    return true;
  } catch (err) {
    showToast(err.message || 'Không thể liên kết thành viên', 'error');
    return false;
  }
}

async function unclaimCurrentMember() {
  if (!currentTrip || !currentAccount) return false;
  if (hasUnsavedChanges && canUserEdit()) {
    await flushAutoSave({ silent: true });
  }
  try {
    const res = await apiDelete(
      `/api/trips/code/${encodeURIComponent(currentTrip.trip_code)}/claim`,
    );
    currentTrip = res.trip;
    tableRows = billsToTableRows(currentTrip?.data?.bills);
    renderAll();
    showToast('Đã hủy liên kết khỏi thành viên');
    return true;
  } catch (err) {
    showToast(err.message || 'Không thể hủy liên kết', 'error');
    return false;
  }
}

claimMemberBtn.addEventListener('click', async () => {
  const selectedId = claimMemberSelect.value;
  if (!selectedId) return;
  if (!currentAccount) {
    await goToLoginForClaim(selectedId);
    return;
  }
  const done = startBusy(claimMemberBtn, 'Đang liên kết');
  await claimMemberById(selectedId);
  done();
});

// ===== Inline Edit Trip Title =====
function openTripTitleEditor() {
  if (!currentTrip || !canUserEdit()) return;
  editTripTitleInput.value = currentTrip.title || '';
  // Gõ thẳng trên tiêu đề: ô nhập mang đúng kiểu chữ của tiêu đề
  const { fontFamily, fontSize, fontWeight, lineHeight, letterSpacing } = getComputedStyle(tripTitle);
  Object.assign(editTripTitleInput.style, { fontFamily, fontSize, fontWeight, lineHeight, letterSpacing });
  tripTitleWrap?.classList.add('hidden');
  editTripTitleForm.classList.remove('hidden');
  editTripTitleInput.focus();
  const end = editTripTitleInput.value.length;
  editTripTitleInput.setSelectionRange(end, end);
}

function closeTripTitleEditor() {
  editTripTitleForm.classList.add('hidden');
  tripTitleWrap?.classList.remove('hidden');
}

function showTripTitle() {
  const titleText = currentTrip.title || 'Cuộc vui chưa đặt tên';
  tripTitle.textContent = titleText;
  document.title = `${titleText} - SplitBill`;
}

// Hiện tên mới ngay rồi mới lưu, lỗi thì trả lại tên cũ
async function saveTripTitle() {
  if (editTripTitleForm.classList.contains('hidden')) return;
  closeTripTitleEditor();
  if (!currentTrip || !canUserEdit()) return;
  const previous = currentTrip.title || '';
  const nextTitle = editTripTitleInput.value.replace(/\s+/g, ' ').trim();
  if (!nextTitle) {
    showToast('Tên cuộc vui không được để trống', 'error');
    return;
  }
  if (nextTitle === previous.trim()) return;

  currentTrip.title = nextTitle;
  showTripTitle();
  try {
    const res = await apiPatch(
      `/api/trips/code/${encodeURIComponent(currentTrip.trip_code)}/title`,
      { title: nextTitle }
    );
    currentTrip.title = res?.trip?.title || nextTitle;
    if (res?.trip?.updated_at) {
      currentTrip.updated_at = res.trip.updated_at;
    }
    showTripTitle();
    syncTripUpdatedLabel();
    recordRecentViewedTrip(currentTrip, currentSummary);
    showToast('Đã cập nhật tên cuộc vui');
  } catch (err) {
    currentTrip.title = previous;
    showTripTitle();
    showToast(err.message || 'Không thể cập nhật tên cuộc vui', 'error');
  }
}

editTripTitleBtn.addEventListener('click', openTripTitleEditor);
editTripTitleInput.addEventListener('blur', saveTripTitle);

editTripTitleInput.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    event.preventDefault();
    closeTripTitleEditor();
    editTripTitleBtn.focus();
  }
});

editTripTitleForm.addEventListener('submit', (event) => {
  event.preventDefault();
  saveTripTitle();
});

// ===== Share Modal =====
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

function handlePermissionChange(nextPerm) {
  if (!currentTrip || currentTrip.share_permission === nextPerm) return;
  if (lastConfirmedPerm === null) {
    lastConfirmedPerm = currentTrip.share_permission;
  }

  currentTrip.share_permission = nextPerm;
  syncShareModalUI();

  clearTimeout(permSyncTimer);
  permSyncTimer = setTimeout(async () => {
    const desired = currentTrip.share_permission;
    const prev = lastConfirmedPerm;
    try {
      const res = await apiPatch(
        `/api/trips/code/${encodeURIComponent(currentTrip.trip_code)}/share`,
        { share_permission: desired },
      );
      lastConfirmedPerm = res.share_permission;
      if (currentTrip.share_permission === desired) {
        currentTrip.share_permission = res.share_permission;
        currentTrip.access = res.access || currentTrip.access;
        syncShareModalUI();
      }
      showToast(
        res.share_permission === 'edit'
          ? 'Đã chuyển sang chế độ Chỉnh sửa'
          : 'Đã chuyển sang chế độ Chỉ xem',
      );
    } catch (err) {
      if (prev) {
        currentTrip.share_permission = prev;
        syncShareModalUI();
      }
      showToast(err.message, 'error');
    }
  }, 250);
}

sharePermViewBtn.addEventListener('click', () =>
  handlePermissionChange('view'),
);
sharePermEditBtn.addEventListener('click', () =>
  handlePermissionChange('edit'),
);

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

// ===== Add Member Form =====
addMemberForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!currentTrip) return;
  const name = newMemberInput.value.trim();
  if (!name) return;

  const existingMembers = getMembers();
  const exists = existingMembers.some(
    (m) =>
      String(m.name || '')
        .trim()
        .toLowerCase() === name.toLowerCase(),
  );
  if (exists) {
    showToast('Thành viên này đã có trong danh sách', 'error');
    return;
  }

  const nextMembers = [
    ...existingMembers,
    {
      id: makeId('m'),
      name,
      linked_account_id: '',
      bank_bin: '',
      bank_account: '',
      bank_owner: '',
      is_settled: false,
      is_owner: false,
    },
  ];

  const latestBills = tableRowsToBills(tableRows);
  const done = startBusy(addMemberBtn, 'Đang thêm');
  const ok = await persistImmediate(
    { ...currentTrip.data, members: nextMembers, bills: latestBills },
    `Đã thêm "${name}"`,
  );
  if (getMembers().some((m) => m.name === name)) {
    settlementTbody.lastElementChild?.classList.add('is-new');
  }
  done();
  if (ok) newMemberInput.value = '';
});

// ===== Member Bank Modal =====
function openMemberBankModal(member) {
  editingMemberBankId = member.id;
  memberBankName.textContent = member.name;
  memberBankBin.value = member.bank_bin || '';
  memberBankAccount.value = member.bank_account || '';
  memberBankOwner.value = member.bank_owner || '';
  openModal(memberBankDialog);
}

memberBankForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!editingMemberBankId) return;

  const nextMembers = getMembers().map((m) =>
    m.id === editingMemberBankId
      ? {
          ...m,
          bank_bin: memberBankBin.value,
          bank_account: memberBankAccount.value.replace(/\s+/g, '').trim(),
          bank_owner: memberBankOwner.value
            .replace(/\s+/g, ' ')
            .trim()
            .toUpperCase(),
        }
      : m,
  );

  const latestBills = tableRowsToBills(tableRows);
  const done = startBusy(memberBankSubmit, 'Đang lưu');
  const ok = await persistImmediate(
    { ...currentTrip.data, members: nextMembers, bills: latestBills },
    'Đã lưu thông tin ngân hàng',
  );
  done();
  if (ok) closeModal(memberBankDialog);
});

// ===== Unified Member Detail Modal (Items + Bank Info) =====
function getBillContextLabel(billId, storeName) {
  if (storeName) return storeName;
  const payerRow = tableRows.find((r) => r.type === 'payer' && r.id === billId);
  if (payerRow && payerRow.payer_id) {
    return `Cụm thanh toán (${getMemberShortName(payerRow.payer_id)})`;
  }
  return 'Chưa gắn người thanh toán';
}

function appendBankDetailRow(labelText, valueText) {
  const row = document.createElement('div');
  row.className = 'detail-bank-row';
  const label = document.createElement('span');
  label.textContent = labelText;
  const val = document.createElement('strong');
  val.textContent = valueText;
  row.appendChild(label);
  row.appendChild(val);
  detailBankInfo.appendChild(row);
}

let tripSuggestedFriends = [];
let tripFriendsLoaded = false;
let tripFriendsLoading = false;
let savedFriendsList = [];
let savedFriendsLoaded = false;
let savedFriendsLoading = false;

async function loadSavedFriends({ force = false } = {}) {
  if (!currentAccount || savedFriendsLoading || (savedFriendsLoaded && !force)) return;
  savedFriendsLoading = true;
  try {
    const data = await apiGet('/api/friends');
    savedFriendsList = Array.isArray(data?.friends) ? data.friends : [];
    savedFriendsLoaded = true;
    if (breakdownDialog?.open && activeDetailMember) {
      renderDetailFriendBox(activeDetailMember);
    }
  } catch {
    // Không chặn popup chi tiết thành viên nếu tải danh bạ lỗi tạm thời
  } finally {
    savedFriendsLoading = false;
  }
}

function isMemberInSavedFriends(memberSummary) {
  if (!memberSummary || !Array.isArray(savedFriendsList) || savedFriendsList.length === 0) {
    return false;
  }
  const linkedId = String(memberSummary.linked_account_id || '').trim();
  const memberName = String(memberSummary.name || '').trim().toLowerCase();
  const memberBin = String(memberSummary.bank_bin || '').trim();
  const memberAcc = String(memberSummary.bank_account || '').replace(/\s+/g, '').trim();

  if (linkedId) {
    return savedFriendsList.some(
      (f) => f && f.type === 'linked' && String(f.account_id || '').trim() === linkedId,
    );
  }
  return savedFriendsList.some((f) => {
    if (!f) return false;
    const fBin = String(f.bank_bin || '').trim();
    const fAcc = String(f.bank_account || '').replace(/\s+/g, '').trim();
    if (memberBin && memberAcc && fBin && fAcc && memberBin === fBin && memberAcc === fAcc) {
      return true;
    }
    const fName = String(f.display_name || f.name || '').trim().toLowerCase();
    return f.type === 'manual' && Boolean(memberName && fName === memberName);
  });
}

function renderDetailFriendBox(memberSummary) {
  if (!detailFriendBox) return;
  detailFriendBox.replaceChildren();
  const memberLinkedId = String(memberSummary?.linked_account_id || '').trim();
  const isSelf = Boolean(
    currentAccount &&
      ((memberLinkedId && memberLinkedId === currentAccount.account_id) ||
        (memberSummary?.is_owner && currentTrip?.access?.isOwner)),
  );
  if (!currentAccount || isSelf) {
    detailFriendBox.classList.add('hidden');
    return;
  }

  detailFriendBox.classList.remove('hidden');
  if (!savedFriendsLoaded) {
    const loadingText = document.createElement('span');
    loadingText.className = 'detail-claim-text';
    loadingText.textContent = 'Đang kiểm tra Hội chí cốt...';
    detailFriendBox.appendChild(loadingText);
    loadSavedFriends();
    return;
  }

  if (isMemberInSavedFriends(memberSummary)) {
    const hint = document.createElement('span');
    hint.className = 'detail-claim-text';
    hint.textContent = 'Đã có trong Hội chí cốt';
    const openLink = document.createElement('a');
    openLink.className = 'btn btn-sm';
    openLink.href = '/?tab=friends';
    openLink.textContent = 'Mở Hội chí cốt';
    detailFriendBox.append(hint, openLink);
    return;
  }

  const hint = document.createElement('span');
  hint.className = 'detail-claim-text';
  hint.textContent = 'Lưu để chọn nhanh ở các cuộc vui sau';
  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'btn btn-outline btn-sm';
  saveBtn.textContent = '+ Lưu chí cốt';
  saveBtn.addEventListener('click', async () => {
    const payload = memberLinkedId
      ? { account_id: memberLinkedId }
      : {
          name: String(memberSummary.name || '').trim(),
          bank_bin: String(memberSummary.bank_bin || '').trim(),
          bank_account: String(memberSummary.bank_account || '').replace(/\s+/g, '').trim(),
          bank_owner: String(memberSummary.bank_owner || '')
            .replace(/\s+/g, ' ')
            .trim()
            .toUpperCase(),
        };
    const done = startBusy(saveBtn, 'Đang lưu');
    try {
      const res = await apiPost('/api/friends', payload);
      savedFriendsList = Array.isArray(res?.friends) ? res.friends : savedFriendsList;
      savedFriendsLoaded = true;
      tripFriendsLoaded = false;
      if (canUserEdit()) loadTripSuggestedFriends();
      if (activeDetailMember) renderDetailFriendBox(activeDetailMember);
      showToast(`Đã lưu "${memberSummary.name}" vào Hội chí cốt`);
    } catch (err) {
      if (err?.status === 409) {
        await loadSavedFriends({ force: true });
        if (activeDetailMember) renderDetailFriendBox(activeDetailMember);
        showToast('Thành viên này đã có trong Hội chí cốt');
      } else {
        showToast(err.message || 'Không thể lưu vào Hội chí cốt', 'error');
      }
    } finally {
      done();
    }
  });
  detailFriendBox.append(hint, saveBtn);
}

function buildFriendChipAvatar(name, avatarUrl) {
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

function renderTripFriendsPicker() {
  if (!tripFriendsPicker || !tripFriendsList) return;
  tripFriendsList.replaceChildren();
  if (!canUserEdit() || !currentAccount || tripSuggestedFriends.length === 0) {
    tripFriendsPicker.classList.add('hidden');
    return;
  }
  const linkedIds = new Set(
    getMembers()
      .map((m) => String(m?.linked_account_id || '').trim())
      .filter(Boolean),
  );
  const existingNames = new Set(
    getMembers()
      .map((m) => String(m?.name || '').trim().toLowerCase())
      .filter(Boolean),
  );
  const available = tripSuggestedFriends.filter((f) => {
    if (!f) return false;
    if (f.account_id && f.type !== 'manual') {
      return !linkedIds.has(f.account_id);
    }
    const nameKey = String(f.display_name || f.name || '').trim().toLowerCase();
    return Boolean(nameKey) && !existingNames.has(nameKey);
  });
  if (available.length === 0) {
    tripFriendsPicker.classList.add('hidden');
    return;
  }
  tripFriendsPicker.classList.remove('hidden');
  available.forEach((friend) => {
    const displayName = friend.display_name || friend.name || 'Thành viên';
    const isLinked = Boolean(friend.account_id) && friend.type !== 'manual';
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'friend-chip';
    chip.appendChild(buildFriendChipAvatar(displayName, friend.avatar_url));
    const label = document.createElement('span');
    label.textContent = `+ ${displayName}`;
    chip.appendChild(label);
    chip.addEventListener('click', async () => {
      if (!canUserEdit()) return;
      chip.disabled = true;
      const newMember = {
        id: makeId('m'),
        name: displayName,
        linked_account_id: isLinked ? friend.account_id : '',
        avatar_url: isLinked ? friend.avatar_url || '' : '',
        bank_bin: friend.bank_bin || '',
        bank_account: friend.bank_account || '',
        bank_owner: friend.bank_owner || '',
        is_settled: false,
        is_owner: false,
      };
      const nextMembers = [...getMembers(), newMember];
      const latestBills = tableRowsToBills(tableRows);
      const ok = await persistImmediate(
        { ...currentTrip.data, members: nextMembers, bills: latestBills },
        `Đã thêm "${displayName}"`,
      );
      if (!ok) chip.disabled = false;
    });
    tripFriendsList.appendChild(chip);
  });
}

async function loadTripSuggestedFriends() {
  if (!currentAccount || tripFriendsLoaded || tripFriendsLoading) return;
  tripFriendsLoading = true;
  try {
    const data = await apiGet('/api/auth/friends');
    tripSuggestedFriends = Array.isArray(data?.friends) ? data.friends : [];
    tripFriendsLoaded = true;
    renderTripFriendsPicker();
  } catch {
    tripSuggestedFriends = [];
    renderTripFriendsPicker();
  } finally {
    tripFriendsLoading = false;
  }
}

function openBreakdownModal(memberSummary) {
  activeDetailMember = memberSummary;
  const freshMember = getMemberById(memberSummary.id) || memberSummary;
  const avatarUrl = String(memberSummary.avatar_url || freshMember.avatar_url || '').trim();
  const isLinked = Boolean(memberSummary.linked_account_id || freshMember.linked_account_id || memberSummary.is_owner);
  const initial = (String(memberSummary.name || '?').trim()[0] || '?').toUpperCase();

  if (detailMemberAvatar) {
    detailMemberAvatar.replaceChildren();
    if (isLinked) {
      detailMemberAvatar.classList.remove('hidden');
      if (avatarUrl) {
        const img = document.createElement('img');
        img.src = avatarUrl;
        img.alt = '';
        img.referrerPolicy = 'no-referrer';
        img.addEventListener('error', () => {
          detailMemberAvatar.textContent = initial;
        });
        detailMemberAvatar.appendChild(img);
      } else {
        detailMemberAvatar.textContent = initial;
      }
    } else {
      detailMemberAvatar.classList.add('hidden');
    }
  }

  breakdownDialogTitle.textContent = memberSummary.name;
  detailOwnerBadge.classList.toggle('hidden', !memberSummary.is_owner);
  detailLinkedBadge?.classList.toggle('hidden', !(isLinked && !memberSummary.is_owner));
  breakdownList.replaceChildren();

  const items = memberSummary.itemsBreakdown || [];
  if (items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'muted text-sm';
    empty.textContent = 'Chưa có mặt hàng nào được chia cho thành viên này.';
    breakdownList.appendChild(empty);
  } else {
    items.forEach((it) => {
      const row = document.createElement('div');
      row.className = 'breakdown-row';

      const left = document.createElement('div');
      const title = document.createElement('div');
      title.className = 'text-strong';
      title.textContent = it.itemName;
      left.appendChild(title);

      const contextLabel = getBillContextLabel(it.billId, it.storeName);
      const meta = document.createElement('div');
      meta.className = 'breakdown-meta';
      meta.textContent = it.isAdjustment
        ? `${contextLabel} - Phân bổ theo tỷ lệ tiêu dùng`
        : `${contextLabel} - Tổng món ${formatVnd(it.itemTotal)} chia ${it.consumerCount} người`;
      left.appendChild(meta);

      const amount = document.createElement('span');
      amount.className = 'text-strong';
      amount.textContent = formatVnd(it.shareAmount);

      row.appendChild(left);
      row.appendChild(amount);
      breakdownList.appendChild(row);
    });
  }

  breakdownTotalVal.textContent = formatVnd(memberSummary.consumed);

  detailBankInfo.replaceChildren();
  const bank = findBankByBin(memberSummary.bank_bin);
  if (memberSummary.bank_bin && memberSummary.bank_account) {
    appendBankDetailRow(
      'Ngân hàng',
      bank ? `${bank.name} (${bank.code})` : memberSummary.bank_bin,
    );
    appendBankDetailRow('Số tài khoản', memberSummary.bank_account);
    if (memberSummary.bank_owner) {
      appendBankDetailRow('Chủ tài khoản', memberSummary.bank_owner);
    }
  } else {
    const missing = document.createElement('span');
    missing.className = 'muted text-sm';
    missing.textContent = 'Chưa cập nhật thông tin ngân hàng VietQR.';
    detailBankInfo.appendChild(missing);
  }

  detailEditBankBtn.classList.toggle('hidden', !canUserEdit());
  detailDeleteMemberBtn.classList.toggle(
    'hidden',
    !(canUserEdit() && !memberSummary.is_owner),
  );

  detailClaimBox.replaceChildren();
  const memberLinkedId = String(memberSummary.linked_account_id || '').trim();
  const isMe = Boolean(currentAccount && memberLinkedId === currentAccount.account_id);
  const currentClaim = getCurrentClaimedMember();
  const shortName = getMemberShortName(memberSummary.id);

  if (!currentAccount && !memberSummary.is_owner && !memberLinkedId) {
    const returnTo = encodeURIComponent(`${window.location.pathname}${window.location.search}`);
    const hint = document.createElement('span');
    hint.className = 'detail-claim-text';
    hint.textContent = `Bạn là ${shortName}?`;
    const loginLink = document.createElement('a');
    loginLink.className = 'btn btn-primary btn-sm';
    loginLink.href = `/login.html?returnTo=${returnTo}`;
    loginLink.textContent = `Đăng nhập để nhận diện`;
    detailClaimBox.appendChild(hint);
    detailClaimBox.appendChild(loginLink);
    detailClaimBox.classList.remove('hidden');
  } else if (currentAccount && !currentClaim && !memberSummary.is_owner && !memberLinkedId) {
    const hint = document.createElement('span');
    hint.className = 'detail-claim-text';
    hint.textContent = 'Liên kết với tài khoản của bạn để lưu vào "Cuộc vui của bạn"';
    const claimBtn = document.createElement('button');
    claimBtn.type = 'button';
    claimBtn.className = 'btn btn-primary btn-sm';
    claimBtn.textContent = `Tôi là ${shortName}`;
    claimBtn.addEventListener('click', async () => {
      const done = startBusy(claimBtn, 'Đang liên kết');
      const ok = await claimMemberById(memberSummary.id);
      done();
      if (ok) closeModal(breakdownDialog);
    });
    detailClaimBox.appendChild(hint);
    detailClaimBox.appendChild(claimBtn);
    detailClaimBox.classList.remove('hidden');
  } else if (isMe && !memberSummary.is_owner) {
    const hint = document.createElement('span');
    hint.className = 'detail-claim-text';
    hint.textContent = 'Đã liên kết với tài khoản của bạn';
    const unclaimBtn = document.createElement('button');
    unclaimBtn.type = 'button';
    unclaimBtn.className = 'btn btn-danger-ghost btn-sm';
    unclaimBtn.textContent = 'Hủy liên kết';
    unclaimBtn.addEventListener('click', async () => {
      const done = startBusy(unclaimBtn, 'Đang hủy');
      const ok = await unclaimCurrentMember();
      done();
      if (ok) closeModal(breakdownDialog);
    });
    detailClaimBox.appendChild(hint);
    detailClaimBox.appendChild(unclaimBtn);
    detailClaimBox.classList.remove('hidden');
  } else {
    detailClaimBox.classList.add('hidden');
  }

  renderDetailFriendBox(memberSummary);
  openModal(breakdownDialog);
}

detailEditBankBtn.addEventListener('click', () => {
  if (!activeDetailMember) return;
  const target = activeDetailMember;
  closeModal(breakdownDialog);
  openMemberBankModal(target);
});

detailDeleteMemberBtn.addEventListener('click', async () => {
  if (!activeDetailMember || !canUserEdit() || activeDetailMember.is_owner) return;
  const target = activeDetailMember;
  const memberId = target.id;
  const memberName = target.name || getMemberShortName(memberId);

  if (Math.abs(target.paid || 0) > 0.5 || Math.abs(target.consumed || 0) > 0.5) {
    const confirmed = window.confirm(
      `Thành viên "${memberName}" đang có chi tiêu trong cuộc vui. Bạn chắc chắn muốn xóa khỏi danh sách?`,
    );
    if (!confirmed) return;
  }

  const nextMembers = getMembers().filter((m) => m.id !== memberId);
  const nextRows = tableRows.map((row) => {
    if (row.type === 'item') {
      const nextConsumers = Array.isArray(row.consumers)
        ? row.consumers.filter((id) => id !== memberId)
        : [];
      return { ...row, consumers: nextConsumers };
    }
    if (row.type === 'payer' && row.payer_id === memberId) {
      return { ...row, payer_id: '' };
    }
    return row;
  });

  const nextBills = tableRowsToBills(nextRows);
  const done = startBusy(detailDeleteMemberBtn, 'Đang xóa');
  const ok = await persistImmediate(
    { ...currentTrip.data, members: nextMembers, bills: nextBills },
    `Đã xóa thành viên "${memberName}"`,
  );
  done();
  if (ok) closeModal(breakdownDialog);
});

// Đầu mối chuyển cho chủ nợ phụ thì người được đánh dấu là người nhận, còn lại là người chuyển
function getSettleMemberId(transfer) {
  return transfer.fromId === currentSummary?.highestCreditorId ? transfer.toId : transfer.fromId;
}

// ===== VietQR Transfer Modal (No transfer memo) =====
function openVietQrModal(transfer) {
  activeTransfer = transfer;
  const fromShort = getMemberShortName(transfer.fromId);
  const toShort = getMemberShortName(transfer.toId);
  const bank = findBankByBin(transfer.toBank?.bank_bin);
  const account = transfer.toBank?.bank_account || '';
  const owner = transfer.toBank?.bank_owner || transfer.toName;

  activeQrPayload = {
    account,
    amount: String(transfer.amount),
  };

  qrTransferRoute.textContent = `${fromShort} chuyển cho ${toShort}`;
  qrBankLabel.textContent = bank
    ? `${bank.name} (${bank.code})`
    : 'Chưa cập nhật';
  qrAccountLabel.textContent = account || 'Chưa cập nhật';

  const ownerAsciiUpper = owner
    ? removeVietnameseDiacritics(owner).replace(/\s+/g, ' ').trim().toUpperCase()
    : '';
  if (ownerAsciiUpper) {
    qrOwnerLabel.textContent = ownerAsciiUpper;
    qrOwnerRow.classList.remove('hidden');
  } else {
    qrOwnerLabel.textContent = '';
    qrOwnerRow.classList.add('hidden');
  }

  qrAmountLabel.textContent = formatVnd(transfer.amount);


  const qrUrl = buildVietQrUrl({
    bankBin: transfer.toBank?.bank_bin,
    bankAccount: account,
    bankOwner: owner,
    amount: transfer.amount,
    addInfo: '',
  });

  if (qrUrl) {
    qrTransferImg.src = qrUrl;
    qrTransferPlate.classList.remove('hidden');
    qrTransferMissing.classList.add('hidden');
  } else {
    qrTransferImg.removeAttribute('src');
    qrTransferPlate.classList.add('hidden');
    qrTransferMissing.textContent = `${toShort} chưa cập nhật ngân hàng VietQR. ${
      canUserEdit()
        ? 'Bấm vào tên người nhận ở bảng Thống kê để bổ sung ngân hàng.'
        : ''
    }`;
    qrTransferMissing.classList.remove('hidden');
  }

  const targetMember = currentSummary?.members.find((m) => m.id === getSettleMemberId(transfer));
  const showDoneBtn = Boolean(canUserEdit() && targetMember && !targetMember.is_settled);
  markTransferDoneBtn.classList.toggle('hidden', !showDoneBtn);

  openModal(vietQrDialog);
}

markTransferDoneBtn.addEventListener('click', async () => {
  if (!activeTransfer || !canUserEdit()) return;
  const settleMemberId = getSettleMemberId(activeTransfer);
  const targetShort = getMemberShortName(settleMemberId);
  const isCreditorPayout = settleMemberId === activeTransfer.toId;
  const nextMembers = getMembers().map((orig) =>
    orig.id === settleMemberId ? { ...orig, is_settled: true } : orig,
  );
  const latestBills = tableRowsToBills(tableRows);
  const done = startBusy(markTransferDoneBtn, 'Đang lưu');
  const ok = await persistImmediate(
    { ...currentTrip.data, members: nextMembers, bills: latestBills },
    isCreditorPayout
      ? `Đã đánh dấu ${targetShort} đã nhận tiền`
      : `Đã đánh dấu ${targetShort} đã chuyển khoản`,
  );
  done();
  if (ok) closeModal(vietQrDialog);
});

async function copyText(text, label) {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    showToast(`Đã sao chép ${label}`);
  } catch {
    showToast('Không thể sao chép', 'error');
  }
}

// Nhấp đúp (hoặc Enter) vào số để sao chép
function bindCopyValue(node, key, label) {
  const copy = () => {
    if (activeQrPayload[key]) copyText(activeQrPayload[key], label);
  };
  node.addEventListener('dblclick', copy);
  node.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    copy();
  });
}
bindCopyValue(document.getElementById('qr-account-label'), 'account', 'số tài khoản');
bindCopyValue(document.getElementById('qr-amount-label'), 'amount', 'số tiền');

function removeRecentViewedTrip(tripCode) {
  const codeUpper = String(tripCode || '').trim().toUpperCase();
  if (!codeUpper) return;
  try {
    const prev = JSON.parse(localStorage.getItem(RECENT_VIEWED_KEY) || '[]');
    const list = Array.isArray(prev) ? prev : [];
    const next = list.filter(
      (item) => item && String(item.trip_code || '').trim().toUpperCase() !== codeUpper,
    );
    localStorage.setItem(RECENT_VIEWED_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

function recordRecentViewedTrip(trip, summary) {
  if (!trip?.trip_code) return;
  try {
    const raw = localStorage.getItem(RECENT_VIEWED_KEY);
    const prev = JSON.parse(raw || '[]');
    const list = Array.isArray(prev) ? prev : [];
    const entry = {
      trip_id: trip.trip_id || '',
      trip_code: trip.trip_code,
      title: trip.title || trip.trip_code,
      role: trip.access?.role || 'viewer',
      share_permission: trip.share_permission === 'edit' ? 'edit' : 'view',
      total_spent: Math.round(summary?.totalSpent || 0),
      member_count: Array.isArray(summary?.members)
        ? summary.members.length
        : 0,
      viewed_at: new Date().toISOString(),
    };
    const filtered = list.filter((item) => {
      if (!item) return false;
      if (entry.trip_id && item.trip_id === entry.trip_id) return false;
      if (item.trip_code === entry.trip_code) return false;
      return true;
    });
    const next = [entry, ...filtered].slice(0, 10);
    localStorage.setItem(RECENT_VIEWED_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

// ===== Receipt Scanner, Minimizable Progress Widget & Side-by-Side Review =====
const MINI_RING_CIRCUMFERENCE = 100.53;
const MAX_RECEIPT_IMAGES = 8;
let scanRequestToken = 0;
let filePickMode = 'replace';

let scanState = {
  entries: [], // [{ id, file, previewUrl, driveFile }]
  activePreviewIndex: 0,
  billDate: '',
  printedTotal: 0,
  items: [],
  confidenceNote: '',
  model: '',
  tier: 'default',
  isBusy: false,
  status: 'idle',
  hasActiveSession: false,
  isMinimized: false,
  progress: 0,
  progressTimer: null,
};

function updateMiniWidgetUI() {
  const show = scanState.isMinimized && scanState.hasActiveSession;
  receiptMiniWidget.classList.toggle('hidden', !show);
  if (!show) return;

  receiptMiniWidget.classList.toggle('is-done', scanState.status === 'done');
  receiptMiniWidget.classList.toggle('is-error', scanState.status === 'error');

  if (scanState.status === 'done') {
    receiptMiniRing.style.strokeDashoffset = '0';
    receiptMiniPercent.textContent = '✓';
    receiptMiniTitle.textContent = 'Đã quét xong hóa đơn';
    receiptMiniSub.textContent = 'Bấm để xem và thêm';
  } else if (scanState.status === 'error') {
    receiptMiniRing.style.strokeDashoffset = '0';
    receiptMiniPercent.textContent = '!';
    receiptMiniTitle.textContent = 'Quét hóa đơn thất bại';
    receiptMiniSub.textContent = 'Bấm để xem chi tiết';
  } else {
    const pct = Math.max(0, Math.min(99, Math.round(scanState.progress)));
    const offset = MINI_RING_CIRCUMFERENCE * (1 - pct / 100);
    receiptMiniRing.style.strokeDashoffset = String(offset.toFixed(2));
    receiptMiniPercent.textContent = `${pct}%`;
    receiptMiniTitle.textContent =
      scanState.tier === 'pro'
        ? 'Đang quét lại hóa đơn...'
        : 'Đang quét hóa đơn...';
    receiptMiniSub.textContent = 'Bấm để mở lại';
  }
}

function stopScanProgress(finalPct = null) {
  if (scanState.progressTimer) {
    clearInterval(scanState.progressTimer);
    scanState.progressTimer = null;
  }
  if (typeof finalPct === 'number') {
    scanState.progress = finalPct;
  }
  updateMiniWidgetUI();
}

function startScanProgress() {
  stopScanProgress();
  scanState.progress = 8;
  updateMiniWidgetUI();
  scanState.progressTimer = setInterval(() => {
    const remaining = 94 - scanState.progress;
    const step = Math.max(0.8, remaining * 0.14);
    scanState.progress = Math.min(92, scanState.progress + step);
    updateMiniWidgetUI();
  }, 350);
}

function minimizeReceiptScanDialog() {
  if (!scanState.hasActiveSession && !scanState.isBusy) {
    closeModal(receiptScanDialog);
    return;
  }
  scanState.isMinimized = true;
  updateMiniWidgetUI();
  closeModal(receiptScanDialog);
}

function restoreReceiptScanDialog() {
  scanState.isMinimized = false;
  updateMiniWidgetUI();
  openModal(receiptScanDialog);
}

function revokeAllScanPreviewUrls() {
  scanState.entries.forEach((entry) => {
    if (entry?.previewUrl) URL.revokeObjectURL(entry.previewUrl);
  });
}

function setActiveScanPreview(index) {
  if (scanState.entries.length === 0) {
    scanState.activePreviewIndex = 0;
    receiptPreviewImg.removeAttribute('src');
    return;
  }
  const safeIndex = Math.max(0, Math.min(scanState.entries.length - 1, index));
  scanState.activePreviewIndex = safeIndex;
  receiptPreviewImg.src = scanState.entries[safeIndex].previewUrl;
}

function renderScanThumbs() {
  if (!receiptThumbsBar) return;
  receiptThumbsBar.replaceChildren();
  const count = scanState.entries.length;
  receiptThumbsBar.classList.toggle('hidden', count <= 1);
  if (receiptAddMoreBtn) {
    receiptAddMoreBtn.disabled = count >= MAX_RECEIPT_IMAGES;
    receiptAddMoreBtn.textContent =
      count >= MAX_RECEIPT_IMAGES
        ? `Tối đa ${MAX_RECEIPT_IMAGES} ảnh`
        : '+ Thêm ảnh';
  }
  if (count <= 1) return;

  scanState.entries.forEach((entry, idx) => {
    const item = document.createElement('div');
    item.className = 'receipt-thumb-item';
    item.setAttribute('role', 'listitem');

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `receipt-thumb-btn${idx === scanState.activePreviewIndex ? ' is-active' : ''}`;
    btn.setAttribute('aria-label', `Xem ảnh hóa đơn ${idx + 1}`);
    const img = document.createElement('img');
    img.src = entry.previewUrl;
    img.alt = '';
    btn.appendChild(img);
    btn.addEventListener('click', () => {
      setActiveScanPreview(idx);
      renderScanThumbs();
    });

    const badge = document.createElement('span');
    badge.className = 'receipt-thumb-badge';
    badge.textContent = String(idx + 1);

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'receipt-thumb-remove';
    removeBtn.textContent = '×';
    removeBtn.setAttribute('aria-label', `Xóa ảnh ${idx + 1}`);
    removeBtn.addEventListener('click', () => removeScanEntry(entry.id));

    item.append(btn, badge, removeBtn);
    receiptThumbsBar.appendChild(item);
  });
}

async function removeScanEntry(entryId) {
  const idx = scanState.entries.findIndex((e) => e.id === entryId);
  if (idx === -1) return;
  const [removed] = scanState.entries.splice(idx, 1);
  if (removed?.previewUrl) URL.revokeObjectURL(removed.previewUrl);

  if (scanState.entries.length === 0) {
    resetReceiptScanDialog();
    return;
  }

  setActiveScanPreview(Math.min(scanState.activePreviewIndex, scanState.entries.length - 1));
  renderScanThumbs();
  await runReceiptScanRequest({ tier: 'default', useRescan: false });
}

function populateScanPayerSelect(selectedId) {
  scanPayerSelect.replaceChildren();
  const members = getMembers();
  if (members.length === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'Chưa có thành viên';
    scanPayerSelect.appendChild(opt);
    return;
  }
  members.forEach((m) => {
    const opt = document.createElement('option');
    opt.value = m.id;
    opt.textContent = getMemberShortName(m.id);
    if (m.id === selectedId) opt.selected = true;
    scanPayerSelect.appendChild(opt);
  });
}

function resetReceiptScanDialog() {
  scanRequestToken += 1;
  stopScanProgress(0);
  revokeAllScanPreviewUrls();
  scanState = {
    entries: [],
    activePreviewIndex: 0,
    billDate: '',
    printedTotal: 0,
    items: [],
    confidenceNote: '',
    model: '',
    tier: 'default',
    isBusy: false,
    status: 'idle',
    hasActiveSession: false,
    isMinimized: false,
    progress: 0,
    progressTimer: null,
  };
  filePickMode = 'replace';
  receiptFileInput.value = '';
  receiptPreviewImg.removeAttribute('src');
  receiptThumbsBar?.replaceChildren();
  receiptThumbsBar?.classList.add('hidden');
  if (receiptAddMoreBtn) {
    receiptAddMoreBtn.disabled = false;
    receiptAddMoreBtn.textContent = '+ Thêm ảnh';
  }
  receiptScanError.textContent = '';
  receiptScanError.classList.add('hidden');
  receiptScanningState.classList.add('hidden');
  receiptResultsPane.classList.add('hidden');
  receiptReviewGrid.classList.add('hidden');
  receiptDropzone.classList.remove('hidden');
  scanApplyBtn.disabled = true;
  rescanProBtn.disabled = false;
  updateMiniWidgetUI();
}

function openReceiptScanDialog() {
  if (!canUserEdit()) return;
  if (scanState.hasActiveSession) {
    restoreReceiptScanDialog();
    return;
  }
  resetReceiptScanDialog();
  const members = getMembers();
  const defaultPayer =
    members.find((m) => m.is_owner)?.id || members[0]?.id || '';
  populateScanPayerSelect(defaultPayer);
  openModal(receiptScanDialog);
}

openReceiptScanBtn.addEventListener('click', openReceiptScanDialog);
receiptMinimizeBtn.addEventListener('click', minimizeReceiptScanDialog);
receiptMiniWidget.addEventListener('click', restoreReceiptScanDialog);
receiptCancelBtn.addEventListener('click', () => {
  resetReceiptScanDialog();
  closeModal(receiptScanDialog);
});
receiptScanDialog.addEventListener('close', () => {
  if (scanState.isMinimized) {
    return;
  }
  if (scanState.isBusy) {
    scanState.isMinimized = true;
    updateMiniWidgetUI();
    return;
  }
  resetReceiptScanDialog();
});

function buildEditableItemsFromReceipt(receipt) {
  const result = [];
  const rawItems = Array.isArray(receipt?.items) ? receipt.items : [];

  rawItems.forEach((it) => {
    const qty = toNumber(it.quantity, 1) > 0 ? toNumber(it.quantity, 1) : 1;
    const price = Math.round(toNumber(it.unit_price, 0));
    result.push({
      id: makeId('sitem'),
      name: String(it.name || '').trim(),
      unit_price: price,
      quantity: qty,
      note: String(it.note || '').trim(),
    });
    const disc = Math.round(toNumber(it.discount, 0));
    if (disc !== 0) {
      result.push({
        id: makeId('sitem'),
        name: `Khuyến mãi: ${String(it.name || 'Mặt hàng').trim()}`,
        unit_price: -Math.abs(disc),
        quantity: 1,
        note: 'Giảm giá dòng',
      });
    }
  });

  const extraDisc = Math.round(toNumber(receipt?.extra_discount, 0));
  if (extraDisc !== 0) {
    result.push({
      id: makeId('sitem'),
      name: 'Giảm giá toàn bill',
      unit_price: -Math.abs(extraDisc),
      quantity: 1,
      note: 'Voucher / khuyến mãi bill',
    });
  }

  const extraFee = Math.round(toNumber(receipt?.extra_fee, 0));
  if (extraFee > 0) {
    result.push({
      id: makeId('sitem'),
      name: 'Phí ship / Phụ thu',
      unit_price: extraFee,
      quantity: 1,
      note: 'Phí tách riêng',
    });
  }

  return result;
}

function updateScanTotalsAndMismatch() {
  const computed = Math.round(
    scanState.items.reduce(
      (sum, it) => sum + toNumber(it.unit_price, 0) * toNumber(it.quantity, 1),
      0,
    ),
  );
  scanPrintedTotal.textContent =
    scanState.printedTotal > 0 ? formatVnd(scanState.printedTotal) : 'Không rõ';
  scanComputedTotal.textContent = formatVnd(computed);

  const diff = computed - scanState.printedTotal;
  const hasMismatch = scanState.printedTotal > 0 && Math.abs(diff) >= 500;

  if (hasMismatch) {
    scanMismatchText.textContent = `Lệch ${formatVnd(Math.abs(diff))} so với tổng trên bill.`;
    rescanProBtn.classList.toggle('hidden', scanState.tier === 'pro');
    scanMismatchBanner.classList.remove('hidden');
  } else {
    scanMismatchBanner.classList.add('hidden');
  }

  scanApplyBtn.disabled = scanState.items.length === 0 || scanState.isBusy;
}

function renderScanItemsTable() {
  scanItemsTbody.replaceChildren();

  scanState.items.forEach((item) => {
    const tr = document.createElement('tr');

    const tdName = document.createElement('td');
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'cell-input';
    nameInput.value = item.name;
    nameInput.placeholder = 'Tên mặt hàng...';
    nameInput.addEventListener('input', () => {
      item.name = nameInput.value;
    });
    tdName.appendChild(nameInput);
    tr.appendChild(tdName);

    const tdPrice = document.createElement('td');
    tdPrice.className = 'num';
    const priceInput = document.createElement('input');
    priceInput.type = 'text';
    priceInput.inputMode = 'decimal';
    priceInput.className = `cell-input num${item.unit_price < 0 ? ' cell-negative' : ''}`;
    priceInput.value = formatNumberDots(item.unit_price);
    priceInput.placeholder = '0';
    priceInput.addEventListener('input', () => {
      const oldVal = priceInput.value;
      const oldCaret = priceInput.selectionStart ?? oldVal.length;
      const countBefore = countMeaningfulChars(oldVal, oldCaret);
      const { formatted, numeric } = formatRawNumericInput(oldVal);
      if (priceInput.value !== formatted) {
        priceInput.value = formatted;
        const nextCaret = findCaretForMeaningfulCount(formatted, countBefore);
        try {
          priceInput.setSelectionRange(nextCaret, nextCaret);
        } catch {
          // Ignore selection errors
        }
      }
      item.unit_price = numeric;
      priceInput.classList.toggle('cell-negative', numeric < 0);
      totalSpan.textContent = formatVnd(numeric * item.quantity);
      totalSpan.classList.toggle('is-negative', numeric * item.quantity < 0);
      updateScanTotalsAndMismatch();
    });
    tdPrice.appendChild(priceInput);
    tr.appendChild(tdPrice);

    const tdQty = document.createElement('td');
    tdQty.className = 'num';
    const qtyInput = document.createElement('input');
    qtyInput.type = 'number';
    qtyInput.min = '0';
    qtyInput.step = 'any';
    qtyInput.className = 'cell-input num';
    qtyInput.value = String(item.quantity);
    qtyInput.addEventListener('input', () => {
      item.quantity = qtyInput.value === '' ? 1 : toNumber(qtyInput.value, 1);
      totalSpan.textContent = formatVnd(item.unit_price * item.quantity);
      totalSpan.classList.toggle(
        'is-negative',
        item.unit_price * item.quantity < 0,
      );
      updateScanTotalsAndMismatch();
    });
    tdQty.appendChild(qtyInput);
    tr.appendChild(tdQty);

    const tdTotal = document.createElement('td');
    tdTotal.className = 'num';
    const totalSpan = document.createElement('span');
    const lineVal = item.unit_price * item.quantity;
    totalSpan.className = `cell-total-text${lineVal < 0 ? ' is-negative' : ''}`;
    totalSpan.textContent = formatVnd(lineVal);
    tdTotal.appendChild(totalSpan);
    tr.appendChild(tdTotal);

    const tdDel = document.createElement('td');
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'row-del-btn';
    delBtn.textContent = '×';
    delBtn.setAttribute('aria-label', 'Xóa dòng');
    delBtn.addEventListener('click', () => {
      scanState.items = scanState.items.filter((it) => it.id !== item.id);
      updateScanTotalsAndMismatch();
      playLeave(tr).then(() => {
        if (tr.isConnected) renderScanItemsTable();
      });
    });
    tdDel.appendChild(delBtn);
    tr.appendChild(tdDel);

    scanItemsTbody.appendChild(tr);
  });
}

function applyScanResponse(data, { usedUpload = false } = {}) {
  const scan = data?.scan || {};
  const receipt = scan.receipt || {};

  const returnedFiles = Array.isArray(data?.drive_files) && data.drive_files.length > 0
    ? data.drive_files
    : data?.drive_file
      ? [data.drive_file]
      : [];

  if (usedUpload && returnedFiles.length > 0) {
    scanState.entries.forEach((entry, idx) => {
      if (returnedFiles[idx]) entry.driveFile = returnedFiles[idx];
    });
  } else if (returnedFiles.length > 0 && returnedFiles.length === scanState.entries.length) {
    scanState.entries.forEach((entry, idx) => {
      if (returnedFiles[idx]) entry.driveFile = returnedFiles[idx];
    });
  }

  scanState.model = scan.model || '';
  scanState.tier = scan.tier || 'default';
  scanState.billDate = receipt.bill_date || getTodayIso();
  scanState.printedTotal = Math.round(toNumber(receipt.printed_total, 0));
  scanState.confidenceNote = String(receipt.confidence_note || '');
  scanState.items = buildEditableItemsFromReceipt(receipt);

  scanStoreInput.value = receipt.store_name || '';

  renderScanItemsTable();
  updateScanTotalsAndMismatch();

  receiptScanningState.classList.add('hidden');
  receiptScanError.classList.add('hidden');
  receiptResultsPane.classList.remove('hidden');
}

async function runReceiptScanRequest({
  tier = 'default',
  useRescan = false,
} = {}) {
  if (!currentTrip || scanState.entries.length === 0) return;
  const reqToken = ++scanRequestToken;
  const imageCount = scanState.entries.length;
  scanState.isBusy = true;
  scanState.status = 'scanning';
  scanState.hasActiveSession = true;
  scanState.tier = tier;
  scanApplyBtn.disabled = true;
  rescanProBtn.disabled = true;
  receiptScanError.classList.add('hidden');
  receiptResultsPane.classList.add('hidden');
  receiptScanningText.textContent =
    tier === 'pro'
      ? `Đang quét lại ${imageCount > 1 ? `${imageCount} ảnh hóa đơn` : 'hóa đơn'}...`
      : imageCount > 1
        ? `Đang ghép và đọc ${imageCount} ảnh hóa đơn...`
        : 'Đang đọc hóa đơn...';
  receiptScanningState.classList.remove('hidden');
  startScanProgress();

  let usedUpload = false;
  try {
    let response;
    const savedIds = scanState.entries
      .map((entry) => entry.driveFile?.fileId || '')
      .filter(Boolean);
    const allSaved = savedIds.length === imageCount && imageCount > 0;

    if (useRescan && allSaved) {
      response = await fetch(
        `/api/receipts/code/${encodeURIComponent(currentTrip.trip_code)}/rescan`,
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ file_ids: savedIds, tier }),
        },
      );
    } else {
      // Chỉ quét OCR trước; ảnh chỉ được lưu lên Drive/local khi người dùng bấm "Thêm vào bảng chi tiêu"
      usedUpload = false;
      const formData = new FormData();
      scanState.entries.forEach((entry) => {
        formData.append('images', entry.file);
      });
      formData.append('tier', tier);
      formData.append('upload_to_drive', 'false');
      response = await fetch(
        `/api/receipts/code/${encodeURIComponent(currentTrip.trip_code)}/scan`,
        {
          method: 'POST',
          credentials: 'same-origin',
          body: formData,
        },
      );
    }

    const data = await response.json().catch(() => ({}));
    if (reqToken !== scanRequestToken) return;
    if (!response.ok) {
      throw new Error(
        data.error || `Lỗi quét hóa đơn (HTTP ${response.status}).`,
      );
    }
    scanState.isBusy = false;
    scanState.status = 'done';
    applyScanResponse(data, { usedUpload });
    stopScanProgress(100);
    if (scanState.isMinimized) {
      showToast('Quét xong - mở cửa sổ góc phải');
    }
  } catch (err) {
    if (reqToken !== scanRequestToken) return;
    scanState.isBusy = false;
    scanState.status = 'error';
    stopScanProgress(100);
    receiptScanningState.classList.add('hidden');
    receiptScanError.textContent = err.message || 'Không thể quét ảnh hóa đơn.';
    receiptScanError.classList.remove('hidden');
    if (scanState.items.length > 0) {
      receiptResultsPane.classList.remove('hidden');
    }
    if (scanState.isMinimized) {
      showToast(err.message || 'Không thể quét ảnh hóa đơn', 'error');
    }
  } finally {
    if (reqToken === scanRequestToken) {
      scanState.isBusy = false;
      rescanProBtn.disabled = false;
      scanApplyBtn.disabled = scanState.items.length === 0;
      updateMiniWidgetUI();
    }
  }
}

async function handleReceiptFilesSelected(rawFiles, { append = false } = {}) {
  const incoming = Array.from(rawFiles || []).filter(
    (f) => f && f.type && f.type.startsWith('image/'),
  );
  if (incoming.length === 0) {
    showToast('Vui lòng chọn tệp hình ảnh hợp lệ', 'error');
    return;
  }

  const baseCount = append ? scanState.entries.length : 0;
  const remainingSlots = MAX_RECEIPT_IMAGES - baseCount;
  if (remainingSlots <= 0) {
    showToast(`Tối đa ${MAX_RECEIPT_IMAGES} ảnh cho mỗi hóa đơn`, 'error');
    return;
  }

  let filesToAdd = incoming;
  if (incoming.length > remainingSlots) {
    filesToAdd = incoming.slice(0, remainingSlots);
    showToast(`Chỉ nhận tối đa ${MAX_RECEIPT_IMAGES} ảnh cho mỗi hóa đơn`, 'error');
  }

  const compressToken = ++scanRequestToken;
  if (!append) {
    revokeAllScanPreviewUrls();
    scanState.entries = [];
    scanState.activePreviewIndex = 0;
  }
  scanState.items = [];
  scanState.hasActiveSession = true;
  scanState.status = 'scanning';
  scanState.tier = 'default';
  scanState.isBusy = true;
  receiptDropzone.classList.add('hidden');
  receiptReviewGrid.classList.remove('hidden');
  receiptScanError.classList.add('hidden');
  receiptResultsPane.classList.add('hidden');
  const expectedCount = baseCount + filesToAdd.length;
  receiptScanningText.textContent =
    expectedCount > 1
      ? `Đang nén ${expectedCount} ảnh hóa đơn...`
      : 'Đang đọc hóa đơn...';
  receiptScanningState.classList.remove('hidden');
  startScanProgress();

  try {
    const compressedList = await Promise.all(
      filesToAdd.map((file) =>
        compressReceiptImage(file, {
          maxWidth: 1024,
          quality: 0.78,
        }),
      ),
    );
    if (compressToken !== scanRequestToken) return;

    const newEntries = compressedList.map((compressed) => ({
      id: makeId('simg'),
      file: compressed.file,
      previewUrl: URL.createObjectURL(compressed.blob),
      driveFile: null,
    }));

    if (append) {
      scanState.entries.push(...newEntries);
      scanState.entries.forEach((e) => {
        e.driveFile = null;
      });
      setActiveScanPreview(scanState.entries.length - 1);
    } else {
      scanState.entries = newEntries;
      setActiveScanPreview(0);
    }
    renderScanThumbs();

    await runReceiptScanRequest({
      tier: 'default',
      useRescan: false,
    });
  } catch (err) {
    if (compressToken !== scanRequestToken) return;
    scanState.isBusy = false;
    scanState.status = 'error';
    stopScanProgress(100);
    receiptScanningState.classList.add('hidden');
    receiptScanError.textContent = err.message || 'Không thể nén ảnh hóa đơn.';
    receiptScanError.classList.remove('hidden');
    if (scanState.isMinimized) {
      showToast(err.message || 'Không thể nén ảnh hóa đơn', 'error');
    }
  }
}

receiptDropzone.addEventListener('click', () => {
  filePickMode = 'replace';
  receiptFileInput.value = '';
  receiptFileInput.click();
});
receiptDropzone.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    filePickMode = 'replace';
    receiptFileInput.value = '';
    receiptFileInput.click();
  }
});
receiptAddMoreBtn?.addEventListener('click', () => {
  filePickMode = 'append';
  receiptFileInput.value = '';
  receiptFileInput.click();
});
// Giữ nguyên trang rà soát, chỉ thay ảnh khi đã chọn xong
receiptPickAnotherBtn.addEventListener('click', () => {
  filePickMode = 'replace';
  receiptFileInput.value = '';
  receiptFileInput.click();
});
receiptFileInput.addEventListener('change', () => {
  const files = Array.from(receiptFileInput.files || []);
  if (files.length > 0) {
    handleReceiptFilesSelected(files, { append: filePickMode === 'append' });
  }
  filePickMode = 'replace';
});

['dragenter', 'dragover'].forEach((evtName) => {
  receiptDropzone.addEventListener(evtName, (event) => {
    event.preventDefault();
    receiptDropzone.classList.add('is-dragover');
  });
});
['dragleave', 'drop'].forEach((evtName) => {
  receiptDropzone.addEventListener(evtName, (event) => {
    event.preventDefault();
    receiptDropzone.classList.remove('is-dragover');
  });
});
receiptDropzone.addEventListener('drop', (event) => {
  const files = Array.from(event.dataTransfer?.files || []);
  if (files.length > 0) handleReceiptFilesSelected(files, { append: false });
});

document.addEventListener('paste', (event) => {
  if (!receiptScanDialog.open || scanState.isBusy) return;
  const items = Array.from(event.clipboardData?.items || []);
  const files = items
    .filter((it) => it.type.startsWith('image/'))
    .map((it) => it.getAsFile())
    .filter(Boolean);
  if (files.length === 0) return;
  const append = scanState.entries.length > 0 && !receiptReviewGrid.classList.contains('hidden');
  handleReceiptFilesSelected(files, { append });
});

rescanProBtn.addEventListener('click', () => {
  if (scanState.isBusy || scanState.entries.length === 0) return;
  const allSaved = scanState.entries.every((e) => Boolean(e.driveFile?.fileId));
  runReceiptScanRequest({
    tier: 'pro',
    useRescan: allSaved,
  });
});

scanAddRowBtn.addEventListener('click', () => {
  scanState.items.push({
    id: makeId('sitem'),
    name: '',
    unit_price: 0,
    quantity: 1,
    note: '',
  });
  renderScanItemsTable();
  updateScanTotalsAndMismatch();
});

async function uploadScanEntries() {
  const formData = new FormData();
  scanState.entries.forEach((entry) => {
    formData.append('images', entry.file);
  });
  const response = await fetch(
    `/api/receipts/code/${encodeURIComponent(currentTrip.trip_code)}/upload`,
    {
      method: 'POST',
      credentials: 'same-origin',
      body: formData,
    },
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Không thể lưu ảnh hóa đơn (HTTP ${response.status}).`);
  }
  const driveFiles = Array.isArray(data?.drive_files)
    ? data.drive_files
    : data?.drive_file
      ? [data.drive_file]
      : [];
  return driveFiles
    .map((f) => String(f?.fileId || '').trim())
    .filter(Boolean);
}

async function cleanupUnusedReceiptFiles(fileIds) {
  if (!currentTrip || !Array.isArray(fileIds) || fileIds.length === 0) return;
  try {
    await fetch(
      `/api/receipts/code/${encodeURIComponent(currentTrip.trip_code)}/cleanup`,
      {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file_ids: fileIds }),
      },
    );
  } catch {
    // Best-effort cleanup
  }
}

scanApplyBtn.addEventListener('click', async () => {
  if (!currentTrip || !canUserEdit() || scanState.items.length === 0) return;
  const members = getMembers();
  if (members.length === 0) {
    showToast('Hãy thêm thành viên trước', 'error');
    return;
  }

  const allMemberIds = members.map((m) => m.id);
  const storeName = scanStoreInput.value.trim();
  const payerId = scanPayerSelect.value || members[0].id;
  const newRows = [];

  scanState.items.forEach((it) => {
    const cleanName = String(it.name || '').trim();
    if (!cleanName && toNumber(it.unit_price, 0) === 0) return;
    newRows.push({
      type: 'item',
      id: makeId('item'),
      name: cleanName || 'Mặt hàng',
      unit_price: Math.round(toNumber(it.unit_price, 0)),
      quantity: toNumber(it.quantity, 1) > 0 ? toNumber(it.quantity, 1) : 1,
      discount: 0,
      note: String(it.note || storeName || '').trim(),
      consumers: [...allMemberIds],
    });
  });

  if (newRows.length === 0) {
    showToast('Không có mặt hàng hợp lệ để thêm', 'error');
    return;
  }

  clearTimeout(autoSaveTimer);
  autoSaveTimer = null;

  const done = startBusy(scanApplyBtn, 'Đang lưu');
  let uploadedIds = [];
  try {
    const existingIds = scanState.entries
      .map((e) => String(e.driveFile?.fileId || '').trim())
      .filter(Boolean);
    if (existingIds.length === scanState.entries.length && existingIds.length > 0) {
      uploadedIds = existingIds;
    } else if (scanState.entries.length > 0) {
      uploadedIds = await uploadScanEntries();
    }

    newRows.push({
      type: 'payer',
      id: makeId('bill'),
      payer_id: payerId,
      store_name: storeName,
      bill_date: scanState.billDate || getTodayIso(),
      extra_discount: 0,
      extra_fee: 0,
      note: '',
      receipt_file_id: uploadedIds[0] || '',
      receipt_file_ids: uploadedIds,
    });

    const prevRowsSnapshot = cloneTableRows(tableRows);
    const nextRows = [...tableRows, ...newRows];
    const nextBills = tableRowsToBills(nextRows);

    const ok = await persistImmediate(
      { ...currentTrip.data, bills: nextBills },
      `Đã thêm ${newRows.length - 1} mặt hàng từ hóa đơn vào bảng chi tiêu`,
    );
    if (ok) {
      pushUndoSnapshot(prevRowsSnapshot);
      resetReceiptScanDialog();
      closeModal(receiptScanDialog);
    } else if (uploadedIds.length > 0) {
      // Nếu lưu bảng chi tiêu thất bại thì dọn ngay ảnh vừa tải lên
      cleanupUnusedReceiptFiles(uploadedIds);
    }
  } catch (err) {
    if (uploadedIds.length > 0) {
      cleanupUnusedReceiptFiles(uploadedIds);
    }
    showToast(err.message || 'Không thể lưu ảnh hóa đơn', 'error');
  } finally {
    done();
  }
});

// ===== Saved Receipt Viewer Zoom & Pan =====
const viewerState = {
  scale: 1,
  x: 0,
  y: 0,
  isPanning: false,
  startX: 0,
  startY: 0,
  originX: 0,
  originY: 0,
  pointerId: null,
};

function applyViewerTransform() {
  receiptViewerImg.style.transform = `translate(${viewerState.x}px, ${viewerState.y}px) scale(${viewerState.scale})`;
  viewerZoomResetBtn.textContent = `${Math.round(viewerState.scale * 100)}%`;
}

function resetViewerTransform() {
  viewerState.scale = 1;
  viewerState.x = 0;
  viewerState.y = 0;
  viewerState.isPanning = false;
  viewerState.pointerId = null;
  receiptViewerFrame.classList.remove('is-panning');
  applyViewerTransform();
}

function setViewerScale(nextScale) {
  const clamped = Math.max(1, Math.min(4, Math.round(nextScale * 100) / 100));
  viewerState.scale = clamped;
  if (clamped === 1) {
    viewerState.x = 0;
    viewerState.y = 0;
  }
  applyViewerTransform();
}

viewerZoomOutBtn.addEventListener('click', () =>
  setViewerScale(viewerState.scale - 0.5),
);
viewerZoomInBtn.addEventListener('click', () =>
  setViewerScale(viewerState.scale + 0.5),
);
viewerZoomResetBtn.addEventListener('click', resetViewerTransform);

receiptViewerFrame.addEventListener(
  'wheel',
  (event) => {
    event.preventDefault();
    const delta = event.deltaY < 0 ? 0.25 : -0.25;
    setViewerScale(viewerState.scale + delta);
  },
  { passive: false },
);

receiptViewerFrame.addEventListener('dblclick', () => {
  if (viewerState.scale > 1) resetViewerTransform();
  else setViewerScale(2);
});

// Chụm hai ngón để thu phóng trên màn hình cảm ứng
const viewerPointers = new Map();
let pinch = null;

const pointerDistance = () => {
  const [a, b] = [...viewerPointers.values()];
  return Math.hypot(a.x - b.x, a.y - b.y);
};

receiptViewerFrame.addEventListener('pointerdown', (event) => {
  if (event.pointerType === 'touch') {
    viewerPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (viewerPointers.size === 2) {
      pinch = { distance: pointerDistance() || 1, scale: viewerState.scale };
      viewerState.isPanning = false;
      return;
    }
  }
  if (viewerState.scale <= 1) return;
  viewerState.isPanning = true;
  viewerState.pointerId = event.pointerId;
  viewerState.startX = event.clientX;
  viewerState.startY = event.clientY;
  viewerState.originX = viewerState.x;
  viewerState.originY = viewerState.y;
  receiptViewerFrame.classList.add('is-panning');
  receiptViewerFrame.setPointerCapture(event.pointerId);
});

receiptViewerFrame.addEventListener('pointermove', (event) => {
  if (viewerPointers.has(event.pointerId)) {
    viewerPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch && viewerPointers.size === 2) {
      setViewerScale(pinch.scale * (pointerDistance() / pinch.distance));
      return;
    }
  }
  if (!viewerState.isPanning || viewerState.pointerId !== event.pointerId)
    return;
  viewerState.x = viewerState.originX + (event.clientX - viewerState.startX);
  viewerState.y = viewerState.originY + (event.clientY - viewerState.startY);
  applyViewerTransform();
});

function endViewerPan(event) {
  viewerPointers.delete(event.pointerId);
  if (viewerPointers.size < 2) pinch = null;
  if (!viewerState.isPanning || viewerState.pointerId !== event.pointerId)
    return;
  viewerState.isPanning = false;
  viewerState.pointerId = null;
  receiptViewerFrame.classList.remove('is-panning');
}

receiptViewerFrame.addEventListener('pointerup', endViewerPan);
receiptViewerFrame.addEventListener('pointercancel', endViewerPan);
receiptViewerDialog.addEventListener('close', resetViewerTransform);

let viewerFiles = [];
let viewerFileIndex = 0;

function renderSavedReceiptViewerPage() {
  if (!currentTrip || viewerFiles.length === 0) return;
  const fileId = viewerFiles[viewerFileIndex];
  const url = `/api/receipts/code/${encodeURIComponent(currentTrip.trip_code)}/image/${encodeURIComponent(fileId)}`;
  resetViewerTransform();
  receiptViewerImg.src = url;
  receiptViewerLink.href = url;

  const isMulti = viewerFiles.length > 1;
  receiptViewerNav?.classList.toggle('hidden', !isMulti);
  if (isMulti) {
    viewerPageLabel.textContent = `Ảnh ${viewerFileIndex + 1} / ${viewerFiles.length}`;
    viewerPrevBtn.disabled = viewerFileIndex <= 0;
    viewerNextBtn.disabled = viewerFileIndex >= viewerFiles.length - 1;
  }
}

viewerPrevBtn?.addEventListener('click', () => {
  if (viewerFileIndex <= 0) return;
  viewerFileIndex -= 1;
  renderSavedReceiptViewerPage();
});

viewerNextBtn?.addEventListener('click', () => {
  if (viewerFileIndex >= viewerFiles.length - 1) return;
  viewerFileIndex += 1;
  renderSavedReceiptViewerPage();
});

function openSavedReceiptViewer(payerRow) {
  if (!currentTrip) return;
  const ids = getBillReceiptFileIds(payerRow);
  if (ids.length === 0) return;
  viewerFiles = ids;
  viewerFileIndex = 0;
  receiptViewerTitle.textContent = payerRow.store_name
    ? `Hóa đơn: ${payerRow.store_name}`
    : 'Ảnh hóa đơn đã lưu';
  renderSavedReceiptViewerPage();
  openModal(receiptViewerDialog);
}

// ===== Init =====
async function init() {
  await ensureServerReady();
  populateBankSelect(memberBankBin);

  const params = new URLSearchParams(window.location.search);
  currentCode = String(params.get('code') || '')
    .replace(/\s+/g, '')
    .trim()
    .toUpperCase();

  // Both requests run in parallel; nothing is rendered until both settle
  const authPromise = apiGet('/api/auth/me');
  const tripPromise = currentCode
    ? apiGet(`/api/trips/code/${encodeURIComponent(currentCode)}`)
    : null;

  const [authResult, tripResult] = await Promise.allSettled([
    authPromise,
    tripPromise || Promise.resolve(null),
  ]);

  currentAccount =
    authResult.status === 'fulfilled' && authResult.value?.authenticated
      ? authResult.value.account
      : null;

  let errorMsg = '';
  if (!currentCode) {
    errorMsg = 'Thiếu mã cuộc vui trên đường dẫn.';
  } else if (tripResult.status === 'rejected') {
    if (tripResult.reason?.status === 404) removeRecentViewedTrip(currentCode);
    errorMsg =
      tripResult.reason?.message || 'Không tìm thấy cuộc vui với mã này.';
  } else {
    currentTrip = tripResult.value?.trip || null;
    if (!currentTrip) {
      errorMsg = 'Không tìm thấy cuộc vui với mã này.';
    } else {
      tableRows = billsToTableRows(currentTrip?.data?.bills);
    }
  }

  // Single synchronized reveal: header + content/error in the same frame
  renderHeader(currentAccount);
  if (errorMsg) {
    showError(errorMsg);
    return;
  }
  renderAll();
  recordRecentViewedTrip(currentTrip, currentSummary);
}

init();
