import crypto from 'node:crypto';
import {
  ACCOUNTS_TAB,
  ACCOUNTS_HEADERS,
  ensureCoreSheets,
  ensureAccountTab,
  readTable,
  appendRow,
  updateRow,
} from './sheets.js';
import { ensureAccountFolder } from './drive.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function createHttpError(message, status = 400) {
  const err = new Error(message);
  err.status = status;
  return err;
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password, storedHash) {
  const raw = String(storedHash || '');
  const parts = raw.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, hashHex] = parts;
  if (!salt || !hashHex) return false;
  try {
    const expected = Buffer.from(hashHex, 'hex');
    const actual = crypto.scryptSync(String(password), salt, expected.length);
    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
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

function sanitizeFolderPart(name) {
  return String(name || 'user')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60) || 'user';
}

function normalizeAccountRow(row) {
  return {
    _rowIndex: row._rowIndex,
    account_id: String(row.account_id || '').trim(),
    email: String(row.email || '').trim().toLowerCase(),
    display_name: String(row.display_name || '').trim(),
    avatar_url: String(row.avatar_url || '').trim(),
    bank_bin: String(row.bank_bin || '').trim(),
    bank_account: String(row.bank_account || '').trim(),
    bank_owner: String(row.bank_owner || '').trim(),
    drive_folder_id: String(row.drive_folder_id || '').trim(),
    sheet_tab_name: String(row.sheet_tab_name || '').trim(),
    friends: parseJsonSafe(row.friends_json, []),
    groups: parseJsonSafe(row.groups_json, []),
    created_at: String(row.created_at || '').trim(),
    password_hash: String(row.password_hash || '').trim(),
  };
}

function toSheetRecord(account) {
  return {
    account_id: account.account_id,
    email: account.email,
    display_name: account.display_name,
    avatar_url: account.avatar_url,
    bank_bin: account.bank_bin,
    bank_account: account.bank_account,
    bank_owner: account.bank_owner,
    drive_folder_id: account.drive_folder_id,
    sheet_tab_name: account.sheet_tab_name,
    friends_json: JSON.stringify(Array.isArray(account.friends) ? account.friends : []),
    groups_json: JSON.stringify(Array.isArray(account.groups) ? account.groups : []),
    created_at: account.created_at,
    password_hash: account.password_hash || '',
  };
}

export function toPublicAccount(account) {
  if (!account) return null;
  const { _rowIndex, password_hash, ...rest } = account;
  return {
    ...rest,
    has_password: Boolean(password_hash),
  };
}

export async function findAccountById(accountId) {
  const id = String(accountId || '').trim();
  if (!id) return null;
  await ensureCoreSheets();
  const rows = await readTable(ACCOUNTS_TAB);
  const found = rows.find((row) => String(row.account_id || '').trim() === id);
  return found ? normalizeAccountRow(found) : null;
}

export async function findAccountByEmail(email) {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized) return null;
  await ensureCoreSheets();
  const rows = await readTable(ACCOUNTS_TAB);
  const found = rows.find((row) => String(row.email || '').trim().toLowerCase() === normalized);
  return found ? normalizeAccountRow(found) : null;
}

export async function findOrCreateGoogleAccount({ email, displayName, avatarUrl }) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!normalizedEmail) {
    throw new Error('Không lấy được email từ tài khoản Google.');
  }

  const fallbackName = String(displayName || normalizedEmail.split('@')[0] || 'Thành viên').trim();
  const cleanAvatar = String(avatarUrl || '').trim();

  await ensureCoreSheets();
  const existing = await findAccountByEmail(normalizedEmail);

  if (existing) {
    let changed = false;
    const updated = { ...existing };

    if (!updated.sheet_tab_name) {
      updated.sheet_tab_name = updated.account_id;
      changed = true;
    }
    await ensureAccountTab(updated.sheet_tab_name);

    if (!updated.drive_folder_id) {
      const folder = await ensureAccountFolder(
        `${sanitizeFolderPart(updated.display_name || fallbackName)} (${updated.account_id})`
      );
      updated.drive_folder_id = folder.id;
      changed = true;
    }

    if (cleanAvatar && updated.avatar_url !== cleanAvatar) {
      updated.avatar_url = cleanAvatar;
      changed = true;
    }

    if (!updated.display_name && fallbackName) {
      updated.display_name = fallbackName;
      changed = true;
    }

    if (changed) {
      await updateRow(ACCOUNTS_TAB, existing._rowIndex, ACCOUNTS_HEADERS, toSheetRecord(updated));
    }

    return updated;
  }

  const accountId = `acc_${crypto.randomBytes(4).toString('hex')}`;
  const sheetTabName = accountId;
  await ensureAccountTab(sheetTabName);

  const folder = await ensureAccountFolder(`${sanitizeFolderPart(fallbackName)} (${accountId})`);

  const newAccount = {
    account_id: accountId,
    email: normalizedEmail,
    display_name: fallbackName,
    avatar_url: cleanAvatar,
    bank_bin: '',
    bank_account: '',
    bank_owner: '',
    drive_folder_id: folder.id,
    sheet_tab_name: sheetTabName,
    friends: [],
    groups: [],
    created_at: new Date().toISOString(),
    password_hash: '',
  };

  await appendRow(ACCOUNTS_TAB, ACCOUNTS_HEADERS, toSheetRecord(newAccount));
  return (await findAccountById(accountId)) || newAccount;
}

export async function registerPasswordAccount({ displayName, email, password }) {
  const cleanName = String(displayName || '').trim();
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const rawPassword = String(password || '');

  if (!cleanName) {
    throw createHttpError('Vui lòng nhập tên người dùng.', 400);
  }
  if (!EMAIL_REGEX.test(normalizedEmail)) {
    throw createHttpError('Địa chỉ email không hợp lệ.', 400);
  }
  if (rawPassword.length < 6) {
    throw createHttpError('Mật khẩu phải có ít nhất 6 ký tự.', 400);
  }

  await ensureCoreSheets();
  const existing = await findAccountByEmail(normalizedEmail);
  if (existing) {
    if (!existing.password_hash) {
      throw createHttpError(
        'Email này đã được tạo bằng Google. Vui lòng quay lại và bấm Tiếp tục với Google.',
        409
      );
    }
    throw createHttpError('Email này đã được đăng ký. Vui lòng đăng nhập.', 409);
  }

  const accountId = `acc_${crypto.randomBytes(4).toString('hex')}`;
  const sheetTabName = accountId;
  await ensureAccountTab(sheetTabName);

  const folder = await ensureAccountFolder(`${sanitizeFolderPart(cleanName)} (${accountId})`);

  const newAccount = {
    account_id: accountId,
    email: normalizedEmail,
    display_name: cleanName,
    avatar_url: '',
    bank_bin: '',
    bank_account: '',
    bank_owner: '',
    drive_folder_id: folder.id,
    sheet_tab_name: sheetTabName,
    friends: [],
    groups: [],
    created_at: new Date().toISOString(),
    password_hash: hashPassword(rawPassword),
  };

  await appendRow(ACCOUNTS_TAB, ACCOUNTS_HEADERS, toSheetRecord(newAccount));
  return (await findAccountById(accountId)) || newAccount;
}

export async function authenticatePasswordAccount({ email, password }) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  const rawPassword = String(password || '');

  if (!normalizedEmail || !rawPassword) {
    throw createHttpError('Vui lòng nhập đầy đủ email và mật khẩu.', 400);
  }

  await ensureCoreSheets();
  const existing = await findAccountByEmail(normalizedEmail);
  if (!existing) {
    throw createHttpError('Email hoặc mật khẩu không đúng.', 401);
  }
  if (!existing.password_hash) {
    throw createHttpError('Tài khoản này đăng nhập bằng Google. Vui lòng bấm Tiếp tục với Google.', 401);
  }
  if (!verifyPassword(rawPassword, existing.password_hash)) {
    throw createHttpError('Email hoặc mật khẩu không đúng.', 401);
  }

  return existing;
}

export async function updateAccountProfile(
  accountId,
  { display_name, bank_bin, bank_account, bank_owner } = {}
) {
  const existing = await findAccountById(accountId);
  if (!existing) {
    const err = new Error('Không tìm thấy tài khoản.');
    err.status = 404;
    throw err;
  }

  const nextDisplayName = String(display_name ?? existing.display_name).trim();
  if (!nextDisplayName) {
    const err = new Error('Tên hiển thị không được để trống.');
    err.status = 400;
    throw err;
  }

  const nextBankBin = String(bank_bin ?? existing.bank_bin).trim();
  const nextBankAccount = String(bank_account ?? existing.bank_account).replace(/\s+/g, '').trim();
  const nextBankOwner = String(bank_owner ?? existing.bank_owner)
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();

  const updated = {
    ...existing,
    display_name: nextDisplayName,
    bank_bin: nextBankBin,
    bank_account: nextBankAccount,
    bank_owner: nextBankOwner,
  };

  await updateRow(ACCOUNTS_TAB, existing._rowIndex, ACCOUNTS_HEADERS, toSheetRecord(updated));
  return updated;
}

async function requireAccount(accountId) {
  const existing = await findAccountById(accountId);
  if (!existing) throw createHttpError('Không tìm thấy tài khoản', 404);
  return existing;
}

export async function updateAccountPassword(
  accountId,
  { current_password, new_password, confirm_password } = {}
) {
  const existing = await requireAccount(accountId);
  const nextPassword = String(new_password || '');

  // Tài khoản tạo bằng Google chưa có mật khẩu thì được đặt luôn
  if (existing.password_hash && !verifyPassword(String(current_password || ''), existing.password_hash)) {
    throw createHttpError('Mật khẩu hiện tại không đúng', 400);
  }
  if (nextPassword.length < 6) {
    throw createHttpError('Mật khẩu phải có ít nhất 6 ký tự', 400);
  }
  if (nextPassword !== String(confirm_password || '')) {
    throw createHttpError('Mật khẩu xác nhận không khớp', 400);
  }

  const updated = { ...existing, password_hash: hashPassword(nextPassword) };
  await updateRow(ACCOUNTS_TAB, existing._rowIndex, ACCOUNTS_HEADERS, toSheetRecord(updated));
  return updated;
}

export async function updateAccountEmail(accountId, { email, current_password } = {}) {
  const existing = await requireAccount(accountId);
  const nextEmail = String(email || '').trim().toLowerCase();

  if (!existing.password_hash) {
    throw createHttpError('Hãy đặt mật khẩu trước khi đổi email', 400);
  }
  if (!verifyPassword(String(current_password || ''), existing.password_hash)) {
    throw createHttpError('Mật khẩu hiện tại không đúng', 400);
  }
  if (!EMAIL_REGEX.test(nextEmail)) {
    throw createHttpError('Địa chỉ email không hợp lệ', 400);
  }
  if (nextEmail === existing.email) {
    throw createHttpError('Email mới trùng với email hiện tại', 400);
  }
  const taken = await findAccountByEmail(nextEmail);
  if (taken && taken.account_id !== existing.account_id) {
    throw createHttpError('Email này đã được dùng cho tài khoản khác', 409);
  }

  const updated = { ...existing, email: nextEmail };
  await updateRow(ACCOUNTS_TAB, existing._rowIndex, ACCOUNTS_HEADERS, toSheetRecord(updated));
  return updated;
}

export async function listAllAccountsMap() {
  await ensureCoreSheets();
  const rows = await readTable(ACCOUNTS_TAB);
  const map = new Map();
  for (const row of rows) {
    const acc = normalizeAccountRow(row);
    if (acc.account_id) map.set(acc.account_id, acc);
  }
  return map;
}

export async function upsertAccountFriend(
  ownerAccountId,
  { account_id, name = '', member_name = '', bank_bin = '', bank_account = '' } = {}
) {
  const ownerId = String(ownerAccountId || '').trim();
  const friendId = String(account_id || '').trim();
  if (!ownerId || !friendId || ownerId === friendId) return null;

  const owner = await findAccountById(ownerId);
  if (!owner) return null;

  const cleanName = String(name || '').trim();
  const cleanMemberName = String(member_name || '').trim();
  const incomingBankBin = String(bank_bin || '').trim();
  const incomingBankAcc = String(bank_account || '').replace(/\s+/g, '').trim();
  const matchNames = new Set(
    [cleanMemberName, cleanName].map((s) => s.toLowerCase()).filter(Boolean)
  );

  const validFriends = (Array.isArray(owner.friends) ? owner.friends : []).filter(
    (f) =>
      f &&
      typeof f === 'object' &&
      (String(f.account_id || '').trim() || String(f.name || '').trim())
  );

  // Bước 1: đã có bản ghi linked cùng account_id thì cập nhật tên, giữ nguyên id/ghi chú
  let matchedIdx = validFriends.findIndex(
    (f) => f.type !== 'manual' && String(f.account_id || '').trim() === friendId
  );
  if (matchedIdx >= 0) {
    const existing = validFriends[matchedIdx];
    const nextFriends = [...validFriends];
    nextFriends[matchedIdx] = {
      ...existing,
      type: 'linked',
      account_id: friendId,
      name: cleanName || String(existing.name || '').trim(),
    };
    const updated = { ...owner, friends: nextFriends };
    await updateRow(ACCOUNTS_TAB, owner._rowIndex, ACCOUNTS_HEADERS, toSheetRecord(updated));
    return updated;
  }

  // Bước 2: chưa có linked -> tìm bạn thủ công trùng STK ngân hàng hoặc trùng tên để tự nâng cấp (giữ nguyên id cho nhóm mẫu)
  if (incomingBankBin && incomingBankAcc) {
    matchedIdx = validFriends.findIndex((f) => {
      const isManual = !String(f.account_id || '').trim() || f.type === 'manual';
      if (!isManual) return false;
      const fBin = String(f.bank_bin || '').trim();
      const fAcc = String(f.bank_account || '').replace(/\s+/g, '').trim();
      return Boolean(fBin && fAcc && fBin === incomingBankBin && fAcc === incomingBankAcc);
    });
  }
  if (matchedIdx < 0 && matchNames.size > 0) {
    matchedIdx = validFriends.findIndex((f) => {
      const isManual = !String(f.account_id || '').trim() || f.type === 'manual';
      if (!isManual) return false;
      const fName = String(f.name || f.display_name || '').trim().toLowerCase();
      return Boolean(fName && matchNames.has(fName));
    });
  }

  const nextFriends = [...validFriends];
  if (matchedIdx >= 0) {
    const manual = nextFriends[matchedIdx];
    nextFriends[matchedIdx] = {
      ...manual,
      type: 'linked',
      account_id: friendId,
      name: cleanName || String(manual.name || '').trim(),
      bank_bin: '',
      bank_account: '',
      bank_owner: '',
    };
  } else {
    // Bước 3: chưa có trong danh bạ thì thêm mới dạng linked
    nextFriends.push({
      id: `fr_${crypto.randomBytes(4).toString('hex')}`,
      type: 'linked',
      account_id: friendId,
      name: cleanName,
      bank_bin: '',
      bank_account: '',
      bank_owner: '',
      note: '',
      created_at: new Date().toISOString(),
    });
  }

  const updated = { ...owner, friends: nextFriends };
  await updateRow(ACCOUNTS_TAB, owner._rowIndex, ACCOUNTS_HEADERS, toSheetRecord(updated));
  return updated;
}

export async function updateAccountFriendsAndGroups(accountId, { friends, groups } = {}) {
  const existing = await requireAccount(accountId);
  const updated = {
    ...existing,
    friends: Array.isArray(friends) ? friends : Array.isArray(existing.friends) ? existing.friends : [],
    groups: Array.isArray(groups) ? groups : Array.isArray(existing.groups) ? existing.groups : [],
  };
  await updateRow(ACCOUNTS_TAB, existing._rowIndex, ACCOUNTS_HEADERS, toSheetRecord(updated));
  return updated;
}
