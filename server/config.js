import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '..');

const RENDER_SECRETS_DIR = '/etc/secrets';

function resolveFromRoot(targetPath) {
  if (!targetPath) return '';
  return path.isAbsolute(targetPath) ? targetPath : path.resolve(ROOT_DIR, targetPath);
}

function resolveCredentialFile(envPath, fallbackNames = []) {
  const candidates = [];
  const rawEnv = String(envPath || '').trim();

  if (rawEnv) {
    candidates.push(resolveFromRoot(rawEnv));
    const baseName = path.basename(rawEnv);
    if (baseName) {
      candidates.push(path.join(RENDER_SECRETS_DIR, baseName));
      candidates.push(path.join(ROOT_DIR, baseName));
    }
  }

  for (const name of fallbackNames) {
    candidates.push(path.join(ROOT_DIR, name));
    candidates.push(path.join(RENDER_SECRETS_DIR, name));
  }

  const seen = new Set();
  for (const candidate of candidates) {
    if (!candidate || seen.has(candidate)) continue;
    seen.add(candidate);
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return candidates[0] || '';
}

const port = Number.parseInt(process.env.PORT || '3000', 10) || 3000;
const baseUrl = (process.env.BASE_URL || `http://localhost:${port}`).replace(/\/+$/, '');

export const config = {
  port,
  baseUrl,
  sessionSecret: process.env.SESSION_SECRET || 'dev-session-secret-change-me',
  serviceAccountJson: (process.env.GOOGLE_SERVICE_ACCOUNT_JSON || '').trim(),
  oauthClientJson: (process.env.GOOGLE_OAUTH_CLIENT_JSON || '').trim(),
  serviceAccountFile: resolveCredentialFile(process.env.GOOGLE_SERVICE_ACCOUNT_FILE, [
    'service-account.json',
    'chia-hoa-don-03bea2babbb1.json',
  ]),
  oauthClientFile: resolveCredentialFile(process.env.GOOGLE_OAUTH_CLIENT_FILE, [
    'oauth-client.json',
    'client_secret_362318009978-c59sfs6iqncvpit5utk9iltrt6ieg3lk.apps.googleusercontent.com.json',
  ]),
  spreadsheetId: (process.env.SPREADSHEET_ID || '').trim(),
  driveRootFolderId: (process.env.DRIVE_ROOT_FOLDER_ID || '').trim(),
  driveOAuthRefreshToken: (process.env.DRIVE_OAUTH_REFRESH_TOKEN || '').trim(),
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModelDefault: (process.env.GEMINI_MODEL_DEFAULT || 'gemini-3.5-flash-lite').trim(),
  geminiModelPro: (process.env.GEMINI_MODEL_PRO || 'gemini-4-neon').trim(),
};

export function getConfigStatus() {
  return {
    hasServiceAccountFile: Boolean(
      config.serviceAccountJson || (config.serviceAccountFile && fs.existsSync(config.serviceAccountFile))
    ),
    hasOAuthClientFile: Boolean(
      config.oauthClientJson || (config.oauthClientFile && fs.existsSync(config.oauthClientFile))
    ),
    hasSpreadsheetId: Boolean(config.spreadsheetId),
    hasDriveRootFolderId: Boolean(config.driveRootFolderId),
    hasDriveOAuthRefreshToken: Boolean(config.driveOAuthRefreshToken),
    hasGeminiApiKey: Boolean(config.geminiApiKey),
  };
}
