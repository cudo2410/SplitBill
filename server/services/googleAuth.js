import fs from 'node:fs';
import { google } from 'googleapis';
import { config } from '../config.js';

const SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/drive',
];

let cachedAuth = null;
let cachedSheetsClient = null;
let cachedDriveClient = null;
let cachedDriveAuthMode = null;

export function loadOAuthClientCredentials() {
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

function getGoogleAuth() {
  if (cachedAuth) return cachedAuth;

  if (!config.serviceAccountFile || !fs.existsSync(config.serviceAccountFile)) {
    throw new Error('Không tìm thấy file Service Account JSON. Kiểm tra biến GOOGLE_SERVICE_ACCOUNT_FILE.');
  }

  cachedAuth = new google.auth.GoogleAuth({
    keyFile: config.serviceAccountFile,
    scopes: SCOPES,
  });

  return cachedAuth;
}

function getDriveOAuthClient() {
  const { clientId, clientSecret } = loadOAuthClientCredentials();
  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret);
  oauth2Client.setCredentials({
    refresh_token: config.driveOAuthRefreshToken,
  });
  return oauth2Client;
}

export function getDriveAuthMode() {
  return config.driveOAuthRefreshToken ? 'oauth_user' : 'service_account';
}

export function getSheetsClient() {
  if (!cachedSheetsClient) {
    cachedSheetsClient = google.sheets({
      version: 'v4',
      auth: getGoogleAuth(),
    });
  }
  return cachedSheetsClient;
}

export function getDriveClient() {
  const mode = getDriveAuthMode();
  if (!cachedDriveClient || cachedDriveAuthMode !== mode) {
    cachedDriveClient = google.drive({
      version: 'v3',
      auth: mode === 'oauth_user' ? getDriveOAuthClient() : getGoogleAuth(),
    });
    cachedDriveAuthMode = mode;
  }
  return cachedDriveClient;
}

export function getServiceAccountEmail() {
  try {
    if (!config.serviceAccountFile || !fs.existsSync(config.serviceAccountFile)) {
      return null;
    }
    const raw = fs.readFileSync(config.serviceAccountFile, 'utf8');
    const parsed = JSON.parse(raw);
    return typeof parsed.client_email === 'string' ? parsed.client_email : null;
  } catch {
    return null;
  }
}
