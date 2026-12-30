const THEME_STORAGE_KEY = 'splitbill_theme';

const SUN_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path></svg>`;
const MOON_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"></path></svg>`;

export function getPreferredTheme() {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') {
      return saved;
    }
  } catch {
    // Ignore storage errors (e.g. private mode restrictions)
  }

  if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

export function applyTheme(theme) {
  const next = theme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', next);
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // Ignore storage errors
  }
  return next;
}

export function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || getPreferredTheme();
  return applyTheme(current === 'dark' ? 'light' : 'dark');
}

function renderToggleButton(buttonEl, theme) {
  if (!buttonEl) return;
  const isDark = theme === 'dark';
  buttonEl.innerHTML = isDark ? SUN_ICON : MOON_ICON;
  buttonEl.setAttribute('aria-label', isDark ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối');
  buttonEl.setAttribute('title', isDark ? 'Chế độ sáng' : 'Chế độ tối');
}

export function initThemeToggle(buttonEl) {
  const current = applyTheme(
    document.documentElement.getAttribute('data-theme') || getPreferredTheme()
  );
  renderToggleButton(buttonEl, current);

  if (buttonEl) {
    buttonEl.addEventListener('click', () => {
      const next = toggleTheme();
      renderToggleButton(buttonEl, next);
    });
  }

  return current;
}
