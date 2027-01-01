// Chỉ chạy tác động trên mobile, cùng điều kiện với thẻ link mobile.css
const mobileQuery = window.matchMedia('(max-width: 719px) and (pointer: coarse)');
const viewportMeta = document.querySelector('meta[name="viewport"]');
const baseViewport = viewportMeta?.getAttribute('content') || '';
const themeMeta = document.createElement('meta');
themeMeta.name = 'theme-color';

function syncThemeColor() {
  const color = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  if (color) themeMeta.content = color;
}

function applyMobileMode() {
  const isMobile = mobileQuery.matches;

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
