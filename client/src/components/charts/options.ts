import { SERIES, OTHER, INK, INK2, GRID, BORDER, SEQ, axisCommon, BRAND, grad, areaFade, pairOf } from '../../lib/chartTheme';
import { fmtKg, fmtIdr, fmtUsd, fmtInt, fmtPct, shortDate, truncate, periodLabel, fmtNum, fmtWeightAxis } from '../../lib/format';

export type MetricKey = 'shipmentWeight' | 'flownWeight' | 'awb' | 'flights' | 'revenue' | 'revenueUsd' | 'revPerKg' | 'revPerAwb' | 'cwPerFlight' | 'records';
export const METRIC_LABEL: Record<MetricKey, string> = {
  shipmentWeight: 'Shipment weight (unique AWB)', flownWeight: 'Flown leg weight', awb: 'Unique AWB', flights: 'Flight frequency', revenue: 'Revenue',
  revenueUsd: 'Revenue (USD)', revPerKg: 'Revenue per flown kg', revPerAwb: 'Revenue per AWB', cwPerFlight: 'Flown weight per flight', records: 'Flight-leg records',
};
const isWeight = (m: MetricKey) => m === 'shipmentWeight' || m === 'flownWeight' || m === 'cwPerFlight';
/** Full, unabbreviated value (13,918,515 kg · Rp 9,880,123,456 · US$ 9,880,123.45). */
export function fmtMetric(m: MetricKey, v: number | null | undefined) {
  if (isWeight(m)) return fmtKg(v);
  if (m === 'revenue' || m === 'revPerKg' || m === 'revPerAwb') return fmtIdr(v);
  if (m === 'revenueUsd') return fmtUsd(v);
  return fmtInt(v);
}
const axisFmt = (m: MetricKey) => (v: number) => {
  if (isWeight(m)) return fmtWeightAxis(v);
  return fmtNum(v, 0);
};


// ---- Linear trend line (least-squares) ---------------------------------------------------------
const TREND_UP = '#0E9F6E', TREND_DOWN = '#E5484D', TREND_FLAT = '#6B7A86';
/** Least-squares fit over the non-empty points of an ordered series. */
export function linearTrend(vals: (number | null | undefined)[]) {
  const pts: [number, number][] = [];
  vals.forEach((v, i) => { if (v !== null && v !== undefined && Number.isFinite(Number(v))) pts.push([i, Number(v)]); });
  if (pts.length < 3) return null;
  const n = pts.length; let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const [x, y] of pts) { sx += x; sy += y; sxx += x * x; sxy += x * y; }
  const d = n * sxx - sx * sx; if (!d) return null;
  const slope = (n * sxy - sx * sy) / d, icpt = (sy - slope * sx) / n;
  const x0 = pts[0][0], x1 = pts[n - 1][0];
  const y0 = icpt + slope * x0, y1 = icpt + slope * x1;
  const pct = y0 ? ((y1 - y0) / Math.abs(y0)) * 100 : null;
  const dir: 'up' | 'down' | 'flat' = pct !== null && Math.abs(pct) < 1 ? 'flat' : slope > 0 ? 'up' : slope < 0 ? 'down' : 'flat';
  return { slope, icpt, x0, x1, y0, y1, pct, dir };
}
/**
 * Straight dashed trend line for an ordered category series: green when rising, red when falling,
 * grey when flat (< 1 % change over the period). Labelled at its end with the direction and % change.
 */
export function trendSeries(vals: (number | null | undefined)[], o: { name?: string; xAxisIndex?: number; yAxisIndex?: number; labelPos?: 'top' | 'bottom'; prefix?: string } = {}) {
  const t = linearTrend(vals); if (!t) return null;
  const color = t.dir === 'up' ? TREND_UP : t.dir === 'down' ? TREND_DOWN : TREND_FLAT;
  const arrow = t.dir === 'up' ? '▲' : t.dir === 'down' ? '▼' : '►';
  const word = t.dir === 'up' ? 'Up' : t.dir === 'down' ? 'Down' : 'Flat';
  const text = `${arrow} ${o.prefix ? o.prefix + ' ' : ''}Trend ${word}${t.pct !== null ? ' ' + fmtPct(t.pct) : ''}`;
  return {
    name: o.name || 'Trend', type: 'line', xAxisIndex: o.xAxisIndex ?? 0, yAxisIndex: o.yAxisIndex ?? 0, z: 6, silent: true,
    connectNulls: true, smooth: false, showSymbol: false, symbol: 'none', tooltip: { show: false }, emphasis: { disabled: true },
    lineStyle: { color, width: 2, type: [6, 4], opacity: 0.95 }, itemStyle: { color },
    data: vals.map((_, i) => {
      if (i === t.x1) return { value: t.icpt + t.slope * i, label: { show: true, position: o.labelPos || 'top', align: 'right', distance: 6, color, fontSize: 10.5, fontWeight: 700, backgroundColor: 'rgba(255,255,255,.88)', borderRadius: 6, padding: [2, 5], formatter: text } };
      return i === t.x0 ? t.icpt + t.slope * i : null;
    }),
  };
}
const withTrends = (series: any[], trends: (any | null)[]) => [...series, ...trends.filter(Boolean)];
/** Axis tooltip that hides trend-line helper series. */
const axisTipNoTrend = (fmt: (v: number) => string) => (ps: any[]) => {
  const list = (Array.isArray(ps) ? ps : [ps]).filter((p) => !String(p.seriesName || '').startsWith('Trend'));
  if (!list.length) return '';
  return `<b>${list[0].axisValueLabel ?? list[0].name}</b><br/>${list.map((p) => `${p.marker}${p.seriesName && !String(p.seriesName).startsWith('series') ? p.seriesName + ': ' : ''}<b>${p.value === null || p.value === undefined ? 'N/A' : fmt(typeof p.value === 'object' ? p.value.value : p.value)}</b>`).join('<br/>')}`;
};

// A leader highlight (lime → green) borrowed from modern dashboard styling
const LEADER = { type: 'linear', x: 0, y: 0, x2: 1, y2: 0, colorStops: [{ offset: 0, color: '#E4F98A' }, { offset: 1, color: '#7BD04A' }] };
const TRACK = { color: 'rgba(120,138,160,.10)', borderRadius: 10 };
const glow = (c: string) => ({ shadowBlur: 10, shadowColor: c + '59', shadowOffsetY: 4 });

/** Horizontal ranking bars (Top-N): pill track, gradient fill, leader highlighted, values direct-labelled. */
export function rankBars(rows: { key: string; [k: string]: any }[], metric: MetricKey, opts: { color?: string; labelWidth?: number; secondary?: MetricKey } = {}) {
  const data = [...rows].reverse();
  const base = opts.color || BRAND;
  return {
    grid: { left: 8, right: 132, top: 6, bottom: 6, containLabel: true },
    xAxis: { type: 'value', ...axisCommon, axisLabel: { show: false }, splitLine: { show: false } },
    yAxis: { type: 'category', data: data.map((r) => r.key), ...axisCommon, axisLine: { show: false }, axisLabel: { color: INK, fontSize: 11, fontWeight: 500, width: opts.labelWidth || 150, overflow: 'truncate' } },
    tooltip: {
      trigger: 'item',
      formatter: (p: any) => {
        const r = data[p.dataIndex];
        return `<b>${r.key}</b><br/>${METRIC_LABEL[metric]}: <b>${fmtMetric(metric, r[metric])}</b>` +
          (opts.secondary ? `<br/>${METRIC_LABEL[opts.secondary]}: ${fmtMetric(opts.secondary, r[opts.secondary])}` : '') +
          (r.awb !== undefined && metric !== 'awb' ? `<br/>Unique AWB: ${fmtInt(r.awb)}` : '') + `<br/><span style="color:${INK2}">Click for details</span>`;
      },
    },
    series: [{
      type: 'bar', barMaxWidth: 15, showBackground: true, backgroundStyle: TRACK,
      data: data.map((r, i) => ({ value: r[metric], itemStyle: { color: i === data.length - 1 && data.length > 1 ? LEADER : grad(base, 'h'), borderRadius: 10 } })),
      label: { show: true, position: 'right', color: INK, fontSize: 11, fontWeight: 600, formatter: (p: any) => fmtMetric(metric, p.value) },
      emphasis: { itemStyle: { ...glow(base) } },
    }],
  };
}

/** Daily trend lines, one smooth gradient-area series per reporting period (aligned by day of month). */
export function dailyTrend(rows: { key: string; [k: string]: any }[], metric: MetricKey, opts: { area?: boolean } = {}) {
  const byPeriod = new Map<string, Map<number, number>>();
  for (const r of rows) {
    const p = r.key.slice(0, 7); const d = Number(r.key.slice(8, 10));
    if (!byPeriod.has(p)) byPeriod.set(p, new Map());
    byPeriod.get(p)!.set(d, r[metric]);
  }
  const periods = [...byPeriod.keys()].sort();
  const days = Array.from({ length: 31 }, (_, i) => i + 1);
  const trends = periods.map((p, i) => trendSeries(days.map((d) => byPeriod.get(p)!.get(d) ?? null), { name: `Trend ${periodLabel(p)}`, prefix: periods.length > 1 ? periodLabel(p) : undefined, labelPos: i % 2 ? 'bottom' : 'top' }));
  return {
    grid: { left: 8, right: 16, top: periods.length > 1 ? 34 : 22, bottom: 4, containLabel: true },
    legend: periods.length > 1 ? { data: periods.map(periodLabel), top: 0, right: 0, icon: 'circle', itemWidth: 8, itemHeight: 8, itemGap: 16, textStyle: { color: INK2 } } : undefined,
    xAxis: { type: 'category', data: days, boundaryGap: false, ...axisCommon, splitLine: { show: false }, axisLabel: { color: INK2, interval: 4, formatter: (d: string) => `Day ${d}` } },
    yAxis: { type: 'value', ...axisCommon, axisLabel: { color: INK2, formatter: axisFmt(metric) } },
    tooltip: { trigger: 'axis', axisPointer: { type: 'line', lineStyle: { color: '#C9D3E3', type: 'dashed' } }, formatter: axisTipNoTrend((v) => fmtMetric(metric, v)) },
    series: withTrends(periods.map((p, i) => {
      const c = SERIES[i % SERIES.length];
      return {
        name: periodLabel(p), type: 'line', smooth: 0.35, showSymbol: false, symbol: 'circle', symbolSize: 9, connectNulls: false,
        lineStyle: { width: 3, color: grad(c, 'h'), shadowBlur: 10, shadowColor: c + '55', shadowOffsetY: 6 }, itemStyle: { color: c, borderColor: '#fff', borderWidth: 2 },
        areaStyle: opts.area !== false ? { color: areaFade(c, periods.length > 1 ? 0.2 : 0.32) } : undefined,
        emphasis: { focus: 'series' },
        data: days.map((d) => byPeriod.get(p)!.get(d) ?? null),
      };
    }), trends),
  };
}

/** Combo without dual axes: two stacked grids share the x-axis (bars on top, line below). */
export function comboStacked(rows: { key: string; [k: string]: any }[], bar: MetricKey, line: MetricKey, xFmt: (k: string) => string = shortDate) {
  const x = rows.map((r) => xFmt(r.key));
  return {
    axisPointer: { link: [{ xAxisIndex: 'all' }] },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(120,138,160,.08)' } }, formatter: (all: any[]) => { const ps = all.filter((p) => p.seriesIndex < 2); if (!ps.length) return ''; return `<b>${rows[ps[0].dataIndex].key}</b><br/>${ps.map((p) => `${p.marker}${p.seriesName}: <b>${p.seriesIndex === 0 ? fmtMetric(bar, p.value) : fmtMetric(line, p.value)}</b>`).join('<br/>')}`; } },
    grid: [{ left: 50, right: 12, top: 22, height: '42%' }, { left: 50, right: 12, top: '62%', bottom: 26 }],
    title: [{ text: METRIC_LABEL[bar], left: 0, top: 0, textStyle: { fontSize: 11, color: INK2, fontWeight: 500 } }, { text: METRIC_LABEL[line], left: 0, top: '52%', textStyle: { fontSize: 11, color: INK2, fontWeight: 500 } }],
    xAxis: [{ type: 'category', data: x, gridIndex: 0, ...axisCommon, splitLine: { show: false }, axisLabel: { show: false } }, { type: 'category', data: x, gridIndex: 1, ...axisCommon, splitLine: { show: false }, axisLabel: { color: INK2, fontSize: 10 } }],
    yAxis: [{ type: 'value', gridIndex: 0, ...axisCommon, axisLabel: { color: INK2, formatter: axisFmt(bar) }, splitNumber: 3 }, { type: 'value', gridIndex: 1, ...axisCommon, axisLabel: { color: INK2, formatter: axisFmt(line) }, splitNumber: 3, scale: true }],
    series: withTrends([
      { name: METRIC_LABEL[bar], type: 'bar', xAxisIndex: 0, yAxisIndex: 0, data: rows.map((r) => r[bar]), barMaxWidth: 14, itemStyle: { color: grad(BRAND, 'v'), borderRadius: [8, 8, 3, 3] } },
      { name: METRIC_LABEL[line], type: 'line', xAxisIndex: 1, yAxisIndex: 1, data: rows.map((r) => r[line]), smooth: 0.35, showSymbol: false, symbolSize: 9, lineStyle: { width: 3, color: grad(SERIES[1], 'h'), shadowBlur: 8, shadowColor: SERIES[1] + '55', shadowOffsetY: 5 }, itemStyle: { color: SERIES[1], borderColor: '#fff', borderWidth: 2 }, areaStyle: { color: areaFade(SERIES[1], 0.22) } },
    ], [
      trendSeries(rows.map((r) => r[bar]), { name: `Trend ${METRIC_LABEL[bar]}`, xAxisIndex: 0, yAxisIndex: 0 }),
      trendSeries(rows.map((r) => r[line]), { name: `Trend ${METRIC_LABEL[line]}`, xAxisIndex: 1, yAxisIndex: 1 }),
    ]),
  };
}

/** Parts-of-whole donut for ≤ 7 categories; gradient slices, hover shows the share in the centre. */
export function donut(rows: { key: string; [k: string]: any }[], metric: MetricKey, colorMap?: Record<string, string>, labelFmt: (k: string) => string = (k) => k) {
  const sorted = [...rows].sort((a, b) => (b[metric] || 0) - (a[metric] || 0));
  const top = sorted.slice(0, 6);
  const rest = sorted.slice(6);
  const data = top.map((r, i) => ({ name: labelFmt(r.key), key: r.key, value: r[metric], itemStyle: { color: grad(colorMap?.[r.key] || SERIES[i], 'd') }, dot: colorMap?.[r.key] || SERIES[i] }));
  if (rest.length) data.push({ name: `Other (${rest.length})`, key: '__other', value: rest.reduce((s, r) => s + (r[metric] || 0), 0), itemStyle: { color: grad(OTHER, 'd') }, dot: OTHER });
  const total = data.reduce((s, d) => s + (d.value || 0), 0);
  return {
    tooltip: { trigger: 'item', formatter: (p: any) => `${p.marker}<b>${p.name}</b><br/>${fmtMetric(metric, p.value)} · ${fmtPct((p.value / total) * 100, false)}` },
    legend: { orient: 'vertical', right: 0, top: 'middle', icon: 'circle', itemWidth: 9, itemHeight: 9, itemGap: 10, textStyle: { color: INK, fontSize: 11 }, formatter: (n: string) => { const d = data.find((x) => x.name === n); return `${truncate(n, 18)}  ${fmtPct(((d?.value || 0) / total) * 100, false)}`; } },
    series: [{
      type: 'pie', radius: ['58%', '80%'], center: ['30%', '50%'], avoidLabelOverlap: true, padAngle: 2,
      itemStyle: { borderColor: '#fff', borderWidth: 3, borderRadius: 10 }, label: { show: false }, labelLine: { show: false },
      emphasis: { scaleSize: 6, label: { show: true, position: 'center', formatter: (p: any) => `{v|${fmtPct(p.percent, false)}}\n{n|${truncate(p.name, 14)}}`, rich: { v: { fontSize: 18, fontWeight: 700, color: INK, lineHeight: 24 }, n: { fontSize: 10.5, color: INK2 } } } },
      data,
    }],
  };
}

/** Grouped gradient bars comparing periods for a few categories (same metric → single axis). */
export function periodBars(items: { key: string; byPeriod: Record<string, any> }[], periods: string[], metric: MetricKey, labelWidth = 110, labelFn: (p: string) => string = periodLabel, colors: string[] = SERIES) {
  return {
    grid: { left: 8, right: 12, top: 32, bottom: 4, containLabel: true },
    legend: { top: 0, right: 0, icon: 'circle', itemWidth: 9, itemHeight: 9, itemGap: 14, textStyle: { color: INK2 } },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(120,138,160,.08)' } }, valueFormatter: (v: number) => fmtMetric(metric, v) },
    xAxis: { type: 'category', data: items.map((i) => i.key), ...axisCommon, splitLine: { show: false }, axisLabel: { color: INK, fontSize: 10, interval: 0, width: labelWidth, overflow: 'truncate', rotate: items.length > 6 ? 30 : 0 } },
    yAxis: { type: 'value', ...axisCommon, axisLabel: { color: INK2, formatter: axisFmt(metric) } },
    series: periods.map((p, idx) => ({ name: labelFn(p), type: 'bar', barGap: '14%', barMaxWidth: 20, itemStyle: { color: grad(colors[idx % colors.length], 'v'), borderRadius: [8, 8, 3, 3] }, emphasis: { itemStyle: glow(colors[idx % colors.length]) }, data: items.map((i) => i.byPeriod[p]?.[metric] ?? 0) })),
  };
}

/** Pareto: share % bars + cumulative % line on ONE percentage axis. */
export function paretoChart(rows: { key: string; share: number | null; cumulative: number | null }[]) {
  return {
    grid: { left: 8, right: 12, top: 30, bottom: 4, containLabel: true },
    legend: { top: 0, right: 0, icon: 'circle', itemWidth: 9, itemHeight: 9, itemGap: 14, textStyle: { color: INK2 } },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(120,138,160,.08)' } }, valueFormatter: (v: number) => fmtPct(v, false) },
    xAxis: { type: 'category', data: rows.map((r) => r.key), ...axisCommon, splitLine: { show: false }, axisLabel: { color: INK2, fontSize: 9, rotate: 40, interval: 0, width: 90, overflow: 'truncate' } },
    yAxis: { type: 'value', max: 100, ...axisCommon, axisLabel: { color: INK2, formatter: '{value}%' } },
    series: [
      { name: 'Share', type: 'bar', data: rows.map((r) => r.share), barMaxWidth: 14, itemStyle: { color: grad(BRAND, 'v'), borderRadius: [8, 8, 3, 3] } },
      { name: 'Cumulative share', type: 'line', data: rows.map((r) => r.cumulative), smooth: 0.3, symbolSize: 7, lineStyle: { width: 3, color: grad(SERIES[1], 'h'), shadowBlur: 8, shadowColor: SERIES[1] + '55', shadowOffsetY: 5 }, itemStyle: { color: SERIES[1], borderColor: '#fff', borderWidth: 2 } },
    ],
  };
}

/** Heatmap with a pale-mint → emerald → deep-teal gradient ramp. */
export function heatmap(p: { rows: string[]; cols: string[]; cells: { a: string; b: string; value: number }[] }, metric: MetricKey, maxCols = 12) {
  const colTotals = new Map<string, number>();
  for (const c of p.cells) colTotals.set(c.b, (colTotals.get(c.b) || 0) + (c.value || 0));
  const cols = [...colTotals.entries()].sort((a, b) => b[1] - a[1]).slice(0, maxCols).map(([k]) => k);
  const data = p.cells.filter((c) => cols.includes(c.b)).map((c) => [cols.indexOf(c.b), p.rows.indexOf(c.a), c.value]);
  const max = Math.max(1, ...data.map((d) => d[2] as number));
  return {
    grid: { left: 8, right: 8, top: 8, bottom: 52, containLabel: true },
    tooltip: { trigger: 'item', formatter: (x: any) => `<b>${p.rows[x.value[1]]}</b> × <b>${cols[x.value[0]]}</b><br/>${fmtMetric(metric, x.value[2])}` },
    xAxis: { type: 'category', data: cols, ...axisCommon, splitLine: { show: false }, splitArea: { show: false }, axisLabel: { color: INK2, fontSize: 9, rotate: 40, interval: 0 } },
    yAxis: { type: 'category', data: p.rows, ...axisCommon, splitLine: { show: false }, axisLabel: { color: INK, fontSize: 10, width: 140, overflow: 'truncate' } },
    visualMap: { min: 0, max, calculable: false, orient: 'horizontal', left: 'center', bottom: 0, itemWidth: 10, itemHeight: 140, inRange: { color: SEQ }, textStyle: { color: INK2, fontSize: 10 }, formatter: (v: number) => fmtMetric(metric, v) },
    series: [{ type: 'heatmap', data, itemStyle: { borderColor: '#fff', borderWidth: 3, borderRadius: 7 }, emphasis: { itemStyle: { borderColor: INK, borderWidth: 1 } } }],
  };
}

/** Vertical gradient bars for a small categorical distribution. */
export function columnBars(rows: { key: string; [k: string]: any }[], metric: MetricKey, color = BRAND, opts: { trend?: boolean } = {}) {
  return {
    grid: { left: 8, right: 8, top: 26, bottom: 4, containLabel: true },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(120,138,160,.08)' } }, formatter: axisTipNoTrend((v) => fmtMetric(metric, v)) },
    xAxis: { type: 'category', data: rows.map((r) => r.key), ...axisCommon, splitLine: { show: false }, axisLabel: { color: INK2, fontSize: 10, interval: 0, rotate: rows.length > 6 ? 30 : 0 } },
    yAxis: { type: 'value', ...axisCommon, axisLabel: { color: INK2, formatter: axisFmt(metric) } },
    series: [{
      type: 'bar', barMaxWidth: 34, showBackground: true, backgroundStyle: { color: 'rgba(120,138,160,.07)', borderRadius: [10, 10, 4, 4] },
      data: rows.map((r, i) => ({ value: r[metric], itemStyle: { color: grad(rows.length > 1 && rows.length <= 7 ? SERIES[i % SERIES.length] : color, 'v'), borderRadius: [10, 10, 4, 4] } })),
      label: { show: rows.length <= 4, position: 'top', color: INK, fontSize: 10, fontWeight: 600, formatter: (p: any) => fmtMetric(metric, p.value) },
    }, ...(opts.trend === false ? [] : [trendSeries(rows.map((r) => r[metric]), { name: 'Trend' })].filter(Boolean))],
  };
}

/** Diverging MoM bars (growth vs decline) — emerald vs rose, neutral zero line. */
export function momBars(rows: { key: string; value: number }[], cap = 150) {
  // Extreme growth from tiny bases is capped visually (true value stays in label/tooltip).
  const data = [...rows].reverse();
  const POS = { type: 'linear', x: 0, y: 0, x2: 1, y2: 0, colorStops: [{ offset: 0, color: '#8DEBB9' }, { offset: 1, color: '#0FA968' }] };
  const NEG = { type: 'linear', x: 0, y: 0, x2: 1, y2: 0, colorStops: [{ offset: 0, color: '#E4407A' }, { offset: 1, color: '#FFA3C2' }] };
  return {
    grid: { left: 8, right: 64, top: 6, bottom: 6, containLabel: true },
    tooltip: { trigger: 'item', formatter: (p: any) => `<b>${data[p.dataIndex].key}</b><br/>MoM: ${fmtPct(data[p.dataIndex].value)}` },
    xAxis: { type: 'value', ...axisCommon, axisLabel: { color: INK2, formatter: '{value}%' } },
    yAxis: { type: 'category', data: data.map((r) => r.key), ...axisCommon, splitLine: { show: false }, axisLine: { show: false }, axisLabel: { color: INK, fontSize: 10, width: 150, overflow: 'truncate' } },
    series: [{ type: 'bar', barMaxWidth: 14, data: data.map((r) => ({ value: Math.max(-cap, Math.min(cap, r.value)), real: r.value, itemStyle: { color: r.value >= 0 ? POS : NEG, borderRadius: 8 } })), label: { show: true, position: 'right', color: INK, fontSize: 10, fontWeight: 600, formatter: (p: any) => fmtPct(p.data.real) + (Math.abs(p.data.real) > cap ? ' ▸' : '') }, markLine: { silent: true, symbol: 'none', lineStyle: { color: INK2, type: 'solid' }, data: [{ xAxis: 0 }], label: { show: false } } }],
  };
}
export { GRID, SERIES, pairOf, BORDER };
