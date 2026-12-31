import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { ROOT_DIR } from '../config.js';
import { loadTripByCode, requireTripEdit } from '../middleware/tripAccess.js';
import { uploadImageBuffer, getImageStream } from '../services/drive.js';
import { parseReceiptImage } from '../services/gemini.js';

const LOCAL_UPLOADS_DIR = path.join(ROOT_DIR, 'uploads', 'receipts');
const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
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

function handleSingleUpload(req, res, next) {
  upload.single('image')(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'Ảnh vượt quá dung lượng tối đa 8 MB.' });
    }
    const status = err.status || 400;
    return res.status(status).json({ error: err.message || 'Lỗi tải ảnh lên.' });
  });
}

function buildReceiptFileName(mimeType) {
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
  const ext = MIME_TO_EXT[mimeType] || '.webp';
  return `receipt_${stamp}${ext}`;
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

const router = Router();

router.post(
  '/code/:code/scan',
  loadTripByCode,
  requireTripEdit,
  handleSingleUpload,
  async (req, res, next) => {
    try {
      if (!req.file || !req.file.buffer) {
        return res.status(400).json({ error: 'Vui lòng chọn ảnh hóa đơn cần quét.' });
      }

      const tier = req.body?.tier === 'pro' ? 'pro' : 'default';
      const shouldUpload = req.body?.upload_to_drive !== 'false';
      const tripCode = req.trip.index.trip_code;
      const folderId = req.trip.record.drive_folder_id;
      const fileName = buildReceiptFileName(req.file.mimetype);
      const requestStart = Date.now();
      let uploadMs = 0;
      let ocrMs = 0;

      const uploadTask = shouldUpload
        ? (async () => {
            const uploadStart = Date.now();
            try {
              if (folderId) {
                try {
                  const uploaded = await uploadImageBuffer({
                    buffer: req.file.buffer,
                    mimeType: req.file.mimetype,
                    fileName,
                    folderId,
                  });
                  return {
                    ...uploaded,
                    storage: 'drive',
                    viewUrl: buildImageViewUrl(tripCode, uploaded.fileId),
                  };
                } catch {
                  // Fallback lưu nội bộ nếu tài khoản Service Account không có dung lượng Drive
                }
              }
              const localSaved = await saveLocalReceipt({
                tripCode,
                fileName,
                mimeType: req.file.mimetype,
                buffer: req.file.buffer,
              });
              return {
                ...localSaved,
                viewUrl: buildImageViewUrl(tripCode, localSaved.fileId),
              };
            } finally {
              uploadMs = Date.now() - uploadStart;
            }
          })()
        : Promise.resolve(null);

      const scanTask = (async () => {
        const ocrStart = Date.now();
        try {
          return await parseReceiptImage({
            buffer: req.file.buffer,
            mimeType: req.file.mimetype,
            tier,
          });
        } finally {
          ocrMs = Date.now() - ocrStart;
        }
      })();

      const [storedFile, scan] = await Promise.all([uploadTask, scanTask]);
      const totalMs = Date.now() - requestStart;
      console.log(
        `[receipt-scan] code=${tripCode} model=${scan.model} upload=${uploadMs}ms ocr=${ocrMs}ms total=${totalMs}ms`
      );

      return res.json({
        ok: true,
        drive_file: storedFile,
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
      let buffer;
      let mimeType;
      let name;
      let size;

      const requestStart = Date.now();
      let uploadMs = 0;
      const localInfo = resolveLocalReceiptPath(tripCode, fileId);
      if (localInfo) {
        try {
          buffer = await fsp.readFile(localInfo.fullPath);
        } catch {
          return res.status(404).json({ error: 'Không tìm thấy ảnh hóa đơn đã lưu.' });
        }
        mimeType = localInfo.mimeType;
        name = localInfo.safeFileName;
        size = buffer.length;
      } else {
        const fetchStart = Date.now();
        const imageMeta = await getImageStream(fileId);
        buffer = await streamToBuffer(imageMeta.stream);
        uploadMs = Date.now() - fetchStart;
        mimeType = imageMeta.mimeType;
        name = imageMeta.name;
        size = imageMeta.size ?? buffer.length;
      }

      const ocrStart = Date.now();
      const scan = await parseReceiptImage({ buffer, mimeType, tier });
      const ocrMs = Date.now() - ocrStart;
      const totalMs = Date.now() - requestStart;
      console.log(
        `[receipt-scan] code=${tripCode} model=${scan.model} upload=${uploadMs}ms ocr=${ocrMs}ms total=${totalMs}ms`
      );

      return res.json({
        ok: true,
        drive_file: {
          fileId,
          name,
          mimeType,
          size,
          storage: localInfo ? 'local' : 'drive',
          viewUrl: buildImageViewUrl(tripCode, fileId),
        },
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
