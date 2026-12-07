// News desk for the Executive Home ticker.
// 1) Pulls the LATEST headlines from free public RSS (Google News search feeds; no key needed) for each topic.
// 2) Deduplicates, keeps recent items, and asks the AI (free provider chain) to summarise each one,
//    classify it and rate its likely impact on Citilink cargo / flight performance.
// 3) Caches the result in memory + data/news-cache.json and refreshes automatically (default every 30 min).
// If the AI is unavailable, a keyword classifier is used, so the ticker always works.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from '../config.js';
import { complete } from '../ai/llm.js';

const CACHE_FILE = path.join(DATA_DIR, 'news-cache.json');
const REFRESH_MIN = Number(process.env.NEWS_REFRESH_MINUTES || 30);
const MAX_AGE_DAYS = Number(process.env.NEWS_MAX_AGE_DAYS || 10);

export const DEFAULT_TOPICS = [
  { id: 'weather', label: 'Cuaca Penerbangan', q: 'cuaca ekstrem penerbangan BMKG' },
  { id: 'aircargo', label: 'Kargo Udara', q: 'kargo udara Indonesia' },
  { id: 'seafreight', label: 'Kargo Laut', q: 'tarif kargo laut OR ocean freight rates' },
  { id: 'fuel', label: 'Avtur & BBM', q: 'harga avtur' },
  { id: 'aviation', label: 'Industri Penerbangan', q: 'maskapai Indonesia penerbangan' },
  { id: 'citilink', label: 'Citilink', q: 'Citilink' },
  { id: 'global', label: 'Air Cargo Global', q: 'air cargo demand IATA' },
];

let cache = null;
let inflight = null;
try { cache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8')); } catch { /* first run */ }
export const cachedNews = () => cache;

// ------------------------------------------------------------------ RSS
const decode = (s) => String(s || '')
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, '&');
const strip = (s) => decode(s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const tag = (xml, t) => { const m = new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, 'i').exec(xml); return m ? m[1] : ''; };

export function parseRss(xml) {
  const items = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const it = m[1];
    let title = strip(tag(it, 'title'));
    const source = strip(tag(it, 'source'));
    if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -(source.length + 3));
    const pub = tag(it, 'pubDate');
    items.push({ title, link: strip(tag(it, 'link')), source: source || 'News', published: pub ? new Date(pub).toISOString() : null, snippet: strip(tag(it, 'description')).slice(0, 400) });
  }
  return items;
}

async function fetchTopic(topic, lang) {
  const hl = lang === 'en' ? 'hl=en-ID&gl=ID&ceid=ID:en' : 'hl=id&gl=ID&ceid=ID:id';
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(`${topic.q} when:${MAX_AGE_DAYS}d`)}&${hl}`;
  const res = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 CitilinkCargoIntelligence/1.0' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`RSS ${res.status}`);
  return parseRss(await res.text()).slice(0, 8).map((x) => ({ ...x, topic: topic.id, topicLabel: topic.label }));
}

// ------------------------------------------------------------------ classification
const KW = [
  ['weather', /(cuaca|hujan|badai|siklon|angin|banjir|asap|kabut|erupsi|gunung|abu vulkanik|bmkg|weather|storm|cyclone|typhoon|volcan)/i],
  ['seafreight', /(kargo laut|pelabuhan|kontainer|peti kemas|ocean|sea freight|shipping|container|port|red sea|laut merah)/i],
  ['fuel', /(avtur|bbm|bahan bakar|fuel|jet fuel|minyak|oil price)/i],
  ['aircargo', /(kargo udara|air cargo|airfreight|air freight|freighter|e-?commerce|logistik|logistic)/i],
  ['regulation', /(regulasi|kemenhub|aturan|tarif batas|bea cukai|customs|tariff|policy|kebijakan)/i],
];
const NEG = /(turun|anjlok|merosot|batal|tunda|delay|ditutup|closure|disrupt|gangguan|ekstrem|badai|erupsi|naik tajam|lonjak|krisis|decline|drop|cancel|surge in cost|banjir)/i;
const POS = /(naik|meningkat|tumbuh|growth|rise|record|rekor|ekspansi|rute baru|new route|pulih|recover)/i;

function heuristic(item) {
  const text = `${item.title} ${item.snippet}`;
  const cat = KW.find(([, re]) => re.test(text))?.[0] || item.topic || 'aviation';
  const neg = NEG.test(text), pos = POS.test(text);
  const impact = cat === 'weather' && neg ? 'high' : neg || pos ? 'medium' : 'low';
  const sentiment = cat === 'seafreight' && /(naik|lonjak|rise|surge)/i.test(text) ? 'opportunity' : neg ? 'risk' : pos ? 'opportunity' : 'neutral';
  return { category: cat, impact, sentiment, summary: item.snippet && item.snippet !== item.title ? item.snippet.slice(0, 220) : '', analysis: '' };
}

// The free keyless provider caps the whole prompt, so headlines are enriched in small batches.
const BATCH = Number(process.env.NEWS_AI_BATCH || 8);

async function enrichBatch(batch, offset, lang, wantBrief) {
  const list = batch.map((n, i) => `${offset + i}. [${n.topicLabel}] ${n.title} — ${n.source} — ${n.snippet.slice(0, 160)}`).join('\n');
  const L = lang === 'en' ? 'English' : 'Bahasa Indonesia';
  const system = 'You are an airline cargo market-intelligence analyst for Citilink (Indonesia). You return strict JSON only, no commentary, no code fences.';
  const prompt = `For each news item below return JSON {"items":[{"i":<index>,"category":"weather|aircargo|seafreight|fuel|aviation|regulation|economy|citilink","impact":"high|medium|low","sentiment":"risk|opportunity|neutral","summary":"<1-2 sentence neutral summary in ${L}>","analysis":"<1-2 sentences in ${L}: how it could affect Citilink cargo volume, yield, flight operations or capacity>"}]${wantBrief ? ',"brief":"<2-3 sentence executive briefing in ' + L + ' on what matters most for Citilink cargo>"' : ''}}. Rate impact by relevance to Indonesian domestic/international air cargo and flight operations. Use only the headline and snippet; do not invent facts.\n\n${list}`;
  const { text, meta } = await complete({ system, messages: [{ role: 'user', text: prompt }], maxTokens: 2000, temperature: 0.2, json: true, timeoutMs: 90000 });
  const raw = text.replace(/```(?:json)?/gi, '').trim();
  const j = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
  return { items: Array.isArray(j.items) ? j.items : [], brief: j.brief || '', meta };
}

async function aiEnrich(items, lang) {
  const map = new Map();
  let brief = '', meta = null, ok = 0;
  const batches = [];
  for (let i = 0; i < items.length; i += BATCH) batches.push([items.slice(i, i + BATCH), i]);
  const results = await Promise.allSettled(batches.map(([b, off], bi) => enrichBatch(b, off, lang, bi === 0)));
  for (const r of results) {
    if (r.status !== 'fulfilled') continue;
    ok++;
    meta = meta || r.value.meta;
    brief = brief || r.value.brief;
    for (const x of r.value.items) map.set(Number(x.i), x);
  }
  if (!ok) throw new Error(results.find((r) => r.status === 'rejected')?.reason?.message || 'AI enrichment failed');
  return { map, brief, meta };
}

// ------------------------------------------------------------------ build
export async function buildNews({ topics = DEFAULT_TOPICS, lang = 'id' } = {}) {
  const settled = await Promise.allSettled(topics.map((t) => fetchTopic(t, lang)));
  const errors = settled.filter((s) => s.status === 'rejected').map((s) => String(s.reason?.message || s.reason));
  const seen = new Set();
  const cutoff = Date.now() - MAX_AGE_DAYS * 864e5;
  let items = settled.flatMap((s) => (s.status === 'fulfilled' ? s.value : []))
    .filter((n) => n.title && (!n.published || Date.parse(n.published) >= cutoff))
    .filter((n) => { const k = n.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 60); if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => Date.parse(b.published || 0) - Date.parse(a.published || 0));
  // keep a balanced mix: up to 5 per topic, 30 total
  const per = {};
  items = items.filter((n) => (per[n.topic] = (per[n.topic] || 0) + 1) <= 5).slice(0, 30);
  if (!items.length) throw new Error(errors.length ? `News feeds unreachable: ${errors[0]}` : 'No news found');

  let enriched = null, aiError = null;
  try { enriched = await aiEnrich(items, lang); } catch (e) { aiError = String(e.message || e); }
  const out = items.map((n, i) => {
    const h = heuristic(n);
    const a = enriched?.map.get(i) || {};
    return { id: `${i}-${Buffer.from(n.link).toString('base64').slice(-10)}`, ...n, category: a.category || h.category, impact: a.impact || h.impact, sentiment: a.sentiment || h.sentiment, summary: a.summary || h.summary, analysis: a.analysis || h.analysis };
  });
  const rank = { high: 0, medium: 1, low: 2 };
  out.sort((a, b) => rank[a.impact] - rank[b.impact] || Date.parse(b.published || 0) - Date.parse(a.published || 0));
  return {
    updatedAt: new Date().toISOString(), lang, topics,
    items: out, brief: enriched?.brief || '',
    ai: enriched ? { used: true, ...enriched.meta } : { used: false, error: aiError },
    feedErrors: errors,
    nextRefreshAt: new Date(Date.now() + REFRESH_MIN * 60000).toISOString(),
  };
}

const sameTopics = (a, b) => JSON.stringify((a || []).map((t) => t.q)) === JSON.stringify((b || []).map((t) => t.q));

export async function getNews({ force = false, topics, lang = 'id' } = {}) {
  const want = topics?.length ? topics : DEFAULT_TOPICS;
  const fresh = cache && Date.now() - Date.parse(cache.updatedAt) < REFRESH_MIN * 60000 && sameTopics(cache.topics, want) && cache.lang === lang;
  if (fresh && !force) return cache;
  if (!inflight) {
    inflight = buildNews({ topics: want, lang })
      .then((n) => { cache = n; try { fs.writeFileSync(CACHE_FILE, JSON.stringify(n)); } catch { /* read-only disk */ } return n; })
      .finally(() => { inflight = null; });
  }
  try { return await inflight; } catch (e) {
    if (cache) return { ...cache, stale: true, error: String(e.message || e) };
    throw e;
  }
}

/** Background refresh so the ticker is always up to date. */
export function startNewsScheduler() {
  const tick = () => getNews({ topics: cache?.topics, lang: cache?.lang || 'id' }).then((n) => console.log(`[news] ${n.items.length} headlines updated (${n.ai.used ? 'AI: ' + n.ai.providerLabel : 'keyword classifier'})`)).catch((e) => console.warn('[news] refresh failed:', e.message));
  setTimeout(tick, 3000).unref();
  setInterval(tick, REFRESH_MIN * 60000).unref();
}
