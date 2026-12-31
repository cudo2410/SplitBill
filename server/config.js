import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '..');

function resolveFromRoot(targetPath) {
  if (!targetPath) return '';
  return path.isAbsolute(targetPath) ? targetPath : path.resolve(ROOT_DIR, targetPath);
}

const port = Number.parseInt(process.env.PORT || '3000', 10) || 3000;
const baseUrl = (process.env.BASE_URL || `http://localhost:${port}`).replace(/\/+$/, '');

export const config = {
  port,
  baseUrl,
  sessionSecret: process.env.SESSION_SECRET || 'dev-session-secret-change-me',
  serviceAccountFile: resolveFromRoot(
    process.env.GOOGLE_SERVICE_ACCOUNT_FILE || './chia-hoa-don-03bea2babbb1.json'
  ),
  oauthClientFile: resolveFromRoot(
    process.env.GOOGLE_OAUTH_CLIENT_FILE ||
      './client_secret_362318009978-c59sfs6iqncvpit5utk9iltrt6ieg3lk.apps.googleusercontent.com.json'
  ),
  spreadsheetId: (process.env.SPREADSHEET_ID || '').trim(),
  driveRootFolderId: (process.env.DRIVE_ROOT_FOLDER_ID || '').trim(),
  driveOAuthRefreshToken: (process.env.DRIVE_OAUTH_REFRESH_TOKEN || '').trim(),
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModelDefault: (process.env.GEMINI_MODEL_DEFAULT || 'gemini-3.5-flash-lite').trim(),
  geminiModelPro: (process.env.GEMINI_MODEL_PRO || 'gemini-4-neon').trim(),
};

export function getConfigStatus() {
  return {
    hasServiceAccountFile: Boolean(config.serviceAccountFile && fs.existsSync(config.serviceAccountFile)),
    hasOAuthClientFile: Boolean(config.oauthClientFile && fs.existsSync(config.oauthClientFile)),
    hasSpreadsheetId: Boolean(config.spreadsheetId),
    hasDriveRootFolderId: Boolean(config.driveRootFolderId),
    hasDriveOAuthRefreshToken: Boolean(config.driveOAuthRefreshToken),
    hasGeminiApiKey: Boolean(config.geminiApiKey),
  };
}
