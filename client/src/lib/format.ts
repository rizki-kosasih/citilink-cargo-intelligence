const nf = (d = 0) => new Intl.NumberFormat('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
export const fmtInt = (v: number | null | undefined) => (v === null || v === undefined || !isFinite(v) ? 'N/A' : nf(0).format(v));
export const fmtNum = (v: number | null | undefined, d = 1) => (v === null || v === undefined || !isFinite(v) ? 'N/A' : nf(d).format(v));
/** Weight unit chosen in the header (KG / TON). Module-level so chart formatters and PDF export see it too. */
export type WeightUnit = 'KG' | 'TON';
let weightUnit: WeightUnit = (() => { try { return localStorage.getItem('cci.weightUnit') === 'TON' ? 'TON' : 'KG'; } catch { return 'KG'; } })();
export const getWeightUnit = () => weightUnit;
export const setWeightUnitValue = (u: WeightUnit) => { weightUnit = u; try { localStorage.setItem('cci.weightUnit', u); } catch { /* ignore */ } };
export const unitLabel = () => (weightUnit === 'TON' ? 'ton' : 'kg');
/** Weight in the selected unit (value is always stored in kg). */
export const toUnit = (kg: number) => (weightUnit === 'TON' ? kg / 1000 : kg);
/** Full weight number, no abbreviation (13,918,515 kg  /  13,918.52 ton). */
export function fmtKg(v: number | null | undefined, _compact = false) {
  if (v === null || v === undefined || !isFinite(v)) return 'N/A';
  return weightUnit === 'TON' ? `${nf(2).format(v / 1000)} ton` : `${nf(0).format(v)} kg`;
}
/** Plain number for chart axes (no unit suffix, no abbreviation). */
export const fmtWeightAxis = (v: number) => (weightUnit === 'TON' ? new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(v / 1000) : nf(0).format(v));
/** Rupiah, full number: Rp 9,880,123,456 */
export function fmtIdr(v: number | null | undefined, _compact = false) {
  if (v === null || v === undefined || !isFinite(v)) return 'N/A';
  return `Rp ${nf(0).format(v)}`;
}
/** US dollar, full number: US$ 9,880,123.45 (3 decimals for small unit values such as yield per kg) */
export function fmtUsd(v: number | null | undefined, _compact = false) {
  if (v === null || v === undefined || !isFinite(v)) return 'N/A';
  return `US$ ${nf(Math.abs(v) < 10 ? 3 : 2).format(v)}`;
}
export const fmtPct = (v: number | null | undefined, signed = true) => (v === null || v === undefined || !isFinite(v) ? 'N/A' : `${signed && v > 0 ? '+' : ''}${nf(1).format(v)}%`);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const periodLabel = (p: string) => { const [y, m] = p.split('-'); return `${MONTHS[Number(m) - 1]} ${y}`; };
export const periodsLabel = (ps: string[]) => (ps.length ? ps.map(periodLabel).join(' + ') : '—');
export const shortDate = (d: string) => { const [, m, day] = d.split('-'); return `${Number(day)} ${MONTHS[Number(m) - 1]}`; };
export const statusRouteLabel = (s: string) => ({ DOM1: 'DOM 1', DOM2: 'DOM 2', INTERNATIONAL: 'INT', ALL: 'All Cargo' } as Record<string, string>)[s] || s;
export const routeTypeLabel = (s: string) => ({ DIRECT: 'Direct', TRANSSHIPMENT: 'Transshipment' } as Record<string, string>)[s] || s;
export const truncate = (s: string, n = 28) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
