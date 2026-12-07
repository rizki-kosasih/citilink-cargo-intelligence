// AI Interpretation Engine — rule-based layer.
// It NEVER calculates its own numbers: every figure comes from the Analytics Engine (engine/*).
// Each insight: finding, supporting metrics, period, data source, recommendation, confidence/limitations.
import { store } from '../engine/store.js';
import { select, kpis, groupBy, kpiWithComparison, monthly, effectivePeriods, previousPeriod, share, mom } from '../engine/aggregate.js';
import { stationStats } from '../engine/modules.js';

const L = (lang, en, id) => (lang === 'id' ? id : en);
export const fmt = {
  kg(v, lang) { if (v === null || v === undefined) return 'N/A'; return `${num(v, 0, lang)} kg`; },
  idr(v, lang) { if (v === null || v === undefined) return 'N/A'; return `Rp ${num(v, 0, lang)}`; },
  pct(v, lang) { return v === null || v === undefined ? 'N/A' : `${v > 0 ? '+' : ''}${num(v, 1, lang)}%`; },
  share(v, lang) { return v === null || v === undefined ? 'N/A' : `${num(v, 1, lang)}%`; },
  n(v, lang) { return v === null || v === undefined ? 'N/A' : num(v, 0, lang); },
};
function num(v, d, lang) { return Number(v).toLocaleString(lang === 'id' ? 'id-ID' : 'en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); }
const periodLabel = (p, lang) => { if (!p) return ''; const [y, m] = p.split('-'); const names = lang === 'id' ? ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'] : ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']; return `${names[Number(m) - 1]} ${y}`; };
export const periodsLabel = (ps, lang) => (ps.length ? ps.map((p) => periodLabel(p, lang)).join(' + ') : L(lang, 'No data', 'Tidak ada data'));

function sourceOf(periods) {
  return store.activeDatasets.filter((d) => periods.includes(`${d.period_year}-${String(d.period_month).padStart(2, '0')}`)).map((d) => `${d.name} (${d.source_file})`).join('; ');
}

/** Builds the comparison context: current period(s) and, when meaningful, a single previous month. */
function comparisonContext(filters) {
  const periods = effectivePeriods(filters);
  if (periods.length === 1 && store.periods.includes(previousPeriod(periods[0]))) return { cur: periods[0], prev: previousPeriod(periods[0]) };
  if (periods.length >= 2) { const cur = periods[periods.length - 1]; const prev = periods[periods.length - 2]; if (previousPeriod(cur) === prev) return { cur, prev }; }
  return null;
}

export function generateInsights(filters, lang = 'en') {
  const periods = effectivePeriods(filters);
  const sel = select(filters);
  if (!sel.length) return [];
  const total = kpis(sel);
  const src = sourceOf(periods);
  const pl = periodsLabel(periods, lang);
  const cmp = comparisonContext(filters);
  const out = [];
  const push = (o) => out.push({ period: pl, source: src, ...o });

  // 1. Overall performance
  {
    const k = kpiWithComparison(cmp ? { ...filters, periods: [cmp.cur] } : filters);
    const m = k.comparison?.mom;
    push({
      id: 'overall', category: L(lang, 'Overall performance', 'Kinerja keseluruhan'), severity: 'info',
      title: L(lang, 'Cargo performance overview', 'Ringkasan kinerja kargo'),
      finding: L(lang,
        `${pl}: ${fmt.kg(total.shipmentWeight, lang)} shipped on ${fmt.n(total.awb, lang)} unique AWBs across ${fmt.n(total.flights, lang)} flight-leg operations, generating ${fmt.idr(total.revenue, lang)} revenue (${fmt.idr(total.revPerKg, lang)} per flown kg).`,
        `${pl}: ${fmt.kg(total.shipmentWeight, lang)} dikirim melalui ${fmt.n(total.awb, lang)} AWB unik pada ${fmt.n(total.flights, lang)} operasi leg penerbangan, dengan pendapatan ${fmt.idr(total.revenue, lang)} (${fmt.idr(total.revPerKg, lang)} per kg terbang).`) +
        (m ? L(lang, ` Versus ${periodLabel(cmp.prev, lang)}: shipment weight ${fmt.pct(m.shipmentWeight, lang)}, revenue ${fmt.pct(m.revenue, lang)}, AWB ${fmt.pct(m.awb, lang)}.`, ` Dibanding ${periodLabel(cmp.prev, lang)}: berat kiriman ${fmt.pct(m.shipmentWeight, lang)}, pendapatan ${fmt.pct(m.revenue, lang)}, AWB ${fmt.pct(m.awb, lang)}.`) : ''),
      metrics: [
        { label: L(lang, 'Shipment weight (unique AWB)', 'Berat kiriman (AWB unik)'), value: fmt.kg(total.shipmentWeight, lang) },
        { label: L(lang, 'Flown leg weight', 'Berat leg terbang'), value: fmt.kg(total.flownWeight, lang) },
        { label: 'Unique AWB', value: fmt.n(total.awb, lang) },
        { label: L(lang, 'Revenue', 'Pendapatan'), value: fmt.idr(total.revenue, lang) },
        ...(m ? [{ label: `MoM ${L(lang, 'revenue', 'pendapatan')}`, value: fmt.pct(m.revenue, lang) }] : []),
      ],
      recommendation: m && m.revenue !== null && m.revenue < 0
        ? L(lang, 'Revenue fell month-on-month: review the routes and agents with the largest declines (see Agent & Route modules) before the next sales cycle.', 'Pendapatan turun dibanding bulan lalu: tinjau rute dan agen dengan penurunan terbesar (modul Agent & Route) sebelum siklus penjualan berikutnya.')
        : L(lang, 'Use the route and agent breakdowns to protect the largest contributors and identify under-served sectors.', 'Gunakan rincian rute dan agen untuk menjaga kontributor terbesar dan menemukan sektor yang belum optimal.'),
      confidence: 'High',
      limitations: L(lang, 'Revenue is leg-level prorated IDR revenue from source; MoM is shown only when the previous calendar month exists.', 'Pendapatan adalah pendapatan IDR per leg (prorata) dari sumber; MoM hanya ditampilkan bila bulan sebelumnya tersedia.'),
    });
  }
  // 2. Cargo category mix from source Status Route
  {
    const groups = groupBy(sel, 'statusRoute');
    const byKey = Object.fromEntries(groups.map((x) => [x.key, x]));
    const dom1 = byKey.DOM1, dom2 = byKey.DOM2, intl = byKey.INTERNATIONAL;
    if (dom1 || dom2 || intl) {
      const labels = [['DOM 1', dom1], ['DOM 2', dom2], ['INT', intl]].filter(([, g]) => g);
      push({
        id: 'scope', category: L(lang, 'Cargo category', 'Kategori kargo'), severity: 'info',
        title: L(lang, 'Cargo mix by Status Route', 'Komposisi kargo berdasarkan Status Route'),
        finding: L(lang,
          labels.map(([label, g]) => `${label}: ${fmt.kg(g.flownWeight, lang)} (${fmt.share(share(g.flownWeight, total.flownWeight), lang)} of flown weight)`).join('; ') + '.',
          labels.map(([label, g]) => `${label}: ${fmt.kg(g.flownWeight, lang)} (${fmt.share(share(g.flownWeight, total.flownWeight), lang)} dari flown weight)`).join('; ') + '.'),
        metrics: labels.map(([label, g]) => ({ label: `${label} flown weight`, value: fmt.kg(g.flownWeight, lang) })),
        recommendation: L(lang, 'Review DOM 1, DOM 2, and INT separately when setting commercial priorities.', 'Tinjau DOM 1, DOM 2, dan INT secara terpisah saat menentukan prioritas komersial.'),
        confidence: 'High',
        limitations: L(lang, 'Categories come from the source Status Route field; records with Status Route empty/0 are classified by the source rule (origin CGK/HLP = DOM 1, other Indonesian origin = DOM 2, foreign origin = INT). DOM 1 + DOM 2 + INT = All Cargo.', 'Kategori berasal dari kolom Status Route sumber; record dengan Status Route kosong/0 diklasifikasikan dengan aturan sumber (asal CGK/HLP = DOM 1, asal domestik lain = DOM 2, asal luar negeri = INT). DOM 1 + DOM 2 + INT = All Cargo.'),
      });
    }
  }
  // 3. Route concentration
  {
    const routes = groupBy(sel, 'route', { sortBy: 'shipmentWeight' });
    const top5 = routes.slice(0, 5);
    const s5 = share(top5.reduce((s, r) => s + r.shipmentWeight, 0), routes.reduce((s, r) => s + r.shipmentWeight, 0));
    if (top5.length) push({
      id: 'routes', category: L(lang, 'Network', 'Jaringan'), severity: s5 > 40 ? 'warning' : 'info',
      title: L(lang, 'Route concentration', 'Konsentrasi rute'),
      finding: L(lang,
        `The top 5 of ${routes.length} O&D routes account for ${fmt.share(s5, lang)} of shipment weight. Leading route: ${top5[0].key} (${fmt.kg(top5[0].shipmentWeight, lang)}, ${fmt.n(top5[0].awb, lang)} AWB).`,
        `5 teratas dari ${routes.length} rute O&D menyumbang ${fmt.share(s5, lang)} berat kiriman. Rute teratas: ${top5[0].key} (${fmt.kg(top5[0].shipmentWeight, lang)}, ${fmt.n(top5[0].awb, lang)} AWB).`),
      metrics: top5.map((r) => ({ label: r.key, value: `${fmt.kg(r.shipmentWeight, lang)} · ${fmt.idr(r.revenue, lang)}` })),
      recommendation: L(lang, 'Protect capacity on the top routes and monitor them weekly; a disruption on these routes has an outsized effect on total volume.', 'Lindungi kapasitas pada rute teratas dan pantau mingguan; gangguan di rute ini berdampak besar pada total volume.'),
      confidence: 'High', limitations: L(lang, 'Route = journey origin–destination from the source "Route" field; transshipment journeys include partner-carrier legs.', 'Rute = asal–tujuan perjalanan dari kolom "Route"; perjalanan transshipment mencakup leg maskapai mitra.'),
    });
  }
  // 4. Agent concentration and top agent
  {
    const agents = groupBy(sel, 'agent', { sortBy: 'revenue' });
    const t10 = share(agents.slice(0, 10).reduce((s, a) => s + a.revenue, 0), total.revenue);
    if (agents.length) push({
      id: 'agents', category: L(lang, 'Commercial', 'Komersial'), severity: t10 > 50 ? 'warning' : 'info',
      title: L(lang, 'Agent revenue contribution', 'Kontribusi pendapatan agen'),
      finding: L(lang,
        `${agents.length} active agents. Top 10 agents generate ${fmt.share(t10, lang)} of revenue; #1 is ${agents[0].key} with ${fmt.idr(agents[0].revenue, lang)} (${fmt.share(share(agents[0].revenue, total.revenue), lang)}).`,
        `${agents.length} agen aktif. 10 agen teratas menghasilkan ${fmt.share(t10, lang)} pendapatan; #1 adalah ${agents[0].key} dengan ${fmt.idr(agents[0].revenue, lang)} (${fmt.share(share(agents[0].revenue, total.revenue), lang)}).`),
      metrics: agents.slice(0, 5).map((a) => ({ label: a.key, value: fmt.idr(a.revenue, lang) })),
      recommendation: t10 > 50
        ? L(lang, 'Revenue depends heavily on a few agents: formalise key-account plans and diversify by developing mid-tier agents.', 'Pendapatan sangat bergantung pada sedikit agen: susun rencana key-account dan diversifikasi dengan mengembangkan agen menengah.')
        : L(lang, 'Revenue is spread across many agents; focus sales effort on mid-tier agents with growth momentum.', 'Pendapatan tersebar pada banyak agen; fokuskan upaya penjualan pada agen menengah yang sedang tumbuh.'),
      confidence: 'High', limitations: L(lang, 'Each AWB has exactly one agent in source (verified), so no allocation across agents is needed.', 'Setiap AWB memiliki tepat satu agen di sumber (terverifikasi), sehingga tidak perlu alokasi antar agen.'),
    });
  }
  // 5-7: month-on-month dynamics (only with a valid previous month)
  if (cmp) {
    const f2 = { ...filters, periods: [cmp.prev, cmp.cur] };
    const agentsM = monthly(f2, 'agent', groupBy(select(f2), 'agent', { sortBy: 'shipmentWeight', limit: 60 }).map((a) => a.key));
    const valid = agentsM.filter((a) => a.byPeriod[cmp.prev] && a.byPeriod[cmp.cur] && a.byPeriod[cmp.prev].shipmentWeight >= 5000);
    const dec = [...valid].sort((a, b) => a.mom.shipmentWeight - b.mom.shipmentWeight).filter((a) => a.mom.shipmentWeight < -10).slice(0, 5);
    const gro = [...valid].sort((a, b) => b.mom.shipmentWeight - a.mom.shipmentWeight).filter((a) => a.mom.shipmentWeight > 10).slice(0, 5);
    const lost = agentsM.filter((a) => a.byPeriod[cmp.prev] && !a.byPeriod[cmp.cur] && a.byPeriod[cmp.prev].shipmentWeight >= 5000);
    if (dec.length || lost.length) push({
      id: 'agents-decline', category: L(lang, 'Commercial', 'Komersial'), severity: 'warning', period: `${periodLabel(cmp.prev, lang)} → ${periodLabel(cmp.cur, lang)}`,
      title: L(lang, 'Declining agents', 'Agen yang menurun'),
      finding: L(lang, `${dec.length} large agents (≥5 t in ${periodLabel(cmp.prev, lang)}) dropped more than 10% in shipment weight${lost.length ? `, and ${lost.length} did not ship at all in ${periodLabel(cmp.cur, lang)}` : ''}.`,
        `${dec.length} agen besar (≥5 t pada ${periodLabel(cmp.prev, lang)}) turun lebih dari 10% berat kirimannya${lost.length ? `, dan ${lost.length} tidak mengirim sama sekali pada ${periodLabel(cmp.cur, lang)}` : ''}.`),
      metrics: [...dec.map((a) => ({ label: a.key, value: `${fmt.kg(a.byPeriod[cmp.prev].shipmentWeight, lang)} → ${fmt.kg(a.byPeriod[cmp.cur].shipmentWeight, lang)} (${fmt.pct(a.mom.shipmentWeight, lang)})` })),
        ...lost.slice(0, 3).map((a) => ({ label: a.key, value: `${fmt.kg(a.byPeriod[cmp.prev].shipmentWeight, lang)} → 0` }))],
      recommendation: L(lang, 'Contact these agents to understand the drop (price, capacity, competitor, seasonality) and agree recovery actions.', 'Hubungi agen tersebut untuk memahami penurunan (harga, kapasitas, pesaing, musiman) dan sepakati langkah pemulihan.'),
      confidence: 'Medium', limitations: L(lang, 'Two months only: changes may reflect seasonality. Causes are not visible in the data.', 'Hanya dua bulan: perubahan dapat dipengaruhi musim. Penyebab tidak terlihat dalam data.'),
    });
    if (gro.length) push({
      id: 'agents-growth', category: L(lang, 'Commercial', 'Komersial'), severity: 'positive', period: `${periodLabel(cmp.prev, lang)} → ${periodLabel(cmp.cur, lang)}`,
      title: L(lang, 'Growing agents', 'Agen yang tumbuh'),
      finding: L(lang, `${gro.length} large agents grew shipment weight by more than 10%; the strongest is ${gro[0].key} (${fmt.pct(gro[0].mom.shipmentWeight, lang)}).`, `${gro.length} agen besar tumbuh lebih dari 10%; terkuat ${gro[0].key} (${fmt.pct(gro[0].mom.shipmentWeight, lang)}).`),
      metrics: gro.map((a) => ({ label: a.key, value: `${fmt.kg(a.byPeriod[cmp.cur].shipmentWeight, lang)} (${fmt.pct(a.mom.shipmentWeight, lang)})` })),
      recommendation: L(lang, 'Offer growing agents capacity commitments or volume incentives on their main routes to sustain momentum.', 'Tawarkan komitmen kapasitas atau insentif volume pada rute utama agen yang tumbuh untuk menjaga momentum.'),
      confidence: 'Medium', limitations: L(lang, 'Growth is month-on-month only; correlation with any promotion is not causation.', 'Pertumbuhan hanya bulan-ke-bulan; korelasi dengan promosi bukan berarti sebab-akibat.'),
    });
    // stations
    const sc = stationStats(select({ ...filters, periods: [cmp.cur] })), sp = new Map(stationStats(select({ ...filters, periods: [cmp.prev] })).map((s) => [s.key, s]));
    const stDec = sc.filter((s) => sp.get(s.key) && sp.get(s.key).totalWeight >= 20000).map((s) => ({ ...s, m: mom(s.totalWeight, sp.get(s.key).totalWeight), prev: sp.get(s.key).totalWeight })).filter((s) => s.m !== null && s.m < -5).sort((a, b) => a.m - b.m).slice(0, 5);
    const newSt = sc.filter((s) => !sp.get(s.key) && s.totalWeight > 0);
    if (stDec.length || newSt.length) push({
      id: 'stations', category: L(lang, 'Stations', 'Stasiun'), severity: stDec.length ? 'warning' : 'info', period: `${periodLabel(cmp.prev, lang)} → ${periodLabel(cmp.cur, lang)}`,
      title: L(lang, 'Station throughput changes', 'Perubahan throughput stasiun'),
      finding: (stDec.length ? L(lang, `${stDec.length} stations handled >5% less cargo (inbound + outbound flown weight); largest decline ${stDec[0].key} (${fmt.pct(stDec[0].m, lang)}).`, `${stDec.length} stasiun menangani kargo >5% lebih sedikit (berat terbang masuk + keluar); penurunan terbesar ${stDec[0].key} (${fmt.pct(stDec[0].m, lang)}).`) : '') +
        (newSt.length ? L(lang, ` New station(s) with cargo: ${newSt.map((s) => s.key).join(', ')}.`, ` Stasiun baru dengan kargo: ${newSt.map((s) => s.key).join(', ')}.`) : ''),
      metrics: [...stDec.map((s) => ({ label: `${s.key}${s.city ? ' · ' + s.city : ''}`, value: `${fmt.kg(s.prev, lang)} → ${fmt.kg(s.totalWeight, lang)} (${fmt.pct(s.m, lang)})` })), ...newSt.map((s) => ({ label: s.key, value: fmt.kg(s.totalWeight, lang) }))],
      recommendation: L(lang, 'Review flight schedule changes and local sales activity at declining stations; plan ground handling for new stations.', 'Tinjau perubahan jadwal penerbangan dan aktivitas penjualan lokal di stasiun yang menurun; siapkan ground handling untuk stasiun baru.'),
      confidence: 'Medium', limitations: L(lang, 'Station volume = flown leg weight departing + arriving. Schedule/capacity data is not available.', 'Volume stasiun = berat leg terbang berangkat + tiba. Data jadwal/kapasitas tidak tersedia.'),
    });
    // products
    const pm = monthly(f2, 'product').filter((p) => p.mom && p.byPeriod[cmp.prev]?.shipmentWeight >= 10000).sort((a, b) => b.mom.shipmentWeight - a.mom.shipmentWeight);
    if (pm.length) push({
      id: 'commodity', category: L(lang, 'Commodity', 'Komoditas'), severity: 'info', period: `${periodLabel(cmp.prev, lang)} → ${periodLabel(cmp.cur, lang)}`,
      title: L(lang, 'Commodity (product) momentum', 'Momentum komoditas (produk)'),
      finding: L(lang, `Fastest-growing product: ${pm[0].key} (${fmt.pct(pm[0].mom.shipmentWeight, lang)}); weakest: ${pm[pm.length - 1].key} (${fmt.pct(pm[pm.length - 1].mom.shipmentWeight, lang)}).`, `Produk dengan pertumbuhan tercepat: ${pm[0].key} (${fmt.pct(pm[0].mom.shipmentWeight, lang)}); terlemah: ${pm[pm.length - 1].key} (${fmt.pct(pm[pm.length - 1].mom.shipmentWeight, lang)}).`),
      metrics: pm.slice(0, 6).map((p) => ({ label: p.key, value: `${fmt.kg(p.byPeriod[cmp.cur]?.shipmentWeight, lang)} (${fmt.pct(p.mom.shipmentWeight, lang)})` })),
      recommendation: L(lang, 'Prioritise growing perishable/special products with handling readiness at key stations; investigate drivers of the weakest product.', 'Prioritaskan produk yang tumbuh dengan kesiapan penanganan di stasiun utama; telusuri penyebab produk yang paling lemah.'),
      confidence: 'Medium', limitations: L(lang, 'Product categories are taken as-is from the source "product" field.', 'Kategori produk diambil apa adanya dari kolom "product".'),
    });
  }
  // 8. Yield outliers
  {
    const routes = groupBy(sel, 'route', { sortBy: 'flownWeight' }).filter((r) => r.flownWeight >= Math.max(20000, total.flownWeight * 0.005));
    if (routes.length >= 5) {
      const lo = [...routes].sort((a, b) => a.revPerKg - b.revPerKg).slice(0, 4);
      push({
        id: 'yield', category: L(lang, 'Revenue', 'Pendapatan'), severity: 'info',
        title: L(lang, 'Low-yield high-volume routes', 'Rute volume besar dengan yield rendah'),
        finding: L(lang, `Average yield is ${fmt.idr(total.revPerKg, lang)} per flown kg. Among high-volume routes, the lowest yields are ${lo.map((r) => `${r.key} (${fmt.idr(r.revPerKg, lang)})`).join(', ')}.`, `Rata-rata yield ${fmt.idr(total.revPerKg, lang)} per kg terbang. Di antara rute volume besar, yield terendah: ${lo.map((r) => `${r.key} (${fmt.idr(r.revPerKg, lang)})`).join(', ')}.`),
        metrics: lo.map((r) => ({ label: r.key, value: `${fmt.kg(r.flownWeight, lang)} · ${fmt.idr(r.revPerKg, lang)}/kg` })),
        recommendation: L(lang, 'Review rate levels and prorate shares on these routes; check whether low yield reflects interline prorates or contract pricing.', 'Tinjau tarif dan pembagian prorata pada rute ini; cek apakah yield rendah karena prorata interline atau harga kontrak.'),
        confidence: 'Medium', limitations: L(lang, 'Yield = revenue ÷ flown leg weight. Multi-leg journeys spread revenue over several legs, which lowers per-kg yield by construction.', 'Yield = pendapatan ÷ berat leg terbang. Perjalanan multi-leg membagi pendapatan ke beberapa leg sehingga yield per kg lebih rendah.'),
      });
    }
  }
  // 9. Aircraft load
  {
    const ac = groupBy(sel, 'ac');
    if (ac.length > 1) push({
      id: 'aircraft', category: L(lang, 'Operations', 'Operasional'), severity: 'info',
      title: L(lang, 'Cargo per flight by aircraft type', 'Kargo per penerbangan per tipe pesawat'),
      finding: ac.map((a) => L(lang, `${a.key}: ${fmt.n(a.flights, lang)} flight legs, ${fmt.kg(a.cwPerFlight, lang)} per flight`, `${a.key}: ${fmt.n(a.flights, lang)} leg penerbangan, ${fmt.kg(a.cwPerFlight, lang)} per penerbangan`)).join('; ') + '.',
      metrics: ac.map((a) => ({ label: a.key, value: `${fmt.kg(a.flownWeight, lang)} (${fmt.share(share(a.flownWeight, total.flownWeight), lang)})` })),
      recommendation: L(lang, 'Compare these loads with belly capacity per aircraft type (not in the data) to identify sectors with unsold capacity.', 'Bandingkan muatan ini dengan kapasitas bagasi per tipe pesawat (tidak ada di data) untuk menemukan sektor dengan kapasitas belum terjual.'),
      confidence: 'High', limitations: L(lang, 'Only flights that carried cargo appear in the data; utilisation % cannot be computed without capacity data.', 'Hanya penerbangan yang membawa kargo yang ada di data; utilisasi % tidak dapat dihitung tanpa data kapasitas.'),
    });
  }
  // 10. Data quality
  {
    const c = store.cols; let unm = 0; for (const i of sel) if (c.statusRouteBasis[i] === 'RULE') unm++;
    push({
      id: 'data-quality', category: L(lang, 'Data quality', 'Kualitas data'), severity: 'info',
      title: L(lang, 'Data limitations to keep in mind', 'Keterbatasan data'),
      finding: L(lang, `Actual Gross Weight is empty in all uploaded workbooks (Chargeable Weight is never substituted). ${unm ? `${fmt.n(unm, lang)} records have Status Route = 0 in source (all BDO-origin routes in Aug 2026); they are classified automatically by the source rule (CGK/HLP origin = DOM 1, other domestic = DOM 2, international = INT).` : ''}`,
        `Actual Gross Weight kosong di semua workbook (tidak pernah diganti dengan Chargeable Weight). ${unm ? `${fmt.n(unm, lang)} record memiliki Status Route = 0 di sumber (seluruh rute asal BDO pada Agu 2026); diklasifikasikan otomatis dengan aturan sumber (asal CGK/HLP = DOM 1, domestik lain = DOM 2, internasional = INT).` : ''}`),
      metrics: [{ label: 'Status Route auto-classified', value: fmt.n(unm, lang) }],
      recommendation: L(lang, 'Ask the data owner to populate gross weight and confirm the meaning of DOM1/DOM2; review the auto-classified BDO routes in Data Management.', 'Minta pemilik data mengisi gross weight dan konfirmasi arti DOM1/DOM2; tinjau rute BDO yang diklasifikasikan otomatis di Data Management.'),
      confidence: 'High', limitations: '',
    });
  }
  return out;
}
