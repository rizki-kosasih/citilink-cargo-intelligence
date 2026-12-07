import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');
dotenv.config({ path: path.join(ROOT, '.env'), quiet: true });

export const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
export const DB_FILE = path.join(DATA_DIR, 'cargo.db');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
export const STAGING_DIR = path.join(DATA_DIR, 'staging');
export const SEED_DIR = path.join(DATA_DIR, 'seed');
export const CLIENT_DIST = path.join(ROOT, 'client', 'dist');
export const PORT = Number(process.env.PORT || 3000);

export const AI = {
  // Never exposed to the browser. Only read on the server.
  apiKey: process.env.ANTHROPIC_API_KEY || '',
  model: process.env.AI_MODEL || 'claude-sonnet-5-5',
  enabled: Boolean(process.env.ANTHROPIC_API_KEY),
};

for (const d of [DATA_DIR, UPLOAD_DIR, STAGING_DIR, SEED_DIR]) fs.mkdirSync(d, { recursive: true });
