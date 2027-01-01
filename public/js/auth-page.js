import { apiGet, apiPost } from './api.js';
import { initThemeToggle } from './theme.js';

const AUTH_ERROR_MESSAGES = {
  oauth_denied: 'Bạn đã hủy đăng nhập Google.',
  invalid_state: 'Phiên xác thực OAuth không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.',
  missing_email: 'Không lấy được địa chỉ email từ tài khoản Google.',
  callback_failed:
    'Đăng nhập Google thất bại. Vui lòng kiểm tra Authorized redirect URIs trên Google Cloud Console và thử lại.',
};

const MODE_CONTENT = {
  login: {
    pageTitle: 'Đăng nhập - SplitBill',
    urlPath: '/login.html',
    title: 'Chào mừng trở lại',
    subtitle: 'Đăng nhập để quản lý các cuộc vui và bảng quyết toán của bạn.',
    divider: 'hoặc đăng nhập bằng email',
    submitLabel: 'Đăng nhập',
    submitBusyLabel: 'Đang đăng nhập...',
    switchPrefix: 'Chưa có tài khoản?',
    switchLabel: 'Đăng ký ngay',
    switchPath: '/register.html',
    passwordPlaceholder: 'Nhập mật khẩu',
    passwordAutocomplete: 'current-password',
    passwordEnterKey: 'done',
  },
  register: {
    pageTitle: 'Đăng ký - SplitBill',
    urlPath: '/register.html',
    title: 'Tạo tài khoản mới',
    subtitle: 'Chỉ mất vài giây để tạo cuộc vui và chia hóa đơn cùng nhóm bạn.',
    divider: 'hoặc đăng ký bằng email',
    submitLabel: 'Tạo tài khoản',
    submitBusyLabel: 'Đang tạo tài khoản...',
    switchPrefix: 'Đã có tài khoản?',
    switchLabel: 'Đăng nhập',
    switchPath: '/login.html',
    passwordPlaceholder: 'Tạo mật khẩu',
    passwordAutocomplete: 'new-password',
    passwordEnterKey: 'next',
  },
};

const EYE_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"></path><circle cx="12" cy="12" r="3"></circle></svg>`;
const EYE_OFF_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"></path><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"></path><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"></path><path d="m2 2 20 20"></path></svg>`;

const themeToggleBtn = document.getElementById('theme-toggle');
const errorBanner = document.getElementById('auth-error-banner');
const googleBtn = document.getElementById('google-auth-btn');
const authTitle = document.getElementById('auth-title');
const authSubtitle = document.getElementById('auth-subtitle');
const authDivider = document.getElementById('auth-divider');
const authForm = document.getElementById('auth-form');
const nameInput = document.getElementById('display_name');
const emailInput = document.getElementById('email');
const passwordInput = document.getElementById('password');
const confirmInput = document.getElementById('confirm_password');
const submitBtn = document.getElementById('auth-submit-btn');
const switchPrefix = document.getElementById('auth-switch-prefix');
const switchLink = document.getElementById('auth-switch-link');

initThemeToggle(themeToggleBtn);

function getSafeReturnTo() {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('returnTo') || '';
  return raw.startsWith('/') && !raw.startsWith('//') ? raw : '/';
}

const returnTo = getSafeReturnTo();
let currentMode = document.body.dataset.authMode === 'register' ? 'register' : 'login';
let copyTimer = null;

function withReturnTo(basePath) {
  return returnTo !== '/' ? `${basePath}?returnTo=${encodeURIComponent(returnTo)}` : basePath;
}

if (googleBtn && returnTo !== '/') {
  googleBtn.href = `/api/auth/google?returnTo=${encodeURIComponent(returnTo)}`;
}

function showBannerError(message) {
  if (!errorBanner) return;
  errorBanner.textContent = message;
  errorBanner.classList.remove('hidden');
}

function hideBannerError() {
  if (!errorBanner) return;
  errorBanner.textContent = '';
  errorBanner.classList.add('hidden');
}

function readAuthErrorFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const errCode = params.get('auth_error');
  if (!errCode) return;
  showBannerError(AUTH_ERROR_MESSAGES[errCode] || `Lỗi đăng nhập: ${errCode}`);
  params.delete('auth_error');
  const nextQuery = params.toString();
  window.history.replaceState({}, '', `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}`);
}

function syncConfirmValidity() {
  if (currentMode === 'register' && confirmInput.value && passwordInput.value !== confirmInput.value) {
    confirmInput.setCustomValidity('Mật khẩu xác nhận không khớp.');
  } else {
    confirmInput.setCustomValidity('');
  }
}

function clearValidationStates() {
  authForm.querySelectorAll('input').forEach((el) => {
    el.setAttribute('aria-invalid', 'false');
    el.classList.remove('user-invalid-fallback', 'user-valid-fallback');
  });
  confirmInput.setCustomValidity('');
}

function applyModeContent(mode) {
  const copy = MODE_CONTENT[mode];
  document.title = copy.pageTitle;
  authTitle.textContent = copy.title;
  authSubtitle.textContent = copy.subtitle;
  authDivider.textContent = copy.divider;
  submitBtn.textContent = copy.submitLabel;
  switchPrefix.textContent = copy.switchPrefix;
  switchLink.textContent = copy.switchLabel;
  switchLink.setAttribute('href', withReturnTo(copy.switchPath));

  passwordInput.placeholder = copy.passwordPlaceholder;
  passwordInput.autocomplete = copy.passwordAutocomplete;
  passwordInput.setAttribute('enterkeyhint', copy.passwordEnterKey);

  if (mode === 'register') {
    passwordInput.setAttribute('minlength', '6');
    passwordInput.setAttribute('aria-describedby', 'password-hint');
  } else {
    passwordInput.removeAttribute('minlength');
    passwordInput.removeAttribute('aria-describedby');
  }
}

function setAuthMode(nextMode, { pushHistory = true, animate = true } = {}) {
  const mode = nextMode === 'register' ? 'register' : 'login';
  const changed = mode !== currentMode;
  currentMode = mode;

  hideBannerError();
  clearValidationStates();

  const isRegister = mode === 'register';
  nameInput.disabled = !isRegister;
  nameInput.required = isRegister;
  confirmInput.disabled = !isRegister;
  confirmInput.required = isRegister;

  if (!isRegister) {
    nameInput.value = '';
    confirmInput.value = '';
  }

  document.body.dataset.authMode = mode;

  if (pushHistory && changed) {
    window.history.pushState({ authMode: mode }, '', withReturnTo(MODE_CONTENT[mode].urlPath));
  }

  clearTimeout(copyTimer);
  if (animate && changed) {
    document.body.classList.add('mode-switching');
    copyTimer = setTimeout(() => {
      applyModeContent(mode);
      requestAnimationFrame(() => {
        document.body.classList.remove('mode-switching');
      });
      if (isRegister) {
        nameInput.focus({ preventScroll: true });
      } else {
        emailInput.focus({ preventScroll: true });
      }
    }, 250);
  } else {
    applyModeContent(mode);
    document.body.classList.remove('mode-switching');
  }
}

// Intercept Login <-> Register link for smooth in-page morph animation (no full reload)
if (switchLink) {
  switchLink.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    const nextMode = currentMode === 'login' ? 'register' : 'login';
    setAuthMode(nextMode, { pushHistory: true, animate: true });
  });
}

window.addEventListener('popstate', () => {
  const isRegisterPath = window.location.pathname.includes('register');
  setAuthMode(isRegisterPath ? 'register' : 'login', { pushHistory: false, animate: true });
});

// Password show/hide toggles
document.querySelectorAll('[data-toggle-password]').forEach((btn) => {
  const targetId = btn.dataset.togglePassword;
  const input = targetId ? document.getElementById(targetId) : null;
  if (!input) return;

  btn.innerHTML = EYE_ICON;
  btn.addEventListener('click', () => {
    const showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    btn.setAttribute('aria-pressed', String(!showing));
    btn.setAttribute('aria-label', showing ? 'Hiện mật khẩu' : 'Ẩn mật khẩu');
    btn.innerHTML = showing ? EYE_ICON : EYE_OFF_ICON;
    input.focus();
  });
});

// Accessible post-interaction validation & ARIA sync (Modern Web Guidance)
function setupAccessibleValidation(form) {
  if (!form) return;

  const supportsUserInvalid = CSS.supports('selector(:user-invalid)');
  const dirtyState = new WeakMap();
  const flagged = new WeakSet();
  const announced = new WeakSet();

  const announcer = document.createElement('div');
  announcer.setAttribute('aria-live', 'polite');
  announcer.classList.add('visually-hidden');
  document.body.append(announcer);

  let announceTimer;
  let announcedField;

  const linkError = (el, shown) => {
    const errorId = el.dataset?.error;
    if (!errorId) return;
    const ids = (el.getAttribute('aria-describedby') || '')
      .split(/\s+/)
      .filter((id) => id && id !== errorId);
    if (shown) ids.push(errorId);
    if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
    else el.removeAttribute('aria-describedby');
  };

  const announceError = (el) => {
    const errorEl = document.getElementById(el.dataset?.error || '');
    if (!errorEl) return;
    const labelText = el.labels?.[0]?.textContent?.trim() || '';
    clearTimeout(announceTimer);
    announcer.textContent = '';
    announcedField = el;
    announceTimer = setTimeout(() => {
      announcer.textContent = `${labelText ? `${labelText}: ` : ''}${errorEl.textContent.trim()}`;
    }, 500);
  };

  const syncAria = (el, shouldAnnounce = false) => {
    if (!el?.matches?.('input, select, textarea') || el.disabled) return;
    const isInvalid = supportsUserInvalid
      ? el.matches(':user-invalid')
      : el.classList.contains('user-invalid-fallback');

    if (isInvalid) {
      if (shouldAnnounce && !announced.has(el)) {
        announceError(el);
        announced.add(el);
      }
      el.setAttribute('aria-invalid', 'true');
      linkError(el, true);
      flagged.add(el);
    } else if (flagged.has(el) || el.getAttribute('aria-invalid') !== 'true') {
      el.setAttribute('aria-invalid', 'false');
      linkError(el, false);
      flagged.delete(el);
      announced.delete(el);
      if (announcedField === el) {
        clearTimeout(announceTimer);
        announcer.textContent = '';
      }
    }
  };

  form.querySelectorAll('input, select, textarea').forEach((el) => {
    el.setAttribute('aria-invalid', 'false');
  });

  if (!supportsUserInvalid) {
    const updateFallback = (input) => {
      if (input.disabled) return;
      const valid = input.validity.valid;
      input.classList.toggle('user-invalid-fallback', !valid);
      input.classList.toggle('user-valid-fallback', valid);
      syncAria(input, !valid);
    };

    form.addEventListener(
      'blur',
      (e) => {
        const input = e.target;
        if (!input.checkValidity || input.disabled) return;
        const state = dirtyState.get(input) || { interacted: false, blurred: false };
        state.blurred = true;
        dirtyState.set(input, state);
        if (state.interacted) updateFallback(input);
      },
      true
    );

    form.addEventListener('input', (e) => {
      const input = e.target;
      if (!input.checkValidity || input.disabled) return;
      const state = dirtyState.get(input) || { interacted: false, blurred: false };
      state.interacted = true;
      dirtyState.set(input, state);
      if (state.blurred) updateFallback(input);
    });

    form.addEventListener(
      'invalid',
      (e) => {
        const input = e.target;
        dirtyState.set(input, { interacted: true, blurred: true });
        announced.add(input);
        updateFallback(input);
      },
      true
    );
  } else {
    form.addEventListener('blur', (e) => syncAria(e.target, true), true);
    form.addEventListener('input', (e) => {
      if (e.target.hasAttribute('aria-invalid')) syncAria(e.target);
    });
    form.addEventListener(
      'invalid',
      (e) => {
        announced.add(e.target);
        syncAria(e.target);
      },
      true
    );
  }
}

passwordInput.addEventListener('input', syncConfirmValidity);
confirmInput.addEventListener('input', syncConfirmValidity);

// Ensure initial link href includes returnTo if any
switchLink.setAttribute('href', withReturnTo(MODE_CONTENT[currentMode].switchPath));

setupAccessibleValidation(authForm);
readAuthErrorFromUrl();

// Redirect away if already signed in
(async () => {
  try {
    const data = await apiGet('/api/auth/me');
    if (data.authenticated) {
      window.location.replace(returnTo);
    }
  } catch {
    // Ignore transient errors on initial session check
  }
})();

authForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  hideBannerError();
  syncConfirmValidity();

  if (!authForm.reportValidity()) return;

  const copy = MODE_CONTENT[currentMode];
  submitBtn.disabled = true;
  submitBtn.classList.add('is-busy');
  submitBtn.textContent = copy.submitBusyLabel;

  try {
    if (currentMode === 'register') {
      const res = await apiPost('/api/auth/register', {
        display_name: nameInput.value.trim(),
        email: emailInput.value.trim(),
        password: passwordInput.value,
        confirm_password: confirmInput.value,
        returnTo,
      });
      window.location.href = res.redirectTo || returnTo;
    } else {
      const res = await apiPost('/api/auth/login', {
        email: emailInput.value.trim(),
        password: passwordInput.value,
        returnTo,
      });
      window.location.href = res.redirectTo || returnTo;
    }
  } catch (err) {
    showBannerError(
      err.message || (currentMode === 'register' ? 'Đăng ký thất bại.' : 'Đăng nhập thất bại.')
    );
    submitBtn.disabled = false;
    submitBtn.classList.remove('is-busy');
    submitBtn.textContent = copy.submitLabel;
  }
});
