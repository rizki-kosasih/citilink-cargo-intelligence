import express from 'express';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { store, loadStore } from '../engine/store.js';
import { groupBy, select } from '../engine/aggregate.js';
import { homePayload, networkPayload, flightsPayload, agentsPayload, commodityPayload, revenuePayload, globePayload, drillPayload, recordsPayload, airportRoutesPayload } from '../engine/modules.js';
import { generateInsights } from '../ai/rules.js';
import { ask, aiStatus } from '../ai/analyst.js';
import { chatHandler } from '../ai/chat.js';
import { getNews, DEFAULT_TOPICS } from '../news/news.js';
import { analyzeFile, previewPayload, commitDataset } from '../import/importer.js';
import { CANONICAL_FIELDS } from '../import/canonical.js';
import { all, one, run, persist } from '../db.js';
import { UPLOAD_DIR } from '../config.js';
import { csvLines, buildXlsx } from '../export/exporter.js';
import { AIRPORT_SOURCE, airportTable, invalidateAirports } from '../reference/airports.js';
import { validationMarkdown } from '../validationReport.js';

export const api = express.Router();
// Public demo protection: block all data-changing operations.
api.use((req, res, next) => {
  if (process.env.DEMO_READ_ONLY !== 'true') return next();

  const blocked =
    (req.method === 'POST' && /^\/datasets\/(analyze|commit)(\/|$)/.test(req.path)) ||
    (['PATCH', 'DELETE'].includes(req.method) && /^\/datasets\/\d+$/.test(req.path)) ||
    (req.method === 'PUT' && ['/mappings/status-route', '/mappings/airports'].includes(req.path));

  if (blocked) {
    return res.status(403).json({
      error: 'Public demo is read-only. Data modification is disabled.'
    });
  }

  next();
});
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 80 * 1024 * 1024 } });
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const filtersOf = (req) => (req.body && typeof req.body.filters === 'object' && req.body.filters) || {};

api.get('/health', (req, res) => res.json({ ok: true, records: store.n, version: store.version, loadedAt: store.loadedAt }));

api.get('/meta', (req, res) => {
  const sel = select({});
  const opt = (col, sortBy = 'flownWeight') => groupBy(sel, col, { sortBy }).map((g) => g.key);
  res.json({
    datasets: store.datasets,
    periods: store.periods,
    dateRange: dateRange(sel),
    options: {
      origin: opt('origin'), destination: opt('dest'), route: opt('route', 'shipmentWeight'), sector: opt('sector'), agent: opt('agent', 'revenue'),
      flightNo: opt('flight'), commodity: opt('commodity', 'shipmentWeight'), product: opt('product', 'shipmentWeight'), acType: opt('ac'), agentType: opt('agentType'),
      statusRoute: opt('statusRoute'), routeType: ['DIRECT', 'TRANSSHIPMENT'],
    },
    airports: Object.fromEntries([...new Set([...sel].flatMap((i) => [store.cols.origin[i], store.cols.dest[i]]))].map((c) => [c, airportTable()[c] || null])),
    ai: aiStatus(),
    version: store.version,
    records: store.n,
  });
});

function dateRange(sel) {
  let lo = null, hi = null; const d = store.cols.date;
  for (const i of sel) { if (!lo || d[i] < lo) lo = d[i]; if (!hi || d[i] > hi) hi = d[i]; }
  return [lo, hi];
}

const MODULES = { home: homePayload, network: networkPayload, flights: flightsPayload, agents: agentsPayload, commodity: commodityPayload, revenue: revenuePayload };
api.post('/module/:name', (req, res) => {
  const fn = MODULES[req.params.name];
  if (!fn) return res.status(404).json({ error: 'Unknown module' });
  res.json(fn(filtersOf(req)));
});
api.post('/globe', (req, res) => res.json(globePayload(filtersOf(req))));
api.post('/airport-routes', (req, res) => res.json(airportRoutesPayload(filtersOf(req), String(req.body.airport || '').toUpperCase())));
api.post('/drill', (req, res) => res.json(drillPayload(filtersOf(req), req.body.kind, req.body.key)));
api.post('/records', (req, res) => res.json(recordsPayload(filtersOf(req), req.body || {})));
api.post('/ai/insights', (req, res) => res.json({ insights: generateInsights(filtersOf(req), req.body.lang === 'id' ? 'id' : 'en'), status: aiStatus() }));
api.post('/ai/ask', wrap(async (req, res) => {
  const q = String(req.body.question || '').slice(0, 1000);
  if (!q.trim()) return res.status(400).json({ error: 'Question is empty' });
  res.json(await ask(q, filtersOf(req), { lang: req.body.lang }));
}));
// General AI chat (text + images), streamed as NDJSON
api.post('/ai/chat', wrap(chatHandler));
api.get('/ai/status', (req, res) => res.json(aiStatus()));

// ------------------------------------------------------------------ news ticker
api.get('/news/topics', (req, res) => res.json({ topics: DEFAULT_TOPICS }));
api.post('/news', wrap(async (req, res) => {
  const topics = (Array.isArray(req.body?.topics) ? req.body.topics : [])
    .map((t, i) => ({ id: String(t.id || `t${i}`).slice(0, 30), label: String(t.label || t.q || '').slice(0, 40), q: String(t.q || '').slice(0, 120) }))
    .filter((t) => t.q.trim()).slice(0, 10);
  res.json(await getNews({ force: Boolean(req.body?.force), topics, lang: req.body?.lang === 'en' ? 'en' : 'id' }));
}));

// ------------------------------------------------------------------ datasets
const staging = new Map();
setInterval(() => { const t = Date.now(); for (const [k, v] of staging) if (t - v.at > 45 * 60000) staging.delete(k); }, 60000).unref();

api.get('/datasets', (req, res) => {
  res.json({ datasets: all('SELECT * FROM datasets ORDER BY period_year DESC, period_month DESC, id DESC').map(parseDs), canonical: CANONICAL_FIELDS });
});
api.get('/datasets/:id', (req, res) => {
  const d = one('SELECT * FROM datasets WHERE id=?', [Number(req.params.id)]);
  if (!d) return res.status(404).json({ error: 'Not found' });
  res.json({ dataset: parseDs(d), issues: all('SELECT * FROM issues WHERE dataset_id=? ORDER BY id', [d.id]).map((i) => ({ ...i, sample: JSON.parse(i.sample || '[]') })) });
});
api.get('/datasets/:id/source', (req, res) => {
  const d = one('SELECT stored_file, source_file FROM datasets WHERE id=?', [Number(req.params.id)]);
  if (!d?.stored_file) return res.status(404).end();
  res.download(path.join(UPLOAD_DIR, d.stored_file), d.source_file);
});
api.get('/datasets/:id/validation.md', (req, res) => {
  res.type('text/markdown').attachment(`validation_dataset_${req.params.id}.md`).send(validationMarkdown([Number(req.params.id)]));
});
api.post('/datasets/analyze', upload.single('file'), wrap(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  const name = req.file.originalname;
  if (!/\.(xlsx|xlsm|xls|csv)$/i.test(name)) return res.status(400).json({ error: 'Only .xlsx, .xls, .xlsm or .csv files are supported' });
  const analysis = analyzeFile(req.file.buffer, name, req.body.sheet);
  const token = crypto.randomUUID();
  staging.set(token, { at: Date.now(), buffer: req.file.buffer, name, analysis });
  res.json({ token, fileName: name, size: req.file.size, ...previewPayload(analysis, {}) });
}));
api.post('/datasets/analyze/:token', wrap(async (req, res) => {
  const s = staging.get(req.params.token);
  if (!s) return res.status(410).json({ error: 'Upload session expired, please upload again' });
  if (req.body.sheetName && req.body.sheetName !== s.analysis.sheetName) s.analysis = analyzeFile(s.buffer, s.name, req.body.sheetName);
  if (req.body.mapping) s.analysis.mapping = cleanMapping(req.body.mapping, s.analysis.sheet.headers.length);
  res.json({ token: req.params.token, fileName: s.name, ...previewPayload(s.analysis, req.body.meta || {}) });
}));
api.post('/datasets/commit', wrap(async (req, res) => {
  const { token, meta = {}, mapping } = req.body;
  const s = staging.get(token);
  if (!s) return res.status(410).json({ error: 'Upload session expired, please upload again' });
  if (!meta.name || !meta.period_year || !meta.period_month) return res.status(400).json({ error: 'Dataset name, reporting month and year are required' });
  if (mapping) s.analysis.mapping = cleanMapping(mapping, s.analysis.sheet.headers.length);
  const result = commitDataset({ buffer: s.buffer, originalName: s.name, sheetName: s.analysis.sheetName, sheet: s.analysis.sheet, mapping: s.analysis.mapping, meta });
  staging.delete(token);
  loadStore();
  res.json(result);
}));
function cleanMapping(m, width) {
  const out = {};
  for (const f of CANONICAL_FIELDS) { const v = m[f.key]; if (v !== null && v !== undefined && v !== '' && Number(v) >= 0 && Number(v) < width) out[f.key] = Number(v); }
  return out;
}
api.patch('/datasets/:id', (req, res) => {
  const id = Number(req.params.id);
  const d = one('SELECT * FROM datasets WHERE id=?', [id]);
  if (!d) return res.status(404).json({ error: 'Not found' });
  const allowed = ['name', 'business_category', 'scope_class', 'period_year', 'period_month', 'data_source', 'notes', 'status'];
  const b = req.body || {};
  if (b.status && !['ACTIVE', 'ARCHIVED'].includes(b.status)) return res.status(400).json({ error: 'Invalid status' });
  if (b.status === 'ACTIVE' && d.structure_family !== 'FLOWN_AWB_LEG') return res.status(400).json({ error: 'Incompatible structure cannot be activated' });
  for (const k of allowed) if (b[k] !== undefined) run(`UPDATE datasets SET ${k}=? WHERE id=?`, [b[k], id]);
  persist(); loadStore();
  res.json({ dataset: parseDs(one('SELECT * FROM datasets WHERE id=?', [id])) });
});
api.delete('/datasets/:id', (req, res) => {
  if (req.query.confirm !== 'DELETE') return res.status(400).json({ error: 'Add ?confirm=DELETE. Prefer archiving: it keeps data and source file.' });
  const id = Number(req.params.id);
  const d = one('SELECT stored_file FROM datasets WHERE id=?', [id]);
  if (!d) return res.status(404).end();
  run('DELETE FROM records WHERE dataset_id=?', [id]); run('DELETE FROM issues WHERE dataset_id=?', [id]); run('DELETE FROM datasets WHERE id=?', [id]);
  persist(); loadStore();
  res.json({ ok: true, note: `Source file kept at data/uploads/${d.stored_file}` });
});
const parseDs = (d) => ({ ...d, column_mapping: safe(d.column_mapping), header_list: safe(d.header_list), summary: safe(d.summary) });
const safe = (s) => { try { return JSON.parse(s); } catch { return null; } };

// ------------------------------------------------------------------ mappings
api.get('/mappings/status-route', (req, res) => {
  const c = store.cols;
  const unm = new Map();
  // Routes whose source Status Route is empty / 0: classified automatically (rule) or manually; listed here for review/override.
  for (let i = 0; i < store.n; i++) if (c.statusRouteBasis[i] !== 'SOURCE') { const r = c.route[i]; const u = unm.get(r) || { route: r, records: 0, weight: 0, current: c.statusRoute[i], basis: c.statusRouteBasis[i], sourceValues: new Set() }; u.records++; u.weight += c.cw[i]; u.sourceValues.add(c.statusRouteSrc[i] ?? '(empty)'); unm.set(r, u); }
  const unmappedInSource = [...unm.values()].map((u) => ({ ...u, sourceValues: [...u.sourceValues] })).sort((a, b) => b.weight - a.weight);
  res.json({ mappings: all('SELECT * FROM status_route_map ORDER BY route'), unmappedInSource, knownValues: ['DOM1', 'DOM2', 'INTERNATIONAL'] });
});
api.put('/mappings/status-route', (req, res) => {
  const { route, status, note } = req.body || {};
  if (!route) return res.status(400).json({ error: 'route required' });
  if (!status) run('DELETE FROM status_route_map WHERE route=?', [route]);
  else run('INSERT OR REPLACE INTO status_route_map (route,status,note,updated_at) VALUES (?,?,?,?)', [route, String(status).toUpperCase(), note || 'Manual classification', new Date().toISOString()]);
  persist(); loadStore();
  res.json({ ok: true });
});
api.get('/mappings/airports', (req, res) => {
  const ap = airportTable();
  const missing = new Map();
  for (const it of store.segmentsByItin.values()) if (it) for (const s of it) for (const c of [s.from, s.to]) if (!ap[c]) missing.set(c, true);
  for (let i = 0; i < store.n; i++) for (const c of [store.cols.origin[i], store.cols.dest[i]]) if (!ap[c]) missing.set(c, true);
  res.json({ source: AIRPORT_SOURCE, overrides: all('SELECT * FROM airport_override ORDER BY iata'), missing: [...missing.keys()], count: Object.keys(ap).length });
});
api.put('/mappings/airports', (req, res) => {
  const { iata, name, city, country, lat, lon, note } = req.body || {};
  if (!/^[A-Z0-9]{3}$/.test(iata || '') || !Number.isFinite(Number(lat)) || !Number.isFinite(Number(lon)) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || !country) return res.status(400).json({ error: 'iata, country, lat (-90..90) and lon (-180..180) are required' });
  run('INSERT OR REPLACE INTO airport_override (iata,name,city,country,lat,lon,note) VALUES (?,?,?,?,?,?,?)', [iata, name || iata, city || '', String(country).toUpperCase(), Number(lat), Number(lon), note || 'Manual mapping']);
  persist(); invalidateAirports(); loadStore();
  res.json({ ok: true });
});

// ------------------------------------------------------------------ exports
api.post('/export/csv', (req, res) => {
  const mode = req.body.mode === 'full' ? 'full' : 'view';
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="citilink_cargo_${mode}_${stamp()}.csv"`);
  for (const line of csvLines(filtersOf(req), mode)) res.write(line);
  res.end();
});
api.post('/export/xlsx', (req, res) => {
  const mode = req.body.mode === 'full' ? 'full' : 'view';
  const buf = buildXlsx(filtersOf(req), mode);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="citilink_cargo_${mode}_${stamp()}.xlsx"`);
  res.send(buf);
});
const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');

api.use((err, req, res, next) => {
  console.error('[api error]', err);
  res.status(err.status || 500).json({ error: err.message || 'Server error' });
});

