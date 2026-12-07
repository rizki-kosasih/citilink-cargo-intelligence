import { openDb } from '../db.js';
import { seedIfEmpty } from '../seed.js';
await openDb();
const force = process.argv.includes('--force');
const n = seedIfEmpty({ force });
console.log(n ? `Seeded ${n} dataset(s).` : 'Database already has datasets (use --force to re-import).');
