import XLSX from 'xlsx';
import { select, kpis, groupBy, monthly, effectivePeriods, normalizeFilters } from '../engine/aggregate.js';
import { recordRow, RECORD_LABELS, stationStats } from '../engine/modules.js';
import { store } from '../engine/store.js';
import { generateInsights, periodsLabel } from '../ai/rules.js';
import { all } from '../db.js';

const KPI_COLS = [
  ['key', 'Key'], ['shipmentWeight', 'Shipment Weight kg (unique AWB)'], ['flownWeight', 'Flown Leg Weight kg'], ['awb', 'Unique AWB'], ['flights', 'Flight Frequency (flight legs)'],
  ['revenue', 'Revenue (IDR)'], ['revenueUsd', 'Revenue (USD)'], ['revPerKg', 'Revenue per flown kg (IDR)'], ['revPerAwb', 'Revenue per AWB (IDR)'], ['cwPerFlight', 'Flown kg per flight'], ['records', 'Flight-leg records'],
];
const toRows = (groups, keyLabel = 'Key') => groups.map((g) => Object.fromEntries(KPI_COLS.map(([k, l]) => [k === 'key' ? keyLabel : l, g[k] ?? null])));

export function effectiveFilters(filters, mode) {
  if (mode === 'full') { const f = normalizeFilters(filters); return { datasetIds: f.datasetIds }; }
  return filters;
}

export function* csvLines(filters, mode) {
  const sel = select(effectiveFilters(filters, mode));
  const keys = Object.keys(RECORD_LABELS);
  yield '﻿' + keys.map((k) => csvCell(RECORD_LABELS[k])).join(',') + '\r\n';
  for (let i = 0; i < sel.length; i++) {
    const r = recordRow(sel[i]);
    yield keys.map((k) => csvCell(r[k])).join(',') + '\r\n';
  }
}
const csvCell = (v) => { if (v === null || v === undefined) return ''; const s = String(v); return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export function buildXlsx(filters, mode) {
  const f = effectiveFilters(filters, mode);
  const sel = select(f);
  const periods = effectivePeriods(f);
  const k = kpis(sel);
  const wb = XLSX.utils.book_new();
  const ins = generateInsights(f, 'en');
  const fNorm = normalizeFilters(f);
  const activeFilters = Object.entries(fNorm).filter(([, v]) => (Array.isArray(v) ? v.length : v && v !== 'ALL')).map(([key, v]) => `${key}: ${Array.isArray(v) ? v.join(', ') : v}`);
  const summary = [
    ['CITILINK CARGO INTELLIGENCE — Management Export'],
    ['Generated', new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC'],
    ['Export mode', mode === 'full' ? 'Full dataset' : 'Current view (filtered)'],
    ['Reporting period', periodsLabel(periods, 'en')],
    ['Business category filter', ({ ALL: 'All Cargo', DOM1: 'DOM 1', DOM2: 'DOM 2', INTERNATIONAL: 'INT' })[fNorm.scope]],
    ['Active filters', activeFilters.join(' | ') || 'None'],
    ['Data sources', store.activeDatasets.filter((d) => periods.includes(`${d.period_year}-${String(d.period_month).padStart(2, '0')}`)).map((d) => `${d.name} [${d.source_file}]`).join('; ')],
    [],
    ['AI insights (rule-based, computed from engine figures)'],
    ['Title', 'Finding', 'Recommendation', 'Confidence', 'Limitations'],
    ...ins.map((i) => [i.title, i.finding, i.recommendation, i.confidence, i.limitations]),
  ];
  const ws0 = XLSX.utils.aoa_to_sheet(summary); ws0['!cols'] = [{ wch: 34 }, { wch: 110 }, { wch: 80 }, { wch: 12 }, { wch: 60 }];
  XLSX.utils.book_append_sheet(wb, ws0, 'Executive Summary');
  const kpiRows = [
    ['KPI', 'Value', 'Definition'],
    ['Shipment Weight (kg)', k.shipmentWeight, 'Σ AWB weight; each AWB counted once (source basic_fare field)'],
    ['Flown Leg Weight (kg)', k.flownWeight, 'Σ chargeable_weight over flight-leg records'],
    ['Unique AWB', k.awb, 'Distinct airway_bill_no'],
    ['Flight Frequency', k.flights, 'Distinct flight_no + flown_date + origin + destination'],
    ['Revenue (IDR)', k.revenue, 'Σ total_revenue (leg-level, prorated in source)'],
    ['Revenue (USD)', k.revenueUsd, 'Σ total_revenue ÷ dataset USD rate'],
    ['Revenue per flown kg (IDR)', k.revPerKg, 'Revenue ÷ Flown Leg Weight'],
    ['Revenue per AWB (IDR)', k.revPerAwb, 'Revenue ÷ Unique AWB'],
    ['Flown kg per flight', k.cwPerFlight, 'Flown Leg Weight ÷ Flight Frequency'],
    ['Active agents', k.agents, 'Distinct agent_name'], ['Active routes (O&D)', k.routes, 'Distinct Route'], ['Active sectors (legs)', k.sectors, 'Distinct origin-destination legs'],
    ['Flight-leg records', k.records, 'Rows included (excluded/invalid rows not counted)'],
  ];
  XLSX.utils.book_append_sheet(wb, widths(XLSX.utils.aoa_to_sheet(kpiRows), [32, 20, 70]), 'KPI Summary');
  const cat = [...toRows(groupBy(sel, 'statusRoute'), 'Status Route Category'), {}, ...toRows(groupBy(sel, 'routeType'), 'Route Type')];
  XLSX.utils.book_append_sheet(wb, widths(XLSX.utils.json_to_sheet(cat), 26), 'Business Category');
  const mon = monthly(f).map((m) => ({ ...Object.fromEntries(KPI_COLS.map(([kk, l]) => [kk === 'key' ? 'Period' : l, m[kk] ?? null])), 'MoM Shipment Weight %': m.mom?.shipmentWeight ?? 'N/A', 'MoM Revenue %': m.mom?.revenue ?? 'N/A', 'MoM AWB %': m.mom?.awb ?? 'N/A', 'MoM Flights %': m.mom?.flights ?? 'N/A' }));
  XLSX.utils.book_append_sheet(wb, widths(XLSX.utils.json_to_sheet(mon), 22), 'Monthly Comparison');
  XLSX.utils.book_append_sheet(wb, widths(XLSX.utils.json_to_sheet([...toRows(groupBy(sel, 'route', { sortBy: 'shipmentWeight' }), 'Route (O&D)')]), 22), 'Route Analysis');
  XLSX.utils.book_append_sheet(wb, widths(XLSX.utils.json_to_sheet(toRows(groupBy(sel, 'agent', { sortBy: 'revenue' }), 'Agent')), 22), 'Agent Analysis');
  const st = stationStats(sel).map((s) => ({ Station: s.key, City: s.city, Country: s.country, 'Outbound kg': s.outWeight, 'Inbound kg': s.inWeight, 'Total kg': s.totalWeight, 'Departing flights': s.outFlights, 'Arriving flights': s.inFlights }));
  const fl = toRows(groupBy(sel, 'flight', { sortBy: 'flights' }), 'Flight No');
  const wsF = XLSX.utils.json_to_sheet(st); XLSX.utils.sheet_add_json(wsF, fl, { origin: { r: st.length + 3, c: 0 } });
  XLSX.utils.book_append_sheet(wb, widths(wsF, 20), 'Flight & Station');
  XLSX.utils.book_append_sheet(wb, widths(XLSX.utils.json_to_sheet([...toRows(groupBy(sel, 'product', { sortBy: 'shipmentWeight' }), 'Product'), {}, ...toRows(groupBy(sel, 'commodity', { sortBy: 'shipmentWeight' }), 'Commodity')]), 24), 'Commodity Analysis');
  const rev = [...toRows(groupBy(sel, 'route', { sortBy: 'revenue', limit: 50 }), 'Route (O&D)')];
  XLSX.utils.book_append_sheet(wb, widths(XLSX.utils.json_to_sheet(rev), 22), 'Revenue Analysis');
  const keys = Object.keys(RECORD_LABELS);
  const recs = new Array(sel.length);
  for (let i = 0; i < sel.length; i++) { const r = recordRow(sel[i]); const o = {}; for (const kk of keys) o[RECORD_LABELS[kk]] = r[kk]; recs[i] = o; }
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(recs, { header: keys.map((kk) => RECORD_LABELS[kk]) }), 'Detailed Records');
  if (mode === 'full') {
    const ex = all(`SELECT d.name AS Dataset, r.src_row AS "Source Row", r.awb AS AWB, r.flown_date AS "Flown Date", r.flight_no AS "Flight No", r.origin AS Origin, r.destination AS Destination, r.chargeable_weight AS "Chargeable Weight", r.total_revenue AS Revenue, r.flags AS Flags FROM records r JOIN datasets d ON d.id=r.dataset_id WHERE (r.flags & 515) != 0`);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(ex.length ? ex : [{ Note: 'No excluded records' }]), 'Excluded Records');
  }
  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx', compression: true });
}
function widths(ws, w) {
  const ref = ws['!ref']; if (!ref) return ws;
  const n = XLSX.utils.decode_range(ref).e.c + 1;
  ws['!cols'] = Array.isArray(w) ? w.map((x) => ({ wch: x })) : Array.from({ length: n }, (_, i) => ({ wch: i === 0 ? 34 : w }));
  return ws;
}
