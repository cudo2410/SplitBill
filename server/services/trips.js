import crypto from 'node:crypto';
import {
  TRIP_INDEX_TAB,
  TRIP_INDEX_HEADERS,
  ACCOUNT_TRIPS_HEADERS,
  ensureCoreSheets,
  ensureAccountTab,
  readTable,
  appendRow,
  updateRow,
  deleteRow,
} from './sheets.js';
import { ensureAccountFolder, ensureTripFolder, deleteFile } from './drive.js';
import { listAllAccountsMap, upsertAccountFriend } from './accounts.js';
import { calculateTripSummary } from '../../public/js/calculator.js';

export const VALID_PERMISSIONS = ['view', 'edit'];

const TRIP_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const TRIP_CODE_LENGTH = 6;
const MAX_DATA_JSON_LENGTH = 49000;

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

function parseMemberAccountIds(value) {
  if (Array.isArray(value)) {
    return Array.from(new Set(value.map((v) => String(v || '').trim()).filter(Boolean)));
  }
  const raw = String(value || '').trim();
  if (!raw) return [];
  if (raw.startsWith('[')) {
    const parsed = parseJsonSafe(raw, []);
    if (Array.isArray(parsed)) {
      return Array.from(new Set(parsed.map((v) => String(v || '').trim()).filter(Boolean)));
    }
  }
  return Array.from(new Set(raw.split(',').map((v) => v.trim()).filter(Boolean)));
}

function sanitizeFolderPart(name) {
  return (
    String(name || 'trip')
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60) || 'trip'
  );
}

export function normalizeTripCode(code) {
  return String(code || '')
    .replace(/\s+/g, '')
    .trim()
    .toUpperCase();
}

export function normalizePermission(value) {
  const clean = String(value || '').trim().toLowerCase();
  if (!VALID_PERMISSIONS.includes(clean)) {
    throw createHttpError('Quyền chia sẻ không hợp lệ. Chỉ chấp nhận "view" hoặc "edit".', 400);
  }
  return clean;
}

export function generateUniqueTripCode(existingCodesSet) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    let code = '';
    const bytes = crypto.randomBytes(TRIP_CODE_LENGTH);
    for (let i = 0; i < TRIP_CODE_LENGTH; i += 1) {
      code += TRIP_CODE_CHARS[bytes[i] % TRIP_CODE_CHARS.length];
    }
    if (!existingCodesSet.has(code)) {
      return code;
    }
  }
  throw createHttpError('Không thể sinh mã cuộc vui duy nhất. Vui lòng thử lại.', 500);
}

async function enrichMembersWithAccounts(members) {
  const list = Array.isArray(members) ? members : [];
  const hasLinked = list.some((m) => String(m?.linked_account_id || '').trim());
  if (!hasLinked) return list;

  try {
    const accountsMap = await listAllAccountsMap();
    return list.map((m) => {
      const linkedId = String(m?.linked_account_id || '').trim();
      if (!linkedId) return m;
      const acc = accountsMap.get(linkedId);
      if (!acc) return m;
      const enriched = {
        ...m,
        name: acc.display_name || m.name,
        avatar_url: acc.avatar_url || m.avatar_url || '',
      };
      if (acc.bank_bin && acc.bank_account) {
        enriched.bank_bin = acc.bank_bin;
        enriched.bank_account = acc.bank_account;
        enriched.bank_owner = acc.bank_owner || acc.display_name || m.bank_owner || '';
      }
      return enriched;
    });
  } catch {
    return list;
  }
}

export function createDefaultTripData({
  ownerAccount,
  memberNames = [],
  linkedMembers = [],
  manualMembers = [],
}) {
  const ownerName =
    String(ownerAccount?.display_name || '').trim() ||
    String(ownerAccount?.email || '').split('@')[0] ||
    'Chủ phòng';

  const ownerId = String(ownerAccount?.account_id || '').trim();
  const members = [
    {
      id: `m_${crypto.randomBytes(4).toString('hex')}`,
      name: ownerName,
      linked_account_id: ownerId,
      avatar_url: String(ownerAccount?.avatar_url || '').trim(),
      bank_bin: ownerAccount.bank_bin || '',
      bank_account: ownerAccount.bank_account || '',
      bank_owner: ownerAccount.bank_owner || '',
      is_settled: false,
      is_owner: true,
    },
  ];

  const seenNames = new Set([ownerName.toLowerCase()]);
  const seenAccountIds = new Set(ownerId ? [ownerId] : []);

  const incomingLinked = Array.isArray(linkedMembers) ? linkedMembers : [];
  for (const acc of incomingLinked) {
    const accId = String(acc?.account_id || '').trim();
    if (!accId || seenAccountIds.has(accId)) continue;
    const displayName =
      String(acc?.display_name || acc?.name || '').trim() ||
      String(acc?.email || '').split('@')[0] ||
      'Thành viên';
    seenAccountIds.add(accId);
    seenNames.add(displayName.toLowerCase());
    members.push({
      id: `m_${crypto.randomBytes(4).toString('hex')}`,
      name: displayName,
      linked_account_id: accId,
      avatar_url: String(acc?.avatar_url || '').trim(),
      bank_bin: String(acc?.bank_bin || '').trim(),
      bank_account: String(acc?.bank_account || '').replace(/\s+/g, '').trim(),
      bank_owner: String(acc?.bank_owner || '').replace(/\s+/g, ' ').trim().toUpperCase(),
      is_settled: false,
      is_owner: false,
    });
  }

  const incomingManual = Array.isArray(manualMembers) ? manualMembers : [];
  for (const m of incomingManual) {
    const cleanName = String(m?.name || m?.display_name || '').trim();
    if (!cleanName) continue;
    const key = cleanName.toLowerCase();
    if (seenNames.has(key)) continue;
    seenNames.add(key);
    members.push({
      id: `m_${crypto.randomBytes(4).toString('hex')}`,
      name: cleanName,
      linked_account_id: '',
      avatar_url: '',
      bank_bin: String(m?.bank_bin || '').trim(),
      bank_account: String(m?.bank_account || '').replace(/\s+/g, '').trim(),
      bank_owner: String(m?.bank_owner || '').replace(/\s+/g, ' ').trim().toUpperCase(),
      is_settled: false,
      is_owner: false,
    });
  }

  const incomingNames = Array.isArray(memberNames) ? memberNames : [];
  for (const rawName of incomingNames) {
    const cleanName = String(rawName || '').trim();
    if (!cleanName) continue;
    const key = cleanName.toLowerCase();
    if (seenNames.has(key)) continue;
    seenNames.add(key);
    members.push({
      id: `m_${crypto.randomBytes(4).toString('hex')}`,
      name: cleanName,
      linked_account_id: '',
      avatar_url: '',
      bank_bin: '',
      bank_account: '',
      bank_owner: '',
      is_settled: false,
      is_owner: false,
    });
  }

  return {
    currency: 'VND',
    members,
    bills: [],
  };
}

function normalizeIndexRow(row) {
  return {
    _rowIndex: row._rowIndex,
    trip_code: normalizeTripCode(row.trip_code),
    trip_id: String(row.trip_id || '').trim(),
    owner_account_id: String(row.owner_account_id || '').trim(),
    owner_tab_name: String(row.owner_tab_name || '').trim(),
    title: String(row.title || '').trim(),
    share_permission: row.share_permission === 'edit' ? 'edit' : 'view',
    member_account_ids: parseMemberAccountIds(row.member_account_ids),
    updated_at: String(row.updated_at || '').trim(),
  };
}

function toIndexSheetRecord(indexObj) {
  return {
    trip_code: normalizeTripCode(indexObj.trip_code),
    trip_id: indexObj.trip_id,
    owner_account_id: indexObj.owner_account_id,
    owner_tab_name: indexObj.owner_tab_name,
    title: indexObj.title,
    share_permission: indexObj.share_permission === 'edit' ? 'edit' : 'view',
    member_account_ids: JSON.stringify(parseMemberAccountIds(indexObj.member_account_ids)),
    updated_at: indexObj.updated_at,
  };
}

function toAccountTripSheetRecord(record) {
  return {
    trip_id: record.trip_id,
    trip_code: normalizeTripCode(record.trip_code),
    title: record.title,
    drive_folder_id: record.drive_folder_id || '',
    created_at: record.created_at,
    updated_at: record.updated_at,
    data_json: typeof record.data_json === 'string' ? record.data_json : JSON.stringify(record.data_json),
  };
}

function toPublicIndexSummary(indexObj, currentAccountId) {
  const { _rowIndex, ...rest } = indexObj;
  const isOwner = Boolean(currentAccountId && rest.owner_account_id === currentAccountId);
  return {
    ...rest,
    role: isOwner ? 'owner' : rest.share_permission === 'edit' ? 'editor' : 'viewer',
  };
}

function sortByCreatedDesc(items) {
  return items.sort((a, b) => {
    const tA = Date.parse(a.created_at || a.updated_at || '') || 0;
    const tB = Date.parse(b.created_at || b.updated_at || '') || 0;
    return tB - tA;
  });
}

function collectMemberAccountIds(ownerAccountId, data) {
  const ids = new Set();
  if (ownerAccountId) ids.add(String(ownerAccountId).trim());
  const members = Array.isArray(data?.members) ? data.members : [];
  for (const member of members) {
    const linked = String(member?.linked_account_id || '').trim();
    if (linked) ids.add(linked);
  }
  return Array.from(ids);
}

export function formatTripResponse(tripBundle, access) {
  return {
    trip_code: tripBundle.index.trip_code,
    trip_id: tripBundle.index.trip_id,
    title: tripBundle.record.title || tripBundle.index.title,
    share_permission: tripBundle.index.share_permission,
    owner_account_id: tripBundle.index.owner_account_id,
    drive_folder_id: tripBundle.record.drive_folder_id || '',
    created_at: tripBundle.record.created_at || '',
    updated_at: tripBundle.record.updated_at || tripBundle.index.updated_at || '',
    member_account_ids: tripBundle.index.member_account_ids,
    data: tripBundle.data,
    access,
  };
}

// Dùng chung bộ tính của trang chi tiết để "Thanh toán X/Y" luôn khớp
function summarizeTripData(rawData) {
  const bills = Array.isArray(rawData?.bills) ? rawData.bills : [];
  const summary = calculateTripSummary(rawData || {});
  const itemCount = bills.reduce(
    (sum, bill) => sum + (Array.isArray(bill?.items) ? bill.items.length : 0),
    0
  );

  return {
    totalSpent: Math.round(summary.totalSpent),
    memberCount: summary.members.length,
    itemCount,
    payerClusterCount: bills.filter((b) => String(b?.payer_id || '').trim()).length,
    settledCount: summary.members.filter((m) => m.is_settled).length,
  };
}

export async function listAccountTrips(accountId) {
  const id = String(accountId || '').trim();
  if (!id) return { owned: [], recent: [] };

  await ensureCoreSheets();
  const rows = await readTable(TRIP_INDEX_TAB);
  const owned = [];
  const recent = [];
  const uniqueTabs = new Set();

  for (const row of rows) {
    const idx = normalizeIndexRow(row);
    if (!idx.trip_code || !idx.trip_id) continue;
    if (idx.owner_account_id === id) {
      owned.push(toPublicIndexSummary(idx, id));
      if (idx.owner_tab_name) uniqueTabs.add(idx.owner_tab_name);
    } else if (idx.member_account_ids.includes(id)) {
      recent.push(toPublicIndexSummary(idx, id));
      if (idx.owner_tab_name) uniqueTabs.add(idx.owner_tab_name);
    }
  }

  const metaByTripId = new Map();
  await Promise.all(
    Array.from(uniqueTabs).map(async (tabName) => {
      try {
        const tabRows = await readTable(tabName);
        for (const tRow of tabRows) {
          const tripId = String(tRow.trip_id || '').trim();
          if (!tripId) continue;
          const parsed = parseJsonSafe(tRow.data_json, { members: [], bills: [] });
          metaByTripId.set(tripId, {
            summary: summarizeTripData(parsed),
            created_at: String(tRow.created_at || '').trim(),
          });
        }
      } catch {
        // Bỏ qua nếu tab chưa tồn tại hoặc lỗi đọc riêng lẻ
      }
    })
  );

  const emptySummary = {
    totalSpent: 0,
    memberCount: 0,
    itemCount: 0,
    payerClusterCount: 0,
    settledCount: 0,
  };

  const attachSummary = (item) => {
    const meta = metaByTripId.get(item.trip_id);
    return {
      ...item,
      created_at: meta?.created_at || item.updated_at || '',
      summary: meta?.summary || emptySummary,
    };
  };

  return {
    owned: sortByCreatedDesc(owned.map(attachSummary)),
    recent: sortByCreatedDesc(recent.map(attachSummary)),
  };
}

export async function getTripByCode(tripCode) {
  const normalizedCode = normalizeTripCode(tripCode);
  if (!normalizedCode) return null;

  await ensureCoreSheets();
  const indexRows = await readTable(TRIP_INDEX_TAB);
  const foundIndex = indexRows.find((row) => normalizeTripCode(row.trip_code) === normalizedCode);
  if (!foundIndex) return null;

  const index = normalizeIndexRow(foundIndex);
  if (!index.owner_tab_name) return null;

  await ensureAccountTab(index.owner_tab_name);
  const tripRows = await readTable(index.owner_tab_name);
  const foundTrip = tripRows.find((row) => String(row.trip_id || '').trim() === index.trip_id);
  if (!foundTrip) return null;

  const rawData = parseJsonSafe(foundTrip.data_json, { currency: 'VND', members: [], bills: [] });
  const rawMembers = Array.isArray(rawData?.members) ? rawData.members : [];
  const data = {
    currency: rawData?.currency || 'VND',
    members: await enrichMembersWithAccounts(rawMembers),
    bills: Array.isArray(rawData?.bills) ? rawData.bills : [],
  };

  const record = {
    _rowIndex: foundTrip._rowIndex,
    trip_id: String(foundTrip.trip_id || '').trim(),
    trip_code: normalizeTripCode(foundTrip.trip_code || index.trip_code),
    title: String(foundTrip.title || index.title || '').trim(),
    drive_folder_id: String(foundTrip.drive_folder_id || '').trim(),
    created_at: String(foundTrip.created_at || '').trim(),
    updated_at: String(foundTrip.updated_at || index.updated_at || '').trim(),
  };

  return { index, record, data };
}

export async function createTrip(
  ownerAccount,
  {
    title,
    share_permission = 'view',
    member_names = [],
    linked_account_ids = [],
    manual_members = [],
  } = {}
) {
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle) {
    throw createHttpError('Tên cuộc vui không được để trống.', 400);
  }
  const permission = normalizePermission(share_permission);

  await ensureCoreSheets();
  const ownerTabName = ownerAccount.sheet_tab_name || ownerAccount.account_id;
  await ensureAccountTab(ownerTabName);

  const indexRows = await readTable(TRIP_INDEX_TAB);
  const existingCodes = new Set(indexRows.map((row) => normalizeTripCode(row.trip_code)).filter(Boolean));
  const tripCode = generateUniqueTripCode(existingCodes);
  const tripId = `trip_${crypto.randomBytes(4).toString('hex')}`;
  const now = new Date().toISOString();

  let parentFolderId = ownerAccount.drive_folder_id;
  if (!parentFolderId) {
    const accountFolder = await ensureAccountFolder(
      `${sanitizeFolderPart(ownerAccount.display_name || ownerAccount.account_id)} (${ownerAccount.account_id})`
    );
    parentFolderId = accountFolder.id;
  }

  const tripFolder = await ensureTripFolder(
    parentFolderId,
    `${sanitizeFolderPart(cleanTitle)} (${tripCode})`
  );

  const cleanLinkedIds = Array.from(
    new Set(
      (Array.isArray(linked_account_ids) ? linked_account_ids : [])
        .map((id) => String(id || '').trim())
        .filter((id) => id && id !== ownerAccount.account_id)
    )
  );
  let linkedMembers = [];
  if (cleanLinkedIds.length > 0) {
    const accountsMap = await listAllAccountsMap();
    linkedMembers = cleanLinkedIds.map((id) => accountsMap.get(id)).filter(Boolean);
  }

  const data = createDefaultTripData({
    ownerAccount,
    memberNames: member_names,
    linkedMembers,
    manualMembers: manual_members,
  });
  const dataJson = JSON.stringify(data);

  const record = {
    trip_id: tripId,
    trip_code: tripCode,
    title: cleanTitle,
    drive_folder_id: tripFolder.id,
    created_at: now,
    updated_at: now,
    data_json: dataJson,
  };

  const indexObj = {
    trip_code: tripCode,
    trip_id: tripId,
    owner_account_id: ownerAccount.account_id,
    owner_tab_name: ownerTabName,
    title: cleanTitle,
    share_permission: permission,
    member_account_ids: collectMemberAccountIds(ownerAccount.account_id, data),
    updated_at: now,
  };

  await appendRow(ownerTabName, ACCOUNT_TRIPS_HEADERS, toAccountTripSheetRecord(record));
  await appendRow(TRIP_INDEX_TAB, TRIP_INDEX_HEADERS, toIndexSheetRecord(indexObj));

  return (await getTripByCode(tripCode)) || { index: indexObj, record, data };
}

export async function updateTripPermission(tripBundle, sharePermission) {
  const permission = normalizePermission(sharePermission);
  const now = new Date().toISOString();

  const updatedIndex = {
    ...tripBundle.index,
    share_permission: permission,
    updated_at: now,
  };

  await updateRow(
    TRIP_INDEX_TAB,
    tripBundle.index._rowIndex,
    TRIP_INDEX_HEADERS,
    toIndexSheetRecord(updatedIndex)
  );

  return {
    ...tripBundle,
    index: updatedIndex,
  };
}

export async function updateTripTitle(tripBundle, title) {
  const cleanTitle = String(title || '').replace(/\s+/g, ' ').trim();
  if (!cleanTitle) {
    throw createHttpError('Tên cuộc vui không được để trống.', 400);
  }
  if (cleanTitle.length > 120) {
    throw createHttpError('Tên cuộc vui tối đa 120 ký tự.', 400);
  }

  const now = new Date().toISOString();
  const updatedRecord = {
    ...tripBundle.record,
    title: cleanTitle,
    updated_at: now,
    data_json: JSON.stringify(tripBundle.data),
  };

  const updatedIndex = {
    ...tripBundle.index,
    title: cleanTitle,
    updated_at: now,
  };

  await updateRow(
    tripBundle.index.owner_tab_name,
    tripBundle.record._rowIndex,
    ACCOUNT_TRIPS_HEADERS,
    toAccountTripSheetRecord(updatedRecord)
  );
  await updateRow(
    TRIP_INDEX_TAB,
    tripBundle.index._rowIndex,
    TRIP_INDEX_HEADERS,
    toIndexSheetRecord(updatedIndex)
  );

  return {
    ...tripBundle,
    record: { ...tripBundle.record, title: cleanTitle, updated_at: now },
    index: updatedIndex,
  };
}

export async function regenerateTripCode(tripBundle) {
  await ensureCoreSheets();
  const indexRows = await readTable(TRIP_INDEX_TAB);
  const existingCodes = new Set(indexRows.map((row) => normalizeTripCode(row.trip_code)).filter(Boolean));
  const newCode = generateUniqueTripCode(existingCodes);
  const now = new Date().toISOString();

  const updatedRecord = {
    ...tripBundle.record,
    trip_code: newCode,
    updated_at: now,
    data_json: JSON.stringify(tripBundle.data),
  };

  const updatedIndex = {
    ...tripBundle.index,
    trip_code: newCode,
    updated_at: now,
  };

  await updateRow(
    tripBundle.index.owner_tab_name,
    tripBundle.record._rowIndex,
    ACCOUNT_TRIPS_HEADERS,
    toAccountTripSheetRecord(updatedRecord)
  );
  await updateRow(
    TRIP_INDEX_TAB,
    tripBundle.index._rowIndex,
    TRIP_INDEX_HEADERS,
    toIndexSheetRecord(updatedIndex)
  );

  return {
    ...tripBundle,
    record: { ...tripBundle.record, trip_code: newCode, updated_at: now },
    index: updatedIndex,
  };
}

export async function saveTripData(tripBundle, nextData = {}) {
  if (!nextData || typeof nextData !== 'object') {
    throw createHttpError('Dữ liệu cuộc vui không hợp lệ.', 400);
  }

  const members = Array.isArray(nextData.members) ? nextData.members : tripBundle.data.members;
  const bills = Array.isArray(nextData.bills) ? nextData.bills : tripBundle.data.bills;
  const normalizedData = {
    currency: String(nextData.currency || tripBundle.data.currency || 'VND').trim() || 'VND',
    members,
    bills,
  };

  const serializedData = JSON.stringify(normalizedData);
  if (serializedData.length > MAX_DATA_JSON_LENGTH) {
    throw createHttpError(
      'Dữ liệu cuộc vui vượt quá giới hạn lưu trữ của 1 ô Google Sheet (50.000 ký tự). Vui lòng tách thành cuộc vui mới.',
      400
    );
  }

  const nextTitle =
    typeof nextData.title === 'string' && nextData.title.trim()
      ? nextData.title.trim()
      : tripBundle.record.title || tripBundle.index.title;

  const now = new Date().toISOString();
  const memberAccountIds = collectMemberAccountIds(tripBundle.index.owner_account_id, normalizedData);

  const updatedRecord = {
    ...tripBundle.record,
    title: nextTitle,
    updated_at: now,
    data_json: serializedData,
  };

  const updatedIndex = {
    ...tripBundle.index,
    title: nextTitle,
    member_account_ids: memberAccountIds,
    updated_at: now,
  };

  await updateRow(
    tripBundle.index.owner_tab_name,
    tripBundle.record._rowIndex,
    ACCOUNT_TRIPS_HEADERS,
    toAccountTripSheetRecord(updatedRecord)
  );
  await updateRow(
    TRIP_INDEX_TAB,
    tripBundle.index._rowIndex,
    TRIP_INDEX_HEADERS,
    toIndexSheetRecord(updatedIndex)
  );

  const enrichedMembers = await enrichMembersWithAccounts(normalizedData.members);
  return {
    index: updatedIndex,
    record: { ...tripBundle.record, title: nextTitle, updated_at: now },
    data: { ...normalizedData, members: enrichedMembers },
  };
}

export async function deleteTrip(tripBundle) {
  await deleteRow(tripBundle.index.owner_tab_name, tripBundle.record._rowIndex);
  await deleteRow(TRIP_INDEX_TAB, tripBundle.index._rowIndex);

  if (tripBundle.record.drive_folder_id) {
    try {
      await deleteFile(tripBundle.record.drive_folder_id);
    } catch {
      // Bỏ qua nếu thư mục Drive đã được xóa trước đó
    }
  }

  return { ok: true, trip_code: tripBundle.index.trip_code, trip_id: tripBundle.index.trip_id };
}

export async function claimTripMember(tripBundle, account, memberId) {
  const accountId = String(account?.account_id || '').trim();
  const targetId = String(memberId || '').trim();
  if (!accountId) {
    throw createHttpError('Vui lòng đăng nhập để thực hiện thao tác này.', 401);
  }
  if (!targetId) {
    throw createHttpError('Vui lòng chọn thành viên bạn muốn liên kết.', 400);
  }

  const members = Array.isArray(tripBundle?.data?.members) ? tripBundle.data.members : [];
  const targetMember = members.find((m) => String(m?.id || '').trim() === targetId);
  if (!targetMember) {
    throw createHttpError('Không tìm thấy thành viên trong cuộc vui này.', 404);
  }

  const existingClaim = members.find((m) => String(m?.linked_account_id || '').trim() === accountId);
  if (existingClaim) {
    if (String(existingClaim.id || '').trim() === targetId) {
      return tripBundle;
    }
    throw createHttpError(
      'Tài khoản của bạn đã được liên kết với một thành viên khác trong cuộc vui này.',
      409
    );
  }

  const targetLinked = String(targetMember.linked_account_id || '').trim();
  if (targetMember.is_owner || (targetLinked && targetLinked !== accountId)) {
    throw createHttpError('Thành viên này đã được liên kết với một tài khoản khác.', 409);
  }

  const hasAccountBank = Boolean(account.bank_bin && account.bank_account);
  const nextMembers = members.map((m) => {
    if (String(m?.id || '').trim() !== targetId) return m;
    const updated = {
      ...m,
      name: String(account.display_name || '').trim() || m.name,
      linked_account_id: accountId,
      avatar_url: String(account.avatar_url || '').trim(),
    };
    if (hasAccountBank) {
      updated.bank_bin = String(account.bank_bin).trim();
      updated.bank_account = String(account.bank_account).replace(/\s+/g, '').trim();
      updated.bank_owner = String(account.bank_owner || account.display_name || '')
        .replace(/\s+/g, ' ')
        .trim()
        .toUpperCase();
    }
    return updated;
  });

  const saved = await saveTripData(tripBundle, {
    ...tripBundle.data,
    members: nextMembers,
  });

  try {
    await upsertAccountFriend(tripBundle.index.owner_account_id, {
      account_id: accountId,
      name: account.display_name || targetMember.name || '',
      member_name: targetMember.name || '',
      bank_bin: targetMember.bank_bin || account.bank_bin || '',
      bank_account: targetMember.bank_account || account.bank_account || '',
    });
  } catch {
    // Bỏ qua lỗi lưu danh bạ phụ để không chặn thao tác liên kết
  }

  return saved;
}

export async function unclaimTripMember(tripBundle, account) {
  const accountId = String(account?.account_id || '').trim();
  if (!accountId) {
    throw createHttpError('Vui lòng đăng nhập để thực hiện thao tác này.', 401);
  }

  const members = Array.isArray(tripBundle?.data?.members) ? tripBundle.data.members : [];
  const claimed = members.find((m) => String(m?.linked_account_id || '').trim() === accountId);
  if (!claimed) {
    throw createHttpError('Tài khoản của bạn chưa liên kết với thành viên nào trong cuộc vui này.', 404);
  }
  if (claimed.is_owner) {
    throw createHttpError('Chủ phòng không thể hủy liên kết khỏi cuộc vui của mình.', 400);
  }

  const nextMembers = members.map((m) =>
    String(m?.id || '').trim() === String(claimed.id || '').trim()
      ? { ...m, linked_account_id: '', avatar_url: '' }
      : m
  );

  return saveTripData(tripBundle, {
    ...tripBundle.data,
    members: nextMembers,
  });
}

export async function listSuggestedFriends(account) {
  const ownerId = String(account?.account_id || '').trim();
  if (!ownerId) return [];

  await ensureCoreSheets();
  const candidates = new Map();

  const savedFriends = Array.isArray(account?.friends) ? account.friends : [];
  const manualCandidates = [];
  const seenManualNames = new Set();
  for (const f of savedFriends) {
    const fId = String(f?.account_id || '').trim();
    if (fId && fId !== ownerId && f?.type !== 'manual') {
      if (!candidates.has(fId)) {
        candidates.set(fId, String(f?.name || '').trim());
      }
      continue;
    }
    if (!fId) {
      const mName = String(f?.name || f?.display_name || '').trim();
      const nameKey = mName.toLowerCase();
      if (!mName || seenManualNames.has(nameKey)) continue;
      seenManualNames.add(nameKey);
      manualCandidates.push({
        id: String(f?.id || '').trim(),
        type: 'manual',
        account_id: '',
        name: mName,
        display_name: mName,
        avatar_url: '',
        bank_bin: String(f?.bank_bin || '').trim(),
        bank_account: String(f?.bank_account || '').replace(/\s+/g, '').trim(),
        bank_owner: String(f?.bank_owner || '').replace(/\s+/g, ' ').trim().toUpperCase(),
      });
    }
  }

  const ownerTabName = String(account?.sheet_tab_name || ownerId).trim();
  if (ownerTabName) {
    try {
      const tabRows = await readTable(ownerTabName);
      for (const row of tabRows) {
        const parsed = parseJsonSafe(row.data_json, { members: [] });
        const members = Array.isArray(parsed?.members) ? parsed.members : [];
        for (const m of members) {
          const linkedId = String(m?.linked_account_id || '').trim();
          if (!linkedId || linkedId === ownerId) continue;
          if (!candidates.has(linkedId)) {
            candidates.set(linkedId, String(m?.name || '').trim());
          }
        }
      }
    } catch {
      // Tab tài khoản chưa có dữ liệu thì chỉ dùng danh sách friends_json
    }
  }

  if (candidates.size === 0 && manualCandidates.length === 0) return [];

  const friends = [];
  if (candidates.size > 0) {
    const accountsMap = await listAllAccountsMap();
    for (const [accId, fallbackName] of candidates.entries()) {
      const acc = accountsMap.get(accId);
      if (!acc) continue;
      const displayName =
        String(acc.display_name || '').trim() ||
        fallbackName ||
        String(acc.email || '').split('@')[0] ||
        'Thành viên';
      friends.push({
        type: 'linked',
        account_id: acc.account_id,
        name: displayName,
        display_name: displayName,
        avatar_url: acc.avatar_url || '',
        bank_bin: acc.bank_bin || '',
        bank_account: acc.bank_account || '',
        bank_owner: acc.bank_owner || '',
      });
    }
  }

  for (const m of manualCandidates) {
    friends.push(m);
  }

  friends.sort((a, b) => (a.display_name || a.name).localeCompare(b.display_name || b.name, 'vi'));
  return friends;
}
