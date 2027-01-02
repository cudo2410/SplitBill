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

// Quay lại bằng nút trên thanh dưới: trang đích trượt vào từ trái (gắn trước lần vẽ đầu)
(() => {
  let at = 0;
  try {
    at = Number(sessionStorage.getItem('splitbill_nav_back'));
    sessionStorage.removeItem('splitbill_nav_back');
  } catch {
    return;
  }
  if (!at || Date.now() - at > 10000) return;
  const root = document.documentElement;
  root.classList.add('slide-back-in');
  setTimeout(() => root.classList.remove('slide-back-in'), 900);
  // Đã tự trượt thì bỏ hiệu ứng chuyển trang của trình duyệt
  window.addEventListener('pagereveal', (event) => event.viewTransition?.skipTransition(), {
    once: true,
  });
})();
