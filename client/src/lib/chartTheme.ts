// Modern gradient palette for every chart. Each series has a solid "mid" colour (lines, legends, dots)
// and a light→deep pair that is used for gradient fills (bars, donut slices, areas).
export const SERIES = ['#12B76A', '#4F7CFF', '#FF8A4C', '#8B5CF6', '#14B8C4', '#EC5B93', '#A3C93A'];
export const OTHER = '#B9C4D0';
export const INK = '#12261E';
export const INK2 = '#6B7A86';
export const GRID = '#EEF1F6';
export const BORDER = '#E6EAF2';
export const BRAND = '#12B76A';
export const BRAND_DEEP = '#009B50';
export const MINT = '#DDF5E8';
export const LIME = '#DDF77B';

/** [light, deep] pairs, same order as SERIES. */
export const GRADIENTS: [string, string][] = [
  ['#5EE7A0', '#00A057'], ['#8FB0FF', '#3558E6'], ['#FFC27D', '#F2602F'], ['#C4A8FF', '#7440F0'],
  ['#74E9EE', '#0B93B5'], ['#FFA9CB', '#E03C7E'], ['#E6F98A', '#8DB62B'],
];
// Sequential ramp (pale mint → emerald → teal → deep) for magnitude / heatmaps
export const SEQ = ['#F1FBF6', '#C8F2DC', '#8BE3B5', '#3FCB8A', '#12B76A', '#0B8F73', '#0A5E6B'];
// Status colours are reserved for state (never used as series colours)
export const STATUS = { good: '#12B76A', warning: '#F5A524', critical: '#F04E6B' };
// Route types: fixed semantic colours used on the globe and in charts
export const ROUTE_COLORS: Record<string, string> = { DIRECT: '#12B76A', TRANSSHIPMENT: '#FF8A4C' };
export const SCOPE_COLORS: Record<string, string> = { DOM1: '#12B76A', DOM2: '#4F7CFF', INTERNATIONAL: '#FF8A4C' };

// ---- gradient helpers -------------------------------------------------------------------------
const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
function hexToRgb(h: string): [number, number, number] {
  const m = h.replace('#', ''); const f = m.length === 3 ? m.split('').map((c) => c + c).join('') : m;
  return [parseInt(f.slice(0, 2), 16), parseInt(f.slice(2, 4), 16), parseInt(f.slice(4, 6), 16)];
}
const rgbToHex = (r: number, g: number, b: number) => '#' + [r, g, b].map((v) => clamp(v).toString(16).padStart(2, '0')).join('');
export const mix = (hex: string, withHex: string, t: number) => { const a = hexToRgb(hex), b = hexToRgb(withHex); return rgbToHex(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t); };
export const lighten = (hex: string, t = 0.35) => mix(hex, '#FFFFFF', t);
export const darken = (hex: string, t = 0.18) => mix(hex, '#06251A', t);
/** Light→deep pair for a colour: the curated pair when the colour is one of SERIES, otherwise derived. */
export function pairOf(color: string): [string, string] {
  const i = SERIES.indexOf(color); if (i >= 0) return GRADIENTS[i];
  return [lighten(color, 0.4), darken(color, 0.12)];
}
/** ECharts linear gradient. dir: 'h' (left→right), 'v' (top→bottom), 'd' (diagonal). */
export function grad(color: string, dir: 'h' | 'v' | 'v-up' | 'd' = 'h') {
  const [a, b] = pairOf(color);
  const c = dir === 'h' ? [0, 0, 1, 0] : dir === 'v' ? [0, 0, 0, 1] : dir === 'v-up' ? [0, 1, 0, 0] : [0, 0, 1, 1];
  return { type: 'linear', x: c[0], y: c[1], x2: c[2], y2: c[3], colorStops: [{ offset: 0, color: a }, { offset: 1, color: b }] };
}
/** Soft fade used under line charts. */
export function areaFade(color: string, top = 0.34) {
  const [r, g, b] = hexToRgb(color);
  return { type: 'linear', x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: `rgba(${r},${g},${b},${top})` }, { offset: 1, color: `rgba(${r},${g},${b},0)` }] };
}

export const baseTextStyle = { fontFamily: 'Inter, Lato, system-ui, sans-serif', color: INK2, fontSize: 11 };
export const tooltipBase = {
  backgroundColor: 'rgba(255,255,255,.96)', borderColor: BORDER, borderWidth: 1, padding: [10, 12],
  textStyle: { color: INK, fontSize: 12, fontFamily: 'Inter, system-ui, sans-serif' },
  extraCssText: 'box-shadow: 0 14px 40px rgba(30,45,80,.16); border-radius: 14px; backdrop-filter: blur(6px);',
};
export const axisCommon = {
  axisLine: { lineStyle: { color: BORDER } },
  axisTick: { show: false },
  axisLabel: { color: INK2, fontSize: 11 },
  splitLine: { lineStyle: { color: GRID, type: 'dashed' } },
};
