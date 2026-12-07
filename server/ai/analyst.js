// AI Cargo Analyst: question -> intent -> Analytics Engine facts -> interpretation.
// Mode 1 (always available): rule-based interpretation (ai/rules.js).
// Mode 2 (optional): LLM interpretation via Anthropic API when ANTHROPIC_API_KEY is set on the server.
//   The LLM only receives numbers already computed by the Analytics Engine and is instructed not to invent any.
import { llmStatus, complete } from './llm.js';
import { generateInsights, fmt, periodsLabel } from './rules.js';
import { select, groupBy, kpis, monthly, effectivePeriods, share } from '../engine/aggregate.js';
import { stationStats } from '../engine/modules.js';

const INTENTS = [
  { id: 'compare-months', re: /(july|juli|august|agustus|ags|month|bulan|mom|change|perubahan|compare|banding)/i, insights: ['overall', 'agents-decline', 'agents-growth', 'stations', 'commodity'] },
  { id: 'scope', re: /(domestic|domestik|international|internasional|dom\s*1|dom\s*2|status route|cargo categor|\bint\b)/i, insights: ['scope'] },
  { id: 'routes', re: /(route|rute|sector|sektor|o&d|network|jaringan)/i, insights: ['routes', 'yield'] },
  { id: 'agents', re: /(agent|agen|sales|penjualan|customer|pelanggan)/i, insights: ['agents', 'agents-growth', 'agents-decline'] },
  { id: 'stations', re: /(station|stasiun|airport|bandara|declin|menurun|turun)/i, insights: ['stations'] },
  { id: 'commodity', re: /(commodit|komoditas|product|produk|growth potential|potensi)/i, insights: ['commodity'] },
  { id: 'revenue', re: /(revenue|pendapatan|yield|per kg|tarif|rate)/i, insights: ['yield', 'scope'] },
  { id: 'flights', re: /(flight|penerbangan|aircraft|pesawat|a320|atr|frequency|frekuensi)/i, insights: ['aircraft'] },
  { id: 'attention', re: /(attention|perhatian|risk|risiko|issue|masalah|concern|warning)/i, insights: ['agents-decline', 'stations', 'routes', 'data-quality'] },
  { id: 'overall', re: /(overall|keseluruhan|performance|kinerja|summary|ringkas|how is|bagaimana)/i, insights: ['overall', 'scope', 'routes', 'agents'] },
];

export function detectLang(q) {
  return /\b(bagaimana|apa|mana|yang|dan|agen|rute|kinerja|pendapatan|bulan|stasiun|komoditas|penerbangan|dibanding|perlu|tolong|berapa)\b/i.test(q) ? 'id' : 'en';
}

function supportingTables(intent, filters) {
  const sel = select(filters);
  switch (intent) {
    case 'routes': return { topRoutes: groupBy(sel, 'route', { sortBy: 'shipmentWeight', limit: 10 }).map(t) };
    case 'agents': return { topAgents: groupBy(sel, 'agent', { sortBy: 'revenue', limit: 10 }).map(t) };
    case 'stations': return { stations: stationStats(sel).slice(0, 12).map((s) => ({ key: s.key, city: s.city, totalWeight: s.totalWeight, flights: s.flights })) };
    case 'commodity': return { products: groupBy(sel, 'product', { sortBy: 'shipmentWeight' }).map(t) };
    case 'scope': return { statusRouteCategories: groupBy(sel, 'statusRoute').map(t) };
    case 'compare-months': return { monthly: monthly(filters).map((m) => ({ ...t(m), mom: m.mom })) };
    case 'flights': return { aircraft: groupBy(sel, 'ac').map(t) };
    case 'revenue': return { revenueByRoute: groupBy(sel, 'route', { sortBy: 'revenue', limit: 10 }).map(t) };
    default: return { total: t({ key: 'ALL', ...kpis(sel) }) };
  }
}
const t = (r) => ({ key: r.key, shipmentWeightKg: r.shipmentWeight, flownWeightKg: r.flownWeight, awb: r.awb, flights: r.flights, revenueIDR: r.revenue, revPerKgIDR: r.revPerKg });

export async function ask(question, filters, { lang: forced } = {}) {
  const lang = forced || detectLang(question || '');
  const matched = INTENTS.find((i) => i.re.test(question || '')) || INTENTS[INTENTS.length - 1];
  const all = generateInsights(filters, lang);
  let insights = matched.insights.map((id) => all.find((x) => x.id === id)).filter(Boolean);
  if (!insights.length) insights = all.slice(0, 3);
  const periods = effectivePeriods(filters);
  const base = {
    question, intent: matched.id, lang, period: periodsLabel(periods, lang), insights,
    engine: 'rule-based', model: null,
    answer: insights.map((i) => i.finding).join(' '),
  };
  if (matched.id === 'compare-months' && periods.length < 2 && !insights.some((i) => i.id === 'agents-decline' || i.id === 'agents-growth')) {
    base.note = lang === 'id' ? 'Pilih dua bulan berurutan (mis. Jul + Agu 2026) pada filter periode untuk perbandingan bulanan lengkap.' : 'Select two consecutive months (e.g. Jul + Aug 2026) in the period filter for a full month-on-month comparison.';
  }
  const st = llmStatus();
  if (!st.llmEnabled) return base;
  try {
    const facts = { period: base.period, insightsFromAnalyticsEngine: insights.map(({ title, finding, metrics, recommendation, limitations }) => ({ title, finding, metrics, recommendation, limitations })), tables: supportingTables(matched.id, filters) };
    const llm = await callLLM(question, facts, lang);
    return { ...base, engine: 'llm', model: llm.meta?.model || st.model, answer: llm.text };
  } catch (e) {
    return { ...base, llmError: String(e.message || e) };
  }
}

async function callLLM(question, facts, lang) {
  const system = `You are the AI Cargo Analyst for Citilink (Indonesian airline) cargo management. Answer ONLY from the JSON facts supplied, which were computed by the platform's analytics engine. Never invent, estimate or extrapolate numbers. Do not claim causation from correlation. If the facts cannot answer the question, say so and say which data would be needed. Structure: 1) Finding, 2) Supporting metrics (only numbers present in the facts), 3) Recommendation, 4) Limitations/confidence. Be concise (max ~220 words). Reply in ${lang === 'id' ? 'Bahasa Indonesia' : 'English'}.`;
  const full = JSON.stringify(facts);
  // free providers have very different prompt limits: trim the facts to what each one accepts
  const build = (p, minimal) => {
    const budget = p.charBudget || 90000;
    const room = Math.max(800, budget - system.length - question.length - 600);
    const f = full.length > room || minimal ? full.slice(0, minimal ? Math.min(room, 2500) : room) : full;
    return { system, messages: [{ role: 'user', text: `Question: ${question}\n\nFacts (JSON):\n${f}` }] };
  };
  return complete({ build, system, messages: [{ role: 'user', text: question }], maxTokens: 900, temperature: 0.3, timeoutMs: 60000 });
}

export function aiStatus() { return llmStatus(); }
export { fmt, share };
