import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const SERVER_ROOT = path.resolve(__dirname, '../..');
export const WORKSPACE_ROOT = path.resolve(SERVER_ROOT, '..');

const envPath = path.join(WORKSPACE_ROOT, '.env');
try {
  if (fs.existsSync(envPath)) {
    process.loadEnvFile(envPath);
  }
} catch {}

export const PORT = process.env.PORT || 5000;
export const RAW_CORS_ORIGIN = process.env.CORS_ORIGIN || '*';
export const CORS_ORIGIN =
  RAW_CORS_ORIGIN === '*'
    ? '*'
    : RAW_CORS_ORIGIN.split(',')
        .map((s) => s.trim().replace(/\/+$/, ''))
        .filter(Boolean);
export const CLIENT_DIST_PATH = path.resolve(WORKSPACE_ROOT, 'client/dist');
