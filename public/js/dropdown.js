// Dropdown theo giao diện web thay cho danh sách mặc định của trình duyệt
// Giữ nguyên thẻ <select>: chọn xong gán value và phát "change" như bình thường
// Điện thoại: bảng trượt từ đáy. Laptop: menu nổi ngay dưới ô chọn
(() => {
  const phone = window.matchMedia('(max-width: 719px) and (pointer: coarse)');
  let current = null; // { select, box, isSheet }
  let typed = '';
  let typedTimer = 0;

  const normalize = (text) =>
    text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase();

  const labelOf = (select) =>
    select.getAttribute('aria-label') || select.labels?.[0]?.textContent.trim() || 'Chọn một mục';

  function close({ focus = true } = {}) {
    if (!current) return;
    const { select, box, isSheet } = current;
    current = null;
    if (isSheet) {
      box.close();
      // Chờ chuyển động đóng xong rồi mới gỡ
      setTimeout(() => box.remove(), 260);
    } else {
      box.classList.add('is-closing');
      setTimeout(() => box.remove(), 140);
    }
    if (focus && select.isConnected) select.focus({ preventScroll: true });
  }

  function choose(select, index) {
    const changed = select.selectedIndex !== index;
    close();
    if (!changed) return;
    select.selectedIndex = index;
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function buildList(select) {
    const list = document.createElement('div');
    list.className = 'select-list';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', labelOf(select));
    [...select.options].forEach((option, index) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'select-option';
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', String(index === select.selectedIndex));
      item.disabled = option.disabled;
      item.textContent = option.textContent;
      item.addEventListener('click', () => choose(select, index));
      list.append(item);
    });
    return list;
  }

  function placeMenu(menu, select) {
    const rect = select.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom - 12;
    const above = rect.top - 12;
    const upward = below < Math.min(menu.scrollHeight, 240) && above > below;
    menu.style.minWidth = `${rect.width}px`;
    menu.style.maxHeight = `${Math.min(320, upward ? above : below)}px`;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - menu.offsetWidth - 8));
    menu.style.left = `${left}px`;
    menu.style.top = `${upward ? rect.top - menu.offsetHeight - 4 : rect.bottom + 4}px`;
    menu.classList.toggle('is-upward', upward);
  }

  function open(select) {
    if (select.disabled) return;
    if (current) {
      const same = current.select === select;
      close();
      if (same) return;
    }

    const isSheet = phone.matches;
    const box = document.createElement(isSheet ? 'dialog' : 'div');
    const list = buildList(select);

    if (isSheet) {
      box.className = 'select-sheet';
      box.setAttribute('aria-label', labelOf(select));
      const title = document.createElement('h2');
      title.className = 'select-sheet-title';
      title.textContent = labelOf(select);
      box.append(title, list);
      // Chạm ra nền mờ thì đóng
      box.addEventListener('click', (event) => {
        if (event.target === box) close();
      });
      box.addEventListener('cancel', (event) => {
        event.preventDefault();
        close();
      });
      document.body.append(box);
      box.showModal();
    } else {
      box.className = 'select-menu';
      box.popover = 'manual';
      box.append(list);
      // Nằm trong hộp thoại đang mở thì mới bấm được
      (select.closest('dialog') || document.body).append(box);
      box.showPopover();
    }

    current = { select, box, isSheet };
    if (!isSheet) placeMenu(box, select);
    const selected = list.querySelector('[aria-selected="true"]') || list.firstElementChild;
    selected?.focus({ preventScroll: true });
    selected?.scrollIntoView({ block: 'nearest' });
  }

  function onMenuKey(event) {
    const items = [...current.box.querySelectorAll('.select-option:not(:disabled)')];
    const at = items.indexOf(document.activeElement);
    const moves = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: items.length - 1 };

    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'Tab') {
      close();
    } else if (event.key in moves) {
      event.preventDefault();
      items[Math.max(0, Math.min(items.length - 1, moves[event.key]))]?.focus();
    } else if (event.key.length === 1 && event.key !== ' ') {
      // Gõ chữ để nhảy nhanh (danh sách ngân hàng dài)
      clearTimeout(typedTimer);
      typed += normalize(event.key);
      typedTimer = setTimeout(() => {
        typed = '';
      }, 600);
      const match =
        items.find((item) => normalize(item.textContent).startsWith(typed)) ||
        items.find((item) => normalize(item.textContent).includes(typed));
      match?.focus();
    }
  }

  const selectOf = (event) => {
    const target = event.target instanceof Element ? event.target.closest('select') : null;
    return target && !target.multiple ? target : null;
  };

  let touchStart = null;
  document.addEventListener(
    'touchstart',
    (event) => {
      const { clientX, clientY } = event.touches[0];
      touchStart = { x: clientX, y: clientY };
    },
    { capture: true, passive: true },
  );

  // iOS mở bộ chọn gốc từ cú chạm, trình duyệt khác từ mousedown: chặn cả hai
  document.addEventListener(
    'touchend',
    (event) => {
      const select = selectOf(event);
      if (!select || !touchStart) return;
      const { clientX, clientY } = event.changedTouches[0];
      // Đang cuộn trang thì bỏ qua
      if (Math.hypot(clientX - touchStart.x, clientY - touchStart.y) > 10) return;
      event.preventDefault();
      open(select);
    },
    { capture: true, passive: false },
  );

  document.addEventListener(
    'mousedown',
    (event) => {
      if (selectOf(event)) event.preventDefault();
    },
    true,
  );

  document.addEventListener(
    'click',
    (event) => {
      const select = selectOf(event);
      if (!select) return;
      event.preventDefault();
      open(select);
    },
    true,
  );

  document.addEventListener(
    'keydown',
    (event) => {
      if (current && current.box.contains(event.target)) {
        onMenuKey(event);
        return;
      }
      const select = selectOf(event);
      if (!select || !['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(event.key)) return;
      event.preventDefault();
      open(select);
    },
    true,
  );

  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!current || current.isSheet) return;
      if (current.box.contains(event.target) || current.select === event.target) return;
      close({ focus: false });
    },
    true,
  );

  const closeFloating = (event) => {
    if (!current || current.isSheet) return;
    if (event?.target instanceof Node && current.box.contains(event.target)) return;
    close({ focus: false });
  };
  window.addEventListener('scroll', closeFloating, true);
  window.addEventListener('resize', closeFloating);
  phone.addEventListener('change', () => close({ focus: false }));
})();
