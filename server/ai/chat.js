// General-purpose AI chat (like ChatGPT / Gemini / Claude) that ALSO knows the dashboard.
// Every request carries a snapshot of the analytics engine for the user's current filters,
// so data questions are answered with real figures, and anything else is answered as a normal assistant.
//
// IMPORTANT: free providers have very different prompt limits (the keyless endpoint allows only
// ~16,000 characters in total). The snapshot is therefore built at three levels of detail and the
// right one is chosen per provider from its character budget, so the assistant never fails with
// "payload too large" — it simply carries less supporting detail on the smallest provider.
import { streamChat } from './llm.js';
import { generateInsights, periodsLabel } from './rules.js';
import { select, groupBy, kpis, monthly, effectivePeriods } from '../engine/aggregate.js';
import { stationStats } from '../engine/modules.js';
import { cachedNews } from '../news/news.js';

const r = (x) => (typeof x === 'number' ? Math.round(x) : x);
const row = (g) => ({ key: g.key, shipmentKg: r(g.shipmentWeight), flownKg: r(g.flownWeight), awb: g.awb, flights: g.flights, revenueIDR: r(g.revenue), revPerKgIDR: g.revPerKg ? +g.revPerKg.toFixed(0) : null });
// compact row for the smallest prompts: key + weight + revenue only
const slim = (g) => ({ k: g.key, kg: r(g.shipmentWeight), rp: r(g.revenue) });

/** level: 'full' (big budget) | 'medium' | 'small' (keyless free endpoint) */
export function dashboardContext(filters, level = 'full') {
  try {
    const sel = select(filters);
    const periods = effectivePeriods(filters);
    const n = level === 'full' ? 12 : level === 'medium' ? 8 : 5;
    const f = level === 'small' ? slim : row;
    const base = {
      period: periodsLabel(periods, 'en'),
      activeFilters: filters,
      totals: row({ key: 'ALL', ...kpis(sel) }),
      monthly: monthly(filters).map((m) => ({ ...f(m), momPct: m.mom })),
      cargoCategories: groupBy(sel, 'statusRoute').map(f),
      topRoutesByWeight: groupBy(sel, 'route', { sortBy: 'shipmentWeight', limit: n }).map(f),
      topAgentsByRevenue: groupBy(sel, 'agent', { sortBy: 'revenue', limit: n }).map(f),
      products: groupBy(sel, 'product', { sortBy: 'shipmentWeight', limit: n }).map(f),
    };
    if (level === 'small') return base;
    return {
      ...base,
      topCommodities: groupBy(sel, 'commodity', { sortBy: 'shipmentWeight', limit: n }).map(f),
      aircraft: groupBy(sel, 'ac').map(f),
      topStations: stationStats(sel).slice(0, n).map((s) => ({ key: s.key, city: s.city, totalKg: r(s.totalWeight), flights: s.flights })),
      engineInsights: generateInsights(filters, 'en').slice(0, level === 'full' ? 8 : 4).map((i) => ({ title: i.title, finding: i.finding, recommendation: i.recommendation })),
    };
  } catch (e) {
    return { error: `Dashboard snapshot unavailable: ${e.message}` };
  }
}

function newsLines(count) {
  if (!count) return '';
  const items = cachedNews()?.items?.slice(0, count) || [];
  if (!items.length) return '';
  return `\n\nLATEST INDUSTRY HEADLINES (from the dashboard news ticker):\n${items.map((n) => `- [${n.category}] ${n.title} (${n.source})`).join('\n')}`;
}

function systemPrompt(filters, page, level) {
  const today = new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Jakarta', day: 'numeric', month: 'long', year: 'numeric' });
  const data = JSON.stringify(dashboardContext(filters, level));
  if (level === 'small') {
    // Short brief for providers with a tight prompt limit.
    return `You are "Citilink AI", a helpful general-purpose AI assistant (like ChatGPT) inside the Citilink Cargo Intelligence dashboard. Citilink is an Indonesian airline (Garuda Indonesia Group). Today is ${today}.
Answer ANY question the user asks — general knowledge, aviation & logistics, writing, translation, coding, maths, images they upload.
For questions about Citilink cargo, use only the DASHBOARD DATA below; never invent numbers; say what is missing if it is not there. Keys: kg = kilograms, rp = revenue in IDR.
Reply in the user's language (Bahasa Indonesia or English), use Markdown, be concise.${newsLines(4)}

DASHBOARD DATA (current filters): ${data}`;
  }
  return `You are "Citilink AI", a helpful, knowledgeable general-purpose AI assistant embedded in the Citilink Cargo Intelligence dashboard (Citilink is an Indonesian airline, part of Garuda Indonesia Group). Today is ${today}. The user is currently viewing the "${page || 'dashboard'}" module.

You can help with ANYTHING, like ChatGPT, Gemini or Claude: general knowledge, aviation & logistics, writing emails/reports, translation, coding, maths, brainstorming, explaining concepts, and describing or analysing images the user uploads (charts, documents, photos, screenshots).

When the question is about Citilink cargo performance (routes, agents, stations, commodities, revenue, weight, flights, months, DOM 1 / DOM 2 / INT categories), use the DASHBOARD DATA below. Rules for dashboard answers:
- Only use numbers that appear in the data; never invent or extrapolate figures. If the data cannot answer, say what is missing.
- Do not present correlation as causation.
- Mention the period and filters the numbers refer to.
- Format weights with thousands separators (kg or tons) and revenue in IDR (e.g. Rp 1.2 billion).
For general questions you may use your own knowledge; if something may have changed after your training (prices, current events), say so briefly.

Style: reply in the user's language (Bahasa Indonesia or English). Use Markdown (headings, bullet lists, **bold**, tables) where it helps. Be clear and concise.${newsLines(level === 'full' ? 10 : 5)}

DASHBOARD DATA (JSON, computed by the analytics engine for the current filters):
${data}`;
}

const MAX_IMG = 4;
function sanitizeMessages(raw) {
  const msgs = (Array.isArray(raw) ? raw : []).slice(-20).map((m) => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    text: String(m.text || '').slice(0, 12000),
    images: (Array.isArray(m.images) ? m.images : []).slice(0, MAX_IMG).map((u) => {
      const mt = /^data:(image\/(png|jpe?g|webp|gif));base64,(.+)$/i.exec(String(u));
      return mt ? { mime: mt[1].toLowerCase().replace('jpg', 'jpeg'), data: mt[3] } : null;
    }).filter(Boolean),
  })).filter((m) => m.text.trim() || m.images.length);
  // only keep images on the last 2 user turns to save tokens
  let seen = 0;
  for (let i = msgs.length - 1; i >= 0; i--) if (msgs[i].role === 'user' && msgs[i].images.length && ++seen > 2) msgs[i].images = [];
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  return msgs;
}

/** Keep only the most recent turns that fit the remaining character budget (the last user turn always stays). */
function fitHistory(messages, budget) {
  const cost = (m) => m.text.length + (m.images?.length ? 400 : 0); // images are sent separately, not as prompt text
  const out = [];
  let used = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    const c = cost(messages[i]);
    if (out.length && used + c > budget) break;
    out.unshift(messages[i]);
    used += c;
  }
  while (out.length > 1 && out[0].role !== 'user') out.shift();
  if (out.length === 1 && out[0].text.length > budget) out[0] = { ...out[0], text: out[0].text.slice(0, Math.max(500, budget)) };
  return out;
}

/** Express handler: streams NDJSON lines {type:'meta'|'delta'|'error'|'done', ...}. */
export async function chatHandler(req, res) {
  const all = sanitizeMessages(req.body?.messages);
  if (!all.length) return res.status(400).json({ error: 'Message is empty' });
  const filters = (req.body && typeof req.body.filters === 'object' && req.body.filters) || {};
  const page = req.body?.page;
  res.setHeader('content-type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('cache-control', 'no-cache, no-transform');
  res.setHeader('x-accel-buffering', 'no');
  res.flushHeaders?.();
  const send = (o) => { res.write(JSON.stringify(o) + '\n'); res.flush?.(); };
  const ctl = new AbortController();
  res.on('close', () => { if (!res.writableEnded) ctl.abort(); });

  // Prompt sized per provider: 'minimal' is the retry used when a provider still rejects the payload.
  const build = (p, minimal) => {
    const budget = p.charBudget || 90000;
    const level = minimal || budget < 16000 ? 'small' : budget < 100000 ? 'medium' : 'full';
    let system = systemPrompt(filters, page, level);
    const reserve = Math.max(1200, Math.floor(budget * 0.25));
    if (system.length > budget - reserve) {
      // last resort: drop the data block down to the headline totals only
      system = systemPrompt(filters, page, 'small');
      if (system.length > budget - reserve) system = system.slice(0, Math.max(1500, budget - reserve));
    }
    return { system, messages: fitHistory(all, Math.max(800, budget - system.length - 500)) };
  };

  try {
    const stream = streamChat({ build, messages: all, maxTokens: 3000, temperature: 0.6, signal: ctl.signal }, (m) => send({ type: 'meta', ...m }));
    for await (const delta of stream) send({ type: 'delta', text: delta });
    send({ type: 'done' });
  } catch (e) {
    send({ type: 'error', error: String(e.message || e) });
  }
  res.end();
}
