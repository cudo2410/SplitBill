import path from 'node:path';
import express from 'express';
import cookieSession from 'cookie-session';
import { config, ROOT_DIR, getConfigStatus } from './config.js';
import { attachAccount } from './middleware/auth.js';
import authRouter from './routes/auth.js';
import tripsRouter from './routes/trips.js';
import receiptsRouter from './routes/receipts.js';
import friendsRouter from './routes/friends.js';
import { getServiceAccountEmail } from './services/googleAuth.js';
import { checkSheetsHealth } from './services/sheets.js';
import { checkDriveHealth } from './services/drive.js';

const app = express();

app.set('trust proxy', 1);
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

app.use(
  cookieSession({
    name: 'splitbill_sid',
    keys: [config.sessionSecret],
    maxAge: 30 * 24 * 60 * 60 * 1000,
    httpOnly: true,
    sameSite: 'lax',
    secure: config.baseUrl.startsWith('https://'),
  })
);

// Chặn lập chỉ mục trực tiếp trên tên miền backend Render để tránh trùng lặp với splitbill.cudo.id.vn
app.use((req, res, next) => {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
  if (host.includes('.onrender.com')) {
    res.set('X-Robots-Tag', 'noindex, nofollow');
  }
  next();
});

app.get('/trips.html', (_req, res) => res.redirect('/?tab=trips'));
app.use(express.static(path.join(ROOT_DIR, 'public')));
app.get('/api/ping', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.status(200).json({ ok: true, ts: Date.now() });
});
app.use('/api', attachAccount);
app.use('/api/auth', authRouter);
app.use('/api/trips', tripsRouter);
app.use('/api/receipts', receiptsRouter);
app.use('/api/friends', friendsRouter);

app.get('/api/health', async (_req, res) => {
  const [sheets, drive] = await Promise.all([
    checkSheetsHealth().catch((err) => ({
      ok: false,
      reason: 'unexpected_error',
      message: err?.message || 'Lỗi không xác định khi kiểm tra Google Sheets.',
    })),
    checkDriveHealth().catch((err) => ({
      ok: false,
      reason: 'unexpected_error',
      message: err?.message || 'Lỗi không xác định khi kiểm tra Google Drive.',
    })),
  ]);

  res.status(200).json({
    status: sheets.ok && drive.ok ? 'ok' : 'degraded',
    timestamp: new Date().toISOString(),
    config: getConfigStatus(),
    serviceAccountEmail: getServiceAccountEmail(),
    checks: {
      sheets,
      drive,
    },
  });
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint không tồn tại.' });
});

app.use((err, req, res, _next) => {
  if (req.path.startsWith('/api')) {
    const status = err?.status || err?.statusCode || 500;
    return res.status(status).json({
      error: err?.message || 'Đã xảy ra lỗi máy chủ.',
    });
  }
  return res.status(500).send('Đã xảy ra lỗi máy chủ.');
});

app.listen(config.port, () => {
  const saEmail = getServiceAccountEmail();
  console.log(`SplitBill server đang chạy tại ${config.baseUrl}`);
  if (saEmail) {
    console.log(`Service Account Email: ${saEmail}`);
  } else {
    console.log('Chưa đọc được Service Account Email (kiểm tra GOOGLE_SERVICE_ACCOUNT_FILE).');
  }
});
