const USER_ICON = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"></circle><path d="M4 20a8 8 0 0 1 16 0"></path></svg>`;
const SETTINGS_ICON = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"></path></svg>`;
const LOGOUT_ICON = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>`;
const CHEVRON_ICON = `<svg class="user-chevron" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg>`;

let activeCleanup = null;

function createDropdownItem({ label, iconSvg, danger = false, onClick }) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = danger ? 'dropdown-item dropdown-item-danger' : 'dropdown-item';
  btn.setAttribute('role', 'menuitem');

  const iconWrap = document.createElement('span');
  iconWrap.className = 'dropdown-item-icon';
  iconWrap.innerHTML = iconSvg;

  const text = document.createElement('span');
  text.textContent = label;

  btn.appendChild(iconWrap);
  btn.appendChild(text);

  if (typeof onClick === 'function') {
    btn.addEventListener('click', onClick);
  }
  return btn;
}

export function renderUserMenu(
  container,
  account,
  {
    onProfile,
    onSettings,
    onLogout,
    loginHref = '/login.html',
    registerHref = '/register.html',
  } = {}
) {
  if (typeof activeCleanup === 'function') {
    activeCleanup();
    activeCleanup = null;
  }

  container.replaceChildren();

  if (!account) {
    const loginLink = document.createElement('a');
    loginLink.className = 'btn btn-ghost btn-sm';
    loginLink.href = loginHref;
    loginLink.textContent = 'Đăng nhập';

    const registerLink = document.createElement('a');
    registerLink.className = 'btn btn-primary btn-sm';
    registerLink.href = registerHref;
    registerLink.textContent = 'Đăng ký';

    container.appendChild(loginLink);
    container.appendChild(registerLink);
    return;
  }

  const wrapper = document.createElement('div');
  wrapper.className = 'user-dropdown';

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'user-trigger';
  trigger.setAttribute('aria-haspopup', 'menu');
  trigger.setAttribute('aria-expanded', 'false');

  if (account.avatar_url) {
    const img = document.createElement('img');
    img.className = 'avatar';
    img.src = account.avatar_url;
    img.alt = account.display_name || 'Avatar';
    img.referrerPolicy = 'no-referrer';
    trigger.appendChild(img);
  } else {
    const fb = document.createElement('div');
    fb.className = 'avatar-fallback';
    fb.textContent = (account.display_name || account.email || 'U').charAt(0).toUpperCase();
    trigger.appendChild(fb);
  }

  const nameEl = document.createElement('span');
  nameEl.className = 'user-name';
  nameEl.textContent = account.display_name || account.email;
  trigger.appendChild(nameEl);

  const chevronWrap = document.createElement('span');
  chevronWrap.className = 'user-chevron-wrap';
  chevronWrap.innerHTML = CHEVRON_ICON;
  trigger.appendChild(chevronWrap);

  const menuOuter = document.createElement('div');
  menuOuter.className = 'user-dropdown-positioner';

  const menu = document.createElement('div');
  menu.className = 'user-dropdown-menu';
  menu.setAttribute('role', 'menu');

  const meta = document.createElement('div');
  meta.className = 'dropdown-meta';
  const metaName = document.createElement('div');
  metaName.className = 'dropdown-meta-name';
  metaName.textContent = account.display_name || 'Tài khoản';
  const metaEmail = document.createElement('div');
  metaEmail.className = 'dropdown-meta-email';
  metaEmail.textContent = account.email || '';
  meta.appendChild(metaName);
  meta.appendChild(metaEmail);
  menu.appendChild(meta);

  const setOpen = (isOpen) => {
    wrapper.classList.toggle('is-open', isOpen);
    trigger.setAttribute('aria-expanded', String(isOpen));
  };

  menu.appendChild(
    createDropdownItem({
      label: 'Hồ sơ',
      iconSvg: USER_ICON,
      onClick: () => {
        setOpen(false);
        if (typeof onProfile === 'function') onProfile();
      },
    })
  );

  menu.appendChild(
    createDropdownItem({
      label: 'Cài đặt',
      iconSvg: SETTINGS_ICON,
      onClick: () => {
        setOpen(false);
        if (typeof onSettings === 'function') onSettings();
      },
    })
  );

  const sep = document.createElement('hr');
  sep.className = 'dropdown-divider';
  menu.appendChild(sep);

  menu.appendChild(
    createDropdownItem({
      label: 'Đăng xuất',
      iconSvg: LOGOUT_ICON,
      danger: true,
      onClick: () => {
        setOpen(false);
        if (typeof onLogout === 'function') onLogout();
      },
    })
  );

  menuOuter.appendChild(menu);
  wrapper.appendChild(trigger);
  wrapper.appendChild(menuOuter);
  container.appendChild(wrapper);

  trigger.addEventListener('click', (event) => {
    event.stopPropagation();
    setOpen(!wrapper.classList.contains('is-open'));
  });

  const handleDocClick = (event) => {
    if (!wrapper.contains(event.target)) {
      setOpen(false);
    }
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Escape') {
      setOpen(false);
      trigger.focus();
    }
  };

  document.addEventListener('click', handleDocClick);
  document.addEventListener('keydown', handleKeyDown);

  activeCleanup = () => {
    document.removeEventListener('click', handleDocClick);
    document.removeEventListener('keydown', handleKeyDown);
  };
}
