import crypto from 'node:crypto';
import fs from 'node:fs';
import { Router } from 'express';
import { google } from 'googleapis';
import { config } from '../config.js';
import { requireAuth } from '../middleware/auth.js';
import {
  findOrCreateGoogleAccount,
  registerPasswordAccount,
  authenticatePasswordAccount,
  toPublicAccount,
  updateAccountProfile,
} from '../services/accounts.js';

const router = Router();

const OAUTH_SCOPES = ['openid', 'email', 'profile'];

function getRedirectUri() {
  return `${config.baseUrl}/api/auth/google/callback`;
}

function loadOAuthCredentials() {
  if (!config.oauthClientFile || !fs.existsSync(config.oauthClientFile)) {
    throw new Error('Không tìm thấy file Google OAuth Client JSON. Kiểm tra GOOGLE_OAUTH_CLIENT_FILE.');
  }
  const raw = JSON.parse(fs.readFileSync(config.oauthClientFile, 'utf8'));
  const cfg = raw.web || raw.installed;
  if (!cfg?.client_id || !cfg?.client_secret) {
    throw new Error('File Google OAuth Client JSON thiếu client_id hoặc client_secret.');
  }
  return {
    clientId: cfg.client_id,
    clientSecret: cfg.client_secret,
  };
}

function createOAuth2Client() {
  const { clientId, clientSecret } = loadOAuthCredentials();
  return new google.auth.OAuth2(clientId, clientSecret, getRedirectUri());
}

function isSafeReturnTo(value) {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//');
}

router.get('/google', (req, res, next) => {
  try {
    const oauth2Client = createOAuth2Client();
    const state = crypto.randomBytes(16).toString('hex');
    req.session.oauthState = state;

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

  if (error) {
    return res.redirect('/login.html?auth_error=oauth_denied');
  }

  const expectedState = req.session?.oauthState;
  delete req.session.oauthState;

  if (!code || !state || !expectedState || String(state) !== String(expectedState)) {
    return res.redirect('/login.html?auth_error=invalid_state');
  }

  try {
    const oauth2Client = createOAuth2Client();
    const { tokens } = await oauth2Client.getToken(String(code));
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

router.post('/logout', (req, res) => {
  req.session = null;
  return res.json({ ok: true });
});

export default router;
