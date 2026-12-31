import { config } from '../config.js';
import { getSheetsClient } from './googleAuth.js';

export const ACCOUNTS_TAB = 'Accounts';
export const TRIP_INDEX_TAB = 'Trip_Index';

export const ACCOUNTS_HEADERS = [
  'account_id',
  'email',
  'display_name',
  'avatar_url',
  'bank_bin',
  'bank_account',
  'bank_owner',
  'drive_folder_id',
  'sheet_tab_name',
  'friends_json',
  'groups_json',
  'created_at',
  'password_hash',
];

export const TRIP_INDEX_HEADERS = [
  'trip_code',
  'trip_id',
  'owner_account_id',
  'owner_tab_name',
  'title',
  'share_permission',
  'member_account_ids',
  'updated_at',
];

export const ACCOUNT_TRIPS_HEADERS = [
  'trip_id',
  'trip_code',
  'title',
  'drive_folder_id',
  'created_at',
  'updated_at',
  'data_json',
];

function assertSpreadsheetId() {
  if (!config.spreadsheetId) {
    throw new Error('Thiếu biến môi trường SPREADSHEET_ID.');
  }
  return config.spreadsheetId;
}

function quoteSheetName(tabName) {
  return `'${String(tabName).replace(/'/g, "''")}'`;
}

export function columnNumberToLetter(n) {
  let num = Number(n);
  if (!Number.isInteger(num) || num < 1) {
    throw new Error(`Số thứ tự cột không hợp lệ: ${n}`);
  }
  let result = '';
  while (num > 0) {
    const remainder = (num - 1) % 26;
    result = String.fromCharCode(65 + remainder) + result;
    num = Math.floor((num - 1) / 26);
  }
  return result;
}

const TABLE_CACHE_TTL_MS = 30_000;
const ensuredTabs = new Map();
const ensuringPromises = new Map();
const tableCache = new Map();

export function invalidateTableCache(tabName) {
  if (tabName) {
    tableCache.delete(tabName);
  } else {
    tableCache.clear();
  }
}

export async function ensureSheetTab(tabName, headers, { force = false } = {}) {
  if (!force && ensuredTabs.has(tabName)) {
    return { tabName, sheetId: ensuredTabs.get(tabName) };
  }
  if (!force && ensuringPromises.has(tabName)) {
    return ensuringPromises.get(tabName);
  }

  const work = (async () => {
    const spreadsheetId = assertSpreadsheetId();
    const sheets = getSheetsClient();

    const meta = await sheets.spreadsheets.get({
      spreadsheetId,
      fields: 'sheets.properties(sheetId,title)',
    });

    const existing = (meta.data.sheets || []).find((s) => s.properties?.title === tabName);
    let sheetId = existing?.properties?.sheetId;

    if (!existing) {
      const addRes = await sheets.spreadsheets.batchUpdate({
        spreadsheetId,
        requestBody: {
          requests: [
            {
              addSheet: {
                properties: {
                  title: tabName,
                  gridProperties: {
                    frozenRowCount: 1,
                  },
                },
              },
            },
          ],
        },
      });
      sheetId = addRes.data.replies?.[0]?.addSheet?.properties?.sheetId;
    }

    if (Array.isArray(headers) && headers.length > 0) {
      const lastCol = columnNumberToLetter(headers.length);
      const headerRange = `${quoteSheetName(tabName)}!A1:${lastCol}1`;
      const headerRes = await sheets.spreadsheets.values.get({
        spreadsheetId,
        range: headerRange,
      });
      const currentRow = headerRes.data.values?.[0] || [];
      const isEmpty = currentRow.length === 0 || currentRow.every((cell) => String(cell ?? '').trim() === '');

      if (isEmpty) {
        await sheets.spreadsheets.values.update({
          spreadsheetId,
          range: headerRange,
          valueInputOption: 'RAW',
          requestBody: {
            values: [headers],
          },
        });
      } else if (currentRow.length < headers.length) {
        const existingNames = new Set(currentRow.map((cell) => String(cell ?? '').trim()));
        const merged = [...currentRow];
        let added = false;
        for (let i = currentRow.length; i < headers.length; i += 1) {
          const expected = headers[i];
          merged.push(existingNames.has(expected) ? '' : expected);
          added = true;
        }
        if (added) {
          const mergedLastCol = columnNumberToLetter(merged.length);
          await sheets.spreadsheets.values.update({
            spreadsheetId,
            range: `${quoteSheetName(tabName)}!A1:${mergedLastCol}1`,
            valueInputOption: 'RAW',
            requestBody: {
              values: [merged],
            },
          });
        }
      }
    }

    ensuredTabs.set(tabName, sheetId);
    return { tabName, sheetId };
  })();

  ensuringPromises.set(tabName, work);
  try {
    return await work;
  } finally {
    ensuringPromises.delete(tabName);
  }
}

export async function ensureCoreSheets({ force = false } = {}) {
  await ensureSheetTab(ACCOUNTS_TAB, ACCOUNTS_HEADERS, { force });
  await ensureSheetTab(TRIP_INDEX_TAB, TRIP_INDEX_HEADERS, { force });
}

export async function ensureAccountTab(tabName, { force = false } = {}) {
  return ensureSheetTab(tabName, ACCOUNT_TRIPS_HEADERS, { force });
}

function cloneRows(rows) {
  return rows.map((row) => ({ ...row }));
}

export async function readTable(tabName, { bypassCache = false } = {}) {
  if (!bypassCache) {
    const cached = tableCache.get(tabName);
    if (cached && cached.expiresAt > Date.now()) {
      return cloneRows(cached.rows);
    }
  }

  const spreadsheetId = assertSpreadsheetId();
  const sheets = getSheetsClient();

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: quoteSheetName(tabName),
  });

  const values = res.data.values || [];
  if (values.length <= 1) {
    tableCache.set(tabName, { rows: [], expiresAt: Date.now() + TABLE_CACHE_TTL_MS });
    return [];
  }

  const headers = values[0].map((h) => String(h ?? '').trim());
  const rows = [];

  for (let i = 1; i < values.length; i += 1) {
    const rawRow = values[i] || [];
    const isBlankRow = rawRow.every((cell) => String(cell ?? '').trim() === '');
    if (isBlankRow) continue;

    const rowObj = { _rowIndex: i + 1 };
    headers.forEach((header, colIdx) => {
      if (!header) return;
      rowObj[header] = rawRow[colIdx] ?? '';
    });
    rows.push(rowObj);
  }

  tableCache.set(tabName, { rows, expiresAt: Date.now() + TABLE_CACHE_TTL_MS });
  return cloneRows(rows);
}

function serializeCellValue(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

export async function appendRow(tabName, headers, rowObj) {
  const spreadsheetId = assertSpreadsheetId();
  const sheets = getSheetsClient();
  const values = headers.map((header) => serializeCellValue(rowObj?.[header]));
  const lastCol = columnNumberToLetter(headers.length);

  const res = await sheets.spreadsheets.values.append({
    spreadsheetId,
    range: `${quoteSheetName(tabName)}!A:${lastCol}`,
    valueInputOption: 'RAW',
    insertDataOption: 'INSERT_ROWS',
    requestBody: {
      values: [values],
    },
  });
  invalidateTableCache(tabName);
  return res;
}

export async function updateRow(tabName, rowIndex, headers, rowObj) {
  const spreadsheetId = assertSpreadsheetId();
  const sheets = getSheetsClient();
  const values = headers.map((header) => serializeCellValue(rowObj?.[header]));
  const lastCol = columnNumberToLetter(headers.length);

  const res = await sheets.spreadsheets.values.update({
    spreadsheetId,
    range: `${quoteSheetName(tabName)}!A${rowIndex}:${lastCol}${rowIndex}`,
    valueInputOption: 'RAW',
    requestBody: {
      values: [values],
    },
  });
  invalidateTableCache(tabName);
  return res;
}

export async function deleteRow(tabName, rowIndex) {
  const spreadsheetId = assertSpreadsheetId();
  const sheets = getSheetsClient();
  const targetRow = Number(rowIndex);
  if (!Number.isInteger(targetRow) || targetRow < 2) {
    throw new Error(`rowIndex không hợp lệ để xóa: ${rowIndex}`);
  }

  const meta = await sheets.spreadsheets.get({
    spreadsheetId,
    fields: 'sheets.properties(sheetId,title)',
  });
  const targetSheet = (meta.data.sheets || []).find((s) => s.properties?.title === tabName);
  if (!targetSheet?.properties?.sheetId && targetSheet?.properties?.sheetId !== 0) {
    throw new Error(`Không tìm thấy tab "${tabName}" trong Google Sheet.`);
  }

  const res = await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId: targetSheet.properties.sheetId,
              dimension: 'ROWS',
              startIndex: targetRow - 1,
              endIndex: targetRow,
            },
          },
        },
      ],
    },
  });
  invalidateTableCache(tabName);
  return res;
}

export async function checkSheetsHealth() {
  if (!config.spreadsheetId) {
    return {
      ok: false,
      reason: 'missing_spreadsheet_id',
      message: 'Chưa cấu hình SPREADSHEET_ID trong .env.',
    };
  }

  try {
    await ensureCoreSheets({ force: true });
    const sheets = getSheetsClient();
    const meta = await sheets.spreadsheets.get({
      spreadsheetId: config.spreadsheetId,
      fields: 'properties.title,sheets.properties.title',
    });

    return {
      ok: true,
      title: meta.data.properties?.title || '',
      tabs: (meta.data.sheets || []).map((s) => s.properties?.title).filter(Boolean),
    };
  } catch (err) {
    return {
      ok: false,
      reason: 'connection_error',
      message: err?.message || 'Không thể kết nối Google Sheets.',
    };
  }
}
