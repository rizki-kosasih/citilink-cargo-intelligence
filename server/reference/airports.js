import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { all } from '../db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REF = JSON.parse(fs.readFileSync(path.join(__dirname, 'airports.json'), 'utf8'));
export const AIRPORT_SOURCE = REF.source;

let cache = null;
export function airportTable() {
  if (cache) return cache;
  const t = { ...REF.airports };
  try {
    for (const o of all('SELECT * FROM airport_override')) {
      t[o.iata] = { name: o.name, city: o.city || '', country: o.country, countryName: o.country, lat: o.lat, lon: o.lon, manual: true, note: o.note };
    }
  } catch { /* db not ready */ }
  cache = t;
  return t;
}
export function invalidateAirports() { cache = null; }
export function airport(code) { return airportTable()[code] || null; }
export const HOME_COUNTRY = 'ID';
