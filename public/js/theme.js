const THEME_STORAGE_KEY = 'splitbill_theme';

const SUN_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path></svg>`;
const MOON_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"></path></svg>`;

let activeTransition = null;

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
  window.dispatchEvent(new CustomEvent('splitbill:themechange', { detail: { theme: next } }));
  return next;
}

export function transitionTheme(nextTheme, originEl) {
  const target = nextTheme === 'dark' ? 'dark' : 'light';
  const current = document.documentElement.getAttribute('data-theme') || getPreferredTheme();
  if (current === target) {
    return applyTheme(target);
  }

  const prefersReduced =
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced || typeof document.startViewTransition !== 'function') {
    return applyTheme(target);
  }

  const rect = originEl?.getBoundingClientRect?.();
  const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
  const y = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
  const maxRadius =
    Math.ceil(
      Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y))
    ) + 280;

  const root = document.documentElement;
  root.style.setProperty('--theme-x', `${x}px`);
  root.style.setProperty('--theme-y', `${y}px`);
  root.style.setProperty('--theme-max-r', `${maxRadius}px`);

  if (activeTransition && typeof activeTransition.skipTransition === 'function') {
    activeTransition.skipTransition();
  }

  root.classList.add('theme-transitioning');
  const transition = document.startViewTransition(() => {
    applyTheme(target);
  });
  activeTransition = transition;

  transition.finished.finally(() => {
    if (activeTransition === transition) {
      activeTransition = null;
      root.classList.remove('theme-transitioning');
    }
  });

  return target;
}

export function toggleTheme(originEl) {
  const current = document.documentElement.getAttribute('data-theme') || getPreferredTheme();
  return transitionTheme(current === 'dark' ? 'light' : 'dark', originEl);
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
      toggleTheme(buttonEl);
    });
    window.addEventListener('splitbill:themechange', (event) => {
      renderToggleButton(buttonEl, event.detail?.theme || getPreferredTheme());
    });
  }

  return current;
}
