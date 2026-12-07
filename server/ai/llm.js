// Free LLM provider layer for the AI Cargo Analyst and the news desk.
// Provider order (first one that is configured / responds wins):
//   1. Google Gemini  — FREE tier via Google AI Studio key (GEMINI_API_KEY). Text + images. Recommended.
//   2. Groq           — FREE tier key (GROQ_API_KEY). Very fast Llama models, vision via Llama 4 Scout.
//   3. OpenRouter     — FREE ":free" models (OPENROUTER_API_KEY).
//   4. Anthropic      — paid, optional (ANTHROPIC_API_KEY).
//   5. Pollinations   — FREE, NO KEY needed (public endpoint). Used automatically as last fallback,
//                       so the assistant works out of the box with zero configuration.
// Keys are read on the server only and are never sent to the browser.

const env = (k, d = '') => (process.env[k] || d).trim();

export function providers() {
  const list = [];
  if (env('GEMINI_API_KEY')) list.push({ id: 'gemini', label: 'Google Gemini', model: env('GEMINI_MODEL', 'gemini-2.5-flash'), vision: true, free: true, charBudget: 400000 });
  if (env('GROQ_API_KEY')) list.push({ id: 'groq', label: 'Groq', model: env('GROQ_MODEL', 'meta-llama/llama-4-scout-17b-16e-instruct'), vision: true, free: true, base: 'https://api.groq.com/openai/v1', key: env('GROQ_API_KEY'), charBudget: 90000 });
  if (env('OPENROUTER_API_KEY')) list.push({ id: 'openrouter', label: 'OpenRouter', model: env('OPENROUTER_MODEL', 'meta-llama/llama-4-maverick:free'), vision: true, free: true, base: 'https://openrouter.ai/api/v1', key: env('OPENROUTER_API_KEY'), charBudget: 90000 });
  if (env('ANTHROPIC_API_KEY')) list.push({ id: 'anthropic', label: 'Anthropic Claude', model: env('AI_MODEL', 'claude-sonnet-5-5'), vision: true, free: false, charBudget: 400000 });
  if (env('AI_DISABLE_KEYLESS') !== '1') list.push({ id: 'pollinations', label: 'Pollinations (free, no key)', model: env('POLLINATIONS_MODEL', 'openai'), vision: true, free: true, base: 'https://text.pollinations.ai/openai', key: env('POLLINATIONS_TOKEN'), charBudget: Number(env('POLLINATIONS_CHAR_BUDGET', '11000')) });
  return list;
}

export function llmStatus() {
  const p = providers();
  return {
    llmEnabled: p.length > 0,
    provider: p[0]?.id || null,
    providerLabel: p[0]?.label || null,
    model: p[0]?.model || null,
    chain: p.map((x) => x.label),
    free: p[0]?.free ?? true,
    mode: p.length ? `General AI assistant (${p[0].label}) + dashboard analytics` : 'Rule-based (no AI provider)',
  };
}

// ---------------------------------------------------------------- message conversion
// Internal message shape: { role: 'user'|'assistant', text: string, images?: [{ mime, data(base64) }] }
function toOpenAI(system, messages) {
  return [
    { role: 'system', content: system },
    ...messages.map((m) => m.images?.length && m.role === 'user'
      ? { role: 'user', content: [{ type: 'text', text: m.text || 'Describe this image.' }, ...m.images.map((im) => ({ type: 'image_url', image_url: { url: `data:${im.mime};base64,${im.data}` } }))] }
      : { role: m.role, content: m.text || '' }),
  ];
}
function toGemini(messages) {
  return messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [...(m.images || []).map((im) => ({ inline_data: { mime_type: im.mime, data: im.data } })), { text: m.text || (m.images?.length ? 'Describe this image.' : ' ') }],
  }));
}
function toAnthropic(messages) {
  return messages.map((m) => ({
    role: m.role,
    content: [...(m.images || []).map((im) => ({ type: 'image', source: { type: 'base64', media_type: im.mime, data: im.data } })), { type: 'text', text: m.text || 'Describe this image.' }],
  }));
}

// ---------------------------------------------------------------- SSE reader
async function* sseLines(res) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (line.startsWith('data:')) yield line.slice(5).trim();
    }
  }
  if (buf.trim().startsWith('data:')) yield buf.trim().slice(5).trim();
}

// ---------------------------------------------------------------- per-provider streaming
async function* streamProvider(p, { system, messages, maxTokens = 2048, temperature = 0.6, json = false, signal }) {
  const hasImages = messages.some((m) => m.images?.length);
  if (hasImages && !p.vision) throw new Error(`${p.label} does not support images`);

  if (p.id === 'gemini') {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(p.model)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(env('GEMINI_API_KEY'))}`;
    const body = { system_instruction: { parts: [{ text: system }] }, contents: toGemini(messages), generationConfig: { maxOutputTokens: maxTokens, temperature, ...(json ? { responseMimeType: 'application/json' } : {}) } };
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal });
    if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 240)}`);
    for await (const d of sseLines(res)) {
      try { const j = JSON.parse(d); const t = (j.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join(''); if (t) yield t; } catch { /* keep-alive */ }
    }
    return;
  }

  if (p.id === 'anthropic') {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': env('ANTHROPIC_API_KEY'), 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: p.model, max_tokens: maxTokens, system, stream: true, messages: toAnthropic(messages) }),
      signal,
    });
    if (!res.ok) throw new Error(`Anthropic ${res.status}: ${(await res.text()).slice(0, 240)}`);
    for await (const d of sseLines(res)) {
      try { const j = JSON.parse(d); if (j.type === 'content_block_delta' && j.delta?.text) yield j.delta.text; } catch { /* ignore */ }
    }
    return;
  }

  // OpenAI-compatible: Groq, OpenRouter, Pollinations
  const headers = { 'content-type': 'application/json' };
  if (p.key) headers.authorization = `Bearer ${p.key}`;
  if (p.id === 'openrouter') { headers['HTTP-Referer'] = 'http://localhost'; headers['X-Title'] = 'Citilink Cargo Intelligence'; }
  const url = p.id === 'pollinations' ? p.base : `${p.base}/chat/completions`;
  const body = { model: p.model, messages: toOpenAI(system, messages), stream: true, max_tokens: maxTokens, temperature, ...(json && p.id !== 'pollinations' ? { response_format: { type: 'json_object' } } : {}) };
  if (p.id === 'pollinations') { body.referrer = 'citilink-cargo-intelligence'; body.private = true; }
  const res = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal });
  if (!res.ok) throw new Error(`${p.label} ${res.status}: ${(await res.text()).slice(0, 240)}`);
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('event-stream')) {
    // some free endpoints ignore stream=true and return one JSON body
    const txt = await res.text();
    try { const j = JSON.parse(txt); yield j.choices?.[0]?.message?.content || ''; } catch { yield txt; }
    return;
  }
  for await (const d of sseLines(res)) {
    if (d === '[DONE]') break;
    try { const j = JSON.parse(d); const t = j.choices?.[0]?.delta?.content; if (t) yield t; } catch { /* ignore */ }
  }
}

/**
 * Stream a reply, trying each configured provider in order until one produces output.
 * onMeta({provider, model}) is called once the provider that answers is known.
 */
const TOO_BIG = /413|payload_too_large|prompt too long|too many tokens|context length|maximum context|string too long|request too large/i;

export async function* streamChat(opts, onMeta) {
  const hasImages = (opts.messages || []).some((m) => m.images?.length);
  const chain = providers().filter((p) => !hasImages || p.vision);
  if (!chain.length) throw new Error('No AI provider available');
  const errors = [];
  for (const p of chain) {
    // Each provider gets a prompt sized to its own limit (the keyless free endpoint is small).
    for (const minimal of [false, true]) {
      const built = opts.build ? opts.build(p, minimal) : { system: opts.system, messages: opts.messages };
      let produced = false;
      try {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(new Error('timeout')), opts.timeoutMs || 90000);
        if (opts.signal) opts.signal.addEventListener('abort', () => ctl.abort(), { once: true });
        try {
          for await (const chunk of streamProvider(p, { ...opts, ...built, signal: ctl.signal })) {
            if (!produced) { produced = true; onMeta?.({ provider: p.id, providerLabel: p.label, model: p.model }); }
            yield chunk;
          }
        } finally { clearTimeout(timer); }
        if (produced) return;
        errors.push(`${p.label}: empty reply`);
        break; // empty reply: a smaller prompt will not help
      } catch (e) {
        if (opts.signal?.aborted) return;
        if (produced) throw e; // failed mid-answer: don't restart on another provider
        const msg = String(e.message || e);
        // one retry on this provider with the smallest possible prompt
        if (!minimal && opts.build && TOO_BIG.test(msg)) continue;
        errors.push(`${p.label}: ${msg}`);
        break;
      }
    }
  }
  throw new Error(`All AI providers failed — ${errors.join(' | ')}`);
}

/** Non-streaming helper (used by the news desk). */
export async function complete(opts) {
  let out = '', meta = null;
  for await (const c of streamChat(opts, (m) => { meta = m; })) out += c;
  return { text: out.trim(), meta };
}
