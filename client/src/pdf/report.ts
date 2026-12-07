import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as echarts from 'echarts/core';
import '../components/charts/EChart'; // ensures echarts modules are registered
import { postJson } from '../lib/api';
import type { Insight, Meta } from '../lib/types';
import { fmtIdr, fmtInt, fmtKg, fmtPct, fmtUsd, periodsLabel, statusRouteLabel } from '../lib/format';
import { dailyTrend, rankBars, donut, periodBars, columnBars } from '../components/charts/options';
import { SCOPE_COLORS } from '../lib/chartTheme';
import { globeCaptureRef } from '../components/globe/GlobeView';

const GREEN: [number, number, number] = [0, 155, 80];
const INK: [number, number, number] = [38, 59, 50];
const INK2: [number, number, number] = [113, 128, 120];
const clean = (s: unknown) => String(s ?? '').replace(/→/g, '->').replace(/[≥]/g, '>=').replace(/[≤]/g, '<=').replace(/Σ/g, 'Sum ').replace(/×/g, 'x').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/√/g, 'sqrt ').replace(/[^\x20-\x7E -ÿ]/g, '');

function chartPng(option: any, w: number, h: number) {
  const div = document.createElement('div');
  div.style.cssText = `position:fixed;left:-10000px;top:0;width:${w}px;height:${h}px;`;
  document.body.appendChild(div);
  const c = echarts.init(div, undefined, { renderer: 'canvas', width: w, height: h });
  c.setOption({ animation: false, textStyle: { fontFamily: 'Helvetica, Arial, sans-serif' }, ...option });
  const url = c.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: '#FFFFFF' });
  c.dispose(); div.remove();
  return url;
}
function loadImage(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}

export async function buildPdfReport(opts: { mode: 'view' | 'full'; filters: Record<string, unknown>; meta: Meta; pageTitle: string }) {
  const filters = opts.mode === 'full' ? (opts.filters.datasetIds ? { datasetIds: opts.filters.datasetIds } : {}) : opts.filters;
  const [home, ins] = await Promise.all([postJson('/api/module/home', { filters }), postJson('/api/ai/insights', { filters })]);
  const k = home.kpi.current; const cmp = home.kpi.comparison;
  const periods: string[] = home.kpi.periods;
  const scope = (filters as any).scope || 'ALL';
  const logo = await loadImage('/brand/citilink-logo.png');
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
  const W = 297, H = 210, M = 12;
  const generated = new Date();
  const sources = opts.meta.datasets.filter((d) => d.status === 'ACTIVE' && periods.includes(`${d.period_year}-${String(d.period_month).padStart(2, '0')}`)).map((d) => `${d.name} [${d.source_file}]`);

  const header = (title: string) => {
    const lh = 11, lw = lh * (logo.naturalWidth / logo.naturalHeight); // original proportions
    doc.addImage(logo, 'PNG', M + 3, 10, lw, lh);
    doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(14);
    doc.text(clean(title), M + lw + 12, 15);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...INK2);
    doc.text(clean(`Reporting period: ${periodsLabel(periods)}   |   Business category: ${statusRouteLabel(scope)}   |   ${opts.mode === 'full' ? 'Full dataset' : 'Current view'}   |   Generated ${generated.toLocaleString('en-GB')}`), M + lw + 12, 20.5);
    doc.setDrawColor(...GREEN); doc.setLineWidth(0.6); doc.line(M, 26, W - M, 26);
  };
  const footer = () => {
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      doc.setPage(i); doc.setFontSize(7); doc.setTextColor(...INK2);
      doc.text(clean(`Citilink Cargo Intelligence - internal management report. Figures computed by the platform analytics engine from validated source datasets.`), M, H - 6);
      doc.text(`Page ${i} / ${n}`, W - M, H - 6, { align: 'right' });
    }
  };

  // ---------------- page 1: KPI summary + globe
  header(`Cargo Management Report${opts.mode === 'view' ? ` - ${opts.pageTitle}` : ''}`);
  const kpis: [string, string, number | null | undefined][] = [
    ['Shipment weight (unique AWB)', fmtKg(k.shipmentWeight), cmp?.mom.shipmentWeight], ['Flown leg weight', fmtKg(k.flownWeight), cmp?.mom.flownWeight],
    ['Unique AWB', fmtInt(k.awb), cmp?.mom.awb], ['Flight frequency (legs)', fmtInt(k.flights), cmp?.mom.flights],
    ['Total revenue (IDR)', fmtIdr(k.revenue), cmp?.mom.revenue], ['Revenue (USD)', fmtUsd(k.revenueUsd), cmp?.mom.revenueUsd],
    ['Revenue per flown kg', fmtIdr(k.revPerKg), cmp?.mom.revPerKg], ['Active agents / routes', `${fmtInt(k.agents)} / ${fmtInt(k.routes)}`, null],
  ];
  const globe = opts.mode === 'view' ? globeCaptureRef.current?.() : null;
  const kpiW = globe ? 150 : W - 2 * M;
  const cols = globe ? 2 : 4; const bw = (kpiW - (cols - 1) * 4) / cols; const bh = 19;
  kpis.forEach(([l, v, d], i) => {
    const x = M + (i % cols) * (bw + 4), y = 32 + Math.floor(i / cols) * (bh + 4);
    doc.setDrawColor(228, 236, 231); doc.setFillColor(255, 255, 255); doc.roundedRect(x, y, bw, bh, 2, 2, 'FD');
    doc.setFontSize(7.5); doc.setTextColor(...INK2); doc.text(clean(l), x + 3, y + 5);
    doc.setFontSize(13); doc.setFont('helvetica', 'bold'); doc.setTextColor(...INK); doc.text(clean(v), x + 3, y + 12.5);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5);
    if (d !== undefined) { doc.setTextColor(...(d === null ? INK2 : d >= 0 ? GREEN : [220, 85, 85] as [number, number, number])); doc.text(clean(d === null ? 'MoM N/A' : `MoM ${fmtPct(d)}${cmp ? ` vs ${periodsLabel([cmp.previousPeriod])}` : ''}`), x + 3, y + 17); }
  });
  let y1 = 32 + Math.ceil(kpis.length / cols) * (bh + 4) + 2;
  if (globe) {
    const gx = M + kpiW + 6, gw = W - M - gx, gh = gw * 0.62;
    doc.addImage(globe, 'PNG', gx, 32, gw, Math.min(gh, 120));
    doc.setFontSize(7); doc.setTextColor(...INK2); doc.text('3D cargo network (snapshot of current globe view). Green = direct, orange dashed = transshipment.', gx, 32 + Math.min(gh, 120) + 4);
  }
  const daily = chartPng(dailyTrend(home.daily, 'shipmentWeight', { area: true }), 900, 300);
  doc.setFontSize(9); doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.text('Daily shipment weight by reporting month', M, y1 + 4); doc.setFont('helvetica', 'normal');
  doc.addImage(daily, 'PNG', M, y1 + 6, kpiW, kpiW / 3);
  doc.setFontSize(7.5); doc.setTextColor(...INK2);
  doc.text(doc.splitTextToSize(clean(`Data sources: ${sources.join('; ') || 'n/a'}`), W - 2 * M), M, H - 14);

  // ---------------- page 2: charts
  doc.addPage(); header('Performance Breakdown');
  const half = (W - 2 * M - 8) / 2;
  const block = (title: string, img: string, x: number, y: number, w: number, h: number) => { doc.setFontSize(9); doc.setFont('helvetica', 'bold'); doc.setTextColor(...INK); doc.text(clean(title), x, y); doc.setFont('helvetica', 'normal'); doc.addImage(img, 'PNG', x, y + 2, w, h); };
  block('Top 10 routes (O&D) by shipment weight', chartPng(rankBars(home.topRoutes, 'shipmentWeight', { labelWidth: 110 }), 760, 420), M, 33, half, half * 420 / 760);
  block('Top 10 agents by revenue', chartPng(rankBars(home.topAgents, 'revenue', { labelWidth: 180 }), 760, 420), M + half + 8, 33, half, half * 420 / 760);
  const yb = 33 + half * 420 / 760 + 10;
  const third = (W - 2 * M - 16) / 3;
  block('Cargo classification by Status Route (flown weight)', chartPng(donut(home.statusRouteSplit, 'flownWeight', SCOPE_COLORS, statusRouteLabel), 520, 300), M, yb, third, third * 300 / 520);
  block('Product mix (shipment weight)', chartPng(donut(home.productMix, 'shipmentWeight'), 520, 300), M + third + 8, yb, third, third * 300 / 520);
  if (home.monthly.length > 1) block('Monthly comparison - revenue', chartPng(periodBars([{ key: 'Revenue', byPeriod: Object.fromEntries(home.monthly.map((m: any) => [m.key, m])) }], home.monthly.map((m: any) => m.key), 'revenue'), 520, 300), M + 2 * (third + 8), yb, third, third * 300 / 520);
  else block('Route type (flown weight)', chartPng(columnBars(home.routeType, 'flownWeight'), 520, 300), M + 2 * (third + 8), yb, third, third * 300 / 520);

  // ---------------- page 3: AI insights & recommendations
  doc.addPage(); header('AI Insights & Recommendations');
  autoTable(doc, {
    startY: 31, margin: { left: M, right: M },
    head: [['Insight', 'Finding & supporting metrics', 'Recommendation', 'Confidence / limitations']],
    body: (ins.insights as Insight[]).map((i) => [clean(`${i.title}\n(${i.period})`), clean(`${i.finding}\n${i.metrics.slice(0, 5).map((m) => `- ${m.label}: ${m.value}`).join('\n')}`), clean(i.recommendation), clean(`${i.confidence}. ${i.limitations}`)]),
    styles: { fontSize: 7.4, cellPadding: 1.8, textColor: INK, lineColor: [228, 236, 231], lineWidth: 0.1, valign: 'top' },
    headStyles: { fillColor: GREEN, textColor: 255, fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 38, fontStyle: 'bold' }, 1: { cellWidth: 110 }, 2: { cellWidth: 70 }, 3: { cellWidth: 55 } },
    alternateRowStyles: { fillColor: [243, 247, 245] },
  });

  // ---------------- page 4: tables
  doc.addPage(); header('Detail Tables');
  autoTable(doc, {
    startY: 31, margin: { left: M, right: W / 2 + 2 },
    head: [['#', 'Route (O&D)', 'Shipment wt', 'AWB', 'Revenue']],
    body: home.topRoutes.map((r: any, i: number) => [i + 1, r.key, fmtKg(r.shipmentWeight), fmtInt(r.awb), fmtIdr(r.revenue)]),
    styles: { fontSize: 7.5, textColor: INK }, headStyles: { fillColor: GREEN },
  });
  autoTable(doc, {
    startY: 31, margin: { left: W / 2 + 2, right: M },
    head: [['#', 'Agent', 'Revenue', 'Shipment wt', 'AWB']],
    body: home.topAgents.map((r: any, i: number) => [i + 1, clean(r.key), fmtIdr(r.revenue), fmtKg(r.shipmentWeight), fmtInt(r.awb)]),
    styles: { fontSize: 7.5, textColor: INK }, headStyles: { fillColor: GREEN },
  });
  autoTable(doc, {
    startY: (doc as any).lastAutoTable.finalY + 8, margin: { left: M, right: M },
    head: [['Period', 'Shipment wt', 'Flown wt', 'AWB', 'Flights', 'Revenue (IDR)', 'Rev/kg', 'MoM shipment', 'MoM revenue']],
    body: home.monthly.map((m: any) => [periodsLabel([m.key]), fmtKg(m.shipmentWeight), fmtKg(m.flownWeight), fmtInt(m.awb), fmtInt(m.flights), fmtIdr(m.revenue), fmtIdr(m.revPerKg), fmtPct(m.mom?.shipmentWeight), fmtPct(m.mom?.revenue)]),
    styles: { fontSize: 7.5, textColor: INK }, headStyles: { fillColor: GREEN },
  });
  const ny = (doc as any).lastAutoTable.finalY + 6;
  doc.setFontSize(7.5); doc.setTextColor(...INK2);
  doc.text(doc.splitTextToSize(clean('Definitions: Shipment weight counts each AWB once (source basic_fare field, which holds kg once per AWB). Flown leg weight sums chargeable weight over every QG flight leg. Revenue = source total_revenue in IDR (leg-level prorate); USD = IDR / dataset USD rate. Flight frequency = distinct flight number + date + leg. MoM = (current - previous) / previous x 100, shown only when the previous calendar month exists. Actual gross weight is empty in source and is never replaced with chargeable weight.'), W - 2 * M), M, ny);
  footer();
  const name = `Citilink_Cargo_Report_${opts.mode}_${periods.join('_') || 'all'}.pdf`;
  doc.save(name);
  return name;
}
