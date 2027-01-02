(function () {
  // Đánh dấu trình duyệt có JS đang khởi tạo để dùng skeleton đồng bộ mà không ẩn HTML tĩnh với bot
  document.documentElement.classList.add('js-booting');
  try {
    var saved = window.localStorage.getItem('splitbill_theme');
    var theme =
      saved === 'light' || saved === 'dark'
        ? saved
        : window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light';
    document.documentElement.setAttribute('data-theme', theme);
  } catch (e) {
    document.documentElement.setAttribute('data-theme', 'light');
  }
})();

// Chuyển trang hai chiều trên mobile: ưu tiên View Transitions nguyên bản (không chớp trắng)
(() => {
  const isHomePath = (pathname) => pathname === '/' || pathname.endsWith('/index.html');
  const isTripPath = (pathname) => pathname.endsWith('/trip.html');
  const detectDirection = (fromPath, toPath) => {
    if (isTripPath(fromPath) && isHomePath(toPath)) return 'back';
    if (isHomePath(fromPath) && isTripPath(toPath)) return 'forward';
    return '';
  };

  let raw = '';
  try {
    raw = sessionStorage.getItem('splitbill_nav_transition') || '';
    sessionStorage.removeItem('splitbill_nav_transition');
  } catch {
    return;
  }

  let dir = '';
  let fromStorage = false;
  if (raw) {
    const [storedDir, ts] = raw.split(':');
    const at = Number(ts);
    if ((storedDir === 'back' || storedDir === 'forward') && at && Date.now() - at <= 10000) {
      dir = storedDir;
      fromStorage = true;
    }
  }

  if (!dir && document.referrer) {
    try {
      const refUrl = new URL(document.referrer);
      if (refUrl.origin === location.origin) {
        dir = detectDirection(refUrl.pathname, location.pathname);
      }
    } catch {
      // Bỏ qua referrer không hợp lệ
    }
  }

  const isMobile =
    window.matchMedia && window.matchMedia('(max-width: 719px) and (pointer: coarse)').matches;
  const isReduced =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!isMobile || isReduced) return;

  const root = document.documentElement;
  const supportsMpaVt =
    'onpagereveal' in window &&
    typeof CSS !== 'undefined' &&
    CSS.supports('selector(:active-view-transition-type(page))');

  const runFallbackSlideIn = () => {
    if (!fromStorage || (dir !== 'back' && dir !== 'forward')) return;
    const cls = dir === 'back' ? 'slide-back-in' : 'slide-forward-in';
    root.classList.add(cls);
    setTimeout(() => root.classList.remove(cls), 480);
  };

  if (supportsMpaVt) {
    let safetyTimer = 0;
    if (dir === 'back' || dir === 'forward') {
      root.classList.add('vt-nav');
      safetyTimer = setTimeout(() => root.classList.remove('vt-nav'), 1000);
    }
    window.addEventListener(
      'pagereveal',
      (event) => {
        if (safetyTimer) clearTimeout(safetyTimer);
        if (event.viewTransition) {
          if (dir === 'back' || dir === 'forward') {
            root.classList.add('vt-nav');
            event.viewTransition.types.clear();
            event.viewTransition.types.add(dir === 'back' ? 'nav-back' : 'nav-forward');
            event.viewTransition.finished.finally(() => root.classList.remove('vt-nav'));
          } else {
            root.classList.remove('vt-nav');
          }
          return;
        }
        root.classList.remove('vt-nav');
        runFallbackSlideIn();
      },
      { once: true }
    );
  } else {
    runFallbackSlideIn();
  }
})();
