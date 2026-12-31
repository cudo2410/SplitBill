import { apiGet, apiPost, apiPut, apiPatch } from './api.js';
import { initThemeToggle } from './theme.js';
import { enhanceDialog, openModal, closeModal } from './dialog.js';
import { renderUserMenu } from './user-menu.js';
import { VIETNAM_BANKS, buildVietQrUrl, findBankByBin } from './banks.js';
import { calculateTripSummary, calculateItemTotal, formatVnd, toNumber } from './calculator.js';

const AUTO_SAVE_DELAY_MS = 1200;
const SPLIT_STORAGE_KEY = 'splitbill_trip_split_pct';
const RECENT_VIEWED_KEY = 'splitbill_recent_viewed_trips';
const DEFAULT_SPLIT_PCT = 62;
const MIN_SPLIT_PCT = 38;
const MAX_SPLIT_PCT = 76;

const VN_SURNAMES = new Set([
  'nguyen', 'tran', 'le', 'pham', 'hoang', 'huynh', 'phan', 'vu', 'vo',
  'dang', 'bui', 'do', 'ho', 'ngo', 'duong', 'ly', 'dao', 'doan', 'vuong',
  'trinh', 'dinh', 'lam', 'phung', 'mai', 'to', 'ta', 'truong', 'cao', 'luu',
  'chu', 'quach', 'trieu', 'ha', 'thai', 'tong', 'khong', 'la', 'kieu',
]);

const tripTitle = document.getElementById('trip-title');
const tripCodePill = document.getElementById('trip-code-pill');
const roleBadge = document.getElementById('role-badge');
const shareBadge = document.getElementById('share-badge');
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
const memberFilterSelect = document.getElementById('member-filter-select');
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
const transfersContainer = document.getElementById('transfers-container');

const shareDialog = enhanceDialog(document.getElementById('share-dialog'));
const sharePermViewBtn = document.getElementById('share-perm-view');
const sharePermEditBtn = document.getElementById('share-perm-edit');
const shareCodeValue = document.getElementById('share-code-value');
const shareLinkValue = document.getElementById('share-link-value');
const copyShareCodeBtn = document.getElementById('copy-share-code-btn');
const copyShareLinkBtn = document.getElementById('copy-share-link-btn');
const regenCodeBtn = document.getElementById('regen-code-btn');

const memberBankDialog = enhanceDialog(document.getElementById('member-bank-dialog'));
const memberBankForm = document.getElementById('member-bank-form');
const memberBankName = document.getElementById('member-bank-name');
const memberBankBin = document.getElementById('member-bank-bin');
const memberBankAccount = document.getElementById('member-bank-account');
const memberBankOwner = document.getElementById('member-bank-owner');
const memberBankSubmit = document.getElementById('member-bank-submit');

const breakdownDialog = enhanceDialog(document.getElementById('member-breakdown-dialog'));
const breakdownDialogTitle = document.getElementById('breakdown-dialog-title');
const detailOwnerBadge = document.getElementById('detail-owner-badge');
const breakdownList = document.getElementById('breakdown-list');
const breakdownTotalVal = document.getElementById('breakdown-total-val');
const detailEditBankBtn = document.getElementById('detail-edit-bank-btn');
const detailBankInfo = document.getElementById('detail-bank-info');

const vietQrDialog = enhanceDialog(document.getElementById('vietqr-dialog'));
const qrTransferRoute = document.getElementById('qr-transfer-route');
const qrTransferMissing = document.getElementById('qr-transfer-missing');
const qrTransferPlate = document.getElementById('qr-transfer-plate');
const qrTransferImg = document.getElementById('qr-transfer-img');
const qrBankLabel = document.getElementById('qr-bank-label');
const qrAccountLabel = document.getElementById('qr-account-label');
const qrAmountLabel = document.getElementById('qr-amount-label');
const copyQrAccountBtn = document.getElementById('copy-qr-account-btn');
const copyQrAmountBtn = document.getElementById('copy-qr-amount-btn');
const markTransferDoneBtn = document.getElementById('mark-transfer-done-btn');

const toastEl = document.getElementById('toast');

let toastTimer = null;
let currentCode = '';
let currentTrip = null;
let currentSummary = null;
let tableRows = [];
let memberDisplayNames = new Map();
let activeFilterMemberId = '';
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

initThemeToggle(themeToggleBtn);

function makeId(prefix) {
  return `${prefix}_${Math.random().toString(16).slice(2, 10)}`;
}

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
  if (value === undefined || value === null || value === '' || value === 0) return '';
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
  const decDigits = commaIdx >= 0 ? unsigned.slice(commaIdx + 1).replace(/,/g, '') : '';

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
  const clean = String(fullName || '').replace(/\s+/g, ' ').trim();
  if (!clean) return { full: 'Thành viên', base: 'Thành viên', disambig: 'Thành viên' };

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
    const disambig = parts.length >= 3 ? `${parts[parts.length - 1]} ${base}` : clean;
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

// ===== Split Pane Resizer =====
function applySplitPct(pct) {
  const clamped = Math.max(MIN_SPLIT_PCT, Math.min(MAX_SPLIT_PCT, pct));
  tripGrid.style.setProperty('--split-left', `${clamped}%`);
  return clamped;
}

function initSplitResizer() {
  const savedRaw = Number(localStorage.getItem(SPLIT_STORAGE_KEY));
  const initialPct = Number.isFinite(savedRaw) && savedRaw >= MIN_SPLIT_PCT && savedRaw <= MAX_SPLIT_PCT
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
    localStorage.setItem(SPLIT_STORAGE_KEY, String(Math.round(clamped * 10) / 10));
  });

  const endDrag = (event) => {
    if (activePointerId !== event.pointerId) return;
    activePointerId = null;
    document.body.classList.remove('is-resizing');
  };

  splitResizer.addEventListener('pointerup', endDrag);
  splitResizer.addEventListener('pointercancel', endDrag);

  splitResizer.addEventListener('dblclick', () => {
    const resetPct = applySplitPct(DEFAULT_SPLIT_PCT);
    localStorage.setItem(SPLIT_STORAGE_KEY, String(resetPct));
  });

  splitResizer.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const current = Number(localStorage.getItem(SPLIT_STORAGE_KEY)) || DEFAULT_SPLIT_PCT;
    const next = applySplitPct(current + (event.key === 'ArrowRight' ? 2 : -2));
    localStorage.setItem(SPLIT_STORAGE_KEY, String(Math.round(next * 10) / 10));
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

function getMembers() {
  return Array.isArray(currentTrip?.data?.members) ? currentTrip.data.members : [];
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
      payload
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
    if (!silent) showToast(err.message || 'Không thể lưu thay đổi.', 'error');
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
    showToast('Đang lưu thay đổi trước đó, vui lòng chờ giây lát.', 'error');
    return false;
  }

  isSaving = true;
  setSaveStatus('saving');
  try {
    const res = await apiPut(
      `/api/trips/code/${encodeURIComponent(currentTrip.trip_code)}/data`,
      nextData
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
    showToast(err.message || 'Không thể lưu thay đổi.', 'error');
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
        quantity: item.quantity === undefined || item.quantity === null || item.quantity === '' ? 1 : toNumber(item.quantity, 1),
        discount: toNumber(item.discount, 0),
        note: String(item.note || ''),
        consumers: Array.isArray(item.consumers) ? [...item.consumers] : [],
        weights: item.weights && typeof item.weights === 'object' ? { ...item.weights } : undefined,
      });
    });

    const payerId = String(bill?.payer_id || '').trim();
    if (payerId) {
      rows.push({
        type: 'payer',
        id: bill.id || makeId('bill'),
        payer_id: payerId,
        store_name: String(bill.store_name || ''),
        bill_date: String(bill.bill_date || bill.date || ''),
        extra_discount: toNumber(bill.extra_discount, 0),
        extra_fee: toNumber(bill.extra_fee, 0),
        note: String(bill.note || ''),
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
      bills.push({
        id: row.id,
        payer_id: String(row.payer_id || '').trim(),
        store_name: String(row.store_name || ''),
        bill_date: String(row.bill_date || ''),
        extra_discount: toNumber(row.extra_discount, 0),
        extra_fee: toNumber(row.extra_fee, 0),
        note: String(row.note || ''),
        items: pendingItems,
      });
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
        subtotal: clusterSum + toNumber(row.extra_discount, 0) + Math.max(0, toNumber(row.extra_fee, 0)),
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
  const payerRowCount = tableRows.filter((r) => r.type === 'payer').length;
  statsMetaBar.replaceChildren();

  const metaText = document.createElement('span');
  metaText.textContent = `${payerRowCount} cụm thanh toán - ${currentSummary.totalItems} mặt hàng`;
  statsMetaBar.appendChild(metaText);

  if (currentSummary.unassignedItemsCount > 0) {
    const warnBadge = document.createElement('span');
    warnBadge.className = 'badge warn';
    warnBadge.textContent = `${currentSummary.unassignedItemsCount} chưa chọn người ăn`;
    statsMetaBar.appendChild(warnBadge);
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
    const subtotalEl = expenseTbody.querySelector(`[data-payer-subtotal="${payerRowId}"]`);
    if (subtotalEl) subtotalEl.textContent = formatVnd(info.subtotal);
    const countEl = expenseTbody.querySelector(`[data-payer-count="${payerRowId}"]`);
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
  const names = validConsumers.map((id) => getMemberShortName(id)).filter(Boolean);
  if (names.length <= 2) return names.join(', ');
  return `${names[0]}, ${names[1]} +${names.length - 2}`;
}

function updateRowConsumerButtonInDom(item) {
  const btn = expenseTbody.querySelector(`[data-consumer-trigger="${item.id}"]`);
  if (!btn) return;
  const labelSpan = btn.querySelector('.consumer-trigger-label');
  const validConsumers = getValidConsumers(item);
  if (labelSpan) labelSpan.textContent = formatConsumerSummaryLabel(item);
  btn.classList.toggle('is-empty', validConsumers.length === 0);

  const tr = btn.closest('tr');
  if (tr) {
    const itemTotal = calculateItemTotal(item);
    tr.classList.toggle('row-unassigned', validConsumers.length === 0 && itemTotal !== 0);
  }
}

// ===== Search + Member Dropdown Filter =====
function isItemVisibleByFilter(row) {
  if (activeFilterMemberId && !getValidConsumers(row).includes(activeFilterMemberId)) {
    return false;
  }
  if (activeSearchQuery) {
    const q = normalizeSearch(activeSearchQuery);
    const haystack = normalizeSearch(`${row.name || ''} ${row.note || ''}`);
    if (!haystack.includes(q)) return false;
  }
  return true;
}

function updateFilterSummaryBanner() {
  const hasFilter = Boolean(activeFilterMemberId || activeSearchQuery.trim());
  if (!hasFilter || !currentSummary) {
    filterSummary.classList.add('hidden');
    return;
  }

  const parts = [];
  if (activeFilterMemberId) {
    const summaryMember = currentSummary.members.find((m) => m.id === activeFilterMemberId);
    if (summaryMember) {
      parts.push(`Món của ${getMemberShortName(summaryMember.id)} (${formatVnd(summaryMember.consumed)})`);
    }
  }
  if (activeSearchQuery.trim()) {
    parts.push(`Từ khóa "${activeSearchQuery.trim()}"`);
  }

  filterSummaryText.textContent = `Đang lọc: ${parts.join(' - ')}`;
  filterSummary.classList.remove('hidden');
}

function renderFilterDropdown() {
  const members = getMembers();
  if (activeFilterMemberId && !members.some((m) => m.id === activeFilterMemberId)) {
    activeFilterMemberId = '';
  }

  memberFilterSelect.replaceChildren();
  const allOpt = document.createElement('option');
  allOpt.value = '';
  allOpt.textContent = 'Tất cả thành viên';
  memberFilterSelect.appendChild(allOpt);

  members.forEach((m) => {
    const opt = document.createElement('option');
    opt.value = m.id;
    opt.textContent = `Món của ${getMemberShortName(m.id)}`;
    if (m.id === activeFilterMemberId) opt.selected = true;
    memberFilterSelect.appendChild(opt);
  });

  memberFilterSelect.value = activeFilterMemberId;
  updateFilterSummaryBanner();
}

expenseSearchInput.addEventListener('input', () => {
  activeSearchQuery = expenseSearchInput.value;
  closeConsumerPopover();
  updateFilterSummaryBanner();
  renderExpenseTable();
});

memberFilterSelect.addEventListener('change', () => {
  activeFilterMemberId = memberFilterSelect.value;
  closeConsumerPopover();
  updateFilterSummaryBanner();
  renderExpenseTable();
});

clearFilterBtn.addEventListener('click', () => {
  activeFilterMemberId = '';
  activeSearchQuery = '';
  expenseSearchInput.value = '';
  memberFilterSelect.value = '';
  closeConsumerPopover();
  updateFilterSummaryBanner();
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
    top = flipTop >= margin ? flipTop : Math.max(margin, window.innerHeight - popRect.height - margin);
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
    hint.textContent = 'Chưa có thành viên nào. Hãy thêm thành viên ở bảng bên phải.';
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
  if (activePopoverItemId === itemId && !consumerPopover.classList.contains('hidden')) {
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
  const inverted = getMembers().filter((m) => !currentSet.has(m.id)).map((m) => m.id);
  applyPopoverConsumers(inverted);
});

document.addEventListener('pointerdown', (event) => {
  if (consumerPopover.classList.contains('hidden')) return;
  if (consumerPopover.contains(event.target)) return;
  if (activePopoverTrigger && activePopoverTrigger.contains(event.target)) return;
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
});

// ===== Inline Expense Table Rendering =====
function buildItemRowElement(row, sttNumber, canEdit, isLastRow) {
  const itemTotal = calculateItemTotal(row);
  const validConsumers = getValidConsumers(row);

  const tr = document.createElement('tr');
  tr.className = 'expense-item-row';
  tr.dataset.rowId = row.id;
  if (validConsumers.length === 0 && itemTotal !== 0) {
    tr.classList.add('row-unassigned');
  }
  if (activeFilterMemberId && validConsumers.includes(activeFilterMemberId)) {
    tr.classList.add('row-highlighted');
  }

  // STT (centered)
  const tdStt = document.createElement('td');
  tdStt.className = 'col-stt num';
  tdStt.textContent = String(sttNumber);
  tr.appendChild(tdStt);

  // Mặt hàng
  const tdName = document.createElement('td');
  tdName.className = 'col-name';
  if (canEdit) {
    const nameInput = document.createElement('input');
    nameInput.type = 'text';
    nameInput.className = 'cell-input';
    nameInput.dataset.field = 'name';
    nameInput.value = row.name;
    nameInput.placeholder = 'Tên mặt hàng...';
    nameInput.setAttribute('aria-label', `Mặt hàng dòng ${sttNumber}`);
    nameInput.addEventListener('input', () => {
      row.name = nameInput.value;
      recomputeLiveSummary();
      scheduleAutoSave();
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
    priceInput.addEventListener('input', () => {
      const oldValue = priceInput.value;
      const oldCaret = priceInput.selectionStart ?? oldValue.length;
      const meaningfulBefore = countMeaningfulChars(oldValue, oldCaret);
      const { formatted, numeric } = formatRawNumericInput(oldValue);

      if (priceInput.value !== formatted) {
        priceInput.value = formatted;
        const nextCaret = findCaretForMeaningfulCount(formatted, meaningfulBefore);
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
      tr.classList.toggle('row-unassigned', getValidConsumers(row).length === 0 && nextTotal !== 0);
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
    qtyInput.addEventListener('input', () => {
      row.quantity = qtyInput.value === '' ? 1 : toNumber(qtyInput.value, 1);
      const nextTotal = calculateItemTotal(row);
      totalSpan.textContent = formatVnd(nextTotal);
      totalSpan.classList.toggle('is-negative', nextTotal < 0);
      tr.classList.toggle('row-unassigned', getValidConsumers(row).length === 0 && nextTotal !== 0);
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
  triggerBtn.setAttribute('aria-label', `Chọn người dùng cho dòng ${sttNumber}`);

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
    triggerBtn.addEventListener('click', () => openConsumerPopover(row.id, triggerBtn));
  }
  tdConsumers.appendChild(triggerBtn);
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

function buildPayerRowElement(row, clusterInfo, canEdit) {
  const members = getMembers();
  const tr = document.createElement('tr');
  tr.className = 'expense-payer-row';
  tr.dataset.rowId = row.id;

  const tdLabel = document.createElement('td');
  tdLabel.colSpan = 4;
  const labelWrap = document.createElement('div');
  labelWrap.className = 'payer-label-wrap';

  const labelText = document.createElement('span');
  labelText.className = 'payer-label-text';
  labelText.textContent = 'Người thanh toán:';
  labelWrap.appendChild(labelText);

  if (canEdit) {
    const select = document.createElement('select');
    select.className = 'payer-select';
    select.setAttribute('aria-label', 'Chọn người thanh toán cho cụm dòng phía trên');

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
      row.payer_id = select.value;
      recomputeLiveSummary();
      scheduleAutoSave();
    });
    labelWrap.appendChild(select);
  } else {
    const nameSpan = document.createElement('span');
    nameSpan.className = 'payer-name-static';
    nameSpan.textContent = row.payer_id ? getMemberShortName(row.payer_id) : 'Chưa rõ';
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
  const hasFilter = Boolean(activeFilterMemberId || activeSearchQuery.trim());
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

  const visibleClusterHasItem = new Map();
  if (hasFilter) {
    let pendingItemsMatch = false;
    for (const row of tableRows) {
      if (row.type === 'item') {
        if (isItemVisibleByFilter(row)) {
          pendingItemsMatch = true;
        }
      } else if (row.type === 'payer') {
        visibleClusterHasItem.set(row.id, pendingItemsMatch);
        pendingItemsMatch = false;
      }
    }
  }

  const lastRowIndex = tableRows.length - 1;
  let itemStt = 0;
  let renderedCount = 0;

  tableRows.forEach((row, index) => {
    if (row.type === 'item') {
      itemStt += 1;
      if (hasFilter && !isItemVisibleByFilter(row)) {
        return;
      }
      const tr = buildItemRowElement(row, itemStt, canEdit, index === lastRowIndex);
      expenseTbody.appendChild(tr);
      renderedCount += 1;
    } else if (row.type === 'payer') {
      if (hasFilter && !visibleClusterHasItem.get(row.id)) {
        return;
      }
      const info = clusterStats.get(row.id) || { subtotal: 0, itemCount: 0 };
      const tr = buildPayerRowElement(row, info, canEdit);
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
}

function addItemRow() {
  if (!canUserEdit()) return;
  closeConsumerPopover();

  if (activeFilterMemberId || activeSearchQuery.trim()) {
    activeFilterMemberId = '';
    activeSearchQuery = '';
    expenseSearchInput.value = '';
    memberFilterSelect.value = '';
    updateFilterSummaryBanner();
  }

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

  const newInput = expenseTbody.querySelector(`tr[data-row-id="${newRow.id}"] input[data-field="name"]`);
  if (newInput) newInput.focus();
}

function addPayerRow() {
  if (!canUserEdit()) return;
  closeConsumerPopover();

  const members = getMembers();
  if (members.length === 0) {
    showToast('Hãy thêm ít nhất 1 thành viên trước khi thêm người thanh toán.', 'error');
    newMemberInput.focus();
    return;
  }

  if (activeFilterMemberId || activeSearchQuery.trim()) {
    activeFilterMemberId = '';
    activeSearchQuery = '';
    expenseSearchInput.value = '';
    memberFilterSelect.value = '';
    updateFilterSummaryBanner();
  }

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

  const selectEl = expenseTbody.querySelector(`tr[data-row-id="${newRow.id}"] select.payer-select`);
  if (selectEl) selectEl.focus();
}

function deleteRow(rowId) {
  if (!canUserEdit()) return;
  if (activePopoverItemId === rowId) closeConsumerPopover();
  tableRows = tableRows.filter((r) => r.id !== rowId);
  renderExpenseTable();
  recomputeLiveSummary();
  scheduleAutoSave();
}

addItemRowBtn.addEventListener('click', addItemRow);
addPayerRowBtn.addEventListener('click', addPayerRow);

// ===== Thống kê Table (Right Column) =====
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
    const nameBtn = document.createElement('button');
    nameBtn.type = 'button';
    nameBtn.className = 'member-name-btn';
    nameBtn.textContent = getMemberShortName(m.id);
    nameBtn.title = `${m.name} - Bấm để xem chi tiết`;
    nameBtn.addEventListener('click', () => openBreakdownModal(m));
    th.appendChild(nameBtn);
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
    settleBtn.disabled = !canEdit;
    if (canEdit) {
      settleBtn.addEventListener('click', async () => {
        const shortName = getMemberShortName(m.id);
        const nextMembers = getMembers().map((orig) =>
          orig.id === m.id ? { ...orig, is_settled: !orig.is_settled } : orig
        );
        const latestBills = tableRowsToBills(tableRows);
        await persistImmediate(
          { ...currentTrip.data, members: nextMembers, bills: latestBills },
          !m.is_settled ? `Đã đánh dấu ${shortName} thanh toán.` : `Đã chuyển ${shortName} về chưa thanh toán.`
        );
      });
    }
    tdStatus.appendChild(settleBtn);
    tr.appendChild(tdStatus);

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
  tdTotalBalance.textContent = Math.abs(totalBalance) <= 0.5 ? '0đ' : formatVnd(totalBalance, { signed: true });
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

function syncRoleAndShareBadges(roleLabel, roleClass, shareLabel, shareClass) {
  roleBadge.className = roleClass;
  roleBadge.textContent = roleLabel;
  shareBadge.className = shareClass;
  shareBadge.textContent = shareLabel;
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
  const sharePerm = currentTrip.share_permission === 'edit' ? 'edit' : 'view';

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
  const shareLabel = sharePerm === 'edit' ? 'Link: Sửa' : 'Link: Xem';
  const shareClass = `badge ${sharePerm === 'edit' ? 'info' : 'neutral'}`;
  syncRoleAndShareBadges(roleLabel, roleClass, shareLabel, shareClass);

  syncTripUpdatedLabel();

  openShareBtn.classList.toggle('hidden', !isOwner);
  readonlyNotice.classList.toggle('hidden', canEdit);
  addMemberForm.classList.toggle('hidden', !canEdit);
  tableActionsBar.classList.toggle('hidden', !canEdit);
  tableHelperNote.classList.toggle('hidden', !canEdit);

  setSaveStatus(hasUnsavedChanges ? 'dirty' : 'ok');

  renderFilterDropdown();
  renderStatsMetaBar();
  renderExpenseTable();
  renderSettlementTable();
  renderTransfers();

  loadingCard.classList.add('hidden');
  errorCard.classList.add('hidden');
  tripContent.classList.remove('hidden');
}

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

async function handlePermissionChange(nextPerm) {
  if (!currentTrip || currentTrip.share_permission === nextPerm) return;
  sharePermViewBtn.disabled = true;
  sharePermEditBtn.disabled = true;
  try {
    const res = await apiPatch(
      `/api/trips/code/${encodeURIComponent(currentTrip.trip_code)}/share`,
      { share_permission: nextPerm }
    );
    currentTrip.share_permission = res.share_permission;
    currentTrip.access = res.access || currentTrip.access;
    syncShareModalUI();
    renderAll();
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
    renderAll();
    showToast(`Đã đổi sang mã mới: ${res.trip_code}`);
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    regenCodeBtn.disabled = false;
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
    (m) => String(m.name || '').trim().toLowerCase() === name.toLowerCase()
  );
  if (exists) {
    showToast('Thành viên này đã có trong danh sách.', 'error');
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
  addMemberBtn.disabled = true;
  const ok = await persistImmediate(
    { ...currentTrip.data, members: nextMembers, bills: latestBills },
    `Đã thêm "${name}".`
  );
  addMemberBtn.disabled = false;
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
          bank_owner: memberBankOwner.value.replace(/\s+/g, ' ').trim().toUpperCase(),
        }
      : m
  );

  const latestBills = tableRowsToBills(tableRows);
  memberBankSubmit.disabled = true;
  const ok = await persistImmediate(
    { ...currentTrip.data, members: nextMembers, bills: latestBills },
    'Đã lưu thông tin ngân hàng.'
  );
  memberBankSubmit.disabled = false;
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

function openBreakdownModal(memberSummary) {
  activeDetailMember = memberSummary;
  breakdownDialogTitle.textContent = memberSummary.name;
  detailOwnerBadge.classList.toggle('hidden', !memberSummary.is_owner);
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
    appendBankDetailRow('Ngân hàng', bank ? `${bank.name} (${bank.code})` : memberSummary.bank_bin);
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
  openModal(breakdownDialog);
}

detailEditBankBtn.addEventListener('click', () => {
  if (!activeDetailMember) return;
  const target = activeDetailMember;
  closeModal(breakdownDialog);
  openMemberBankModal(target);
});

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
  qrBankLabel.textContent = bank ? `${bank.name} (${bank.code})` : 'Chưa cập nhật';
  qrAccountLabel.textContent = account ? `${account}${owner ? ` - ${owner}` : ''}` : 'Chưa cập nhật';
  qrAmountLabel.textContent = formatVnd(transfer.amount);

  copyQrAccountBtn.disabled = !account;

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
      canUserEdit() ? 'Bấm vào tên người nhận ở bảng Thống kê để bổ sung ngân hàng.' : ''
    }`;
    qrTransferMissing.classList.remove('hidden');
  }

  const fromMember = getMemberById(transfer.fromId);
  const showDoneBtn = Boolean(canUserEdit() && fromMember && !fromMember.is_settled);
  markTransferDoneBtn.classList.toggle('hidden', !showDoneBtn);

  openModal(vietQrDialog);
}

markTransferDoneBtn.addEventListener('click', async () => {
  if (!activeTransfer || !canUserEdit()) return;
  const fromId = activeTransfer.fromId;
  const fromShort = getMemberShortName(fromId);
  const nextMembers = getMembers().map((orig) =>
    orig.id === fromId ? { ...orig, is_settled: true } : orig
  );
  const latestBills = tableRowsToBills(tableRows);
  markTransferDoneBtn.disabled = true;
  const ok = await persistImmediate(
    { ...currentTrip.data, members: nextMembers, bills: latestBills },
    `Đã đánh dấu ${fromShort} đã chuyển khoản.`
  );
  markTransferDoneBtn.disabled = false;
  if (ok) closeModal(vietQrDialog);
});

async function copyText(text, label) {
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    showToast(`Đã sao chép ${label}.`);
  } catch {
    showToast('Không thể sao chép.', 'error');
  }
}

copyQrAccountBtn.addEventListener('click', () => copyText(activeQrPayload.account, 'số tài khoản'));
copyQrAmountBtn.addEventListener('click', () => copyText(activeQrPayload.amount, 'số tiền'));

function recordRecentViewedTrip(trip, summary) {
  if (!trip?.trip_code) return;
  try {
    const raw = localStorage.getItem(RECENT_VIEWED_KEY);
    const prev = JSON.parse(raw || '[]');
    const list = Array.isArray(prev) ? prev : [];
    const entry = {
      trip_code: trip.trip_code,
      title: trip.title || trip.trip_code,
      role: trip.access?.role || 'viewer',
      share_permission: trip.share_permission === 'edit' ? 'edit' : 'view',
      total_spent: Math.round(summary?.totalSpent || 0),
      member_count: Array.isArray(summary?.members) ? summary.members.length : 0,
      viewed_at: new Date().toISOString(),
    };
    const next = [entry, ...list.filter((item) => item?.trip_code !== trip.trip_code)].slice(0, 6);
    localStorage.setItem(RECENT_VIEWED_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

// ===== Init =====
async function init() {
  populateBankSelect(memberBankBin);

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
    tableRows = billsToTableRows(currentTrip?.data?.bills);
    renderAll();
    recordRecentViewedTrip(currentTrip, currentSummary);
  } catch (err) {
    showError(err.message || 'Không tìm thấy cuộc vui với mã này.');
  }
}

init();
