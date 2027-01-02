import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { ROOT_DIR } from '../config.js';
import { loadTripByCode, requireTripEdit } from '../middleware/tripAccess.js';
import { uploadImageBuffer, getImageStream, deleteFileInFolder } from '../services/drive.js';
import { parseReceiptImage } from '../services/gemini.js';

const LOCAL_UPLOADS_DIR = path.join(ROOT_DIR, 'uploads', 'receipts');
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const MAX_RECEIPT_IMAGES = 8;
const ALLOWED_MIME_TYPES = new Set([
  'image/webp',
  'image/jpeg',
  'image/png',
  'image/heic',
  'image/heif',
]);

const MIME_TO_EXT = {
  'image/webp': '.webp',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/heic': '.heic',
  'image/heif': '.heif',
};

const EXT_TO_MIME = {
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
      return;
    }
    const err = new Error('Định dạng ảnh không được hỗ trợ. Chỉ chấp nhận WebP, JPEG, PNG hoặc HEIC.');
    err.status = 400;
    cb(err);
  },
});

function handleReceiptUpload(req, res, next) {
  upload.fields([
    { name: 'images', maxCount: MAX_RECEIPT_IMAGES },
    { name: 'image', maxCount: 1 },
  ])(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ error: 'Ảnh vượt quá dung lượng tối đa 8 MB.' });
      }
      if (err.code === 'LIMIT_UNEXPECTED_FILE' || err.code === 'LIMIT_FILE_COUNT') {
        return res.status(400).json({ error: `Tối đa ${MAX_RECEIPT_IMAGES} ảnh cho mỗi hóa đơn.` });
      }
    }
    const status = err.status || 400;
    return res.status(status).json({ error: err.message || 'Lỗi tải ảnh lên.' });
  });
}

function buildReceiptFileName(mimeType, index = 0, total = 1) {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate()),
    '_',
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds()),
  ].join('');
  const rand = crypto.randomBytes(2).toString('hex');
  const partSuffix = total > 1 ? `_${index + 1}` : '';
  const ext = MIME_TO_EXT[mimeType] || '.webp';
  return `receipt_${stamp}_${rand}${partSuffix}${ext}`;
}

function sanitizeTripDirName(tripCode) {
  return String(tripCode || '')
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '') || 'TRIP';
}

function buildImageViewUrl(tripCode, fileId) {
  return `/api/receipts/code/${encodeURIComponent(tripCode)}/image/${encodeURIComponent(fileId)}`;
}

async function saveLocalReceipt({ tripCode, fileName, mimeType, buffer }) {
  const safeTripDir = sanitizeTripDirName(tripCode);
  const safeFileName = path.basename(String(fileName || 'receipt.webp'));
  const targetDir = path.join(LOCAL_UPLOADS_DIR, safeTripDir);
  await fsp.mkdir(targetDir, { recursive: true });
  const targetPath = path.join(targetDir, safeFileName);
  await fsp.writeFile(targetPath, buffer);

  return {
    fileId: `local_${safeFileName}`,
    name: safeFileName,
    mimeType: mimeType || EXT_TO_MIME[path.extname(safeFileName).toLowerCase()] || 'image/webp',
    size: buffer.length,
    storage: 'local',
  };
}

function resolveLocalReceiptPath(tripCode, fileId) {
  if (!String(fileId || '').startsWith('local_')) return null;
  const rawName = String(fileId).slice('local_'.length);
  const safeFileName = path.basename(rawName);
  if (!safeFileName || safeFileName !== rawName) return null;

  const safeTripDir = sanitizeTripDirName(tripCode);
  const fullPath = path.join(LOCAL_UPLOADS_DIR, safeTripDir, safeFileName);
  const ext = path.extname(safeFileName).toLowerCase();
  const mimeType = EXT_TO_MIME[ext] || 'image/webp';
  return { fullPath, safeFileName, mimeType };
}

async function streamToBuffer(stream, maxBytes = MAX_UPLOAD_BYTES) {
  const chunks = [];
  let totalBytes = 0;

  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      const err = new Error('Ảnh vượt quá giới hạn đọc 8 MB.');
      err.status = 400;
      throw err;
    }
    chunks.push(buf);
  }

  return Buffer.concat(chunks);
}

async function storeReceiptBuffer({ tripCode, folderId, fileName, mimeType, buffer }) {
  if (folderId) {
    try {
      const uploaded = await uploadImageBuffer({
        buffer,
        mimeType,
        fileName,
        folderId,
      });
      return {
        ...uploaded,
        storage: 'drive',
        viewUrl: buildImageViewUrl(tripCode, uploaded.fileId),
      };
    } catch {
      // Fallback lưu nội bộ nếu Drive chưa sẵn sàng hoặc hết dung lượng
    }
  }
  const localSaved = await saveLocalReceipt({
    tripCode,
    fileName,
    mimeType,
    buffer,
  });
  return {
    ...localSaved,
    viewUrl: buildImageViewUrl(tripCode, localSaved.fileId),
  };
}

async function loadStoredReceiptBuffer(tripCode, fileId) {
  const localInfo = resolveLocalReceiptPath(tripCode, fileId);
  if (localInfo) {
    let buffer;
    try {
      buffer = await fsp.readFile(localInfo.fullPath);
    } catch {
      const err = new Error('Không tìm thấy ảnh hóa đơn đã lưu.');
      err.status = 404;
      throw err;
    }
    return {
      fileId,
      name: localInfo.safeFileName,
      mimeType: localInfo.mimeType,
      size: buffer.length,
      storage: 'local',
      buffer,
    };
  }

  const imageMeta = await getImageStream(fileId);
  const buffer = await streamToBuffer(imageMeta.stream);
  return {
    fileId,
    name: imageMeta.name,
    mimeType: imageMeta.mimeType,
    size: imageMeta.size ?? buffer.length,
    storage: 'drive',
    buffer,
  };
}

async function removeStoredReceiptFile(tripCode, folderId, fileId) {
  const cleanId = String(fileId || '').trim();
  if (!cleanId) return false;
  const localInfo = resolveLocalReceiptPath(tripCode, cleanId);
  if (localInfo) {
    try {
      await fsp.unlink(localInfo.fullPath);
      return true;
    } catch (err) {
      if (err?.code === 'ENOENT') return false;
      throw err;
    }
  }
  const result = await deleteFileInFolder(cleanId, folderId);
  return Boolean(result?.ok);
}

function collectReferencedReceiptIds(tripData) {
  const used = new Set();
  const bills = Array.isArray(tripData?.bills) ? tripData.bills : [];
  for (const bill of bills) {
    if (Array.isArray(bill?.receipt_file_ids)) {
      for (const id of bill.receipt_file_ids) {
        const clean = String(id || '').trim();
        if (clean) used.add(clean);
      }
    }
    const single = String(bill?.receipt_file_id || '').trim();
    if (single) used.add(single);
  }
  return used;
}

const router = Router();

router.post(
  '/code/:code/upload',
  loadTripByCode,
  requireTripEdit,
  handleReceiptUpload,
  async (req, res, next) => {
    try {
      const files = [
        ...(Array.isArray(req.files?.images) ? req.files.images : []),
        ...(Array.isArray(req.files?.image) ? req.files.image : []),
      ].filter((f) => f && f.buffer && f.buffer.length > 0);

      if (files.length === 0) {
        return res.status(400).json({ error: 'Vui lòng chọn ảnh hóa đơn cần lưu.' });
      }
      if (files.length > MAX_RECEIPT_IMAGES) {
        return res.status(400).json({ error: `Tối đa ${MAX_RECEIPT_IMAGES} ảnh cho mỗi hóa đơn.` });
      }

      const tripCode = req.trip.index.trip_code;
      const folderId = req.trip.record.drive_folder_id;
      const storedFiles = await Promise.all(
        files.map((file, idx) =>
          storeReceiptBuffer({
            tripCode,
            folderId,
            fileName: buildReceiptFileName(file.mimetype, idx, files.length),
            mimeType: file.mimetype,
            buffer: file.buffer,
          })
        )
      );

      return res.json({
        ok: true,
        drive_file: storedFiles[0] || null,
        drive_files: storedFiles,
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  '/code/:code/cleanup',
  loadTripByCode,
  requireTripEdit,
  async (req, res, next) => {
    try {
      const rawIds = Array.isArray(req.body?.file_ids) ? req.body.file_ids : [];
      const fileIds = Array.from(
        new Set(rawIds.map((id) => String(id || '').trim()).filter(Boolean))
      ).slice(0, MAX_RECEIPT_IMAGES);

      if (fileIds.length === 0) {
        return res.json({ ok: true, deleted: [] });
      }

      const tripCode = req.trip.index.trip_code;
      const folderId = req.trip.record.drive_folder_id;
      const referenced = collectReferencedReceiptIds(req.trip.data);
      const candidates = fileIds.filter((id) => !referenced.has(id));

      const deleted = [];
      await Promise.all(
        candidates.map(async (id) => {
          try {
            const ok = await removeStoredReceiptFile(tripCode, folderId, id);
            if (ok) deleted.push(id);
          } catch {
            // Bỏ qua lỗi xóa từng file riêng lẻ
          }
        })
      );

      return res.json({ ok: true, deleted });
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  '/code/:code/scan',
  loadTripByCode,
  requireTripEdit,
  handleReceiptUpload,
  async (req, res, next) => {
    try {
      const files = [
        ...(Array.isArray(req.files?.images) ? req.files.images : []),
        ...(Array.isArray(req.files?.image) ? req.files.image : []),
      ].filter((f) => f && f.buffer && f.buffer.length > 0);

      if (files.length === 0) {
        return res.status(400).json({ error: 'Vui lòng chọn ảnh hóa đơn cần quét.' });
      }
      if (files.length > MAX_RECEIPT_IMAGES) {
        return res.status(400).json({ error: `Tối đa ${MAX_RECEIPT_IMAGES} ảnh cho mỗi hóa đơn.` });
      }

      const tier = req.body?.tier === 'pro' ? 'pro' : 'default';
      const shouldUpload = req.body?.upload_to_drive !== 'false';
      const tripCode = req.trip.index.trip_code;
      const folderId = req.trip.record.drive_folder_id;
      const requestStart = Date.now();
      let uploadMs = 0;
      let ocrMs = 0;

      const uploadTask = shouldUpload
        ? (async () => {
            const uploadStart = Date.now();
            try {
              return await Promise.all(
                files.map((file, idx) =>
                  storeReceiptBuffer({
                    tripCode,
                    folderId,
                    fileName: buildReceiptFileName(file.mimetype, idx, files.length),
                    mimeType: file.mimetype,
                    buffer: file.buffer,
                  })
                )
              );
            } finally {
              uploadMs = Date.now() - uploadStart;
            }
          })()
        : Promise.resolve([]);

      const scanTask = (async () => {
        const ocrStart = Date.now();
        try {
          return await parseReceiptImage({
            images: files.map((file) => ({
              buffer: file.buffer,
              mimeType: file.mimetype,
            })),
            tier,
          });
        } finally {
          ocrMs = Date.now() - ocrStart;
        }
      })();

      const [storedFiles, scan] = await Promise.all([uploadTask, scanTask]);
      const totalMs = Date.now() - requestStart;
      console.log(
        `[receipt-scan] code=${tripCode} images=${files.length} model=${scan.model} upload=${uploadMs}ms ocr=${ocrMs}ms total=${totalMs}ms`
      );

      return res.json({
        ok: true,
        drive_file: storedFiles[0] || null,
        drive_files: storedFiles,
        scan,
        timings_ms: { uploadMs, ocrMs, totalMs },
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  '/code/:code/rescan',
  loadTripByCode,
  requireTripEdit,
  async (req, res, next) => {
    try {
      const rawIds = Array.isArray(req.body?.file_ids) ? req.body.file_ids : [];
      const fileIds = Array.from(
        new Set(rawIds.map((id) => String(id || '').trim()).filter(Boolean))
      );
      if (fileIds.length === 0) {
        return res.status(400).json({ error: 'Thiếu danh sách mã file ảnh hóa đơn.' });
      }
      if (fileIds.length > MAX_RECEIPT_IMAGES) {
        return res.status(400).json({ error: `Tối đa ${MAX_RECEIPT_IMAGES} ảnh cho mỗi hóa đơn.` });
      }

      const tier = req.body?.tier === 'default' ? 'default' : 'pro';
      const tripCode = req.trip.index.trip_code;
      const requestStart = Date.now();

      const fetchStart = Date.now();
      const loaded = await Promise.all(
        fileIds.map((id) => loadStoredReceiptBuffer(tripCode, id))
      );
      const uploadMs = Date.now() - fetchStart;

      const ocrStart = Date.now();
      const scan = await parseReceiptImage({
        images: loaded.map((item) => ({
          buffer: item.buffer,
          mimeType: item.mimeType,
        })),
        tier,
      });
      const ocrMs = Date.now() - ocrStart;
      const totalMs = Date.now() - requestStart;
      console.log(
        `[receipt-scan] code=${tripCode} images=${loaded.length} model=${scan.model} upload=${uploadMs}ms ocr=${ocrMs}ms total=${totalMs}ms`
      );

      const driveFiles = loaded.map((item) => ({
        fileId: item.fileId,
        name: item.name,
        mimeType: item.mimeType,
        size: item.size,
        storage: item.storage,
        viewUrl: buildImageViewUrl(tripCode, item.fileId),
      }));

      return res.json({
        ok: true,
        drive_file: driveFiles[0] || null,
        drive_files: driveFiles,
        scan,
        timings_ms: { uploadMs, ocrMs, totalMs },
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.post(
  '/code/:code/rescan/:fileId',
  loadTripByCode,
  requireTripEdit,
  async (req, res, next) => {
    try {
      const fileId = String(req.params.fileId || '').trim();
      if (!fileId) {
        return res.status(400).json({ error: 'Thiếu mã file ảnh hóa đơn.' });
      }

      const tier = req.body?.tier === 'default' ? 'default' : 'pro';
      const tripCode = req.trip.index.trip_code;
      const requestStart = Date.now();

      const fetchStart = Date.now();
      const loaded = await loadStoredReceiptBuffer(tripCode, fileId);
      const uploadMs = Date.now() - fetchStart;

      const ocrStart = Date.now();
      const scan = await parseReceiptImage({
        images: [{ buffer: loaded.buffer, mimeType: loaded.mimeType }],
        tier,
      });
      const ocrMs = Date.now() - ocrStart;
      const totalMs = Date.now() - requestStart;
      console.log(
        `[receipt-scan] code=${tripCode} images=1 model=${scan.model} upload=${uploadMs}ms ocr=${ocrMs}ms total=${totalMs}ms`
      );

      const driveFile = {
        fileId: loaded.fileId,
        name: loaded.name,
        mimeType: loaded.mimeType,
        size: loaded.size,
        storage: loaded.storage,
        viewUrl: buildImageViewUrl(tripCode, loaded.fileId),
      };

      return res.json({
        ok: true,
        drive_file: driveFile,
        drive_files: [driveFile],
        scan,
        timings_ms: { uploadMs, ocrMs, totalMs },
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.get('/code/:code/image/:fileId', loadTripByCode, async (req, res, next) => {
  try {
    const fileId = String(req.params.fileId || '').trim();
    if (!fileId) {
      return res.status(400).json({ error: 'Thiếu mã file ảnh.' });
    }

    const localInfo = resolveLocalReceiptPath(req.trip.index.trip_code, fileId);
    if (localInfo) {
      let stat;
      try {
        stat = await fsp.stat(localInfo.fullPath);
      } catch {
        return res.status(404).json({ error: 'Không tìm thấy ảnh hóa đơn.' });
      }
      res.setHeader('Content-Type', localInfo.mimeType);
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.setHeader('Content-Length', String(stat.size));
      const readStream = fs.createReadStream(localInfo.fullPath);
      readStream.on('error', (err) => {
        if (!res.headersSent) next(err);
        else res.destroy(err);
      });
      readStream.pipe(res);
      return;
    }

    const imageMeta = await getImageStream(fileId);
    res.setHeader('Content-Type', imageMeta.mimeType || 'image/webp');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    if (imageMeta.size) {
      res.setHeader('Content-Length', String(imageMeta.size));
    }

    imageMeta.stream.on('error', (streamErr) => {
      if (!res.headersSent) {
        next(streamErr);
      } else {
        res.destroy(streamErr);
      }
    });
    imageMeta.stream.pipe(res);
  } catch (err) {
    return next(err);
  }
});

export default router;
