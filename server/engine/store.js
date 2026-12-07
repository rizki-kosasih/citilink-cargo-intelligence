// In-memory analytical store. Loaded from SQLite at start-up and after every dataset change.
// All KPIs are computed from this single store through engine/aggregate.js, so every module,
// export and AI insight uses identical calculation logic.
import { all } from '../db.js';
import { EXCLUDE_MASK, FLAGS } from '../import/importer.js';
import { parseItinerary } from '../import/itinerary.js';
import { airportTable, HOME_COUNTRY, invalidateAirports } from '../reference/airports.js';
import { normalizeStatusRoute, inferStatusRoute } from './statusRoute.js';

export const store = {
  version: 0,
  n: 0,
  cols: {},
  datasets: [],
  periods: [],
  awbKeys: [],        // awbId -> AWB number
  awbWeight: null,    // Float64Array per awbId: AWB-level weight (counted once)
  segmentsByItin: new Map(),
  loadedAt: null,
};

const COLS = ['id', 'dataset_id', 'src_row', 'awb', 'booking_date', 'flown_date', 'flight_no', 'ac_type', 'origin', 'destination',
  'agent_name', 'agent_type', 'product', 'commodity', 'pieces', 'chargeable_weight', 'basic_fare_raw', 'rate', 'discount',
  'total_revenue', 'usd_rate', 'itinerary', 'route', 'status_route_src', 'promo_code', 'flags'];

export function loadStore() {
  invalidateAirports();
  const ap = airportTable();
  const datasets = all(`SELECT id,name,business_category,scope_class,period_year,period_month,data_source,source_file,upload_date,validation_status,status,structure_family,row_count,imported_rows,usd_rate,notes FROM datasets ORDER BY period_year, period_month, id`);
  const active = datasets.filter((d) => d.status === 'ACTIVE' && d.structure_family === 'FLOWN_AWB_LEG');
  const dsMap = new Map(active.map((d) => [d.id, d]));
  const statusMap = new Map(all('SELECT route,status FROM status_route_map').map((r) => [r.route, r.status]));
  const rows = active.length
    ? all(`SELECT ${COLS.join(',')} FROM records WHERE dataset_id IN (${active.map((d) => d.id).join(',')}) AND (flags & ${EXCLUDE_MASK}) = 0 ORDER BY dataset_id, src_row`)
    : [];
  const n = rows.length;
  const c = {
    id: new Int32Array(n), ds: new Int32Array(n), srcRow: new Int32Array(n), awbId: new Int32Array(n),
    cw: new Float64Array(n), rev: new Float64Array(n), revUsd: new Float64Array(n), pieces: new Float64Array(n), discount: new Float64Array(n),
    flags: new Int32Array(n), leadDays: new Float64Array(n), awbW: new Float64Array(n), flightLegId: new Int32Array(n),
    awb: new Array(n), period: new Array(n), date: new Array(n), bookingDate: new Array(n), flight: new Array(n), flightLeg: new Array(n),
    ac: new Array(n), origin: new Array(n), dest: new Array(n), sector: new Array(n), route: new Array(n), agent: new Array(n),
    agentType: new Array(n), product: new Array(n), commodity: new Array(n), itinerary: new Array(n), statusRoute: new Array(n),
    statusRouteSrc: new Array(n), statusRouteBasis: new Array(n), legScope: new Array(n), journeyScope: new Array(n), routeType: new Array(n), promo: new Array(n),
    rate: new Float64Array(n), usdRate: new Float64Array(n), basicFare: new Float64Array(n),
  };
  const awbIndex = new Map();
  const legIndex = new Map();
  const awbKeys = [];
  const segmentsByItin = new Map();
  const country = (code) => ap[code]?.country || null;

  // AWB-level weight per (dataset, AWB): basic_fare (populated once per AWB in source) else max CW.
  const perDsAwb = new Map();
  for (const r of rows) {
    const k = r.dataset_id + '|' + r.awb;
    let a = perDsAwb.get(k);
    if (!a) { a = { bf: null, maxCw: 0 }; perDsAwb.set(k, a); }
    if (r.basic_fare_raw !== null) a.bf = Math.max(a.bf ?? 0, r.basic_fare_raw);
    a.maxCw = Math.max(a.maxCw, r.chargeable_weight || 0);
  }
  const awbWeightTmp = [];

  for (let i = 0; i < n; i++) {
    const r = rows[i];
    const ds = dsMap.get(r.dataset_id);
    c.id[i] = r.id; c.ds[i] = r.dataset_id; c.srcRow[i] = r.src_row;
    let aid = awbIndex.get(r.awb);
    if (aid === undefined) { aid = awbKeys.length; awbIndex.set(r.awb, aid); awbKeys.push(r.awb); awbWeightTmp.push(0); }
    c.awbId[i] = aid; c.awb[i] = r.awb;
    const a = perDsAwb.get(r.dataset_id + '|' + r.awb);
    const w = a.bf !== null ? a.bf : a.maxCw;
    c.awbW[i] = w; // AWB-level weight of this AWB in this dataset (counted once per AWB in any aggregate)
    if (w > awbWeightTmp[aid]) awbWeightTmp[aid] = w;
    c.cw[i] = r.chargeable_weight || 0;
    c.rev[i] = r.total_revenue || 0;
    const fx = r.usd_rate || ds.usd_rate || 0;
    c.usdRate[i] = fx;
    c.revUsd[i] = fx ? c.rev[i] / fx : NaN;
    c.pieces[i] = r.pieces || 0;
    c.discount[i] = r.discount || 0;
    c.rate[i] = r.rate ?? NaN;
    c.basicFare[i] = r.basic_fare_raw ?? NaN;
    c.flags[i] = r.flags;
    c.period[i] = ds.period_year && ds.period_month ? `${ds.period_year}-${String(ds.period_month).padStart(2, '0')}` : (r.flown_date || '').slice(0, 7);
    c.date[i] = r.flown_date;
    c.bookingDate[i] = r.booking_date;
    c.leadDays[i] = r.booking_date && r.flown_date ? (Date.parse(r.flown_date) - Date.parse(r.booking_date)) / 86400000 : NaN;
    c.flight[i] = r.flight_no || 'UNKNOWN';
    c.flightLeg[i] = `${r.flight_no}|${r.flown_date}|${r.origin}|${r.destination}`;
    let lid = legIndex.get(c.flightLeg[i]); if (lid === undefined) { lid = legIndex.size; legIndex.set(c.flightLeg[i], lid); }
    c.flightLegId[i] = lid;
    c.ac[i] = r.ac_type || 'UNKNOWN';
    c.origin[i] = r.origin; c.dest[i] = r.destination;
    c.sector[i] = `${r.origin}-${r.destination}`;
    c.agent[i] = r.agent_name || 'UNKNOWN AGENT';
    c.agentType[i] = r.agent_type || 'UNKNOWN';
    c.product[i] = r.product || 'UNKNOWN';
    c.commodity[i] = r.commodity || 'UNKNOWN';
    c.promo[i] = r.promo_code || null;
    c.itinerary[i] = r.itinerary || null;
    let segs = null;
    if (r.itinerary) {
      if (!segmentsByItin.has(r.itinerary)) segmentsByItin.set(r.itinerary, parseItinerary(r.itinerary));
      segs = segmentsByItin.get(r.itinerary);
    }
    const route = r.route || (segs ? `${segs[0].from}-${segs[segs.length - 1].to}` : c.sector[i]);
    c.route[i] = route;
    const nSeg = segs ? segs.length : 1;
    c.routeType[i] = nSeg > 1 ? 'TRANSSHIPMENT' : 'DIRECT';
    // Domestic / International: derived from airport countries of the QG flight leg itself.
    const oc = country(r.origin), dc = country(r.destination);
    c.legScope[i] = !oc || !dc ? 'UNKNOWN' : oc === HOME_COUNTRY && dc === HOME_COUNTRY ? 'DOM' : 'INTL';
    const jAirports = segs ? segs.flatMap((s) => [s.from, s.to]) : [r.origin, r.destination];
    const jc = jAirports.map(country);
    c.journeyScope[i] = jc.some((x) => !x) ? 'UNKNOWN' : jc.every((x) => x === HOME_COUNTRY) ? 'DOM' : 'INTL';
    const src = r.status_route_src;
    c.statusRouteSrc[i] = src ?? null;
    const sourceStatus = src && src !== '0' ? src : null;
    const normalizedSource = normalizeStatusRoute(sourceStatus);
    const manual = normalizedSource === 'UNMAPPED' ? normalizeStatusRoute(statusMap.get(route)) : 'UNMAPPED';
    if (normalizedSource !== 'UNMAPPED') { c.statusRoute[i] = normalizedSource; c.statusRouteBasis[i] = 'SOURCE'; }
    else if (manual !== 'UNMAPPED') { c.statusRoute[i] = manual; c.statusRouteBasis[i] = 'MANUAL'; }
    else { c.statusRoute[i] = inferStatusRoute(route, country(String(route).slice(0, 3)), HOME_COUNTRY); c.statusRouteBasis[i] = 'RULE'; }
  }
  store.n = n;
  store.cols = c;
  store.datasets = datasets;
  store.activeDatasets = active;
  store.awbKeys = awbKeys;
  store.awbWeight = Float64Array.from(awbWeightTmp);
  store.segmentsByItin = segmentsByItin;
  store.periods = [...new Set(c.period)].sort();
  store.version++;
  store.loadedAt = new Date().toISOString();
  return store;
}

export { FLAGS };
