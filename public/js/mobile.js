// Chỉ chạy tác động trên mobile, cùng điều kiện với thẻ link mobile.css
const mobileQuery = window.matchMedia('(max-width: 719px) and (pointer: coarse)');
const viewportMeta = document.querySelector('meta[name="viewport"]');
const baseViewport = viewportMeta?.getAttribute('content') || '';
const themeMeta = document.createElement('meta');
themeMeta.name = 'theme-color';

// ===== Thanh tab đáy =====
const ICONS = {
  home: 'M3 11.5 12 4l9 7.5M5.5 10v10h13V10',
  trips: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  friends: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2.5 21a6.5 6.5 0 0 1 13 0M16 4a3.5 3.5 0 0 1 0 7M18 15a6 6 0 0 1 3.5 6',
  debts: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
  stats: 'M5 20V11M12 20V4M19 20v-6',
  transfer: 'M4 8h15l-4-4M20 16H5l4 4',
};

const HOME_TABS = [
  ['home', 'Trang chủ', 'home'],
  ['trips', 'Cuộc vui', 'trips'],
  ['friends', 'Hội chí cốt', 'friends'],
  ['debts', 'Sổ nợ', 'debts'],
];

const TRIP_TABS = [
  ['expense', 'Chi tiêu', 'trips'],
  ['stats', 'Thống kê', 'stats'],
  ['transfer', 'Chuyển khoản', 'transfer'],
];

function createTabbar(tabs, label, onCreate) {
  const bar = document.createElement('nav');
  bar.className = 'tabbar';
  bar.setAttribute('aria-label', label);
  const track = document.createElement('div');
  track.className = 'tabbar-track';
  for (const [key, text, icon] of tabs) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tabbar-item';
    button.innerHTML = `<span class="tabbar-icon"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[icon]}"></path></svg></span>`;
    const caption = document.createElement('span');
    caption.textContent = text;
    button.append(caption);
    onCreate(button, key);
    track.append(button);
  }
  bar.append(track);
  document.body.append(bar);
  return bar;
}

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let pendingNavDir = '';

const isHomePath = (pathname) => pathname === '/' || pathname.endsWith('/index.html');
const isTripPath = (pathname) => pathname.endsWith('/trip.html');

function detectNavDirection(fromPath, toPath) {
  if (isTripPath(fromPath) && isHomePath(toPath)) return 'back';
  if (isHomePath(fromPath) && isTripPath(toPath)) return 'forward';
  return '';
}

function navigateWithSlide(href, direction) {
  // Đóng dialog đang mở (ví dụ Chia sẻ / Tạo cuộc vui) để ảnh chụp chuyển trang thấy rõ danh sách và thanh tab
  document.querySelectorAll('dialog[open]').forEach((dialog) => dialog.close());
  if (mobileQuery.matches && !reducedMotion.matches) {
    pendingNavDir = direction;
    try {
      sessionStorage.setItem('splitbill_nav_transition', `${direction}:${Date.now()}`);
    } catch {
      // Không lưu được thì trình duyệt vẫn tự chuyển trang bình thường
    }
  }
  // Chuyển trang ngay để trình duyệt giữ nguyên trang cũ tới khi trang mới sẵn sàng (không chớp màn trắng)
  location.assign(href);
}

window.addEventListener('pageswap', (event) => {
  if (!event.viewTransition || !mobileQuery.matches || reducedMotion.matches) return;
  let toPath = '';
  try {
    const targetUrl = event.activation?.entry?.url;
    if (targetUrl) toPath = new URL(targetUrl, location.origin).pathname;
  } catch {
    toPath = '';
  }
  const dir = (toPath ? detectNavDirection(location.pathname, toPath) : '') || pendingNavDir;
  if (dir !== 'back' && dir !== 'forward') return;
  try {
    sessionStorage.setItem('splitbill_nav_transition', `${dir}:${Date.now()}`);
  } catch {
    // Bỏ qua nếu không truy cập được sessionStorage
  }
  const root = document.documentElement;
  root.classList.add('vt-nav');
  event.viewTransition.types.clear();
  event.viewTransition.types.add(dir === 'back' ? 'nav-back' : 'nav-forward');
  event.viewTransition.finished.finally(() => root.classList.remove('vt-nav'));
});

window.addEventListener('pageshow', () => {
  pendingNavDir = '';
  document.documentElement.classList.remove('vt-nav', 'slide-back-in', 'slide-forward-in');
});
window.__splitbillNavigate = navigateWithSlide;

// Script này chạy trước home.js nên các nút data-nav-tab được home.js gắn sự kiện sẵn
function buildHomeTabbar() {
  const params = new URLSearchParams(location.search);
  const rawTab = String(params.get('tab') || 'home').toLowerCase();
  const validTabs = HOME_TABS.map(([key]) => key);
  const initialTab = validTabs.includes(rawTab) ? rawTab : 'home';

  document.addEventListener('click', (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    const link = event.target.closest('a[href]');
    if (!link || link.target === '_blank') return;
    let url;
    try {
      url = new URL(link.href, location.origin);
    } catch {
      return;
    }
    if (url.origin !== location.origin || !url.pathname.endsWith('/trip.html')) return;
    if (mobileQuery.matches && !reducedMotion.matches) {
      event.preventDefault();
      navigateWithSlide(link.href, 'forward');
    }
  });
  return createTabbar(HOME_TABS, 'Điều hướng chính', (button, key) => {
    button.dataset.navTab = key;
    if (key === initialTab) button.setAttribute('aria-current', 'page');
    button.addEventListener('click', () => window.scrollTo(0, 0));
  });
}

function buildTripTabbar() {
  const select = (key) => {
    document.body.dataset.mtab = key;
    bar.querySelectorAll('.tabbar-item').forEach((item) => {
      if (item.dataset.mtab === key) item.setAttribute('aria-current', 'true');
      else item.removeAttribute('aria-current');
    });
  };
  const bar = createTabbar(TRIP_TABS, 'Các phần của cuộc vui', (button, key) => {
    button.dataset.mtab = key;
    button.addEventListener('click', () => {
      select(key);
      window.scrollTo(0, 0);
      // trip.js đo lại chiều cao ô tên món (bị đo sai khi bảng đang ẩn)
      window.dispatchEvent(new Event('resize'));
    });
  });
  select('expense');

  const back = document.createElement('a');
  back.className = 'tabbar-back';
  back.href = '/?tab=trips';
  back.setAttribute('aria-label', 'Quay lại Cuộc vui');
  back.innerHTML =
    '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7"></path></svg>';
  back.addEventListener('click', (event) => {
    if (!mobileQuery.matches || reducedMotion.matches) return;
    event.preventDefault();
    navigateWithSlide(back.href, 'back');
  });
  bar.classList.add('has-back');
  bar.querySelector('.tabbar-track')?.prepend(back);
  return bar;
}

let tabbar = null;
if (document.getElementById('view-home')) tabbar = buildHomeTabbar();
else if (document.getElementById('trip-grid')) tabbar = buildTripTabbar();

const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

function animateTabbar(bar) {
  const items = [...bar.querySelectorAll('.tabbar-item')];
  const indicator = document.createElement('span');
  indicator.className = 'tabbar-indicator';
  indicator.setAttribute('aria-hidden', 'true');
  (bar.querySelector('.tabbar-track') || bar).prepend(indicator);
  bar.style.setProperty('--tabs', items.length);
  let last = -1;

  const sync = () => {
    const index = items.findIndex((item) => item.hasAttribute('aria-current'));
    indicator.hidden = index < 0;
    if (index < 0 || index === last) return;
    const direction = Math.sign(index - last);
    const first = last < 0;
    last = index;
    bar.style.setProperty('--tab', index);
    if (first || !mobileQuery.matches || reducedMotion.matches) return;
    // Đợi trang đổi nội dung xong rồi mới trượt vào
    requestAnimationFrame(() => {
      const content = document.getElementById('trip-grid') || document.querySelector('main');
      content?.animate(
        [{ opacity: 0, transform: `translateX(${direction * 16}px)` }, { opacity: 1, transform: 'none' }],
        { duration: 280, easing: EASE },
      );
    });
  };

  new MutationObserver(sync).observe(bar, { subtree: true, attributeFilter: ['aria-current', 'class'] });
  sync();
}

if (tabbar) animateTabbar(tabbar);

function syncThemeColor() {
  const color = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  if (color) themeMeta.content = color;
}

// Nút Quét hóa đơn nằm trong #trip-content (có transform khi hiện ra) nên position: fixed bị neo sai
// Trên mobile đưa nó ra body để luôn neo theo màn hình, lúc rộng thì trả về chỗ cũ
const scanBtn = document.getElementById('open-receipt-scan-btn');
const scanAnchor = document.createComment('scan-btn-anchor');
scanBtn?.before(scanAnchor);

function placeScanButton(isMobile) {
  if (!scanBtn) return;
  if (isMobile) {
    if (tabbar && scanBtn.parentNode !== document.body) document.body.insertBefore(scanBtn, tabbar);
  } else if (scanAnchor.parentNode && scanBtn.nextSibling !== scanAnchor) {
    scanAnchor.parentNode.insertBefore(scanBtn, scanAnchor);
  }
}

function applyMobileMode() {
  const isMobile = mobileQuery.matches;
  if (tabbar) tabbar.hidden = !isMobile;
  placeScanButton(isMobile);

  // viewport-fit=cover chỉ bật khi mobile.css (có xử lý safe area) đang áp dụng
  viewportMeta?.setAttribute(
    'content',
    isMobile ? `${baseViewport}, viewport-fit=cover` : baseViewport,
  );

  if (isMobile) {
    syncThemeColor();
    document.head.appendChild(themeMeta);
  } else {
    themeMeta.remove();
  }
}

new MutationObserver(syncThemeColor).observe(document.documentElement, {
  attributes: true,
  attributeFilter: ['data-theme'],
});

mobileQuery.addEventListener('change', applyMobileMode);
applyMobileMode();

// ===== Bảng chi tiêu: mỗi món một dòng gọn, chạm để sửa trong bảng trượt đáy =====
// Bảng sửa chính là dòng <tr> của trip.js, nên dữ liệu, lưu và hoàn tác giữ nguyên
const expenseBody = document.getElementById('expense-tbody');

if (expenseBody) {
  const backdrop = document.createElement('div');
  backdrop.className = 'row-editor-backdrop';
  backdrop.hidden = true;
  document.body.append(backdrop);
  let editingId = null;

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const readCell = (row, cell) => {
    const input = row.querySelector(`.${cell} .cell-input`);
    const value = input
      ? input.value
      : row.querySelector(`.${cell} .cell-readonly-text`)?.textContent || '';
    return value.trim();
  };

  const fillSummary = (row) => {
    const summary = row.querySelector('.row-summary-btn');
    if (!summary) return;
    const name = row.querySelector('.col-name .cell-input')
      ? readCell(row, 'col-name')
      : row.querySelector('.col-name')?.textContent.trim();
    const total = row.querySelector('.cell-total-text');
    const consumers = row.querySelector('.consumer-trigger-label')?.textContent || '';
    const nobody = row.querySelector('.consumer-trigger-btn.is-empty');
    const note = readCell(row, 'col-note');
    const price = readCell(row, 'col-price').replace('đ', '') || '0';

    const meta = el('span', 'row-summary-meta', `${price} × ${readCell(row, 'col-qty') || 1} - `);
    meta.append(el('span', nobody ? 'row-summary-warn' : '', nobody ? 'Chưa chọn người' : consumers));
    if (note && note !== '-') meta.append(` - ${note}`);

    summary.replaceChildren(
      el('span', `row-summary-name${name ? '' : ' muted'}`, name || 'Mặt hàng mới'),
      el('span', `row-summary-total${total?.classList.contains('is-negative') ? ' is-negative' : ''}`, total?.textContent || ''),
      meta,
    );
  };

  const removeGhost = () => expenseBody.querySelector('.expense-row-ghost')?.remove();

  const syncGhost = (row) => {
    let ghost = expenseBody.querySelector('.expense-row-ghost');
    if (!ghost || ghost.nextElementSibling !== row) {
      ghost?.remove();
      ghost = el('tr', 'expense-row-ghost');
      ghost.setAttribute('aria-hidden', 'true');
      const cell = el('td', 'row-ghost-cell');
      cell.append(el('div', 'row-summary-btn'));
      ghost.append(cell);
      row.before(ghost);
    }
    fillSummary(row);
    const source = row.querySelector('.row-summary-btn');
    ghost.querySelector('.row-summary-btn').replaceChildren(
      ...[...source.childNodes].map((node) => node.cloneNode(true)),
    );
    return ghost;
  };

  // Cuộn để món đang sửa không bị bảng sửa che
  const revealGhost = (ghost, row) => {
    const limit = window.innerHeight - row.offsetHeight - 8;
    const { top, bottom } = ghost.getBoundingClientRect();
    if (bottom > limit) window.scrollBy(0, bottom - limit);
    else if (top < 72) window.scrollBy(0, top - 72);
  };

  const stepQuantity = (input, delta) => {
    // Giả lập focus/blur để trip.js ghi được bước hoàn tác mà không bật bàn phím
    input.dispatchEvent(new FocusEvent('focus'));
    input.value = String(Math.max(0, Math.round(((Number(input.value) || 0) + delta) * 100) / 100));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new FocusEvent('blur'));
  };

  const closeEditor = () => {
    const row = expenseBody.querySelector('.expense-item-row.is-editing');
    editingId = null;
    backdrop.hidden = true;
    document.body.classList.remove('is-row-editing');
    if (!row) {
      removeGhost();
      return;
    }
    if (row.classList.contains('is-closing')) return;
    const finish = () => {
      // Đã mở lại trong lúc đang đóng thì thôi
      if (editingId === row.dataset.rowId) return;
      row.classList.remove('is-editing', 'is-closing');
      row.removeAttribute('role');
      row.removeAttribute('aria-label');
      fillSummary(row);
      removeGhost();
      row.querySelector('.row-summary-btn')?.focus({ preventScroll: true });
    };
    if (reducedMotion.matches) {
      finish();
      return;
    }
    row.classList.add('is-closing');
    setTimeout(finish, 500);
  };

  const openEditor = (row) => {
    editingId = row.dataset.rowId;
    row.classList.remove('is-closing');
    row.classList.add('is-editing');
    row.setAttribute('role', 'dialog');
    row.setAttribute('aria-label', 'Sửa món');
    row.tabIndex = -1;
    backdrop.hidden = false;
    document.body.classList.add('is-row-editing');
    // trip.js đo lại chiều cao ô tên món vừa hiện ra
    window.dispatchEvent(new Event('resize'));
    const ghost = syncGhost(row);
    row.focus({ preventScroll: true });
    revealGhost(ghost, row);
  };

  const decorate = (row) => {
    if (row.querySelector('.row-summary')) return;
    const cell = el('td', 'row-summary');
    // Người chỉ xem không có gì để sửa nên dòng không bấm được
    const editable = Boolean(row.querySelector('.cell-input'));
    const summary = el(editable ? 'button' : 'div', 'row-summary-btn');
    if (editable) {
      summary.type = 'button';
      summary.addEventListener('click', () => openEditor(row));
    }
    cell.append(summary);
    row.append(cell);
    fillSummary(row);
    if (!editable) return;

    const qty = row.querySelector('.col-qty .cell-input');
    const minus = el('button', 'qty-step', '−');
    const plus = el('button', 'qty-step', '+');
    minus.type = plus.type = 'button';
    minus.setAttribute('aria-label', 'Giảm số lượng');
    plus.setAttribute('aria-label', 'Tăng số lượng');
    minus.addEventListener('click', () => stepQuantity(qty, -1));
    plus.addEventListener('click', () => stepQuantity(qty, 1));
    qty.before(minus);
    qty.after(plus);

    const done = el('button', 'btn btn-primary row-editor-done', 'Xong');
    done.type = 'button';
    done.addEventListener('click', closeEditor);
    // Xóa món nằm cạnh Xong, bấm vào là dùng nút xóa sẵn có của dòng
    const remove = el('button', 'row-editor-delete', 'Xóa món');
    remove.type = 'button';
    remove.addEventListener('click', () => row.querySelector('.row-del-btn')?.click());
    row.querySelector('.col-total').append(remove, done);
  };

  const actionsBar = document.getElementById('table-actions-bar');
  const tools = el('div', 'table-tools');
  const historyButton = (label, path) => {
    const button = el('button', 'btn btn-sm history-btn');
    button.type = 'button';
    button.setAttribute('aria-label', label);
    button.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"></path></svg>`;
    return button;
  };
  const undoButton = historyButton('Hoàn tác', 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11');
  const redoButton = historyButton('Làm lại', 'm15 14 5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13');
  tools.append(el('span', 'table-tools-hint', 'Giữ món để kéo'), undoButton, redoButton);
  tools.hidden = true;
  expenseBody.closest('.expense-table-wrapper').before(tools);

  const syncTools = () => {
    // trip.js ẩn thanh nút thêm dòng với người chỉ xem
    const canEdit = Boolean(actionsBar) && !actionsBar.classList.contains('hidden');
    tools.hidden = !canEdit || !mobileQuery.matches;
  };

  undoButton.addEventListener('click', () => {
    expenseBody.dispatchEvent(new CustomEvent('expense-undo'));
  });
  redoButton.addEventListener('click', () => {
    expenseBody.dispatchEvent(new CustomEvent('expense-redo'));
  });
  // FLIP: nhớ vị trí trước khi trip.js vẽ lại, rồi cho dòng trượt tới chỗ mới
  let before = null;
  const rowTop = (row) => row.getBoundingClientRect().top - expenseBody.getBoundingClientRect().top;
  const snapshot = () => {
    if (!mobileQuery.matches || reducedMotion.matches) return;
    before = new Map(
      [...expenseBody.querySelectorAll('tr[data-row-id]')].map((row) => [row.dataset.rowId, rowTop(row)]),
    );
  };
  const playRows = () => {
    if (!before) return;
    const previous = before;
    before = null;
    expenseBody.querySelectorAll('tr[data-row-id]:not(.is-editing)').forEach((row) => {
      const old = previous.get(row.dataset.rowId);
      const from =
        old === undefined
          ? { opacity: 0, transform: 'translateY(8px)' }
          : { transform: `translateY(${old - rowTop(row)}px)` };
      if (old !== undefined && Math.abs(old - rowTop(row)) < 1) return;
      row.animate([from, { opacity: 1, transform: 'none' }], { duration: 220, easing: EASE });
    });
  };
  document.addEventListener('click', snapshot, true);

  const sync = () => {
    const rows = expenseBody.querySelectorAll('.expense-item-row');
    if (!mobileQuery.matches) {
      closeEditor();
      expenseBody
        .querySelectorAll('.row-summary, .qty-step, .row-editor-done, .row-editor-delete')
        .forEach((node) => node.remove());
      syncTools();
      return;
    }
    rows.forEach(decorate);
    syncTools();
    playRows();
    if (!editingId) return;
    // Bảng được vẽ lại: mở tiếp đúng món đang sửa, món đã xóa thì đóng
    const row = [...rows].find((item) => item.dataset.rowId === editingId);
    if (row) openEditor(row);
    else closeEditor();
  };

  // ===== Giữ khoảng nửa giây rồi kéo để đổi chỗ dòng; vuốt ngay thì vẫn cuộn trang =====
  let press = null;
  let drag = null;
  let swallowClick = false;

  const clearMarks = () => {
    expenseBody
      .querySelectorAll('.drop-before, .drop-after')
      .forEach((row) => row.classList.remove('drop-before', 'drop-after'));
  };

  const moveDrag = () => {
    const { row, startY, startScroll, y } = drag;
    row.style.translate = `0 ${y - startY + window.scrollY - startScroll}px`;
    const others = [...expenseBody.querySelectorAll('tr[data-row-id]')].filter((item) => item !== row);
    const next = others.find((item) => {
      const rect = item.getBoundingClientRect();
      return y < rect.top + rect.height / 2;
    });
    clearMarks();
    if (next) next.classList.add('drop-before');
    else others.at(-1)?.classList.add('drop-after');
    drag.beforeId = next ? next.dataset.rowId : null;
    drag.moved = drag.moved || Math.abs(y - startY) > 8;
  };

  // Ngón tay gần mép trên hoặc dưới thì cuộn trang theo
  const autoScroll = () => {
    if (!drag) return;
    const speed = drag.y < 100 ? -8 : drag.y > window.innerHeight - 140 ? 8 : 0;
    if (speed) {
      window.scrollBy(0, speed);
      moveDrag();
    }
    drag.frame = requestAnimationFrame(autoScroll);
  };

  const cancelPress = () => {
    clearTimeout(press?.timer);
    press = null;
  };

  const lift = () => {
    const { row, y } = press;
    press = null;
    drag = { row, startY: y, y, startScroll: window.scrollY, beforeId: null, moved: false };
    row.classList.add('is-lifted');
    navigator.vibrate?.(15);
    drag.frame = requestAnimationFrame(autoScroll);
  };

  const endDrag = (commit) => {
    const { row, beforeId, moved, frame } = drag;
    cancelAnimationFrame(frame);
    drag = null;
    clearMarks();
    row.classList.remove('is-lifted');
    // Nhấc tay sau khi giữ không được tính là chạm để mở món
    swallowClick = true;
    setTimeout(() => {
      swallowClick = false;
    }, 400);
    if (commit && moved) {
      snapshot();
      row.style.translate = '';
      expenseBody.dispatchEvent(
        new CustomEvent('row-drop', { detail: { id: row.dataset.rowId, beforeId } }),
      );
    } else {
      row.style.translate = '';
    }
  };

  expenseBody.addEventListener(
    'touchstart',
    (event) => {
      cancelPress();
      if (!mobileQuery.matches || event.touches.length !== 1 || editingId) return;
      // Đang lọc hoặc chỉ xem thì không đổi thứ tự được
      if (!expenseBody.querySelector('.col-stt.is-draggable')) return;
      const row = event.target.closest('tr[data-row-id]');
      if (!row || event.target.closest('select, input, textarea, button:not(.row-summary-btn)')) return;
      const { clientX: x, clientY: y } = event.touches[0];
      press = { row, x, y, timer: setTimeout(lift, 450) };
    },
    { passive: true },
  );
  expenseBody.addEventListener(
    'touchmove',
    (event) => {
      const { clientX: x, clientY: y } = event.touches[0];
      if (drag) {
        event.preventDefault();
        drag.y = y;
        moveDrag();
      } else if (press && Math.hypot(x - press.x, y - press.y) > 8) {
        cancelPress();
      }
    },
    { passive: false },
  );
  ['touchend', 'touchcancel'].forEach((type) => {
    expenseBody.addEventListener(type, (event) => {
      cancelPress();
      if (!drag) return;
      if (event.cancelable) event.preventDefault();
      endDrag(type === 'touchend');
    });
  });
  expenseBody.addEventListener('contextmenu', (event) => {
    if (mobileQuery.matches && event.target.closest('tr[data-row-id]:not(.is-editing)')) {
      event.preventDefault();
    }
  });
  expenseBody.addEventListener(
    'click',
    (event) => {
      if (!swallowClick) return;
      event.preventDefault();
      event.stopPropagation();
    },
    true,
  );

  new MutationObserver(sync).observe(expenseBody, { childList: true });
  if (actionsBar) {
    new MutationObserver(syncTools).observe(actionsBar, { attributeFilter: ['class'] });
  }
  mobileQuery.addEventListener('change', sync);
  backdrop.addEventListener('click', closeEditor);
  // Sửa tới đâu, dòng phía sau cập nhật tới đó
  ['input', 'click'].forEach((type) => {
    expenseBody.addEventListener(type, (event) => {
      const row = event.target.closest('.expense-item-row.is-editing:not(.is-closing)');
      if (row && editingId) syncGhost(row);
    });
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && editingId) closeEditor();
  });
  // Thêm dòng mới thì mở luôn bảng sửa để nhập
  document.getElementById('add-item-row-btn')?.addEventListener('click', () => {
    setTimeout(() => {
      const rows = expenseBody.querySelectorAll('.expense-item-row');
      if (mobileQuery.matches && rows.length) openEditor(rows[rows.length - 1]);
    });
  });
  sync();
}

// Vùng còn nhìn thấy (trừ bàn phím, thanh địa chỉ) để popup luôn nằm giữa
if (window.visualViewport) {
  const syncViewport = () => {
    const root = document.documentElement;
    if (window.visualViewport.scale > 1.01) return;
    root.style.setProperty('--vvh', `${Math.round(window.visualViewport.height)}px`);
    root.style.setProperty('--vv-top', `${Math.round(window.visualViewport.offsetTop)}px`);
  };
  window.visualViewport.addEventListener('resize', syncViewport);
  window.visualViewport.addEventListener('scroll', syncViewport);
  syncViewport();
}
