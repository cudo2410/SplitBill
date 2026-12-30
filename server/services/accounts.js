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
  };
}

export function toPublicAccount(account) {
  if (!account) return null;
  const { _rowIndex, ...rest } = account;
  return rest;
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
  };

  await appendRow(ACCOUNTS_TAB, ACCOUNTS_HEADERS, toSheetRecord(newAccount));
  return (await findAccountById(accountId)) || newAccount;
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
