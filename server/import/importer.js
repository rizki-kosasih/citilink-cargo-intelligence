// Dataset import pipeline: parse -> map columns -> standardize -> validate -> (commit) store.
// Nothing is silently dropped: every source row becomes a record. Rows that cannot be used in
// analytics are flagged and excluded from aggregates, but remain visible and exportable.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { readWorkbook, listSheets, readSheet, toISODate, toNumber, toText } from './parser.js';
import { CANONICAL_FIELDS, autoMap, structureFamily } from './canonical.js';
import { parseItinerary } from './itinerary.js';
import { airportTable } from '../reference/airports.js';
import { all, getDb, run, persist } from '../db.js';
import { UPLOAD_DIR } from '../config.js';

export const FLAGS = {
  INVALID: 1,            // missing/invalid required field -> excluded from analytics
  DUPLICATE: 2,          // exact duplicate of another source row in same file -> excluded
  OUT_OF_PERIOD: 4,      // flown date outside reporting month (kept, included)
  UNKNOWN_AIRPORT: 8,    // airport code without coordinates (kept, included; not drawn on globe)
  ITINERARY_ISSUE: 16,   // itinerary unparseable or does not contain this leg
  STATUS_UNMAPPED: 32,   // Status Route missing / "0" in source
  ZERO_WEIGHT: 64,
  SPLIT_SAME_FLIGHT: 128,// same AWB appears more than once on the same flight & date (split pieces)
  BOOKING_AFTER_FLOWN: 256,
  CROSS_DATASET_DUP: 512 // same AWB+flight+date+leg+weight already present in another ACTIVE dataset -> excluded
};
export const EXCLUDE_MASK = FLAGS.INVALID | FLAGS.DUPLICATE | FLAGS.CROSS_DATASET_DUP;

const FIELD = Object.fromEntries(CANONICAL_FIELDS.map((f) => [f.key, f]));

export function analyzeFile(buffer, originalName, sheetName) {
  const wb = readWorkbook(buffer, originalName);
  const sheets = listSheets(wb);
  const chosen = sheetName && sheets.find((s) => s.name === sheetName) ? sheetName : sheets.sort((a, b) => b.rows - a.rows)[0].name;
  const sheet = readSheet(wb, chosen);
  const mapping = autoMap(sheet.headers);
  return { wb, sheets, sheetName: chosen, sheet, mapping };
}

function sha256(buf) { return crypto.createHash('sha256').update(buf).digest('hex'); }

/**
 * Standardize + validate. Returns records and an issue list. Pure (no DB writes).
 */
export function standardize(sheet, mapping, meta = {}) {
  const ap = airportTable();
  const { headers, rows, firstDataExcelRow, columnLetters } = sheet;
  const mappedIdx = new Set(Object.values(mapping).filter((v) => v !== null && v !== undefined));
  const issues = new Map();
  const issue = (severity, code, message, srcRow) => {
    let it = issues.get(code);
    if (!it) { it = { severity, code, message, count: 0, sample: [] }; issues.set(code, it); }
    it.count++;
    if (srcRow !== undefined && it.sample.length < 15) it.sample.push(srcRow);
  };
  const get = (row, key) => { const i = mapping[key]; return i === undefined || i === null ? null : row[i]; };

  const records = [];
  const seenFull = new Map();
  const awbFlightDate = new Map();
  const periodKey = meta.period_year && meta.period_month ? `${meta.period_year}-${String(meta.period_month).padStart(2, '0')}` : null;
  const unknownAirports = new Map();
  const usdRates = new Map();

  for (let r = 0; r < rows.length; r++) {
    const row = rows[r];
    const srcRow = firstDataExcelRow + r; // Excel row number for traceability
    let flags = 0;
    const rec = { src_row: srcRow };
    for (const f of CANONICAL_FIELDS) {
      const v = get(row, f.key);
      if (f.type === 'date') {
        const d = toISODate(v);
        if (v !== null && v !== '' && !d) { issue('ERROR', `BAD_DATE_${f.key}`, `Unparseable value in ${f.label}`, srcRow); }
        rec[f.key] = d;
      } else if (f.type === 'number') {
        const n = toNumber(v);
        if (!n.ok) issue('ERROR', `BAD_NUMBER_${f.key}`, `Non-numeric value in ${f.label}`, srcRow);
        rec[f.key] = n.value;
      } else if (f.type === 'iata') {
        const t = toText(v);
        rec[f.key] = t ? t.toUpperCase() : null;
      } else {
        rec[f.key] = toText(v);
      }
    }
    // extras: preserve every non-empty value of unmapped source columns
    const extras = {};
    for (let i = 0; i < headers.length; i++) {
      if (mappedIdx.has(i)) continue;
      const v = row[i];
      if (v !== null && v !== undefined && v !== '') extras[`${columnLetters[i]}:${headers[i]}`] = v;
    }
    rec.extras = Object.keys(extras).length ? JSON.stringify(extras) : null;

    // ---- required fields ----
    for (const k of ['awb', 'flown_date', 'origin', 'destination', 'chargeable_weight']) {
      if (rec[k] === null || rec[k] === undefined) { flags |= FLAGS.INVALID; issue('ERROR', `MISSING_${k}`, `Missing required field: ${FIELD[k].label} (row kept, excluded from KPIs)`, srcRow); }
    }
    for (const k of ['origin', 'destination']) {
      if (rec[k] && !/^[A-Z0-9]{3}$/.test(rec[k])) { flags |= FLAGS.INVALID; issue('ERROR', `BAD_IATA_${k}`, `Invalid airport code in ${FIELD[k].label}`, srcRow); }
      else if (rec[k] && !ap[rec[k]]) { flags |= FLAGS.UNKNOWN_AIRPORT; unknownAirports.set(rec[k], (unknownAirports.get(rec[k]) || 0) + 1); }
    }
    if (rec.chargeable_weight !== null && rec.chargeable_weight < 0) { flags |= FLAGS.INVALID; issue('ERROR', 'NEGATIVE_WEIGHT', 'Negative chargeable weight', srcRow); }
    if (rec.chargeable_weight === 0) { flags |= FLAGS.ZERO_WEIGHT; issue('INFO', 'ZERO_WEIGHT', 'Chargeable weight = 0 (kept; contributes 0 kg)', srcRow); }
    if (rec.total_revenue !== null && rec.total_revenue < 0) issue('WARNING', 'NEGATIVE_REVENUE', 'Negative revenue value', srcRow);
    if (rec.total_revenue === 0) issue('INFO', 'ZERO_REVENUE', 'Total revenue = 0', srcRow);
    if (mapping.total_revenue !== undefined && rec.total_revenue === null) issue('WARNING', 'MISSING_REVENUE', 'Revenue empty', srcRow);

    // ---- period ----
    if (periodKey && rec.flown_date && rec.flown_date.slice(0, 7) !== periodKey) { flags |= FLAGS.OUT_OF_PERIOD; issue('WARNING', 'OUT_OF_PERIOD', `Flown date outside reporting period ${periodKey} (kept)`, srcRow); }
    if (rec.booking_date && rec.flown_date && rec.booking_date > rec.flown_date) { flags |= FLAGS.BOOKING_AFTER_FLOWN; issue('WARNING', 'BOOKING_AFTER_FLOWN', 'Booking date later than flown date', srcRow); }

    // ---- itinerary / route ----
    if (rec.itinerary) {
      const segs = parseItinerary(rec.itinerary);
      if (!segs) { flags |= FLAGS.ITINERARY_ISSUE; issue('WARNING', 'ITINERARY_UNPARSEABLE', 'Itinerary text could not be parsed', srcRow); }
      else {
        if (!segs.some((s) => s.from === rec.origin && s.to === rec.destination)) { flags |= FLAGS.ITINERARY_ISSUE; issue('WARNING', 'LEG_NOT_IN_ITINERARY', 'Flight leg (origin-destination) not found in itinerary text; globe shows leg only', srcRow); }
        const ep = `${segs[0].from}-${segs[segs.length - 1].to}`;
        if (rec.route && rec.route !== ep) issue('INFO', 'ROUTE_ENDPOINT_MISMATCH', 'Route field differs from itinerary end points', srcRow);
        for (const s of segs) for (const c of [s.from, s.to]) if (!ap[c]) { flags |= FLAGS.UNKNOWN_AIRPORT; unknownAirports.set(c, (unknownAirports.get(c) || 0) + 1); }
      }
    } else if (mapping.itinerary !== undefined) {
      issue('INFO', 'ITINERARY_EMPTY', 'Itinerary empty: treated as direct leg', srcRow);
    }
    if (mapping.status_route_src !== undefined && (!rec.status_route_src || rec.status_route_src === '0')) { flags |= FLAGS.STATUS_UNMAPPED; issue('WARNING', 'STATUS_ROUTE_UNMAPPED', 'Status Route is empty or "0" in source (manual mapping available in Data Management)', srcRow); }
    if (rec.product === '0') issue('WARNING', 'PRODUCT_ZERO', 'Product value is "0" (placeholder in source)', srcRow);
    if (rec.usd_rate) usdRates.set(rec.usd_rate, (usdRates.get(rec.usd_rate) || 0) + 1);

    // ---- duplicates ----
    const fullKey = JSON.stringify(row);
    if (seenFull.has(fullKey)) { flags |= FLAGS.DUPLICATE; issue('WARNING', 'EXACT_DUPLICATE', `Exact duplicate of source row ${seenFull.get(fullKey)} (kept, excluded from KPIs)`, srcRow); }
    else seenFull.set(fullKey, srcRow);
    const afd = `${rec.awb}|${rec.flight_no}|${rec.flown_date}|${rec.origin}|${rec.destination}`;
    if (awbFlightDate.has(afd) && !(flags & FLAGS.DUPLICATE)) {
      flags |= FLAGS.SPLIT_SAME_FLIGHT; records[awbFlightDate.get(afd)].flags |= FLAGS.SPLIT_SAME_FLIGHT;
      issue('INFO', 'SPLIT_SAME_FLIGHT', 'Same AWB on the same flight/date more than once (split pieces; both kept and counted)', srcRow);
    } else if (!awbFlightDate.has(afd)) awbFlightDate.set(afd, records.length);

    rec.flags = flags;
    records.push(rec);
  }

  // ---- AWB-level checks ----
  const awbAgg = new Map();
  for (const rec of records) {
    if (!rec.awb) continue;
    let a = awbAgg.get(rec.awb);
    if (!a) { a = { n: 0, bf: 0, agents: new Set(), rows: [] }; awbAgg.set(rec.awb, a); }
    a.n++; if (rec.basic_fare_raw !== null && rec.basic_fare_raw !== undefined) a.bf++;
    if (rec.agent_name) a.agents.add(rec.agent_name);
    if (a.rows.length < 3) a.rows.push(rec.src_row);
  }
  let multiAgent = 0, bfNone = 0, bfMulti = 0, multiLeg = 0;
  for (const [, a] of awbAgg) {
    if (a.agents.size > 1) { multiAgent++; issue('WARNING', 'AWB_MULTIPLE_AGENTS', 'AWB has more than one agent across legs (AWB attributed to agent on the basic_fare row)', a.rows[0]); }
    if (mapping.basic_fare_raw !== undefined) {
      if (a.bf === 0) { bfNone++; issue('WARNING', 'AWB_NO_BASIC_FARE', 'AWB has no basic_fare value on any leg (AWB weight falls back to max chargeable weight)', a.rows[0]); }
      if (a.bf > 1) { bfMulti++; issue('WARNING', 'AWB_MULTI_BASIC_FARE', 'AWB has basic_fare on more than one leg (AWB weight uses the max value, counted once)', a.rows[0]); }
    }
    if (a.n > 1) multiLeg++;
  }
  // empty mapped columns
  for (const f of CANONICAL_FIELDS) {
    const i = mapping[f.key];
    if (i === undefined || i === null) continue;
    if (records.every((r) => r[f.key] === null || r[f.key] === undefined)) issue('INFO', `EMPTY_COLUMN_${f.key}`, `Column "${headers[i]}" (${f.label}) is completely empty`);
  }
  for (const f of CANONICAL_FIELDS) {
    if (mapping[f.key] === undefined || mapping[f.key] === null) issue('INFO', `NOT_IN_SOURCE_${f.key}`, `${f.label}: not present in this workbook`);
  }
  if (usdRates.size > 1) issue('WARNING', 'MULTIPLE_USD_RATES', `More than one USD exchange rate in dataset: ${[...usdRates.keys()].join(', ')}`);
  for (const [code, n] of unknownAirports) issue('WARNING', `UNKNOWN_AIRPORT_${code}`, `Airport ${code} has no reference coordinates (${n} occurrences). Add it under Data Management → Airport mapping; it is NOT guessed.`);

  const flownMonths = new Map();
  for (const r of records) if (r.flown_date) { const k = r.flown_date.slice(0, 7); flownMonths.set(k, (flownMonths.get(k) || 0) + 1); }
  const dominant = [...flownMonths.entries()].sort((a, b) => b[1] - a[1])[0];
  const summary = {
    rows: records.length,
    uniqueAwb: awbAgg.size,
    awbWithMultipleLegs: multiLeg,
    awbMultiAgent: multiAgent,
    awbNoBasicFare: bfNone,
    awbMultiBasicFare: bfMulti,
    sumChargeableWeightRows: round(records.reduce((s, r) => s + (r.flags & EXCLUDE_MASK ? 0 : r.chargeable_weight || 0), 0)),
    sumBasicFareRaw: round(records.reduce((s, r) => s + (r.flags & EXCLUDE_MASK ? 0 : r.basic_fare_raw || 0), 0)),
    sumRevenue: round(records.reduce((s, r) => s + (r.flags & EXCLUDE_MASK ? 0 : r.total_revenue || 0), 0)),
    usdRates: Object.fromEntries(usdRates),
    flownMonths: Object.fromEntries(flownMonths),
    suggestedPeriod: dominant ? { year: Number(dominant[0].slice(0, 4)), month: Number(dominant[0].slice(5, 7)) } : null,
    flownDateRange: records.length ? [min(records.map((r) => r.flown_date)), max(records.map((r) => r.flown_date))] : null,
    excludedRows: records.filter((r) => r.flags & EXCLUDE_MASK).length,
    unknownAirports: Object.fromEntries(unknownAirports),
  };
  const issueList = [...issues.values()].sort((a, b) => sevRank(a.severity) - sevRank(b.severity) || b.count - a.count);
  const hasError = issueList.some((i) => i.severity === 'ERROR');
  const hasWarn = issueList.some((i) => i.severity === 'WARNING');
  return { records, issues: issueList, summary, validationStatus: hasError ? 'PASSED_WITH_ERRORS' : hasWarn ? 'PASSED_WITH_WARNINGS' : 'PASSED' };
}

const sevRank = (s) => ({ ERROR: 0, WARNING: 1, INFO: 2 }[s] ?? 3);
const round = (n) => Math.round(n * 100) / 100;
const min = (a) => a.filter(Boolean).sort()[0] || null;
const max = (a) => a.filter(Boolean).sort().slice(-1)[0] || null;

/** Mark rows that duplicate rows already present in another ACTIVE dataset. */
function crossDatasetCheck(records, issues) {
  const existing = new Set(all(`SELECT r.awb, r.flight_no, r.flown_date, r.origin, r.destination, r.chargeable_weight AS cw
    FROM records r JOIN datasets d ON d.id=r.dataset_id WHERE d.status='ACTIVE'`).map((x) => `${x.awb}|${x.flight_no}|${x.flown_date}|${x.origin}|${x.destination}|${x.cw === null ? '' : Number(x.cw)}`));
  if (!existing.size) return 0;
  let n = 0; const sample = [];
  for (const r of records) {
    const k = `${r.awb}|${r.flight_no}|${r.flown_date}|${r.origin}|${r.destination}|${r.chargeable_weight === null ? '' : Number(r.chargeable_weight)}`;
    if (existing.has(k)) { r.flags |= FLAGS.CROSS_DATASET_DUP; n++; if (sample.length < 15) sample.push(r.src_row); }
  }
  if (n) issues.unshift({ severity: 'WARNING', code: 'CROSS_DATASET_DUPLICATE', message: 'Rows already present in another active dataset (same AWB, flight, date, leg and weight). Kept but excluded from KPIs to prevent double counting.', count: n, sample });
  return n;
}

/**
 * Commit an analyzed file into the database.
 * meta: { name, business_category, scope_class, period_year, period_month, data_source, notes }
 */
export function commitDataset({ buffer, originalName, sheetName, sheet, mapping, meta }) {
  const family = structureFamily(mapping);
  const std = standardize(sheet, mapping, meta);
  if (family === 'FLOWN_AWB_LEG' && crossDatasetCheck(std.records, std.issues)) {
    std.summary.excludedRows = std.records.filter((r) => r.flags & EXCLUDE_MASK).length;
    if (std.validationStatus === 'PASSED') std.validationStatus = 'PASSED_WITH_WARNINGS';
  }
  const hash = sha256(buffer);
  const dup = all(`SELECT id, name FROM datasets WHERE file_sha256=? AND status!='ARCHIVED'`, [hash]);
  if (dup.length && !meta.allowDuplicateFile) {
    const e = new Error(`This exact file is already imported as dataset #${dup[0].id} "${dup[0].name}". Archive it first or confirm re-import.`);
    e.status = 409; throw e;
  }
  const usdValues = Object.keys(std.summary.usdRates).map(Number);
  const status = family === 'FLOWN_AWB_LEG' ? 'ACTIVE' : 'INCOMPATIBLE';
  const db = getDb();
  db.run('BEGIN');
  try {
    const { lastId } = run(`INSERT INTO datasets (name,business_category,scope_class,period_year,period_month,data_source,source_file,sheet_name,upload_date,validation_status,status,structure_family,row_count,imported_rows,column_mapping,header_list,usd_rate,notes,summary,file_sha256)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, [
      meta.name, meta.business_category || 'Flown Cargo', meta.scope_class || 'MIXED', meta.period_year || null, meta.period_month || null,
      meta.data_source || 'Citilink Cargo system export', originalName, sheetName, new Date().toISOString(),
      family === 'FLOWN_AWB_LEG' ? std.validationStatus : 'FAILED', status, family, sheet.rows.length, std.records.length,
      JSON.stringify(Object.fromEntries(Object.entries(mapping).map(([k, i]) => [k, i === null || i === undefined ? null : sheet.headers[i]]))),
      JSON.stringify(sheet.headers), usdValues.length === 1 ? usdValues[0] : null, meta.notes || null, JSON.stringify(std.summary), hash,
    ]);
    const id = lastId;
    const stored = `${id}_${originalName.replace(/[^\w.\- ()]/g, '_')}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, stored), buffer); // original file preserved byte-for-byte
    run('UPDATE datasets SET stored_file=? WHERE id=?', [stored, id]);
    const cols = ['dataset_id', 'src_row', ...CANONICAL_FIELDS.map((f) => f.key), 'extras', 'flags'];
    const stmt = db.prepare(`INSERT INTO records (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`);
    for (const r of std.records) stmt.run([id, r.src_row, ...CANONICAL_FIELDS.map((f) => r[f.key] ?? null), r.extras, r.flags]);
    stmt.free();
    const is = db.prepare('INSERT INTO issues (dataset_id,severity,code,message,count,sample) VALUES (?,?,?,?,?,?)');
    for (const i of std.issues) is.run([id, i.severity, i.code, i.message, i.count, JSON.stringify(i.sample || [])]);
    is.free();
    db.run('COMMIT');
    persist();
    return { id, status, family, summary: std.summary, issues: std.issues, validationStatus: std.validationStatus };
  } catch (e) {
    db.run('ROLLBACK');
    throw e;
  }
}

export function previewPayload(analysis, meta = {}) {
  const { sheets, sheetName, sheet, mapping } = analysis;
  const family = structureFamily(mapping);
  const std = standardize(sheet, mapping, meta);
  return {
    sheets, sheetName, headers: sheet.headers, columnLetters: sheet.columnLetters,
    mapping: Object.fromEntries(CANONICAL_FIELDS.map((f) => [f.key, mapping[f.key] ?? null])),
    canonical: CANONICAL_FIELDS.map(({ key, label, type, required }) => ({ key, label, type, required: !!required })),
    family,
    preview: sheet.rows.slice(0, 15).map((r) => sheet.headers.map((_, i) => r[i] ?? null)),
    standardizedPreview: std.records.slice(0, 15),
    summary: std.summary, issues: std.issues, validationStatus: family === 'FLOWN_AWB_LEG' ? std.validationStatus : 'FAILED',
  };
}
