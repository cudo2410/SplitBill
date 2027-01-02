import { apiGet, apiPost, apiPut, apiDelete } from './api.js';
import { startBusy } from './busy.js';
import { VIETNAM_BANKS, buildVietQrUrl } from './banks.js';

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .trim();
}

function getBankLabel(bin) {
  const found = VIETNAM_BANKS.find((b) => b.bin === String(bin || '').trim());
  return found ? `${found.name} (${found.code})` : '';
}

function buildAvatarNode(name, avatarUrl, extraClass = '') {
  const wrap = document.createElement('span');
  wrap.className = `friend-card-avatar${extraClass ? ` ${extraClass}` : ''}`;
  const initial = (String(name || '?').trim()[0] || '?').toUpperCase();
  if (avatarUrl) {
    const img = document.createElement('img');
    img.src = avatarUrl;
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => {
      wrap.textContent = initial;
    });
    wrap.appendChild(img);
  } else {
    wrap.textContent = initial;
  }
  return wrap;
}

function buildMiniStackAvatar(member) {
  const wrap = document.createElement('span');
  wrap.className = 'avatar-stack-item';
  const name = member.display_name || member.name || '?';
  const initial = (String(name).trim()[0] || '?').toUpperCase();
  wrap.title = name;
  if (member.avatar_url) {
    const img = document.createElement('img');
    img.src = member.avatar_url;
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('error', () => {
      wrap.textContent = initial;
    });
    wrap.appendChild(img);
  } else {
    wrap.textContent = initial;
  }
  return wrap;
}

export function initFriendsModule({
  getAccount,
  openCreateTripWithPreset,
  onDataChanged,
  showToast,
  openModal,
  closeModal,
  enhanceDialog,
}) {
  const skeletonEl = document.getElementById('friends-auth-skeleton');
  const guestCardEl = document.getElementById('friends-guest-card');
  const authAreaEl = document.getElementById('friends-auth-area');
  const loadingEl = document.getElementById('friends-loading');

  const openCreateGroupBtn = document.getElementById('open-create-group-btn');
  const openAddFriendBtn = document.getElementById('open-add-friend-btn');
  const emptyAddFriendBtn = document.getElementById('friends-empty-add-btn');

  const groupsCountEl = document.getElementById('friends-groups-count');
  const groupsEmptyEl = document.getElementById('friends-groups-empty');
  const groupsListEl = document.getElementById('friends-groups-list');

  const suggestionsSectionEl = document.getElementById('friends-suggestions-section');
  const suggestionsListEl = document.getElementById('friends-suggestions-list');

  const totalCountEl = document.getElementById('friends-total-count');
  const filterButtons = Array.from(document.querySelectorAll('[data-friends-filter]'));
  const searchInputEl = document.getElementById('friends-search-input');
  const emptyCardEl = document.getElementById('friends-empty');
  const emptyTextEl = document.getElementById('friends-empty-text');
  const listEl = document.getElementById('friends-list');

  // Friend form modal
  const friendFormDialog = enhanceDialog(document.getElementById('friend-form-dialog'));
  const friendForm = document.getElementById('friend-form');
  const friendFormTitle = document.getElementById('friend-form-title');
  const friendModeSwitchWrap = document.getElementById('friend-mode-switch-wrap');
  const friendModeButtons = Array.from(document.querySelectorAll('[data-friend-mode]'));
  const friendLinkedSummary = document.getElementById('friend-linked-summary');
  const friendEmailPanel = document.getElementById('friend-email-panel');
  const friendLookupEmail = document.getElementById('friend-lookup-email');
  const friendLookupBtn = document.getElementById('friend-lookup-btn');
  const friendLookupError = document.getElementById('friend-lookup-error');
  const friendLookupResult = document.getElementById('friend-lookup-result');
  const friendManualPanel = document.getElementById('friend-manual-panel');
  const friendNameInput = document.getElementById('friend-name-input');
  const friendBankBin = document.getElementById('friend-bank-bin');
  const friendBankAccount = document.getElementById('friend-bank-account');
  const friendBankOwner = document.getElementById('friend-bank-owner');
  const friendUpgradeLinkWrap = document.getElementById('friend-upgrade-link-wrap');
  const friendUpgradeEmail = document.getElementById('friend-upgrade-email');
  const friendUpgradeLookupBtn = document.getElementById('friend-upgrade-lookup-btn');
  const friendUpgradeStatus = document.getElementById('friend-upgrade-status');
  const friendNoteInput = document.getElementById('friend-note-input');
  const friendFormError = document.getElementById('friend-form-error');
  const friendSubmitBtn = document.getElementById('friend-submit-btn');

  // Friend detail modal
  const friendDetailDialog = enhanceDialog(document.getElementById('friend-detail-dialog'));
  const friendDetailName = document.getElementById('friend-detail-name');
  const friendDetailContent = document.getElementById('friend-detail-content');
  const friendDetailEditBtn = document.getElementById('friend-detail-edit-btn');
  const friendDetailDeleteBtn = document.getElementById('friend-detail-delete-btn');

  // Group form modal
  const groupFormDialog = enhanceDialog(document.getElementById('group-form-dialog'));
  const groupForm = document.getElementById('group-form');
  const groupFormTitle = document.getElementById('group-form-title');
  const groupNameInput = document.getElementById('group-name-input');
  const groupSelectedCount = document.getElementById('group-selected-count');
  const groupMembersPicker = document.getElementById('group-members-picker');
  const groupMembersEmpty = document.getElementById('group-members-empty');
  const groupFormError = document.getElementById('group-form-error');
  const groupDeleteBtn = document.getElementById('group-delete-btn');
  const groupSubmitBtn = document.getElementById('group-submit-btn');

  if (friendBankBin) {
    VIETNAM_BANKS.forEach((bank) => {
      const opt = document.createElement('option');
      opt.value = bank.bin;
      opt.textContent = `${bank.name} (${bank.code})`;
      friendBankBin.appendChild(opt);
    });
  }

  let state = {
    friends: [],
    suggestions: [],
    groups: [],
  };
  let loaded = false;
  let loading = false;
  let activeFilter = 'all';
  let searchQuery = '';

  let editingFriend = null;
  let friendAddMode = 'email';
  let lookedUpAccount = null;
  let upgradeLinkedAccount = null;
  let activeDetailFriend = null;
  let deleteConfirmArmed = false;
  let deleteConfirmTimer = 0;

  let editingGroup = null;
  const selectedGroupFriendIds = new Set();
  let groupDeleteArmed = false;
  let groupDeleteTimer = 0;

  function emitChange() {
    if (typeof onDataChanged === 'function') {
      onDataChanged({
        friends: state.friends,
        groups: state.groups,
      });
    }
  }

  function applyOverview(data) {
    state = {
      friends: Array.isArray(data?.friends) ? data.friends : [],
      suggestions: Array.isArray(data?.suggestions) ? data.suggestions : [],
      groups: Array.isArray(data?.groups) ? data.groups : [],
    };
    loaded = true;
    renderAll();
    emitChange();
  }

  function setError(el, message) {
    if (!el) return;
    if (message) {
      el.textContent = message;
      el.classList.remove('hidden');
    } else {
      el.textContent = '';
      el.classList.add('hidden');
    }
  }

  function renderLookupPreview(container, acc) {
    if (!container) return;
    container.replaceChildren();
    if (!acc) {
      container.classList.add('hidden');
      return;
    }
    container.classList.remove('hidden');
    const name = acc.display_name || acc.name || acc.email || 'Thành viên';
    container.appendChild(buildAvatarNode(name, acc.avatar_url));
    const info = document.createElement('div');
    info.className = 'friend-lookup-info';
    const nameEl = document.createElement('span');
    nameEl.className = 'friend-lookup-name';
    nameEl.textContent = name;
    const subEl = document.createElement('span');
    subEl.className = 'friend-lookup-sub';
    const bankLabel = getBankLabel(acc.bank_bin);
    subEl.textContent = [acc.email, bankLabel ? `VietQR: ${bankLabel}` : 'Chưa gắn VietQR']
      .filter(Boolean)
      .join(' - ');
    info.append(nameEl, subEl);
    container.appendChild(info);
    const badge = document.createElement('span');
    badge.className = 'friend-badge-linked';
    badge.textContent = 'Đã liên kết';
    container.appendChild(badge);
  }

  function renderGroups() {
    if (!groupsListEl || !groupsCountEl || !groupsEmptyEl) return;
    groupsListEl.replaceChildren();
    groupsCountEl.textContent = String(state.groups.length);
    if (state.groups.length === 0) {
      groupsEmptyEl.classList.remove('hidden');
      return;
    }
    groupsEmptyEl.classList.add('hidden');

    state.groups.forEach((group) => {
      const members = Array.isArray(group.members) ? group.members : [];
      const card = document.createElement('article');
      card.className = 'group-card';

      const head = document.createElement('div');
      head.className = 'group-card-head';
      const title = document.createElement('h3');
      title.className = 'group-card-title';
      title.textContent = group.name;
      const count = document.createElement('span');
      count.className = 'group-card-count';
      count.textContent = `${members.length} thành viên`;
      head.append(title, count);

      const membersRow = document.createElement('div');
      membersRow.className = 'group-card-members';
      const stack = document.createElement('div');
      stack.className = 'avatar-stack';
      const maxVisible = 5;
      members.slice(0, maxVisible).forEach((m) => stack.appendChild(buildMiniStackAvatar(m)));
      if (members.length > maxVisible) {
        const more = document.createElement('span');
        more.className = 'avatar-stack-more';
        more.textContent = `+${members.length - maxVisible}`;
        stack.appendChild(more);
      }
      const names = document.createElement('span');
      names.className = 'group-card-names';
      names.textContent =
        members.length > 0
          ? members.map((m) => m.display_name || m.name).join(', ')
          : 'Chưa có thành viên';
      membersRow.append(stack, names);

      const actions = document.createElement('div');
      actions.className = 'group-card-actions';
      const createBtn = document.createElement('button');
      createBtn.type = 'button';
      createBtn.className = 'btn btn-primary btn-sm';
      createBtn.textContent = 'Lập cuộc vui';
      createBtn.addEventListener('click', () => {
        if (typeof openCreateTripWithPreset === 'function') {
          openCreateTripWithPreset(group);
        }
      });
      const editBtns = document.createElement('div');
      editBtns.className = 'group-card-edit-btns';
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-outline btn-sm';
      editBtn.textContent = 'Chỉnh sửa';
      editBtn.addEventListener('click', () => openGroupForm(group));
      editBtns.appendChild(editBtn);
      actions.append(createBtn, editBtns);

      card.append(head, membersRow, actions);
      groupsListEl.appendChild(card);
    });
  }

  function renderSuggestions() {
    if (!suggestionsSectionEl || !suggestionsListEl) return;
    suggestionsListEl.replaceChildren();
    if (state.suggestions.length === 0) {
      suggestionsSectionEl.classList.add('hidden');
      return;
    }
    suggestionsSectionEl.classList.remove('hidden');

    state.suggestions.forEach((s) => {
      const card = document.createElement('div');
      card.className = 'suggestion-card';
      const name = s.display_name || s.name || 'Thành viên';
      card.appendChild(buildAvatarNode(name, s.avatar_url));

      const info = document.createElement('div');
      info.className = 'suggestion-card-info';
      const nameEl = document.createElement('span');
      nameEl.className = 'suggestion-card-name';
      nameEl.textContent = name;
      const metaEl = document.createElement('span');
      metaEl.className = 'suggestion-card-meta';
      metaEl.textContent = `${s.shared_trips_count || 1} cuộc vui đi chung`;
      info.append(nameEl, metaEl);

      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'btn btn-outline btn-sm';
      saveBtn.textContent = '+ Lưu';
      saveBtn.addEventListener('click', async () => {
        const done = startBusy(saveBtn, 'Đang lưu');
        try {
          const data = await apiPost('/api/friends', { account_id: s.account_id });
          applyOverview(data);
          showToast(`Đã lưu ${name} vào Hội chí cốt`);
        } catch (err) {
          showToast(err.message || 'Không thể lưu bạn bè', 'error');
        } finally {
          done();
        }
      });

      card.append(info, saveBtn);
      suggestionsListEl.appendChild(card);
    });
  }

  function getFilteredFriends() {
    const q = normalizeText(searchQuery);
    return state.friends.filter((f) => {
      if (activeFilter === 'linked' && f.type !== 'linked') return false;
      if (activeFilter === 'manual' && f.type !== 'manual') return false;
      if (!q) return true;
      const hay = normalizeText(`${f.display_name || f.name} ${f.email || ''} ${f.note || ''}`);
      return hay.includes(q);
    });
  }

  function renderDirectory() {
    if (!listEl || !totalCountEl || !emptyCardEl || !emptyTextEl) return;
    listEl.replaceChildren();
    totalCountEl.textContent = String(state.friends.length);

    const filtered = getFilteredFriends();
    if (filtered.length === 0) {
      emptyCardEl.classList.remove('hidden');
      if (state.friends.length === 0) {
        emptyTextEl.textContent = 'Chưa có người bạn nào trong Hội chí cốt';
        emptyAddFriendBtn?.classList.remove('hidden');
      } else {
        emptyTextEl.textContent = 'Không tìm thấy người bạn phù hợp với bộ lọc hiện tại';
        emptyAddFriendBtn?.classList.add('hidden');
      }
      return;
    }

    emptyCardEl.classList.add('hidden');
    filtered.forEach((f) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'friend-card';
      const displayName = f.display_name || f.name || 'Thành viên';
      card.appendChild(buildAvatarNode(displayName, f.avatar_url));

      const body = document.createElement('div');
      body.className = 'friend-card-body';

      const top = document.createElement('div');
      top.className = 'friend-card-top';
      const nameEl = document.createElement('span');
      nameEl.className = 'friend-card-name';
      nameEl.textContent = displayName;
      top.appendChild(nameEl);

      const typeBadge = document.createElement('span');
      typeBadge.className = f.type === 'linked' ? 'friend-badge-linked' : 'friend-badge-manual';
      typeBadge.textContent = f.type === 'linked' ? 'Đã liên kết' : 'Thủ công';
      top.appendChild(typeBadge);

      if (f.bank_bin && f.bank_account) {
        const qrBadge = document.createElement('span');
        qrBadge.className = 'friend-badge-qr';
        qrBadge.textContent = 'VietQR';
        top.appendChild(qrBadge);
      }

      const meta = document.createElement('div');
      meta.className = 'friend-card-meta';
      if (f.email) {
        const emailEl = document.createElement('span');
        emailEl.className = 'friend-card-email';
        emailEl.textContent = f.email;
        meta.appendChild(emailEl);
        const sep = document.createElement('span');
        sep.setAttribute('aria-hidden', 'true');
        sep.textContent = '-';
        meta.appendChild(sep);
      }
      const tripEl = document.createElement('span');
      tripEl.className = 'friend-card-trips';
      tripEl.textContent = `${f.shared_trips_count || 0} cuộc vui đi chung`;
      meta.appendChild(tripEl);

      body.append(top, meta);
      if (f.note) {
        const noteEl = document.createElement('span');
        noteEl.className = 'friend-card-note';
        noteEl.textContent = f.note;
        body.appendChild(noteEl);
      }

      card.appendChild(body);
      card.addEventListener('click', () => openFriendDetail(f));
      listEl.appendChild(card);
    });
  }

  function renderAll() {
    renderGroups();
    renderSuggestions();
    renderDirectory();
  }

  function resetDeleteConfirm() {
    deleteConfirmArmed = false;
    if (deleteConfirmTimer) {
      clearTimeout(deleteConfirmTimer);
      deleteConfirmTimer = 0;
    }
    if (friendDetailDeleteBtn) friendDetailDeleteBtn.textContent = 'Xóa';
  }

  function openFriendDetail(friend) {
    activeDetailFriend = friend;
    resetDeleteConfirm();
    const displayName = friend.display_name || friend.name || 'Thành viên';
    friendDetailName.textContent = displayName;
    friendDetailContent.replaceChildren();

    const hero = document.createElement('div');
    hero.className = 'friend-detail-hero';
    hero.appendChild(buildAvatarNode(displayName, friend.avatar_url, 'is-lg'));

    const meta = document.createElement('div');
    meta.className = 'friend-detail-meta';
    const badges = document.createElement('div');
    badges.className = 'friend-detail-badges';
    const typeBadge = document.createElement('span');
    typeBadge.className = friend.type === 'linked' ? 'friend-badge-linked' : 'friend-badge-manual';
    typeBadge.textContent = friend.type === 'linked' ? 'Đã liên kết' : 'Thủ công';
    badges.appendChild(typeBadge);
    if (friend.bank_bin && friend.bank_account) {
      const qrBadge = document.createElement('span');
      qrBadge.className = 'friend-badge-qr';
      qrBadge.textContent = 'Có VietQR';
      badges.appendChild(qrBadge);
    }

    const sub = document.createElement('p');
    sub.className = 'friend-detail-sub friend-detail-meta-row';
    if (friend.email) {
      const emailEl = document.createElement('span');
      emailEl.className = 'friend-detail-email';
      emailEl.textContent = friend.email;
      sub.appendChild(emailEl);
      const sep = document.createElement('span');
      sep.setAttribute('aria-hidden', 'true');
      sep.textContent = '-';
      sub.appendChild(sep);
    }
    const tripsEl = document.createElement('span');
    tripsEl.className = 'friend-detail-trips';
    tripsEl.textContent = `${friend.shared_trips_count || 0} cuộc vui đi chung`;
    sub.appendChild(tripsEl);
    meta.append(badges, sub);
    if (friend.note) {
      const note = document.createElement('p');
      note.className = 'friend-detail-sub';
      note.textContent = `Ghi chú: ${friend.note}`;
      meta.appendChild(note);
    }
    hero.appendChild(meta);
    friendDetailContent.appendChild(hero);

    if (friend.bank_bin && friend.bank_account) {
      const bankBox = document.createElement('div');
      bankBox.className = 'friend-detail-bank';
      const qrUrl = buildVietQrUrl({
        bankBin: friend.bank_bin,
        bankAccount: friend.bank_account,
        bankOwner: friend.bank_owner || displayName,
      });
      if (qrUrl) {
        const img = document.createElement('img');
        img.className = 'friend-detail-qr';
        img.src = qrUrl;
        img.alt = `Mã VietQR của ${displayName}`;
        bankBox.appendChild(img);
      }
      const bankInfo = document.createElement('div');
      bankInfo.className = 'friend-detail-bank-info';
      const label = document.createElement('span');
      label.className = 'friend-detail-bank-label';
      label.textContent = 'Thông tin VietQR';
      const bankName = document.createElement('strong');
      bankName.textContent = getBankLabel(friend.bank_bin) || `BIN ${friend.bank_bin}`;
      const accNo = document.createElement('span');
      accNo.textContent = `STK: ${friend.bank_account}`;
      const owner = document.createElement('span');
      owner.textContent = friend.bank_owner || displayName.toUpperCase();
      bankInfo.append(label, bankName, accNo, owner);
      bankBox.appendChild(bankInfo);
      friendDetailContent.appendChild(bankBox);
    } else {
      const noBank = document.createElement('div');
      noBank.className = 'friends-inline-empty';
      noBank.textContent =
        friend.type === 'linked'
          ? 'Bạn này chưa cập nhật ngân hàng VietQR trong hồ sơ'
          : 'Chưa lưu thông tin VietQR - bấm Chỉnh sửa để bổ sung';
      friendDetailContent.appendChild(noBank);
    }

    openModal(friendDetailDialog);
  }

  function setFriendAddMode(mode) {
    friendAddMode = mode === 'manual' ? 'manual' : 'email';
    friendModeButtons.forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.friendMode === friendAddMode));
    });
    friendEmailPanel.classList.toggle('hidden', friendAddMode !== 'email');
    friendManualPanel.classList.toggle('hidden', friendAddMode !== 'manual');
    setError(friendFormError, '');
  }

  function openAddFriendModal() {
    editingFriend = null;
    lookedUpAccount = null;
    upgradeLinkedAccount = null;
    friendForm.reset();
    friendFormTitle.textContent = 'Thêm bạn chí cốt';
    friendSubmitBtn.textContent = 'Lưu bạn';
    friendModeSwitchWrap.classList.remove('hidden');
    friendLinkedSummary.classList.add('hidden');
    friendUpgradeLinkWrap.classList.add('hidden');
    setError(friendLookupError, '');
    setError(friendFormError, '');
    renderLookupPreview(friendLookupResult, null);
    setFriendAddMode('email');
    openModal(friendFormDialog);
    friendLookupEmail.focus();
  }

  function openEditFriendModal(friend) {
    editingFriend = friend;
    lookedUpAccount = null;
    upgradeLinkedAccount = null;
    friendForm.reset();
    setError(friendLookupError, '');
    setError(friendFormError, '');
    friendUpgradeStatus.textContent = '';
    friendModeSwitchWrap.classList.add('hidden');
    friendEmailPanel.classList.add('hidden');
    friendNoteInput.value = friend.note || '';
    friendSubmitBtn.textContent = 'Lưu thay đổi';

    if (friend.type === 'linked') {
      friendFormTitle.textContent = 'Sửa ghi chú bạn bè';
      friendManualPanel.classList.add('hidden');
      renderLookupPreview(friendLinkedSummary, friend);
    } else {
      friendFormTitle.textContent = 'Chỉnh sửa bạn thủ công';
      friendLinkedSummary.classList.add('hidden');
      friendManualPanel.classList.remove('hidden');
      friendUpgradeLinkWrap.classList.remove('hidden');
      friendNameInput.value = friend.name || '';
      friendBankBin.value = friend.bank_bin || '';
      friendBankAccount.value = friend.bank_account || '';
      friendBankOwner.value = friend.bank_owner || '';
    }
    openModal(friendFormDialog);
  }

  function renderGroupMemberPicker() {
    groupMembersPicker.replaceChildren();
    if (state.friends.length === 0) {
      groupMembersEmpty.classList.remove('hidden');
      groupSelectedCount.textContent = 'Đã chọn 0';
      return;
    }
    groupMembersEmpty.classList.add('hidden');
    state.friends.forEach((f) => {
      const selected = selectedGroupFriendIds.has(f.id);
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'friend-chip';
      chip.setAttribute('aria-pressed', String(selected));
      const displayName = f.display_name || f.name || 'Thành viên';
      chip.appendChild(buildMiniStackAvatar(f));
      const label = document.createElement('span');
      label.textContent = displayName;
      chip.appendChild(label);
      if (selected) {
        const check = document.createElement('span');
        check.className = 'friend-chip-check';
        check.setAttribute('aria-hidden', 'true');
        check.textContent = '✓';
        chip.appendChild(check);
      }
      chip.addEventListener('click', () => {
        if (selectedGroupFriendIds.has(f.id)) selectedGroupFriendIds.delete(f.id);
        else selectedGroupFriendIds.add(f.id);
        renderGroupMemberPicker();
      });
      groupMembersPicker.appendChild(chip);
    });
    groupSelectedCount.textContent = `Đã chọn ${selectedGroupFriendIds.size}`;
  }

  function resetGroupDeleteConfirm() {
    groupDeleteArmed = false;
    if (groupDeleteTimer) {
      clearTimeout(groupDeleteTimer);
      groupDeleteTimer = 0;
    }
    if (groupDeleteBtn) groupDeleteBtn.textContent = 'Xóa nhóm';
  }

  function openGroupForm(group = null) {
    editingGroup = group;
    selectedGroupFriendIds.clear();
    resetGroupDeleteConfirm();
    setError(groupFormError, '');
    groupForm.reset();

    if (group) {
      groupFormTitle.textContent = 'Chỉnh sửa nhóm mẫu';
      groupSubmitBtn.textContent = 'Lưu nhóm';
      groupDeleteBtn.classList.remove('hidden');
      groupNameInput.value = group.name || '';
      (group.friend_ids || []).forEach((fid) => selectedGroupFriendIds.add(fid));
    } else {
      groupFormTitle.textContent = 'Tạo nhóm mẫu mới';
      groupSubmitBtn.textContent = 'Tạo nhóm';
      groupDeleteBtn.classList.add('hidden');
    }

    renderGroupMemberPicker();
    openModal(groupFormDialog);
    groupNameInput.focus();
  }

  // Events
  openAddFriendBtn?.addEventListener('click', openAddFriendModal);
  emptyAddFriendBtn?.addEventListener('click', openAddFriendModal);
  openCreateGroupBtn?.addEventListener('click', () => openGroupForm(null));

  filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeFilter = btn.dataset.friendsFilter || 'all';
      filterButtons.forEach((b) =>
        b.setAttribute('aria-pressed', String(b.dataset.friendsFilter === activeFilter))
      );
      renderDirectory();
    });
  });

  searchInputEl?.addEventListener('input', () => {
    searchQuery = searchInputEl.value;
    renderDirectory();
  });

  friendModeButtons.forEach((btn) => {
    btn.addEventListener('click', () => setFriendAddMode(btn.dataset.friendMode));
  });

  friendLookupBtn?.addEventListener('click', async () => {
    const email = friendLookupEmail.value.trim();
    setError(friendLookupError, '');
    renderLookupPreview(friendLookupResult, null);
    lookedUpAccount = null;
    if (!email) {
      setError(friendLookupError, 'Vui lòng nhập địa chỉ email');
      return;
    }
    const done = startBusy(friendLookupBtn, 'Đang tìm');
    try {
      const res = await apiGet(`/api/friends/lookup?email=${encodeURIComponent(email)}`);
      lookedUpAccount = res.account;
      renderLookupPreview(friendLookupResult, lookedUpAccount);
    } catch (err) {
      setError(friendLookupError, err.message || 'Không tìm thấy tài khoản');
    } finally {
      done();
    }
  });

  friendUpgradeLookupBtn?.addEventListener('click', async () => {
    const email = friendUpgradeEmail.value.trim();
    upgradeLinkedAccount = null;
    friendUpgradeStatus.textContent = '';
    if (!email) {
      friendUpgradeStatus.textContent = 'Nhập email để tìm tài khoản SplitBill';
      return;
    }
    const done = startBusy(friendUpgradeLookupBtn, 'Đang tìm');
    try {
      const res = await apiGet(`/api/friends/lookup?email=${encodeURIComponent(email)}`);
      upgradeLinkedAccount = res.account;
      friendUpgradeStatus.textContent = `Sẽ liên kết với ${res.account.display_name} (${res.account.email})`;
    } catch (err) {
      friendUpgradeStatus.textContent = err.message || 'Không tìm thấy tài khoản';
    } finally {
      done();
    }
  });

  friendForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    setError(friendFormError, '');
    const note = friendNoteInput.value.trim();
    const done = startBusy(friendSubmitBtn, 'Đang lưu');
    try {
      let data;
      if (!editingFriend) {
        if (friendAddMode === 'email') {
          if (!lookedUpAccount) {
            const email = friendLookupEmail.value.trim();
            if (!email) {
              setError(friendFormError, 'Hãy nhập email và bấm Tìm tài khoản');
              return;
            }
            data = await apiPost('/api/friends', { email, note });
          } else {
            data = await apiPost('/api/friends', { account_id: lookedUpAccount.account_id, note });
          }
        } else {
          const name = friendNameInput.value.trim();
          if (!name) {
            setError(friendFormError, 'Vui lòng nhập tên bạn bè');
            return;
          }
          data = await apiPost('/api/friends', {
            name,
            bank_bin: friendBankBin.value,
            bank_account: friendBankAccount.value.trim(),
            bank_owner: friendBankOwner.value.trim().toUpperCase(),
            note,
          });
        }
        applyOverview(data);
        closeModal(friendFormDialog);
        showToast('Đã thêm bạn vào Hội chí cốt');
      } else if (editingFriend.type === 'linked') {
        data = await apiPut(`/api/friends/${encodeURIComponent(editingFriend.id)}`, { note });
        applyOverview(data);
        closeModal(friendFormDialog);
        showToast('Đã cập nhật ghi chú');
      } else {
        const name = friendNameInput.value.trim();
        if (!name) {
          setError(friendFormError, 'Tên bạn bè không được để trống');
          return;
        }
        const payload = {
          name,
          bank_bin: friendBankBin.value,
          bank_account: friendBankAccount.value.trim(),
          bank_owner: friendBankOwner.value.trim().toUpperCase(),
          note,
        };
        if (upgradeLinkedAccount) payload.account_id = upgradeLinkedAccount.account_id;
        data = await apiPut(`/api/friends/${encodeURIComponent(editingFriend.id)}`, payload);
        applyOverview(data);
        closeModal(friendFormDialog);
        showToast(
          upgradeLinkedAccount ? 'Đã liên kết tài khoản SplitBill' : 'Đã cập nhật thông tin bạn'
        );
      }
    } catch (err) {
      setError(friendFormError, err.message || 'Không thể lưu thông tin');
    } finally {
      done();
    }
  });

  friendDetailEditBtn?.addEventListener('click', () => {
    if (!activeDetailFriend) return;
    const friend = activeDetailFriend;
    closeModal(friendDetailDialog);
    openEditFriendModal(friend);
  });

  friendDetailDeleteBtn?.addEventListener('click', async () => {
    if (!activeDetailFriend) return;
    if (!deleteConfirmArmed) {
      deleteConfirmArmed = true;
      friendDetailDeleteBtn.textContent = 'Bấm lại để xóa';
      deleteConfirmTimer = setTimeout(resetDeleteConfirm, 3500);
      return;
    }
    const target = activeDetailFriend;
    resetDeleteConfirm();
    const done = startBusy(friendDetailDeleteBtn, 'Đang xóa');
    try {
      const data = await apiDelete(`/api/friends/${encodeURIComponent(target.id)}`);
      applyOverview(data);
      closeModal(friendDetailDialog);
      showToast('Đã xóa khỏi Hội chí cốt');
    } catch (err) {
      showToast(err.message || 'Không thể xóa bạn bè', 'error');
    } finally {
      done();
    }
  });

  groupForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    setError(groupFormError, '');
    const name = groupNameInput.value.trim();
    if (!name) {
      setError(groupFormError, 'Vui lòng nhập tên nhóm mẫu');
      return;
    }
    if (selectedGroupFriendIds.size === 0) {
      setError(groupFormError, 'Hãy chọn ít nhất 1 thành viên vào nhóm mẫu');
      return;
    }
    const payload = {
      name,
      friend_ids: Array.from(selectedGroupFriendIds),
    };
    const done = startBusy(groupSubmitBtn, 'Đang lưu');
    try {
      const data = editingGroup
        ? await apiPut(`/api/friends/groups/${encodeURIComponent(editingGroup.id)}`, payload)
        : await apiPost('/api/friends/groups', payload);
      applyOverview(data);
      closeModal(groupFormDialog);
      showToast(editingGroup ? 'Đã cập nhật nhóm mẫu' : 'Đã tạo nhóm mẫu mới');
    } catch (err) {
      setError(groupFormError, err.message || 'Không thể lưu nhóm mẫu');
    } finally {
      done();
    }
  });

  groupDeleteBtn?.addEventListener('click', async () => {
    if (!editingGroup) return;
    if (!groupDeleteArmed) {
      groupDeleteArmed = true;
      groupDeleteBtn.textContent = 'Bấm lại để xóa';
      groupDeleteTimer = setTimeout(resetGroupDeleteConfirm, 3500);
      return;
    }
    const target = editingGroup;
    resetGroupDeleteConfirm();
    const done = startBusy(groupDeleteBtn, 'Đang xóa');
    try {
      const data = await apiDelete(`/api/friends/groups/${encodeURIComponent(target.id)}`);
      applyOverview(data);
      closeModal(groupFormDialog);
      showToast('Đã xóa nhóm mẫu');
    } catch (err) {
      showToast(err.message || 'Không thể xóa nhóm mẫu', 'error');
    } finally {
      done();
    }
  });

  async function fetchFriendsData() {
    const data = await apiGet('/api/friends');
    applyOverview(data);
    return data;
  }

  async function loadFriends({ force = false, silent = false } = {}) {
    if (!getAccount()) return;
    if (loading || (loaded && !force)) return;
    loading = true;
    if (!silent && !loaded) loadingEl?.classList.remove('hidden');
    try {
      await fetchFriendsData();
    } catch (err) {
      if (!silent) showToast(err.message || 'Không thể tải Hội chí cốt', 'error');
    } finally {
      loading = false;
      loadingEl?.classList.add('hidden');
    }
  }

  function reset() {
    loaded = false;
    loading = false;
    state = { friends: [], suggestions: [], groups: [] };
    renderAll();
    emitChange();
  }

  function syncAuthVisibility({ hydrated, account, revealFn }) {
    if (!hydrated) return;
    skeletonEl?.classList.add('hidden');
    if (account) {
      guestCardEl?.classList.add('hidden');
      revealFn(authAreaEl);
    } else {
      authAreaEl?.classList.add('hidden');
      revealFn(guestCardEl);
    }
  }

  return {
    fetchFriendsData,
    loadFriends,
    isLoaded: () => loaded,
    getState: () => state,
    reset,
    syncAuthVisibility,
  };
}
