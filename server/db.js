// Persistent storage: SQLite (via sql.js / WebAssembly — no native build tools needed on Windows).
// The database lives in memory while the server runs and is written to data/cargo.db after every change.
import fs from 'node:fs';
import initSqlJs from 'sql.js';
import { DB_FILE } from './config.js';

let SQL;
let db;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS datasets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  business_category TEXT,
  scope_class TEXT,            -- DOMESTIC | INTERNATIONAL | MIXED | NOT_APPLICABLE
  period_year INTEGER,
  period_month INTEGER,
  data_source TEXT,
  source_file TEXT,
  stored_file TEXT,
  file_sha256 TEXT,
  sheet_name TEXT,
  upload_date TEXT,
  validation_status TEXT,      -- PASSED | PASSED_WITH_WARNINGS | FAILED
  status TEXT,                 -- ACTIVE | ARCHIVED | INCOMPATIBLE
  structure_family TEXT,       -- FLOWN_AWB_LEG | UNSUPPORTED
  row_count INTEGER,
  imported_rows INTEGER,
  column_mapping TEXT,
  header_list TEXT,
  usd_rate REAL,
  notes TEXT,
  summary TEXT
);
CREATE TABLE IF NOT EXISTS records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dataset_id INTEGER NOT NULL,
  src_row INTEGER NOT NULL,
  awb TEXT, booking_date TEXT, flown_date TEXT, flight_no TEXT, ac_type TEXT,
  origin TEXT, destination TEXT, agent_name TEXT, agent_code TEXT, agent_type TEXT,
  product TEXT, commodity TEXT, pieces REAL, chargeable_weight REAL, actual_gross_weight REAL,
  basic_fare_raw REAL, rate REAL, discount REAL, total_revenue REAL, usd_rate REAL,
  itinerary TEXT, route TEXT, status_route_src TEXT, promo_code TEXT, status TEXT,
  extras TEXT, flags INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_records_ds ON records(dataset_id);
CREATE TABLE IF NOT EXISTS issues (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dataset_id INTEGER NOT NULL,
  severity TEXT, code TEXT, message TEXT, count INTEGER, sample TEXT
);
CREATE TABLE IF NOT EXISTS status_route_map (
  route TEXT PRIMARY KEY, status TEXT NOT NULL, note TEXT, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS airport_override (
  iata TEXT PRIMARY KEY, name TEXT, city TEXT, country TEXT, lat REAL, lon REAL, note TEXT
);
`;

export async function openDb() {
  if (db) return db;
  SQL = await initSqlJs();
  if (fs.existsSync(DB_FILE)) {
    db = new SQL.Database(fs.readFileSync(DB_FILE));
  } else {
    db = new SQL.Database();
  }
  db.run(SCHEMA);
  return db;
}

export function getDb() {
  if (!db) throw new Error('Database not opened');
  return db;
}

let saveTimer = null;
export function persist() {
  const data = db.export();
  const tmp = DB_FILE + '.tmp';
  fs.writeFileSync(tmp, Buffer.from(data));
  fs.renameSync(tmp, DB_FILE);
}
export function persistSoon() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persist, 300);
}

export function all(sql, params = []) {
  const stmt = db.prepare(sql);
  try {
    stmt.bind(params);
    const out = [];
    while (stmt.step()) out.push(stmt.getAsObject());
    return out;
  } finally {
    stmt.free();
  }
}
export function one(sql, params = []) {
  return all(sql, params)[0] || null;
}
export function run(sql, params = []) {
  db.run(sql, params);
  return { lastId: one('SELECT last_insert_rowid() AS id').id, changes: db.getRowsModified() };
}
