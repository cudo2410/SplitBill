import crypto from 'node:crypto';
import { ensureCoreSheets, readTable } from './sheets.js';
import {
  findAccountByEmail,
  listAllAccountsMap,
  updateAccountFriendsAndGroups,
} from './accounts.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function createHttpError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function parseJsonSafe(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'object') return value;
  try {
    const parsed = JSON.parse(String(value));
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function makeStableLegacyId(prefix, seed) {
  const hash = crypto.createHash('sha1').update(String(seed || '')).digest('hex').slice(0, 8);
  return `${prefix}_${hash}`;
}

function cleanBankFields(input = {}) {
  return {
    bank_bin: String(input.bank_bin || '').trim(),
    bank_account: String(input.bank_account || '').replace(/\s+/g, '').trim(),
    bank_owner: String(input.bank_owner || '')
      .replace(/\s+/g, ' ')
      .trim()
      .toUpperCase(),
  };
}

function normalizeSavedFriend(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const accountId = String(raw.account_id || '').trim();
  const isLinked = Boolean(accountId) && raw.type !== 'manual';
  const name = String(raw.name || raw.display_name || '').trim();
  if (!isLinked && !name) return null;

  const id =
    String(raw.id || '').trim() ||
    (isLinked
      ? makeStableLegacyId('fr', `linked:${accountId}`)
      : makeStableLegacyId('fr', `manual:${name.toLowerCase()}`));
  const bank = isLinked ? { bank_bin: '', bank_account: '', bank_owner: '' } : cleanBankFields(raw);

  return {
    id,
    type: isLinked ? 'linked' : 'manual',
    account_id: isLinked ? accountId : '',
    name,
    ...bank,
    note: String(raw.note || '').trim().slice(0, 160),
    created_at: String(raw.created_at || raw.added_at || '').trim(),
  };
}

function normalizeSavedFriendsList(rawList) {
  const list = Array.isArray(rawList) ? rawList : [];
  const seenIds = new Set();
  const seenLinked = new Set();
  const seenManualNames = new Set();
  const result = [];

  for (const raw of list) {
    const item = normalizeSavedFriend(raw);
    if (!item) continue;
    if (seenIds.has(item.id)) continue;
    if (item.type === 'linked') {
      if (seenLinked.has(item.account_id)) continue;
      seenLinked.add(item.account_id);
    } else {
      const nameKey = item.name.toLowerCase();
      if (seenManualNames.has(nameKey)) continue;
      seenManualNames.add(nameKey);
    }
    seenIds.add(item.id);
    result.push(item);
  }
  return result;
}

function normalizeSavedGroupsList(rawList, validFriendIds) {
  const list = Array.isArray(rawList) ? rawList : [];
  const seenIds = new Set();
  const result = [];

  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const name = String(raw.name || '').replace(/\s+/g, ' ').trim();
    if (!name) continue;
    const id =
      String(raw.id || '').trim() || makeStableLegacyId('grp', `${name.toLowerCase()}:${Date.now()}`);
    if (seenIds.has(id)) continue;
    const rawMemberIds = Array.isArray(raw.friend_ids) ? raw.friend_ids : [];
    const friendIds = Array.from(
      new Set(
        rawMemberIds
          .map((fid) => String(fid || '').trim())
          .filter((fid) => fid && (!validFriendIds || validFriendIds.has(fid)))
      )
    );
    seenIds.add(id);
    result.push({
      id,
      name: name.slice(0, 60),
      friend_ids: friendIds,
      created_at: String(raw.created_at || '').trim(),
    });
  }
  return result;
}

async function scanOwnerTripMemberStats(account) {
  const ownerId = String(account?.account_id || '').trim();
  const ownerTabName = String(account?.sheet_tab_name || ownerId).trim();
  const linkedTripCounts = new Map();
  const manualTripCounts = new Map();
  const tripLinkedFallbackNames = new Map();

  if (!ownerTabName) {
    return { linkedTripCounts, manualTripCounts, tripLinkedFallbackNames };
  }

  try {
    const tabRows = await readTable(ownerTabName);
    for (const row of tabRows) {
      const parsed = parseJsonSafe(row.data_json, { members: [] });
      const members = Array.isArray(parsed?.members) ? parsed.members : [];
      const seenLinkedInTrip = new Set();
      const seenNamesInTrip = new Set();

      for (const m of members) {
        if (!m || m.is_owner) continue;
        const linkedId = String(m?.linked_account_id || '').trim();
        if (linkedId && linkedId !== ownerId) {
          if (!seenLinkedInTrip.has(linkedId)) {
            seenLinkedInTrip.add(linkedId);
            linkedTripCounts.set(linkedId, (linkedTripCounts.get(linkedId) || 0) + 1);
          }
          if (!tripLinkedFallbackNames.has(linkedId)) {
            tripLinkedFallbackNames.set(linkedId, String(m?.name || '').trim());
          }
        } else {
          const nameKey = String(m?.name || '').trim().toLowerCase();
          if (nameKey && !seenNamesInTrip.has(nameKey)) {
            seenNamesInTrip.add(nameKey);
            manualTripCounts.set(nameKey, (manualTripCounts.get(nameKey) || 0) + 1);
          }
        }
      }
    }
  } catch {
    // Tab tài khoản chưa có dữ liệu thì trả thống kê rỗng
  }

  return { linkedTripCounts, manualTripCounts, tripLinkedFallbackNames };
}

function toPublicLookupAccount(acc) {
  const displayName =
    String(acc.display_name || '').trim() ||
    String(acc.email || '').split('@')[0] ||
    'Thành viên';
  return {
    account_id: acc.account_id,
    display_name: displayName,
    email: acc.email || '',
    avatar_url: acc.avatar_url || '',
    bank_bin: acc.bank_bin || '',
    bank_account: acc.bank_account || '',
    bank_owner: acc.bank_owner || '',
  };
}

export async function getFriendsOverview(account) {
  const ownerId = String(account?.account_id || '').trim();
  if (!ownerId) return { friends: [], suggestions: [], groups: [] };

  await ensureCoreSheets();
  const [accountsMap, stats] = await Promise.all([
    listAllAccountsMap(),
    scanOwnerTripMemberStats(account),
  ]);

  const savedFriends = normalizeSavedFriendsList(account.friends);
  const savedLinkedIds = new Set();
  const enrichedById = new Map();

  const friends = savedFriends.map((f) => {
    if (f.type === 'linked') {
      savedLinkedIds.add(f.account_id);
      const acc = accountsMap.get(f.account_id);
      const displayName = acc
        ? String(acc.display_name || '').trim() ||
          f.name ||
          String(acc.email || '').split('@')[0] ||
          'Thành viên'
        : f.name || 'Thành viên';
      const enriched = {
        id: f.id,
        type: 'linked',
        account_id: f.account_id,
        name: displayName,
        display_name: displayName,
        email: acc?.email || '',
        avatar_url: acc?.avatar_url || '',
        bank_bin: acc?.bank_bin || '',
        bank_account: acc?.bank_account || '',
        bank_owner: acc?.bank_owner || '',
        note: f.note,
        shared_trips_count: stats.linkedTripCounts.get(f.account_id) || 0,
        created_at: f.created_at,
      };
      enrichedById.set(enriched.id, enriched);
      return enriched;
    }

    const enriched = {
      id: f.id,
      type: 'manual',
      account_id: '',
      name: f.name,
      display_name: f.name,
      email: '',
      avatar_url: '',
      bank_bin: f.bank_bin,
      bank_account: f.bank_account,
      bank_owner: f.bank_owner,
      note: f.note,
      shared_trips_count: stats.manualTripCounts.get(f.name.toLowerCase()) || 0,
      created_at: f.created_at,
    };
    enrichedById.set(enriched.id, enriched);
    return enriched;
  });

  friends.sort((a, b) => (a.display_name || a.name).localeCompare(b.display_name || b.name, 'vi'));

  const suggestions = [];
  for (const [accId, count] of stats.linkedTripCounts.entries()) {
    if (!accId || accId === ownerId || savedLinkedIds.has(accId)) continue;
    const acc = accountsMap.get(accId);
    if (!acc) continue;
    const fallbackName = stats.tripLinkedFallbackNames.get(accId) || '';
    const displayName =
      String(acc.display_name || '').trim() ||
      fallbackName ||
      String(acc.email || '').split('@')[0] ||
      'Thành viên';
    suggestions.push({
      account_id: acc.account_id,
      name: displayName,
      display_name: displayName,
      email: acc.email || '',
      avatar_url: acc.avatar_url || '',
      bank_bin: acc.bank_bin || '',
      bank_account: acc.bank_account || '',
      bank_owner: acc.bank_owner || '',
      shared_trips_count: count,
    });
  }

  suggestions.sort((a, b) => {
    if (b.shared_trips_count !== a.shared_trips_count) {
      return b.shared_trips_count - a.shared_trips_count;
    }
    return (a.display_name || a.name).localeCompare(b.display_name || b.name, 'vi');
  });

  const savedGroups = normalizeSavedGroupsList(account.groups, new Set(enrichedById.keys()));
  const groups = savedGroups.map((g) => {
    const members = g.friend_ids.map((fid) => enrichedById.get(fid)).filter(Boolean);
    return {
      id: g.id,
      name: g.name,
      friend_ids: members.map((m) => m.id),
      members,
      created_at: g.created_at,
    };
  });

  groups.sort((a, b) => a.name.localeCompare(b.name, 'vi'));

  return { friends, suggestions, groups };
}

export async function lookupAccountByEmail(requesterAccountId, rawEmail) {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!EMAIL_REGEX.test(email)) {
    throw createHttpError('Địa chỉ email không hợp lệ.', 400);
  }
  const found = await findAccountByEmail(email);
  if (!found) {
    throw createHttpError('Chưa có tài khoản SplitBill nào dùng email này.', 404);
  }
  if (found.account_id === String(requesterAccountId || '').trim()) {
    throw createHttpError('Đây là email tài khoản của bạn.', 400);
  }
  return { account: toPublicLookupAccount(found) };
}

export async function addFriend(account, payload = {}) {
  const ownerId = String(account?.account_id || '').trim();
  const savedFriends = normalizeSavedFriendsList(account.friends);
  const note = String(payload.note || '').trim().slice(0, 160);
  const targetAccountId = String(payload.account_id || '').trim();
  const targetEmail = String(payload.email || '').trim().toLowerCase();

  let nextFriends;
  if (targetAccountId || targetEmail) {
    let targetAcc = null;
    if (targetAccountId) {
      const accountsMap = await listAllAccountsMap();
      targetAcc = accountsMap.get(targetAccountId) || null;
    } else {
      if (!EMAIL_REGEX.test(targetEmail)) {
        throw createHttpError('Địa chỉ email không hợp lệ.', 400);
      }
      targetAcc = await findAccountByEmail(targetEmail);
    }
    if (!targetAcc) {
      throw createHttpError('Chưa tìm thấy tài khoản SplitBill này.', 404);
    }
    if (targetAcc.account_id === ownerId) {
      throw createHttpError('Không thể tự thêm chính mình vào danh bạ.', 400);
    }
    if (savedFriends.some((f) => f.type === 'linked' && f.account_id === targetAcc.account_id)) {
      throw createHttpError('Bạn này đã có trong Hội chí cốt rồi.', 409);
    }
    const displayName =
      String(targetAcc.display_name || '').trim() ||
      String(targetAcc.email || '').split('@')[0] ||
      'Thành viên';
    nextFriends = [
      ...savedFriends,
      {
        id: `fr_${crypto.randomBytes(4).toString('hex')}`,
        type: 'linked',
        account_id: targetAcc.account_id,
        name: displayName,
        bank_bin: '',
        bank_account: '',
        bank_owner: '',
        note,
        created_at: new Date().toISOString(),
      },
    ];
  } else {
    const cleanName = String(payload.name || '').replace(/\s+/g, ' ').trim();
    if (!cleanName) {
      throw createHttpError('Vui lòng nhập tên bạn bè.', 400);
    }
    if (cleanName.length > 80) {
      throw createHttpError('Tên bạn bè tối đa 80 ký tự.', 400);
    }
    const lower = cleanName.toLowerCase();
    if (savedFriends.some((f) => f.type === 'manual' && f.name.toLowerCase() === lower)) {
      throw createHttpError('Đã có bạn tên này trong danh bạ thủ công.', 409);
    }
    const bank = cleanBankFields(payload);
    nextFriends = [
      ...savedFriends,
      {
        id: `fr_${crypto.randomBytes(4).toString('hex')}`,
        type: 'manual',
        account_id: '',
        name: cleanName,
        ...bank,
        note,
        created_at: new Date().toISOString(),
      },
    ];
  }

  const updated = await updateAccountFriendsAndGroups(ownerId, { friends: nextFriends });
  return getFriendsOverview(updated);
}

export async function updateFriend(account, friendId, payload = {}) {
  const ownerId = String(account?.account_id || '').trim();
  const targetId = String(friendId || '').trim();
  const savedFriends = normalizeSavedFriendsList(account.friends);
  const idx = savedFriends.findIndex((f) => f.id === targetId);
  if (idx < 0) {
    throw createHttpError('Không tìm thấy người bạn này trong danh bạ.', 404);
  }

  const current = savedFriends[idx];
  const nextNote =
    payload.note !== undefined ? String(payload.note || '').trim().slice(0, 160) : current.note;
  const linkAccountId = String(payload.account_id || '').trim();
  const linkEmail = String(payload.link_email || '').trim().toLowerCase();

  let updatedEntry;
  if (current.type === 'manual' && (linkAccountId || linkEmail)) {
    let targetAcc = null;
    if (linkAccountId) {
      const accountsMap = await listAllAccountsMap();
      targetAcc = accountsMap.get(linkAccountId) || null;
    } else {
      if (!EMAIL_REGEX.test(linkEmail)) {
        throw createHttpError('Địa chỉ email liên kết không hợp lệ.', 400);
      }
      targetAcc = await findAccountByEmail(linkEmail);
    }
    if (!targetAcc) {
      throw createHttpError('Chưa có tài khoản SplitBill nào dùng email này.', 404);
    }
    if (targetAcc.account_id === ownerId) {
      throw createHttpError('Không thể liên kết với tài khoản của chính bạn.', 400);
    }
    const alreadyLinked = savedFriends.some(
      (f) => f.id !== current.id && f.type === 'linked' && f.account_id === targetAcc.account_id
    );
    if (alreadyLinked) {
      throw createHttpError('Tài khoản SplitBill này đã tồn tại trong danh bạ.', 409);
    }
    const displayName =
      String(targetAcc.display_name || '').trim() ||
      current.name ||
      String(targetAcc.email || '').split('@')[0] ||
      'Thành viên';
    updatedEntry = {
      ...current,
      type: 'linked',
      account_id: targetAcc.account_id,
      name: displayName,
      bank_bin: '',
      bank_account: '',
      bank_owner: '',
      note: nextNote,
    };
  } else if (current.type === 'linked') {
    updatedEntry = { ...current, note: nextNote };
  } else {
    const cleanName =
      payload.name !== undefined
        ? String(payload.name || '').replace(/\s+/g, ' ').trim()
        : current.name;
    if (!cleanName) {
      throw createHttpError('Tên bạn bè không được để trống.', 400);
    }
    if (cleanName.length > 80) {
      throw createHttpError('Tên bạn bè tối đa 80 ký tự.', 400);
    }
    const lower = cleanName.toLowerCase();
    const dup = savedFriends.some(
      (f) => f.id !== current.id && f.type === 'manual' && f.name.toLowerCase() === lower
    );
    if (dup) {
      throw createHttpError('Đã có bạn tên này trong danh bạ thủ công.', 409);
    }
    const bank = cleanBankFields({
      bank_bin: payload.bank_bin !== undefined ? payload.bank_bin : current.bank_bin,
      bank_account: payload.bank_account !== undefined ? payload.bank_account : current.bank_account,
      bank_owner: payload.bank_owner !== undefined ? payload.bank_owner : current.bank_owner,
    });
    updatedEntry = {
      ...current,
      name: cleanName,
      ...bank,
      note: nextNote,
    };
  }

  const nextFriends = [...savedFriends];
  nextFriends[idx] = updatedEntry;
  const updated = await updateAccountFriendsAndGroups(ownerId, { friends: nextFriends });
  return getFriendsOverview(updated);
}

export async function deleteFriend(account, friendId) {
  const ownerId = String(account?.account_id || '').trim();
  const targetId = String(friendId || '').trim();
  const savedFriends = normalizeSavedFriendsList(account.friends);
  const nextFriends = savedFriends.filter((f) => f.id !== targetId);
  if (nextFriends.length === savedFriends.length) {
    throw createHttpError('Không tìm thấy người bạn này trong danh bạ.', 404);
  }
  const validIds = new Set(nextFriends.map((f) => f.id));
  const savedGroups = normalizeSavedGroupsList(account.groups);
  const nextGroups = savedGroups.map((g) => ({
    ...g,
    friend_ids: g.friend_ids.filter((fid) => validIds.has(fid)),
  }));
  const updated = await updateAccountFriendsAndGroups(ownerId, {
    friends: nextFriends,
    groups: nextGroups,
  });
  return getFriendsOverview(updated);
}

function validateGroupInput(savedFriends, name, friendIds) {
  const cleanName = String(name || '').replace(/\s+/g, ' ').trim();
  if (!cleanName) {
    throw createHttpError('Vui lòng nhập tên nhóm mẫu.', 400);
  }
  if (cleanName.length > 60) {
    throw createHttpError('Tên nhóm mẫu tối đa 60 ký tự.', 400);
  }
  const validFriendIds = new Set(savedFriends.map((f) => f.id));
  const cleanMemberIds = Array.from(
    new Set(
      (Array.isArray(friendIds) ? friendIds : [])
        .map((fid) => String(fid || '').trim())
        .filter((fid) => fid && validFriendIds.has(fid))
    )
  );
  if (cleanMemberIds.length === 0) {
    throw createHttpError('Chọn ít nhất 1 người bạn trong nhóm mẫu.', 400);
  }
  return { cleanName, cleanMemberIds };
}

export async function createGroup(account, payload = {}) {
  const ownerId = String(account?.account_id || '').trim();
  const savedFriends = normalizeSavedFriendsList(account.friends);
  const { cleanName, cleanMemberIds } = validateGroupInput(
    savedFriends,
    payload.name,
    payload.friend_ids
  );
  const savedGroups = normalizeSavedGroupsList(account.groups, new Set(savedFriends.map((f) => f.id)));
  const nextGroups = [
    ...savedGroups,
    {
      id: `grp_${crypto.randomBytes(4).toString('hex')}`,
      name: cleanName,
      friend_ids: cleanMemberIds,
      created_at: new Date().toISOString(),
    },
  ];
  const updated = await updateAccountFriendsAndGroups(ownerId, { groups: nextGroups });
  return getFriendsOverview(updated);
}

export async function updateGroup(account, groupId, payload = {}) {
  const ownerId = String(account?.account_id || '').trim();
  const targetId = String(groupId || '').trim();
  const savedFriends = normalizeSavedFriendsList(account.friends);
  const savedGroups = normalizeSavedGroupsList(account.groups, new Set(savedFriends.map((f) => f.id)));
  const idx = savedGroups.findIndex((g) => g.id === targetId);
  if (idx < 0) {
    throw createHttpError('Không tìm thấy nhóm mẫu này.', 404);
  }
  const { cleanName, cleanMemberIds } = validateGroupInput(
    savedFriends,
    payload.name !== undefined ? payload.name : savedGroups[idx].name,
    payload.friend_ids !== undefined ? payload.friend_ids : savedGroups[idx].friend_ids
  );
  const nextGroups = [...savedGroups];
  nextGroups[idx] = {
    ...savedGroups[idx],
    name: cleanName,
    friend_ids: cleanMemberIds,
  };
  const updated = await updateAccountFriendsAndGroups(ownerId, { groups: nextGroups });
  return getFriendsOverview(updated);
}

export async function deleteGroup(account, groupId) {
  const ownerId = String(account?.account_id || '').trim();
  const targetId = String(groupId || '').trim();
  const savedGroups = normalizeSavedGroupsList(account.groups);
  const nextGroups = savedGroups.filter((g) => g.id !== targetId);
  if (nextGroups.length === savedGroups.length) {
    throw createHttpError('Không tìm thấy nhóm mẫu này.', 404);
  }
  const updated = await updateAccountFriendsAndGroups(ownerId, { groups: nextGroups });
  return getFriendsOverview(updated);
}
