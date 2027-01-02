import crypto from 'node:crypto';
import { Router } from 'express';
import { google } from 'googleapis';
import { config } from '../config.js';
import { requireAuth } from '../middleware/auth.js';
import { loadOAuthClientCredentials } from '../services/googleAuth.js';
import {
  findOrCreateGoogleAccount,
  registerPasswordAccount,
  authenticatePasswordAccount,
  toPublicAccount,
  updateAccountProfile,
  updateAccountPassword,
  updateAccountEmail,
} from '../services/accounts.js';
import { listSuggestedFriends } from '../services/trips.js';

const router = Router();

const OAUTH_SCOPES = ['openid', 'email', 'profile'];
const DRIVE_CONNECT_SCOPES = ['https://www.googleapis.com/auth/drive', 'email'];

function getRedirectUri() {
  return `${config.baseUrl}/api/auth/google/callback`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createOAuth2Client() {
  const { clientId, clientSecret } = loadOAuthClientCredentials();
  return new google.auth.OAuth2(clientId, clientSecret, getRedirectUri());
}

function isSafeReturnTo(value) {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//');
}

router.get('/drive-connect', requireAuth, (req, res, next) => {
  try {
    const oauth2Client = createOAuth2Client();
    const state = crypto.randomBytes(16).toString('hex');
    req.session.oauthState = state;
    req.session.oauthMode = 'drive_connect';

    const authUrl = oauth2Client.generateAuthUrl({
      access_type: 'offline',
      prompt: 'consent',
      scope: DRIVE_CONNECT_SCOPES,
      state,
    });

    return res.redirect(authUrl);
  } catch (err) {
    return next(err);
  }
});

router.get('/google', (req, res, next) => {
  try {
    const oauth2Client = createOAuth2Client();
    const state = crypto.randomBytes(16).toString('hex');
    req.session.oauthState = state;
    delete req.session.oauthMode;

    const returnTo = typeof req.query.returnTo === 'string' ? req.query.returnTo : '';
    if (isSafeReturnTo(returnTo)) {
      req.session.returnTo = returnTo;
    } else {
      delete req.session.returnTo;
    }

    const authUrl = oauth2Client.generateAuthUrl({
      access_type: 'online',
      prompt: 'select_account',
      scope: OAUTH_SCOPES,
      state,
    });

    return res.redirect(authUrl);
  } catch (err) {
    return next(err);
  }
});

router.get('/google/callback', async (req, res) => {
  const { code, state, error } = req.query;

  const expectedState = req.session?.oauthState;
  const oauthMode = req.session?.oauthMode;
  delete req.session.oauthState;
  delete req.session.oauthMode;

  if (error) {
    return res.redirect('/login.html?auth_error=oauth_denied');
  }

  if (!code || !state || !expectedState || String(state) !== String(expectedState)) {
    return res.redirect('/login.html?auth_error=invalid_state');
  }

  try {
    const oauth2Client = createOAuth2Client();
    const { tokens } = await oauth2Client.getToken(String(code));

    if (oauthMode === 'drive_connect') {
      if (!tokens.refresh_token) {
        return res
          .status(400)
          .type('html')
          .send(
            '<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Kết nối Drive</title></head><body style="font-family:sans-serif;max-width:640px;margin:40px auto;line-height:1.6"><h2>Không nhận được Refresh Token</h2><p>Google chưa trả về <code>refresh_token</code>. Hãy vào trang Quản lý quyền tài khoản Google, gỡ quyền ứng dụng SplitBill cũ rồi truy cập lại <code>/api/auth/drive-connect</code>.</p><p><a href="/">Về trang chủ</a></p></body></html>'
          );
      }

      const envLine = `DRIVE_OAUTH_REFRESH_TOKEN=${escapeHtml(tokens.refresh_token)}`;
      return res
        .status(200)
        .type('html')
        .send(
          `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Kết nối Google Drive thành công</title></head><body style="font-family:sans-serif;max-width:680px;margin:40px auto;line-height:1.6;padding:0 16px"><h2>Kết nối Google Drive thành công</h2><p>Dán dòng dưới đây vào file <code>.env</code> (KHÔNG commit file này), sau đó khởi động lại <code>npm start</code>:</p><textarea readonly rows="4" style="width:100%;font-family:monospace;padding:12px;border:1px solid #ccc;border-radius:8px">${envLine}</textarea><p><a href="/">Về trang chủ</a></p></body></html>`
        );
    }

    oauth2Client.setCredentials(tokens);

    const oauth2 = google.oauth2({ version: 'v2', auth: oauth2Client });
    const userInfoRes = await oauth2.userinfo.get();
    const { email, name, picture } = userInfoRes.data || {};

    if (!email) {
      return res.redirect('/login.html?auth_error=missing_email');
    }

    const account = await findOrCreateGoogleAccount({
      email,
      displayName: name || email.split('@')[0],
      avatarUrl: picture || '',
    });

    req.session.accountId = account.account_id;

    const returnTo = req.session?.returnTo;
    delete req.session.returnTo;

    return res.redirect(isSafeReturnTo(returnTo) ? returnTo : '/');
  } catch (err) {
    console.error('Google OAuth callback error:', err?.message || err);
    return res.redirect('/login.html?auth_error=callback_failed');
  }
});

router.post('/register', async (req, res, next) => {
  try {
    const { display_name, email, password, confirm_password, returnTo } = req.body || {};
    if (confirm_password !== undefined && String(password || '') !== String(confirm_password || '')) {
      return res.status(400).json({ error: 'Mật khẩu xác nhận không khớp.' });
    }

    const account = await registerPasswordAccount({
      displayName: display_name,
      email,
      password,
    });

    req.session.accountId = account.account_id;

    return res.status(201).json({
      ok: true,
      account: toPublicAccount(account),
      redirectTo: isSafeReturnTo(returnTo) ? returnTo : '/',
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password, returnTo } = req.body || {};
    const account = await authenticatePasswordAccount({ email, password });

    req.session.accountId = account.account_id;

    return res.json({
      ok: true,
      account: toPublicAccount(account),
      redirectTo: isSafeReturnTo(returnTo) ? returnTo : '/',
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/me', (req, res) => {
  return res.json({
    authenticated: Boolean(req.account),
    account: req.account ? toPublicAccount(req.account) : null,
    oauthRedirectUri: getRedirectUri(),
  });
});

router.get('/friends', requireAuth, async (req, res, next) => {
  try {
    const friends = await listSuggestedFriends(req.account);
    return res.json({ friends });
  } catch (err) {
    return next(err);
  }
});

router.put('/profile', requireAuth, async (req, res, next) => {
  try {
    const { display_name, bank_bin, bank_account, bank_owner } = req.body || {};
    const updated = await updateAccountProfile(req.account.account_id, {
      display_name,
      bank_bin,
      bank_account,
      bank_owner,
    });
    return res.json({
      ok: true,
      account: toPublicAccount(updated),
    });
  } catch (err) {
    return next(err);
  }
});

router.put('/password', requireAuth, async (req, res, next) => {
  try {
    const updated = await updateAccountPassword(req.account.account_id, req.body || {});
    return res.json({ ok: true, account: toPublicAccount(updated) });
  } catch (err) {
    return next(err);
  }
});

router.put('/email', requireAuth, async (req, res, next) => {
  try {
    const updated = await updateAccountEmail(req.account.account_id, req.body || {});
    return res.json({ ok: true, account: toPublicAccount(updated) });
  } catch (err) {
    return next(err);
  }
});

router.post('/logout', (req, res) => {
  req.session = null;
  return res.json({ ok: true });
});

export default router;
