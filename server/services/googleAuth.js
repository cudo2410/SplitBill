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

function parseJsonCredential(rawText, label) {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) {
    throw new Error(`Dữ liệu ${label} trống.`);
  }
  try {
    return JSON.parse(trimmed);
  } catch {
    try {
      const decoded = Buffer.from(trimmed, 'base64').toString('utf8');
      return JSON.parse(decoded);
    } catch {
      throw new Error(`${label} không phải JSON hợp lệ (hỗ trợ JSON thuần hoặc Base64).`);
    }
  }
}

export function loadServiceAccountCredentials() {
  if (config.serviceAccountJson) {
    const parsed = parseJsonCredential(config.serviceAccountJson, 'GOOGLE_SERVICE_ACCOUNT_JSON');
    if (typeof parsed?.private_key === 'string') {
      parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
    }
    return parsed;
  }
  if (!config.serviceAccountFile || !fs.existsSync(config.serviceAccountFile)) {
    throw new Error(
      'Không tìm thấy Service Account credential. Kiểm tra GOOGLE_SERVICE_ACCOUNT_JSON hoặc GOOGLE_SERVICE_ACCOUNT_FILE (/etc/secrets/...).'
    );
  }
  const raw = fs.readFileSync(config.serviceAccountFile, 'utf8');
  return parseJsonCredential(raw, 'File Service Account JSON');
}

export function loadOAuthClientCredentials() {
  const rawParsed = config.oauthClientJson
    ? parseJsonCredential(config.oauthClientJson, 'GOOGLE_OAUTH_CLIENT_JSON')
    : (() => {
        if (!config.oauthClientFile || !fs.existsSync(config.oauthClientFile)) {
          throw new Error(
            'Không tìm thấy Google OAuth Client credential. Kiểm tra GOOGLE_OAUTH_CLIENT_JSON hoặc GOOGLE_OAUTH_CLIENT_FILE (/etc/secrets/...).'
          );
        }
        return parseJsonCredential(
          fs.readFileSync(config.oauthClientFile, 'utf8'),
          'File Google OAuth Client JSON'
        );
      })();

  const cfg = rawParsed.web || rawParsed.installed;
  if (!cfg?.client_id || !cfg?.client_secret) {
    throw new Error('Google OAuth Client JSON thiếu client_id hoặc client_secret.');
  }
  return {
    clientId: cfg.client_id,
    clientSecret: cfg.client_secret,
  };
}

function getGoogleAuth() {
  if (cachedAuth) return cachedAuth;

  if (config.serviceAccountJson) {
    const credentials = loadServiceAccountCredentials();
    cachedAuth = new google.auth.GoogleAuth({
      credentials,
      scopes: SCOPES,
    });
    return cachedAuth;
  }

  if (!config.serviceAccountFile || !fs.existsSync(config.serviceAccountFile)) {
    throw new Error(
      'Không tìm thấy file Service Account JSON. Kiểm tra GOOGLE_SERVICE_ACCOUNT_JSON hoặc GOOGLE_SERVICE_ACCOUNT_FILE.'
    );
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
    const parsed = loadServiceAccountCredentials();
    return typeof parsed?.client_email === 'string' ? parsed.client_email : null;
  } catch {
    return null;
  }
}
