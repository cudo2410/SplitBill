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
  if (!cachedDriveClient) {
    cachedDriveClient = google.drive({
      version: 'v3',
      auth: getGoogleAuth(),
    });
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
