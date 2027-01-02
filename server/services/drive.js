import { Readable } from 'node:stream';
import { config } from '../config.js';
import { getDriveClient, getDriveAuthMode } from './googleAuth.js';

const FOLDER_MIME_TYPE = 'application/vnd.google-apps.folder';

function assertRootFolderId() {
  if (!config.driveRootFolderId) {
    throw new Error('Thiếu biến môi trường DRIVE_ROOT_FOLDER_ID.');
  }
  return config.driveRootFolderId;
}

export function escapeQueryValue(str) {
  return String(str ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'");
}

export async function findFolder(name, parentId) {
  const drive = getDriveClient();
  const safeName = escapeQueryValue(name);
  const safeParent = escapeQueryValue(parentId);

  const res = await drive.files.list({
    q: `name = '${safeName}' and mimeType = '${FOLDER_MIME_TYPE}' and '${safeParent}' in parents and trashed = false`,
    fields: 'files(id, name)',
    pageSize: 5,
    spaces: 'drive',
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });

  return res.data.files?.[0] || null;
}

export async function ensureFolder(name, parentId) {
  const existing = await findFolder(name, parentId);
  if (existing) return existing;

  const drive = getDriveClient();
  const created = await drive.files.create({
    requestBody: {
      name,
      mimeType: FOLDER_MIME_TYPE,
      parents: [parentId],
    },
    fields: 'id, name',
    supportsAllDrives: true,
  });

  return created.data;
}

export async function ensureAccountFolder(accountFolderName) {
  const rootId = assertRootFolderId();
  return ensureFolder(accountFolderName, rootId);
}

export async function ensureTripFolder(accountFolderId, tripFolderName) {
  return ensureFolder(tripFolderName, accountFolderId);
}

export async function uploadImageBuffer({ buffer, mimeType, fileName, folderId }) {
  const drive = getDriveClient();
  const res = await drive.files.create({
    requestBody: {
      name: fileName,
      parents: folderId ? [folderId] : undefined,
    },
    media: {
      mimeType,
      body: Readable.from(buffer),
    },
    fields: 'id, name, mimeType, size',
    supportsAllDrives: true,
  });

  return {
    fileId: res.data.id,
    name: res.data.name,
    mimeType: res.data.mimeType,
    size: res.data.size ? Number(res.data.size) : buffer.length,
  };
}

export async function getImageStream(fileId) {
  const drive = getDriveClient();

  const metaRes = await drive.files.get({
    fileId,
    fields: 'id, name, mimeType, size',
    supportsAllDrives: true,
  });

  const mediaRes = await drive.files.get(
    {
      fileId,
      alt: 'media',
      supportsAllDrives: true,
    },
    { responseType: 'stream' }
  );

  return {
    name: metaRes.data.name || 'receipt',
    mimeType: metaRes.data.mimeType || 'application/octet-stream',
    size: metaRes.data.size ? Number(metaRes.data.size) : null,
    stream: mediaRes.data,
  };
}

export async function deleteFile(fileId) {
  const drive = getDriveClient();
  await drive.files.update({
    fileId,
    requestBody: { trashed: true },
    supportsAllDrives: true,
  });
  return { ok: true, fileId, trashed: true };
}

export async function deleteFileInFolder(fileId, expectedParentFolderId) {
  const cleanId = String(fileId || '').trim();
  const cleanParent = String(expectedParentFolderId || '').trim();
  if (!cleanId) return { ok: false, fileId: cleanId, reason: 'missing_file_id' };

  const drive = getDriveClient();
  const metaRes = await drive.files.get({
    fileId: cleanId,
    fields: 'id, parents, trashed',
    supportsAllDrives: true,
  });

  if (metaRes.data.trashed) {
    return { ok: true, fileId: cleanId, alreadyTrashed: true };
  }

  const parents = Array.isArray(metaRes.data.parents) ? metaRes.data.parents : [];
  if (cleanParent && !parents.includes(cleanParent)) {
    return { ok: false, fileId: cleanId, reason: 'parent_mismatch' };
  }

  await drive.files.update({
    fileId: cleanId,
    requestBody: { trashed: true },
    supportsAllDrives: true,
  });
  return { ok: true, fileId: cleanId, trashed: true };
}

export async function checkDriveHealth() {
  if (!config.driveRootFolderId) {
    return {
      ok: false,
      reason: 'missing_drive_root_folder_id',
      message: 'Chưa cấu hình DRIVE_ROOT_FOLDER_ID trong .env.',
    };
  }

  try {
    const drive = getDriveClient();
    const res = await drive.files.get({
      fileId: config.driveRootFolderId,
      fields: 'id, name, mimeType, capabilities(canAddChildren)',
      supportsAllDrives: true,
    });

    if (res.data.mimeType !== FOLDER_MIME_TYPE) {
      return {
        ok: false,
        reason: 'not_a_folder',
        message: 'DRIVE_ROOT_FOLDER_ID không phải là thư mục Google Drive.',
      };
    }

    return {
      ok: true,
      authMode: getDriveAuthMode(),
      folderId: res.data.id,
      folderName: res.data.name,
      canAddChildren: Boolean(res.data.capabilities?.canAddChildren),
    };
  } catch (err) {
    return {
      ok: false,
      authMode: getDriveAuthMode(),
      reason: 'connection_error',
      message: err?.message || 'Không thể kết nối Google Drive.',
    };
  }
}
