// Meta-style date range picker (presets + dual-month calendar). Dates are local 'YYYY-MM-DD' strings.

const WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const DESKTOP_QUERY = '(min-width: 680px)';
const SVG_PREV = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"></polyline></svg>';
const SVG_NEXT = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>';

function pad(n) {
  return String(n).padStart(2, '0');
}

function toYmd(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function parseYmd(ymd) {
  const [y, m, d] = String(ymd).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function addDays(date, n) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
}

function startOfToday() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function formatVi(ymd) {
  const d = parseYmd(ymd);
  return `${d.getDate()} Tháng ${d.getMonth() + 1}, ${d.getFullYear()}`;
}

function mondayOf(date) {
  const offset = (date.getDay() + 6) % 7;
  return addDays(date, -offset);
}

const PRESETS = [
  { id: 'all', label: 'Tất cả thời gian', range: () => ({ from: '', to: '' }) },
  {
    id: 'yesterday',
    label: 'Hôm qua',
    range: (t) => ({ from: toYmd(addDays(t, -1)), to: toYmd(addDays(t, -1)) }),
  },
  { id: 'last7', label: '7 ngày qua', range: (t) => ({ from: toYmd(addDays(t, -6)), to: toYmd(t) }) },
  { id: 'last28', label: '28 ngày qua', range: (t) => ({ from: toYmd(addDays(t, -27)), to: toYmd(t) }) },
  { id: 'last90', label: '90 ngày qua', range: (t) => ({ from: toYmd(addDays(t, -89)), to: toYmd(t) }) },
  { id: 'thisWeek', label: 'Tuần này', range: (t) => ({ from: toYmd(mondayOf(t)), to: toYmd(t) }) },
  {
    id: 'thisMonth',
    label: 'Tháng này',
    range: (t) => ({ from: toYmd(new Date(t.getFullYear(), t.getMonth(), 1)), to: toYmd(t) }),
  },
  {
    id: 'lastWeek',
    label: 'Tuần trước',
    range: (t) => {
      const mon = addDays(mondayOf(t), -7);
      return { from: toYmd(mon), to: toYmd(addDays(mon, 6)) };
    },
  },
  {
    id: 'lastMonth',
    label: 'Tháng trước',
    range: (t) => ({
      from: toYmd(new Date(t.getFullYear(), t.getMonth() - 1, 1)),
      to: toYmd(new Date(t.getFullYear(), t.getMonth(), 0)),
    }),
  },
  {
    id: 'thisYear',
    label: 'Năm nay',
    range: (t) => ({ from: toYmd(new Date(t.getFullYear(), 0, 1)), to: toYmd(t) }),
  },
];

function monthIndex(date) {
  return date.getFullYear() * 12 + date.getMonth();
}

/**
 * @param {HTMLElement} root      container rendered into (inside the popover)
 * @param {object} opts
 * @param {HTMLElement} [opts.popover]  popover element, kept inside the viewport
 * @param {(range:{from:string,to:string})=>void} opts.onApply
 * @param {()=>void} opts.onCancel
 */
export function createDateRangePicker(root, { popover, onApply, onCancel }) {
  const mq = window.matchMedia(DESKTOP_QUERY);
  let draftFrom = '';
  let draftTo = '';
  let hoverDate = '';
  let preset = 'all';
  let rightMonth = startOfToday(); // month shown on the right (or only) panel
  let isOpen = false;

  // Clicks inside never reach the document outside-click handler
  root.addEventListener('click', (event) => event.stopPropagation());

  function detectPreset(from, to) {
    const today = startOfToday();
    const match = PRESETS.find((p) => {
      const r = p.range(today);
      return r.from === from && r.to === to;
    });
    return match ? match.id : null;
  }

  function focusMonthFor(to) {
    const base = to ? parseYmd(to) : startOfToday();
    rightMonth = new Date(base.getFullYear(), base.getMonth(), 1);
  }

  function visibleRange() {
    if (draftFrom && draftTo) return { from: draftFrom, to: draftTo };
    if (draftFrom && hoverDate) {
      return hoverDate < draftFrom
        ? { from: hoverDate, to: draftFrom }
        : { from: draftFrom, to: hoverDate };
    }
    if (draftFrom) return { from: draftFrom, to: draftFrom };
    return { from: '', to: '' };
  }

  function summaryText() {
    if (!draftFrom && !draftTo) return 'Tất cả thời gian';
    if (draftFrom && !draftTo) return `${formatVi(draftFrom)} - Chọn ngày kết thúc`;
    return `${formatVi(draftFrom)} - ${formatVi(draftTo)}`;
  }

  function monthHtml(monthStart, { showPrev, showNext }) {
    const year = monthStart.getFullYear();
    const month = monthStart.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const lead = monthStart.getDay();
    let cells = '';
    for (let i = 0; i < lead; i += 1) cells += '<span class="drp-cell drp-cell-empty"></span>';
    for (let d = 1; d <= daysInMonth; d += 1) {
      const ymd = `${year}-${pad(month + 1)}-${pad(d)}`;
      cells += `<span class="drp-cell" data-cell="${ymd}"><button type="button" class="drp-day" data-ymd="${ymd}">${d}</button></span>`;
    }
    return `
      <div class="drp-month">
        <div class="drp-month-head">
          ${showPrev ? `<button type="button" class="drp-nav" data-nav="-1" aria-label="Tháng trước">${SVG_PREV}</button>` : '<span class="drp-nav-spacer"></span>'}
          <span class="drp-month-title">Tháng ${month + 1}, ${year}</span>
          ${showNext ? `<button type="button" class="drp-nav" data-nav="1" aria-label="Tháng sau">${SVG_NEXT}</button>` : '<span class="drp-nav-spacer"></span>'}
        </div>
        <div class="drp-weekdays">${WEEKDAYS.map((w) => `<span>${w}</span>`).join('')}</div>
        <div class="drp-grid">${cells}</div>
      </div>`;
  }

  function render() {
    const desktop = mq.matches;
    const months = [];
    if (desktop) {
      months.push(monthHtml(new Date(rightMonth.getFullYear(), rightMonth.getMonth() - 1, 1), { showPrev: true, showNext: false }));
    }
    months.push(monthHtml(rightMonth, { showPrev: !desktop, showNext: true }));

    const presetHtml = PRESETS.map(
      (p) => `
        <button type="button" class="drp-preset${preset === p.id ? ' is-selected' : ''}" data-preset="${p.id}" role="radio" aria-checked="${preset === p.id}">
          <span class="drp-radio" aria-hidden="true"></span>
          <span>${p.label}</span>
        </button>`
    ).join('');

    root.innerHTML = `
      <div class="drp-body">
        <div class="drp-presets" role="radiogroup" aria-label="Khoảng thời gian có sẵn">${presetHtml}</div>
        <div class="drp-calendar">
          <div class="drp-months">${months.join('')}</div>
        </div>
      </div>
      <div class="drp-foot">
        <span class="drp-summary" data-summary>${summaryText()}</span>
        <div class="drp-actions">
          <button type="button" class="btn btn-sm" data-act="cancel">Hủy</button>
          <button type="button" class="btn btn-primary btn-sm" data-act="apply">Cập nhật</button>
        </div>
      </div>`;
    paintDays();
    clampToViewport();
  }

  // Update day classes in place (used for hover so nodes are not detached)
  function paintDays() {
    const { from, to } = visibleRange();
    const today = toYmd(startOfToday());
    const preview = Boolean(draftFrom && !draftTo);
    root.querySelectorAll('.drp-cell[data-cell]').forEach((cell) => {
      const ymd = cell.dataset.cell;
      const isStart = Boolean(from) && ymd === from;
      const isEnd = Boolean(to) && ymd === to;
      const inRange = Boolean(from && to) && ymd > from && ymd < to;
      const hasBand = from !== to;
      cell.classList.toggle('is-in-range', inRange);
      cell.classList.toggle('is-band-start', isStart && hasBand);
      cell.classList.toggle('is-band-end', isEnd && hasBand);
      cell.classList.toggle('is-preview', preview);
      const btn = cell.firstElementChild;
      btn.classList.toggle('is-endpoint', isStart || isEnd);
      btn.classList.toggle('is-today', ymd === today && !(isStart || isEnd));
    });
    const summary = root.querySelector('[data-summary]');
    if (summary) summary.textContent = summaryText();
  }

  function clampToViewport() {
    if (!popover || popover.classList.contains('hidden')) return;
    popover.style.setProperty('--drp-shift', '0px');
    const rect = popover.getBoundingClientRect();
    const margin = 12;
    const vw = document.documentElement.clientWidth;
    let dx = 0;
    if (rect.left < margin) dx = margin - rect.left;
    else if (rect.right > vw - margin) dx = vw - margin - rect.right;
    popover.style.setProperty('--drp-shift', `${Math.round(dx)}px`);
  }

  function shiftMonth(delta) {
    rightMonth = new Date(rightMonth.getFullYear(), rightMonth.getMonth() + delta, 1);
    render();
  }

  function handleDayClick(ymd) {
    if (!draftFrom || draftTo) {
      draftFrom = ymd;
      draftTo = '';
      hoverDate = '';
    } else {
      if (ymd < draftFrom) {
        draftTo = draftFrom;
        draftFrom = ymd;
      } else {
        draftTo = ymd;
      }
      hoverDate = '';
    }
    preset = null;
    render();
  }

  function handlePreset(id) {
    const def = PRESETS.find((p) => p.id === id);
    if (!def) return;
    const range = def.range(startOfToday());
    draftFrom = range.from;
    draftTo = range.to;
    hoverDate = '';
    preset = id;
    if (range.to) focusMonthFor(range.to);
    render();
  }

  root.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const day = target.closest('[data-ymd]');
    if (day) return handleDayClick(day.dataset.ymd);
    const nav = target.closest('[data-nav]');
    if (nav) return shiftMonth(Number(nav.dataset.nav));
    const presetBtn = target.closest('[data-preset]');
    if (presetBtn) return handlePreset(presetBtn.dataset.preset);
    const act = target.closest('[data-act]');
    if (act?.dataset.act === 'apply') {
      // A half-picked range is treated as a single day
      const from = draftFrom;
      const to = draftTo || draftFrom;
      onApply?.({ from, to });
    } else if (act?.dataset.act === 'cancel') {
      onCancel?.();
    }
  });

  root.addEventListener('mouseover', (event) => {
    const day = event.target instanceof Element ? event.target.closest('[data-ymd]') : null;
    if (!day || !draftFrom || draftTo) return;
    if (hoverDate === day.dataset.ymd) return;
    hoverDate = day.dataset.ymd;
    paintDays();
  });

  root.addEventListener('mouseleave', () => {
    if (!hoverDate) return;
    hoverDate = '';
    paintDays();
  });

  const onViewportChange = () => {
    if (!isOpen) return;
    render();
  };
  mq.addEventListener('change', onViewportChange);
  window.addEventListener('resize', () => {
    if (isOpen) clampToViewport();
  });

  return {
    open({ from = '', to = '' } = {}) {
      isOpen = true;
      draftFrom = from;
      draftTo = to;
      hoverDate = '';
      preset = detectPreset(from, to);
      focusMonthFor(to || from);
      render();
    },
    close() {
      isOpen = false;
      hoverDate = '';
    },
    reposition: clampToViewport,
  };
}
