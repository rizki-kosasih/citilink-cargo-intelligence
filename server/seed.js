import fs from 'node:fs';
import path from 'node:path';
import { SEED_DIR } from './config.js';
import { one } from './db.js';
import { analyzeFile, commitDataset } from './import/importer.js';

export function seedIfEmpty({ force = false, log = console.log } = {}) {
  const cfgPath = path.join(SEED_DIR, 'seed.json');
  if (!fs.existsSync(cfgPath)) return 0;
  const count = one('SELECT COUNT(*) AS n FROM datasets').n;
  if (count > 0 && !force) return 0;
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  let done = 0;
  for (const d of cfg.datasets) {
    const file = path.join(SEED_DIR, d.file);
    if (!fs.existsSync(file)) { log(`[seed] missing ${d.file} — skipped`); continue; }
    const t0 = Date.now();
    log(`[seed] importing ${d.file} … (first start only, may take up to a minute)`);
    const buf = fs.readFileSync(file);
    const a = analyzeFile(buf, d.file);
    const res = commitDataset({ buffer: buf, originalName: d.file, sheetName: a.sheetName, sheet: a.sheet, mapping: a.mapping, meta: { ...d, allowDuplicateFile: force } });
    log(`[seed] ${d.file}: dataset #${res.id} ${res.validationStatus}, ${res.summary.rows} rows, ${res.summary.uniqueAwb} AWB (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
    done++;
  }
  return done;
}
