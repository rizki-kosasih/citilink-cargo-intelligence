// Centralized calculation engine. Every KPI in the platform is produced here.
// Definitions are documented in docs/KPI_DEFINITIONS.md.
import { store } from './store.js';

const LIST_FILTERS = {
  datasetIds: 'ds', statusRoute: 'statusRoute', origin: 'origin', destination: 'dest', route: 'route', sector: 'sector',
  routeType: 'routeType', agent: 'agent', flightNo: 'flight', commodity: 'commodity', product: 'product', acType: 'ac', agentType: 'agentType',
};

export function normalizeFilters(f = {}) {
  const validScopes = ['ALL', 'DOM1', 'DOM2', 'INTERNATIONAL'];
  const requestedScope = String(f.scope || 'ALL').toUpperCase();
  const out = { periods: arr(f.periods), dateFrom: f.dateFrom || null, dateTo: f.dateTo || null, scope: validScopes.includes(requestedScope) ? requestedScope : 'ALL', airport: arr(f.airport) };
  for (const k of Object.keys(LIST_FILTERS)) out[k] = arr(f[k]);
  out.datasetIds = out.datasetIds.map(Number);
  return out;
}
const arr = (v) => (Array.isArray(v) ? v.filter((x) => x !== null && x !== undefined && x !== '') : v ? [v] : []);

const selCache = new Map();
/** Returns an Int32Array of row indices matching the filters. */
export function select(filters, overrides = {}) {
  const f = normalizeFilters({ ...filters, ...overrides });
  const key = store.version + JSON.stringify(f);
  if (selCache.has(key)) return selCache.get(key);
  const c = store.cols;
  const tests = [];
  if (f.periods.length) { const s = new Set(f.periods); tests.push((i) => s.has(c.period[i])); }
  if (f.dateFrom) tests.push((i) => c.date[i] >= f.dateFrom);
  if (f.dateTo) tests.push((i) => c.date[i] <= f.dateTo);
  if (f.scope !== 'ALL') tests.push((i) => c.statusRoute[i] === f.scope);
  if (f.airport.length) { const s = new Set(f.airport); tests.push((i) => s.has(c.origin[i]) || s.has(c.dest[i])); }
  for (const [k, col] of Object.entries(LIST_FILTERS)) {
    if (!f[k].length) continue;
    const s = new Set(f[k]);
    const a = c[col];
    tests.push((i) => s.has(a[i]));
  }
  const out = [];
  outer: for (let i = 0; i < store.n; i++) {
    for (let t = 0; t < tests.length; t++) if (!tests[t](i)) continue outer;
    out.push(i);
  }
  const res = Int32Array.from(out);
  if (selCache.size > 300) selCache.clear();
  selCache.set(key, res);
  return res;
}

function newAcc() {
  return { rows: 0, cw: 0, rev: 0, revUsd: 0, revUsdMissing: 0, pieces: 0, awb: new Map(), flights: new Set(), agents: new Set(), routes: new Set(), sectors: new Set(), dates: new Set() };
}
function add(acc, i, detail) {
  const c = store.cols;
  acc.rows++; acc.cw += c.cw[i]; acc.rev += c.rev[i]; acc.pieces += c.pieces[i];
  if (Number.isFinite(c.revUsd[i])) acc.revUsd += c.revUsd[i]; else acc.revUsdMissing++;
  const a = c.awbId[i]; const w = c.awbW[i];
  const prev = acc.awb.get(a); if (prev === undefined || w > prev) acc.awb.set(a, w);
  acc.flights.add(c.flightLegId[i]);
  if (detail) { acc.agents.add(c.agent[i]); acc.routes.add(c.route[i]); acc.sectors.add(c.sector[i]); acc.dates.add(c.date[i]); }
}
function finalize(acc) {
  let shipmentWeight = 0;
  for (const w of acc.awb.values()) shipmentWeight += w;
  const awb = acc.awb.size, flights = acc.flights.size;
  return {
    records: acc.rows,
    flownWeight: r2(acc.cw),           // Σ chargeable_weight over flight-leg records (leg tonnage)
    shipmentWeight: r2(shipmentWeight),// Σ AWB weight, each AWB counted once
    awb,
    flights,
    revenue: r2(acc.rev),              // IDR, leg-level prorated revenue (additive)
    revenueUsd: acc.revUsdMissing ? null : r2(acc.revUsd),
    pieces: acc.pieces,
    revPerKg: acc.cw ? r2(acc.rev / acc.cw) : null,
    revPerKgUsd: acc.cw && !acc.revUsdMissing ? r4(acc.revUsd / acc.cw) : null,
    revPerAwb: awb ? r2(acc.rev / awb) : null,
    cwPerFlight: flights ? r2(acc.cw / flights) : null,
    agents: acc.agents.size || undefined,
    routes: acc.routes.size || undefined,
    sectors: acc.sectors.size || undefined,
    days: acc.dates.size || undefined,
  };
}
const r2 = (x) => Math.round(x * 100) / 100;
const r4 = (x) => Math.round(x * 10000) / 10000;

export function kpis(sel) {
  const acc = newAcc();
  for (const i of sel) add(acc, i, true);
  return finalize(acc);
}

/**
 * Group rows by a dimension (column name or function) and compute the full KPI set per group.
 * opts: { sortBy:'flownWeight', limit, detail }
 */
export function groupBy(sel, dim, opts = {}) {
  const c = store.cols;
  const keyFn = typeof dim === 'function' ? dim : (i) => c[dim][i];
  const groups = new Map();
  for (const i of sel) {
    const k = keyFn(i);
    if (k === null || k === undefined) continue;
    let g = groups.get(k);
    if (!g) { g = newAcc(); groups.set(k, g); }
    add(g, i, opts.detail);
  }
  let out = [...groups.entries()].map(([key, acc]) => ({ key, ...finalize(acc) }));
  const sortBy = opts.sortBy || 'flownWeight';
  if (sortBy !== 'none') out.sort((a, b) => (b[sortBy] ?? -Infinity) - (a[sortBy] ?? -Infinity) || String(a.key).localeCompare(String(b.key)));
  else out.sort((a, b) => String(a.key).localeCompare(String(b.key)));
  return opts.limit ? out.slice(0, opts.limit) : out;
}

/** Two-level pivot e.g. route x period. */
export function pivot(sel, dimA, dimB, metric = 'flownWeight', limitA = 10) {
  const top = groupBy(sel, dimA, { sortBy: metric, limit: limitA }).map((g) => g.key);
  const topSet = new Set(top);
  const c = store.cols;
  const fa = typeof dimA === 'function' ? dimA : (i) => c[dimA][i];
  const sub = Int32Array.from([...sel].filter((i) => topSet.has(fa(i))));
  const pairs = groupBy(sub, (i) => fa(i) + '\u0001' + (typeof dimB === 'function' ? dimB(i) : c[dimB][i]), { sortBy: 'none' });
  const bKeys = [...new Set(pairs.map((p) => p.key.split('\u0001')[1]))].sort();
  const cells = pairs.map((p) => { const [a, b] = p.key.split('\u0001'); return { a, b, value: p[metric], awb: p.awb, revenue: p.revenue, flownWeight: p.flownWeight }; });
  return { rows: top, cols: bKeys, cells, metric };
}

export function mom(current, previous) {
  if (current === null || current === undefined || previous === null || previous === undefined || previous === 0) return null;
  return Math.round(((current - previous) / previous) * 10000) / 100;
}

export function previousPeriod(p) {
  const [y, m] = p.split('-').map(Number);
  const d = m === 1 ? [y - 1, 12] : [y, m - 1];
  return `${d[0]}-${String(d[1]).padStart(2, '0')}`;
}

/** Effective periods: those selected (or all available). */
export function effectivePeriods(filters) {
  const f = normalizeFilters(filters);
  return f.periods.length ? store.periods.filter((p) => f.periods.includes(p)) : [...store.periods];
}

/**
 * KPI comparison: if exactly one period is in scope and the previous calendar month exists in data,
 * returns MoM for each KPI. Otherwise MoM = null (shown as N/A).
 */
export function kpiWithComparison(filters) {
  const sel = select(filters);
  const current = kpis(sel);
  const periods = effectivePeriods(filters);
  let comparison = null;
  if (periods.length === 1) {
    const prev = previousPeriod(periods[0]);
    if (store.periods.includes(prev)) {
      const p = kpis(select(filters, { periods: [prev] }));
      comparison = { currentPeriod: periods[0], previousPeriod: prev, previous: p, mom: Object.fromEntries(Object.keys(current).map((k) => [k, typeof current[k] === 'number' ? mom(current[k], p[k]) : null])) };
    }
  }
  return { current, comparison, periods };
}

/** Per-period breakdown with MoM between consecutive calendar months. */
export function monthly(filters, dim = null, keys = null) {
  const periods = effectivePeriods(filters);
  const sel = select(filters);
  const c = store.cols;
  if (!dim) {
    const g = groupBy(sel, 'period', { sortBy: 'none', detail: true });
    return g.map((row) => {
      const prev = g.find((x) => x.key === previousPeriod(row.key));
      return { ...row, mom: prev ? momAll(row, prev) : null };
    });
  }
  // dimension x period (for the given keys)
  const keySet = keys ? new Set(keys) : null;
  const fa = typeof dim === 'function' ? dim : (i) => c[dim][i];
  const sub = keySet ? Int32Array.from([...sel].filter((i) => keySet.has(fa(i)))) : sel;
  const g = groupBy(sub, (i) => fa(i) + '\u0001' + c.period[i], { sortBy: 'none' });
  const map = new Map(g.map((x) => [x.key, x]));
  const ks = keys || [...new Set(g.map((x) => x.key.split('\u0001')[0]))];
  return ks.map((k) => {
    const byPeriod = Object.fromEntries(periods.map((p) => [p, map.get(k + '\u0001' + p) || null]));
    const ps = periods;
    const last = ps[ps.length - 1], prev = ps.length > 1 ? ps[ps.length - 2] : null;
    const contiguous = prev && previousPeriod(last) === prev;
    return { key: k, byPeriod, mom: contiguous && byPeriod[last] && byPeriod[prev] ? momAll(byPeriod[last], byPeriod[prev]) : null };
  });
}
function momAll(cur, prev) {
  const out = {};
  for (const k of ['flownWeight', 'shipmentWeight', 'awb', 'flights', 'revenue', 'revenueUsd', 'revPerKg', 'revPerAwb', 'cwPerFlight']) out[k] = mom(cur[k], prev[k]);
  return out;
}

export function share(part, total) { return total ? Math.round((part / total) * 10000) / 100 : null; }
