// Regenerates the dataset-level part of docs/DATA_VALIDATION_REPORT.md from the database.
import fs from 'node:fs';
import path from 'node:path';
import { openDb } from '../db.js';
import { validationMarkdown } from '../validationReport.js';
import { ROOT } from '../config.js';
await openDb();
const file = path.join(ROOT, 'docs', 'DATA_VALIDATION_REPORT.md');
const md = fs.readFileSync(file, 'utf8');
const marker = '<!-- GENERATED:DATASETS -->';
const head = md.split(marker)[0];
fs.writeFileSync(file, `${head}${marker}\n\n_Generated ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC by \`npm run validation-report\`._\n\n${validationMarkdown()}\n`);
console.log('Updated', file);
