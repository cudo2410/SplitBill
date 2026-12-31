import { Router } from 'express';
import multer from 'multer';
import { loadTripByCode, requireTripEdit } from '../middleware/tripAccess.js';
import { uploadImageBuffer, getImageStream } from '../services/drive.js';
import { parseReceiptImage } from '../services/gemini.js';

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

function buildImageViewUrl(tripCode, fileId) {
  return `/api/receipts/code/${encodeURIComponent(tripCode)}/image/${encodeURIComponent(fileId)}`;
}

async function streamToBuffer(stream, maxBytes = MAX_UPLOAD_BYTES) {
  const chunks = [];
  let totalBytes = 0;

  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      const err = new Error('Ảnh trên Google Drive vượt quá giới hạn đọc 8 MB.');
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

      let driveFile = null;
      if (shouldUpload && folderId) {
        const uploaded = await uploadImageBuffer({
          buffer: req.file.buffer,
          mimeType: req.file.mimetype,
          fileName: buildReceiptFileName(req.file.mimetype),
          folderId,
        });
        driveFile = {
          ...uploaded,
          viewUrl: buildImageViewUrl(tripCode, uploaded.fileId),
        };
      }

      const scan = await parseReceiptImage({
        buffer: req.file.buffer,
        mimeType: req.file.mimetype,
        tier,
      });

      return res.json({
        ok: true,
        drive_file: driveFile,
        scan,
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
        return res.status(400).json({ error: 'Thiếu mã file ảnh trên Google Drive.' });
      }

      const tier = req.body?.tier === 'default' ? 'default' : 'pro';
      const tripCode = req.trip.index.trip_code;
      const imageMeta = await getImageStream(fileId);
      const buffer = await streamToBuffer(imageMeta.stream);

      const scan = await parseReceiptImage({
        buffer,
        mimeType: imageMeta.mimeType,
        tier,
      });

      return res.json({
        ok: true,
        drive_file: {
          fileId,
          name: imageMeta.name,
          mimeType: imageMeta.mimeType,
          size: imageMeta.size ?? buffer.length,
          viewUrl: buildImageViewUrl(tripCode, fileId),
        },
        scan,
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
