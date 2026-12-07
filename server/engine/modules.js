// Module payload builders. Each returns everything a page needs in one round trip.
import { store } from './store.js';
import { select, kpis, groupBy, pivot, kpiWithComparison, monthly, effectivePeriods, share, normalizeFilters } from './aggregate.js';
import { airportTable } from '../reference/airports.js';

const c = () => store.cols;

export function pareto(rows, metric, limit = 30) {
  const total = rows.reduce((s, r) => s + (r[metric] || 0), 0);
  let cum = 0;
  return rows.slice(0, limit).map((r) => { cum += r[metric] || 0; return { key: r.key, value: r[metric], share: share(r[metric], total), cumulative: share(cum, total) }; });
}

function slim(rows, fields = ['key', 'flownWeight', 'shipmentWeight', 'awb', 'flights', 'revenue', 'revenueUsd', 'revPerKg', 'revPerAwb', 'cwPerFlight', 'records']) {
  return rows.map((r) => Object.fromEntries(fields.map((f) => [f, r[f]])));
}

export function stationStats(sel) {
  const out = new Map();
  const get = (k) => { if (!out.has(k)) out.set(k, { key: k }); return out.get(k); };
  for (const g of groupBy(sel, 'origin')) Object.assign(get(g.key), { outWeight: g.flownWeight, outFlights: g.flights, outAwb: g.awb, outRevenue: g.revenue });
  for (const g of groupBy(sel, 'dest')) Object.assign(get(g.key), { inWeight: g.flownWeight, inFlights: g.flights, inAwb: g.awb, inRevenue: g.revenue });
  const ap = airportTable();
  return [...out.values()].map((s) => {
    const a = ap[s.key];
    return { outWeight: 0, outFlights: 0, outAwb: 0, outRevenue: 0, inWeight: 0, inFlights: 0, inAwb: 0, inRevenue: 0, ...s,
      totalWeight: Math.round(((s.outWeight || 0) + (s.inWeight || 0)) * 100) / 100, flights: (s.outFlights || 0) + (s.inFlights || 0),
      name: a?.name || null, city: a?.city || null, country: a?.country || null };
  }).sort((a, b) => b.totalWeight - a.totalWeight);
}

// ------------------------------------------------------------------ GLOBE
export function globePayload(filters) {
  const sel = select(filters);
  const cols = c();
  const ap = airportTable();
  const seg = new Map(); // key: from|to|type|carrier
  const missing = new Map();
  const touch = (code) => { if (!ap[code]) missing.set(code, (missing.get(code) || 0) + 1); };
  const segGet = (from, to, type, carrier) => {
    const k = `${from}|${to}|${type}|${carrier}`;
    let s = seg.get(k);
    if (!s) { s = { from, to, type, carrier, cw: 0, rev: 0, rows: 0, awb: new Map(), flights: new Set(), routes: new Map() }; seg.set(k, s); }
    return s;
  };
  for (const i of sel) {
    const type = cols.routeType[i];
    const s = segGet(cols.origin[i], cols.dest[i], type, 'QG');
    s.cw += cols.cw[i]; s.rev += cols.rev[i]; s.rows++;
    const a = cols.awbId[i]; const w = cols.awbW[i];
    if (!(s.awb.get(a) >= w)) s.awb.set(a, w);
    s.flights.add(cols.flightLeg[i]);
    s.routes.set(cols.route[i], (s.routes.get(cols.route[i]) || 0) + cols.cw[i]);
    touch(cols.origin[i]); touch(cols.dest[i]);
    if (type === 'TRANSSHIPMENT' && cols.itinerary[i]) {
      const segs = store.segmentsByItin.get(cols.itinerary[i]);
      if (segs) for (const p of segs) {
        if (p.carrier === 'QG') continue; // QG legs come from actual flight records above
        const ps = segGet(p.from, p.to, type, p.carrier);
        if (!(ps.awb.get(a) >= w)) ps.awb.set(a, w);
        ps.routes.set(cols.route[i], (ps.routes.get(cols.route[i]) || 0));
        touch(p.from); touch(p.to);
      }
    }
  }
  const segments = [];
  const usedAirports = new Set();
  for (const s of seg.values()) {
    if (!ap[s.from] || !ap[s.to]) continue; // never guessed: reported in `missing`
    let sw = 0; for (const w of s.awb.values()) sw += w;
    usedAirports.add(s.from); usedAirports.add(s.to);
    segments.push({
      id: `${s.from}-${s.to}-${s.type}-${s.carrier}`, from: s.from, to: s.to, type: s.type, carrier: s.carrier, qg: s.carrier === 'QG',
      flownWeight: Math.round(s.cw * 100) / 100, shipmentWeight: Math.round(sw * 100) / 100, awb: s.awb.size, flights: s.carrier === 'QG' ? s.flights.size : null,
      revenue: s.carrier === 'QG' ? Math.round(s.rev) : null,
      topRoutes: [...s.routes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([r]) => r),
    });
  }
  segments.sort((a, b) => (b.qg ? b.flownWeight : b.shipmentWeight) - (a.qg ? a.flownWeight : a.shipmentWeight));
  const st = new Map(stationStats(sel).map((s) => [s.key, s]));
  const airports = [...usedAirports].map((code) => {
    const a = ap[code]; const s = st.get(code);
    return { code, name: a.name, city: a.city, country: a.country, countryName: a.countryName, lat: a.lat, lon: a.lon, qgStation: Boolean(s),
      outWeight: s?.outWeight || 0, inWeight: s?.inWeight || 0, outFlights: s?.outFlights || 0, inFlights: s?.inFlights || 0, totalWeight: s?.totalWeight || 0, flights: s?.flights || 0 };
  });
  return { segments, airports, missingCoordinates: Object.fromEntries(missing), airportSource: 'OurAirports (public domain)' };
}

// ------------------------------------------------------------------ HOME
export function homePayload(filters) {
  const sel = select(filters);
  const cols = c();
  const kpi = kpiWithComparison(filters);
  const dates = [...new Set([...sel].map((i) => cols.date[i]))].sort();
  const latest = dates.slice(-1)[0];
  const latestSel = latest ? Int32Array.from([...sel].filter((i) => cols.date[i] === latest)) : new Int32Array();
  return {
    kpi,
    statusRouteSplit: slim(groupBy(sel, 'statusRoute', { sortBy: 'none' })),
    topRoutes: slim(groupBy(sel, 'route', { sortBy: 'shipmentWeight', limit: 10 })),
    topAgents: slim(groupBy(sel, 'agent', { sortBy: 'revenue', limit: 10 })),
    sectorDist: slim(groupBy(sel, 'sector', { limit: 12 })),
    productMix: slim(groupBy(sel, 'product', { sortBy: 'shipmentWeight' })),
    routeType: slim(groupBy(sel, 'routeType')),
    daily: slim(groupBy(sel, 'date', { sortBy: 'none' })),
    monthly: monthly(filters),
    recent: { date: latest, kpi: latestSel.length ? kpis(latestSel) : null, flights: slim(groupBy(latestSel, (i) => `${cols.flight[i]} ${cols.sector[i]}`, { limit: 8 })) },
  };
}

// ------------------------------------------------------------------ NETWORK
export function airportRoutesPayload(filters, airportCode) {
  const sel = select(filters);
  const cols = c();
  const matching = [];
  const paths = new Map();

  for (const i of sel) {
    const itinerary = cols.itinerary[i];
    const parsed = itinerary ? store.segmentsByItin.get(itinerary) : null;
    const segments = parsed || [{ from: cols.origin[i], to: cols.dest[i], carrier: 'QG' }];
    if (!segments.some((s) => s.from === airportCode || s.to === airportCode)) continue;
    const route = cols.route[i] || `${cols.origin[i]}-${cols.dest[i]}`;
    const type = segments.length > 1 ? 'TRANSSHIPMENT' : 'DIRECT';
    const pathKey = JSON.stringify([route, itinerary || `${cols.origin[i]}-${cols.dest[i]}`, type]);
    matching.push(i);
    if (!paths.has(pathKey)) paths.set(pathKey, { route, type, segments, itinerary: itinerary || null });
  }

  const grouped = groupBy(Int32Array.from(matching), (i) => {
    const itinerary = cols.itinerary[i];
    const parsed = itinerary ? store.segmentsByItin.get(itinerary) : null;
    const segments = parsed || [{ from: cols.origin[i], to: cols.dest[i], carrier: 'QG' }];
    const route = cols.route[i] || `${cols.origin[i]}-${cols.dest[i]}`;
    return JSON.stringify([route, itinerary || `${cols.origin[i]}-${cols.dest[i]}`, segments.length > 1 ? 'TRANSSHIPMENT' : 'DIRECT']);
  }, { sortBy: 'shipmentWeight' });

  const routes = grouped.map((g) => {
    const [route, , type] = JSON.parse(g.key);
    const path = paths.get(g.key);
    const segments = path?.segments || [];
    const airportIndex = segments.findIndex((s) => s.from === airportCode || s.to === airportCode);
    const relation = airportIndex === 0 && segments[0]?.from === airportCode ? 'Origin'
      : airportIndex === segments.length - 1 && segments[airportIndex]?.to === airportCode ? 'Destination' : 'Transit';
    return {
      route, type, relation, segments,
      flownWeight: g.flownWeight, shipmentWeight: g.shipmentWeight, awb: g.awb,
      flights: g.flights, revenue: g.revenue, revenueUsd: g.revenueUsd,
    };
  }).sort((a, b) => b.shipmentWeight - a.shipmentWeight);

  return { airport: airportCode, routes, direct: routes.filter((r) => r.type === 'DIRECT'), transshipment: routes.filter((r) => r.type === 'TRANSSHIPMENT') };
}

export function networkPayload(filters) {
  const sel = select(filters);
  const cols = c();
  const routesAll = groupBy(sel, 'route', { sortBy: 'shipmentWeight', detail: false });
  const top = routesAll.slice(0, 10).map((r) => r.key);
  const byStatusRoute = (status) => slim(groupBy(Int32Array.from([...sel].filter((i) => cols.statusRoute[i] === status)), 'route', { sortBy: 'shipmentWeight', limit: 10 }));
  return {
    kpi: kpiWithComparison(filters),
    topRoutes: slim(routesAll.slice(0, 10)),
    routeCount: routesAll.length,
    sectors: slim(groupBy(sel, 'sector', { limit: 15 })),
    sectorCount: new Set([...sel].map((i) => cols.sector[i])).size,
    dom1Routes: byStatusRoute('DOM1'),
    dom2Routes: byStatusRoute('DOM2'),
    internationalRoutes: byStatusRoute('INTERNATIONAL'),
    routeType: slim(groupBy(sel, 'routeType')),
    routeTypeByStatusRoute: slim(groupBy(sel, (i) => `${cols.statusRoute[i]}|${cols.routeType[i]}`)),
    statusRoute: slim(groupBy(sel, 'statusRoute')),
    contribution: pareto(routesAll, 'shipmentWeight', 25),
    monthlyRoutes: monthly(filters, 'route', top),
    periods: effectivePeriods(filters),
    marketShare: { available: false, reason: 'Market share requires external market (industry) data, which has not been uploaded.' },
  };
}

// ------------------------------------------------------------------ FLIGHTS & STATIONS
export function flightsPayload(filters) {
  const sel = select(filters);
  const cols = c();
  // per flight-leg operation weight distribution
  const legOps = groupBy(sel, 'flightLeg', { sortBy: 'none' });
  const buckets = [0, 100, 250, 500, 1000, 2000, 3000, 5000];
  const hist = buckets.map((b, idx) => ({ key: idx === buckets.length - 1 ? `≥${b}` : `${b}–${buckets[idx + 1]}`, from: b, to: buckets[idx + 1] ?? Infinity, flights: 0 }));
  for (const g of legOps) { const h = hist.findLast((x) => g.flownWeight >= x.from); h.flights++; }
  const weekday = groupBy(sel, (i) => new Date(cols.date[i] + 'T00:00:00Z').getUTCDay(), { sortBy: 'none' });
  const stations = stationStats(sel);
  const topStations = stations.slice(0, 10).map((s) => s.key);
  return {
    kpi: kpiWithComparison(filters),
    daily: slim(groupBy(sel, 'date', { sortBy: 'none' })),
    acType: slim(groupBy(sel, 'ac')),
    acTypeMonthly: monthly(filters, 'ac'),
    stations: stations.slice(0, 40),
    stationCount: stations.length,
    topFlights: slim(groupBy(sel, 'flight', { sortBy: 'flownWeight', limit: 15 })),
    flightNumberCount: new Set([...sel].map((i) => cols.flight[i])).size,
    topFlightsByFrequency: slim(groupBy(sel, 'flight', { sortBy: 'flights', limit: 15 })),
    cwPerFlightHistogram: hist.map(({ key, flights }) => ({ key, flights })),
    weekday: weekday.map((w) => ({ ...w, key: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][w.key] })),
    monthly: monthly(filters),
    stationMonthly: monthly(filters, 'origin', topStations),
    periods: effectivePeriods(filters),
  };
}

// ------------------------------------------------------------------ AGENTS
export function agentsPayload(filters) {
  const sel = select(filters);
  const cols = c();
  const agents = groupBy(sel, 'agent', { sortBy: 'revenue', detail: true });
  const total = kpis(sel);
  const topKeys = agents.slice(0, 15).map((a) => a.key);
  const periods = effectivePeriods(filters);
  const monthlyAgents = monthly(filters, 'agent', agents.slice(0, 40).map((a) => a.key));
  const prevP = periods.length > 1 ? periods[periods.length - 2] : null;
  const withMom = monthlyAgents.filter((a) => a.mom && a.mom.shipmentWeight !== null && prevP && (a.byPeriod[prevP]?.shipmentWeight || 0) >= 1000); // ignore tiny bases (<1 t)
  const growth = [...withMom].sort((a, b) => b.mom.shipmentWeight - a.mom.shipmentWeight).slice(0, 8);
  const decline = [...withMom].sort((a, b) => a.mom.shipmentWeight - b.mom.shipmentWeight).filter((a) => a.mom.shipmentWeight < 0).slice(0, 8);
  // booking lead time (booking_date -> flown_date) per AWB (first leg)
  const leadBuckets = [
    { key: 'Same day', test: (d) => d <= 0 }, { key: '1 day', test: (d) => d === 1 }, { key: '2 days', test: (d) => d === 2 },
    { key: '3–7 days', test: (d) => d >= 3 && d <= 7 }, { key: '8–14 days', test: (d) => d >= 8 && d <= 14 }, { key: '15+ days', test: (d) => d >= 15 },
  ];
  const leadAgg = leadBuckets.map((b) => ({ key: b.key, awb: 0, weight: 0 }));
  const seen = new Set(); let leadSum = 0, leadN = 0;
  for (const i of sel) {
    const a = cols.awbId[i]; if (seen.has(a)) continue; seen.add(a);
    const d = cols.leadDays[i]; if (!Number.isFinite(d)) continue;
    const b = leadBuckets.findIndex((x) => x.test(d)); if (b >= 0) { leadAgg[b].awb++; leadAgg[b].weight += cols.awbW[i]; }
    leadSum += Math.max(0, d); leadN++;
  }
  const hhi = agents.reduce((s, a) => s + Math.pow((a.revenue / (total.revenue || 1)) * 100, 2), 0);
  return {
    kpi: kpiWithComparison(filters),
    agentCount: agents.length,
    topByRevenue: slim(agents.slice(0, 10)),
    topByWeight: slim([...agents].sort((a, b) => b.shipmentWeight - a.shipmentWeight).slice(0, 10)),
    ranking: agents.slice(0, 60).map((a, idx) => ({ rank: idx + 1, ...slim([a])[0], routes: a.routes, share: share(a.revenue, total.revenue) })),
    contribution: pareto(agents, 'revenue', 25),
    concentration: { top5: share(agents.slice(0, 5).reduce((s, a) => s + a.revenue, 0), total.revenue), top10: share(agents.slice(0, 10).reduce((s, a) => s + a.revenue, 0), total.revenue), hhi: Math.round(hhi) },
    agentType: slim(groupBy(sel, 'agentType', { sortBy: 'revenue' })),
    leadTime: { buckets: leadAgg.map((b) => ({ ...b, weight: Math.round(b.weight) })), avgDays: leadN ? Math.round((leadSum / leadN) * 10) / 10 : null, note: 'Booking-to-flown lead time per AWB. Booked weights are empty in source, so "booked but not flown" cannot be measured.' },
    agentRoutes: pivot(Int32Array.from([...sel].filter((i) => topKeys.slice(0, 10).includes(cols.agent[i]))), 'agent', 'route', 'shipmentWeight', 10),
    monthlyAgents: monthlyAgents.slice(0, 15),
    growth, decline,
    periods,
  };
}

// ------------------------------------------------------------------ COMMODITY
export function commodityPayload(filters) {
  const sel = select(filters);
  const cols = c();
  const comm = groupBy(sel, 'commodity', { sortBy: 'shipmentWeight' });
  const promo = groupBy(Int32Array.from([...sel].filter((i) => cols.promo[i])), 'promo', { sortBy: 'shipmentWeight' });
  const promoAvailablePeriods = [...new Set([...sel].filter((i) => cols.promo[i]).map((i) => cols.period[i]))].sort();
  return {
    kpi: kpiWithComparison(filters),
    products: slim(groupBy(sel, 'product', { sortBy: 'shipmentWeight' })),
    commodities: slim(comm.slice(0, 20)),
    commodityCount: comm.length,
    revenueByCommodity: slim([...comm].sort((a, b) => b.revenue - a.revenue).slice(0, 15)),
    commodityByRoute: pivot(sel, 'product', 'route', 'shipmentWeight', 10),
    statusRouteMix: slim(groupBy(sel, (i) => `${cols.statusRoute[i]}|${cols.product[i]}`, { sortBy: 'shipmentWeight' })),
    monthlyProducts: monthly(filters, 'product'),
    promoCodes: { rows: slim(promo), periodsWithData: promoAvailablePeriods },
    crown: { definitionVerified: false, message: 'Crown Performance is not calculated: no verified business definition was supplied. Records with promo_code = "CROWN" are shown as a raw source category only.', crownRows: promo.find((p) => p.key === 'CROWN') || null },
    periods: effectivePeriods(filters),
  };
}

// ------------------------------------------------------------------ REVENUE
export function revenuePayload(filters) {
  const sel = select(filters);
  const cols = c();
  const periods = effectivePeriods(filters);
  const fx = periods.map((p) => {
    const ds = store.activeDatasets.filter((d) => `${d.period_year}-${String(d.period_month).padStart(2, '0')}` === p);
    return { period: p, usdRate: ds.map((d) => d.usd_rate).filter(Boolean), datasets: ds.map((d) => d.name) };
  });
  let disc = 0; for (const i of sel) disc += cols.discount[i];
  const routes = groupBy(sel, 'route', { sortBy: 'revenue' });
  return {
    kpi: kpiWithComparison(filters),
    byRoute: slim(routes.slice(0, 15)),
    yieldByRoute: slim(routes.filter((r) => r.flownWeight >= 5000).sort((a, b) => b.revPerKg - a.revPerKg).slice(0, 15)),
    byAgent: slim(groupBy(sel, 'agent', { sortBy: 'revenue', limit: 15 })),
    byCommodity: slim(groupBy(sel, 'commodity', { sortBy: 'revenue', limit: 15 })),
    byProduct: slim(groupBy(sel, 'product', { sortBy: 'revenue' })),
    byStatusRoute: slim(groupBy(sel, 'statusRoute', { sortBy: 'revenue' })),
    byRouteType: slim(groupBy(sel, 'routeType', { sortBy: 'revenue' })),
    daily: slim(groupBy(sel, 'date', { sortBy: 'none' })),
    monthly: monthly(filters),
    currency: { base: 'IDR', fx, note: 'total_revenue is in IDR. USD values = IDR ÷ the USD exchange rate stored in each dataset (column "USD").' },
    discount: { sumSource: Math.round(disc), note: 'Source "discount" field (IDR). Not deducted: in most rows total_revenue already equals chargeable_weight × rate, so whether discount is already netted cannot be verified.' },
    basicFare: { monetaryAvailable: false, note: 'The source column "basic_fare" holds kilograms (it equals chargeable_weight and is filled on exactly one leg per AWB). It is used as the AWB-level weight counted once. A monetary basic fare is not present in these datasets.' },
    periods,
  };
}

// ------------------------------------------------------------------ DRILL-DOWN
export function drillPayload(filters, kind, key) {
  const extra = { route: { route: [key] }, sector: { sector: [key] }, agent: { agent: [key] }, commodity: { commodity: [key] }, product: { product: [key] },
    flight: { flightNo: [key] }, airport: { airport: [key] }, acType: { acType: [key] }, routeType: { routeType: [key] }, statusRoute: { statusRoute: [key] } }[kind];
  if (!extra) throw Object.assign(new Error('Unknown drill kind'), { status: 400 });
  const f = { ...normalizeFilters(filters), ...extra };
  const sel = select(f);
  const cols = c();
  const out = { kind, key, filters: f, kpi: kpiWithComparison(f), monthly: monthly({ ...f, periods: [] }), periods: effectivePeriods(f) }; // monthly comparison always spans all available months
  if (kind !== 'route') out.topRoutes = slim(groupBy(sel, 'route', { sortBy: 'shipmentWeight', limit: 8 }));
  if (kind !== 'agent') out.topAgents = slim(groupBy(sel, 'agent', { sortBy: 'revenue', limit: 8 }));
  if (kind !== 'flight') out.topFlights = slim(groupBy(sel, 'flight', { limit: 8 }));
  out.sectors = slim(groupBy(sel, 'sector', { limit: 8 }));
  out.products = slim(groupBy(sel, 'product', { sortBy: 'shipmentWeight', limit: 8 }));
  out.daily = slim(groupBy(sel, 'date', { sortBy: 'none' }));
  if (kind === 'route' || kind === 'sector') {
    out.itineraries = groupBy(sel, (i) => cols.itinerary[i] || cols.sector[i], { sortBy: 'shipmentWeight', limit: 10 })
      .map((g) => ({ itinerary: g.key, segments: store.segmentsByItin.get(g.key) || null, ...slim([g])[0] }));
    out.routeType = slim(groupBy(sel, 'routeType'));
  }
  if (kind === 'airport') {
    const st = stationStats(sel).find((s) => s.key === key);
    out.station = st || null;
    out.outbound = slim(groupBy(Int32Array.from([...sel].filter((i) => cols.origin[i] === key)), 'sector', { limit: 10 }));
    out.inbound = slim(groupBy(Int32Array.from([...sel].filter((i) => cols.dest[i] === key)), 'sector', { limit: 10 }));
    out.airport = airportTable()[key] || null;
  }
  return out;
}

// ------------------------------------------------------------------ RECORDS
const REC_FIELDS = ['dataset', 'srcRow', 'period', 'awb', 'date', 'bookingDate', 'flight', 'ac', 'origin', 'dest', 'sector', 'route', 'routeType', 'statusRouteSrc', 'statusRoute', 'agent', 'agentType', 'product', 'commodity', 'pieces', 'cw', 'awbW', 'rate', 'rev', 'revUsd', 'discount', 'itinerary', 'promo'];
export const RECORD_LABELS = {
  dataset: 'Dataset', srcRow: 'Source Row', period: 'Reporting Period', awb: 'AWB', date: 'Flown Date', bookingDate: 'Booking Date', flight: 'Flight No',
  ac: 'Aircraft', origin: 'Leg Origin', dest: 'Leg Destination', sector: 'Sector (Leg)', route: 'Route (O&D)', routeType: 'Route Type', statusRouteSrc: 'Status Route (source)',
  statusRoute: 'Status Route Category', agent: 'Agent', agentType: 'Agent Type', product: 'Product', commodity: 'Commodity', pieces: 'Pieces', cw: 'Chargeable Weight (kg)',
  awbW: 'AWB Weight (basic_fare, once per AWB)', rate: 'Rate', rev: 'Revenue (IDR)', revUsd: 'Revenue (USD)', discount: 'Discount (source)', itinerary: 'Itinerary', promo: 'Promo Code',
};
export function recordRow(i) {
  const cols = c();
  const dsName = store.datasets.find((d) => d.id === cols.ds[i])?.name || cols.ds[i];
  const o = {};
  for (const f of REC_FIELDS) {
    if (f === 'dataset') o[f] = dsName;
    else { let v = cols[f][i]; if (typeof v === 'number' && !Number.isFinite(v)) v = null; o[f] = v; }
  }
  if (o.revUsd !== null) o.revUsd = Math.round(o.revUsd * 100) / 100;
  return o;
}
export function recordsPayload(filters, { page = 1, pageSize = 50, sort = 'date', dir = 'desc', search = '' } = {}) {
  let sel = [...select(filters)];
  const cols = c();
  if (search) {
    const s = String(search).toUpperCase();
    sel = sel.filter((i) => cols.awb[i].includes(s) || cols.flight[i].includes(s) || cols.agent[i].toUpperCase().includes(s) || cols.route[i].includes(s));
  }
  const col = REC_FIELDS.includes(sort) && sort !== 'dataset' ? cols[sort] : cols.date;
  const m = dir === 'asc' ? 1 : -1;
  sel.sort((a, b) => (col[a] > col[b] ? m : col[a] < col[b] ? -m : a - b));
  const total = sel.length;
  const p = Math.max(1, Number(page)); const ps = Math.min(500, Math.max(1, Number(pageSize)));
  return { total, page: p, pageSize: ps, columns: REC_FIELDS.map((f) => ({ key: f, label: RECORD_LABELS[f] })), rows: sel.slice((p - 1) * ps, p * ps).map(recordRow) };
}
