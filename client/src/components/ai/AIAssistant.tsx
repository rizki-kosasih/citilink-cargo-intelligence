import { useEffect, useRef, useState } from 'react';
import clsx from 'clsx';
import { Sparkles, Send, Bot, Cpu, X, Maximize2, Minimize2, MessageSquareText, Lightbulb, Trash2, ImagePlus, Square, Copy, Check, RotateCcw, AlertTriangle } from 'lucide-react';
import { useApp, usePayload } from '../../lib/store';
import { compactFilters } from '../../lib/api';
import { Spinner, Notice, Segmented, Badge } from '../ui';
import { InsightCard } from '../shared';
import { Markdown } from '../../lib/markdown';
import type { Insight } from '../../lib/types';
import { periodsLabel } from '../../lib/format';

const EXAMPLES = [
  'Bagaimana kinerja kargo bulan ini?',
  'Rute mana yang menghasilkan kargo terbanyak?',
  'Agen mana yang pendapatannya menurun?',
  'Bandingkan kategori DOM 1, DOM 2 dan INT',
  'Apa dampak cuaca ekstrem terhadap kargo udara?',
  'Buatkan email ke agen untuk menawarkan promo kargo',
  'Jelaskan apa itu ULD dan chargeable weight',
  'Ringkas berita industri terbaru untuk manajemen',
];
interface Msg { role: 'user' | 'assistant'; text: string; images?: string[]; meta?: { providerLabel?: string; model?: string }; error?: string; streaming?: boolean }
const STORE_KEY = 'citilink-ai-chat-v2';
const loadHistory = (): Msg[] => { try { return (JSON.parse(localStorage.getItem(STORE_KEY) || '[]') as Msg[]).map((m) => ({ ...m, streaming: false })); } catch { return []; } };
const saveHistory = (m: Msg[]) => { try { localStorage.setItem(STORE_KEY, JSON.stringify(m.slice(-40).map(({ images, ...r }) => ({ ...r, images: images?.length ? [] : undefined, text: r.text + (images?.length ? '' : '') })))); } catch { /* storage unavailable */ } };

/** Downscale an image file to a JPEG data URL (max 1280px) so uploads stay small and fast. */
function fileToDataUrl(file: File, max = 1280): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = () => reject(new Error('Cannot read file'));
    fr.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported image'));
      img.onload = () => {
        const s = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        const ctx = c.getContext('2d')!;
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.85));
      };
      img.src = String(fr.result);
    };
    fr.readAsDataURL(file);
  });
}

/**
 * Citilink AI — a general-purpose AI assistant (free provider chain on the server) that also knows the dashboard.
 * Floating in the bottom-right corner on every module; supports image upload (button, paste, drag & drop) and streaming replies.
 */
export default function AIAssistant() {
  const open = useApp((s) => s.aiOpen);
  const setOpen = useApp((s) => s.setAiOpen);
  const filters = useApp((s) => s.filters);
  const meta = useApp((s) => s.meta);
  const page = useApp((s) => s.page);
  const [tab, setTab] = useState<'chat' | 'insights'>('chat');
  const [expanded, setExpanded] = useState(false);
  const [lang, setLang] = useState<'en' | 'id'>('id');
  const ins = usePayload<{ insights: Insight[] }>(open && tab === 'insights' ? '/api/ai/insights' : null, { lang }, [lang]);
  const [msgs, setMsgs] = useState<Msg[]>(loadHistory);
  const [q, setQ] = useState('');
  const [imgs, setImgs] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [msgs, busy]);
  useEffect(() => { if (!busy) saveHistory(msgs); }, [msgs, busy]);
  useEffect(() => { if (open && tab === 'chat') setTimeout(() => input.current?.focus(), 120); }, [open, tab]);
  useEffect(() => { if (!open) return; const h = (e: KeyboardEvent) => e.key === 'Escape' && (preview ? setPreview(null) : setOpen(false)); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [open, setOpen, preview]);
  useEffect(() => { const el = input.current; if (el) { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 160)}px`; } }, [q]);

  const addFiles = async (files: FileList | File[] | null) => {
    const list = Array.from(files || []).filter((f) => f.type.startsWith('image/')).slice(0, 4 - imgs.length);
    if (!list.length) return;
    try { const urls = await Promise.all(list.map((f) => fileToDataUrl(f))); setImgs((x) => [...x, ...urls].slice(0, 4)); }
    catch (e: any) { useApp.getState().notify(e.message, 'err'); }
  };

  const run = async (history: Msg[]) => {
    setBusy(true);
    const ctl = new AbortController(); abortRef.current = ctl;
    setMsgs([...history, { role: 'assistant', text: '', streaming: true }]);
    const patch = (fn: (m: Msg) => Msg) => setMsgs((all) => { const c = [...all]; c[c.length - 1] = fn(c[c.length - 1]); return c; });
    try {
      const res = await fetch('/api/ai/chat', {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: ctl.signal,
        body: JSON.stringify({ page, filters: compactFilters(filters), messages: history.filter((m) => !m.error).map((m) => ({ role: m.role, text: m.text, images: m.images })) }),
      });
      if (!res.ok || !res.body) { let msg = `${res.status}`; try { msg = (await res.json()).error || msg; } catch { /* */ } throw new Error(msg); }
      const reader = res.body.getReader(); const dec = new TextDecoder(); let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 1);
          if (!line.trim()) continue;
          const ev = JSON.parse(line);
          if (ev.type === 'delta') patch((m) => ({ ...m, text: m.text + ev.text }));
          else if (ev.type === 'meta') patch((m) => ({ ...m, meta: { providerLabel: ev.providerLabel, model: ev.model } }));
          else if (ev.type === 'error') patch((m) => ({ ...m, error: ev.error }));
        }
      }
    } catch (e: any) {
      if (e.name !== 'AbortError') patch((m) => ({ ...m, error: e.message || String(e) }));
    } finally {
      patch((m) => ({ ...m, streaming: false, text: m.text || (m.error ? '' : '_(dihentikan)_') }));
      setBusy(false); abortRef.current = null;
    }
  };

  const ask = (question: string) => {
    if ((!question.trim() && !imgs.length) || busy) return;
    setTab('chat');
    const history: Msg[] = [...msgs, { role: 'user', text: question.trim(), images: imgs.length ? imgs : undefined }];
    setQ(''); setImgs([]);
    run(history);
  };
  const regenerate = () => {
    if (busy) return;
    let h = [...msgs]; while (h.length && h[h.length - 1].role === 'assistant') h.pop();
    if (h.length) run(h);
  };
  const copy = async (text: string, i: number) => { try { await navigator.clipboard.writeText(text); setCopied(i); setTimeout(() => setCopied(null), 1500); } catch { /* */ } };
  const scope = periodsLabel(filters.periods.length ? filters.periods : meta?.periods || []);
  const providerLabel = meta?.ai.providerLabel || (meta?.ai.llmEnabled ? meta.ai.model : null);

  return (
    <>
      {/* Launcher — bottom-right corner */}
      <button type="button" onClick={() => setOpen(!open)} data-testid="ai-launcher" aria-label={open ? 'Close Citilink AI' : 'Open Citilink AI'} aria-expanded={open}
        className={clsx('group fixed bottom-4 right-4 z-[85] flex h-12 items-center gap-2 rounded-full bg-night pl-1.5 pr-1.5 text-white shadow-[0_18px_40px_rgba(6,37,26,.35)] ring-4 ring-white/70 transition hover:-translate-y-0.5 sm:bottom-6 sm:right-6 sm:h-14 sm:pl-2 sm:pr-4',
          open && 'max-sm:hidden')}>
        <span className="relative flex h-9 w-9 items-center justify-center rounded-full bg-lime text-night sm:h-10 sm:w-10">
          {open ? <X size={18} /> : <Sparkles size={18} />}
          {!open && <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full bg-brand ring-2 ring-night"><span className="absolute inset-0 animate-ping rounded-full bg-brand/70" /></span>}
        </span>
        <span className="hidden text-left leading-tight sm:block"><span className="block text-[12.5px] font-semibold">Citilink AI</span><span className="block text-[10.5px] text-white/60">{open ? 'Tutup' : 'Tanya apa saja'}</span></span>
      </button>

      {/* Panel */}
      <section role="dialog" aria-label="Citilink AI" data-testid="ai-panel"
        onDragOver={(e) => { if (tab === 'chat' && e.dataTransfer.types.includes('Files')) { e.preventDefault(); setDrag(true); } }}
        onDragLeave={(e) => { if (e.currentTarget === e.target) setDrag(false); }}
        onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer.files); }}
        className={clsx('fixed z-[86] flex flex-col overflow-hidden bg-surface-2 shadow-[0_30px_80px_rgba(20,35,60,.28)] ring-1 ring-black/5 transition-all duration-300',
          'max-sm:inset-0 max-sm:h-[100dvh] max-sm:w-full sm:bottom-24 sm:right-6 sm:max-h-[calc(100dvh-120px)] sm:rounded-[26px]',
          expanded ? 'sm:h-[860px] sm:w-[min(1000px,calc(100vw-48px))]' : 'sm:h-[680px] sm:w-[min(440px,calc(100vw-32px))]',
          open ? 'pointer-events-auto translate-y-0 opacity-100' : 'pointer-events-none translate-y-4 opacity-0')}>
        <header className="flex items-center gap-2.5 bg-night px-4 py-3 text-white">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-lime text-night"><Sparkles size={17} /></span>
          <div className="min-w-0 flex-1">
            <div className="text-[13.5px] font-semibold leading-tight">Citilink AI</div>
            <div className="truncate text-[10.5px] text-white/60">Asisten umum + data dashboard · {scope}</div>
          </div>
          <span className="hidden max-w-[150px] items-center gap-1 truncate rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-white/80 sm:inline-flex" title={meta?.ai.chain?.join(' → ')}><Cpu size={11} className="shrink-0" /><span className="truncate">{providerLabel || 'Rule-based'}</span></span>
          {msgs.length > 0 && <button onClick={() => { abortRef.current?.abort(); setMsgs([]); }} className="rounded-full p-1.5 text-white/70 hover:bg-white/10 hover:text-white" title="Percakapan baru" aria-label="Clear conversation"><Trash2 size={15} /></button>}
          <button onClick={() => setExpanded(!expanded)} className="hidden rounded-full p-1.5 text-white/70 hover:bg-white/10 hover:text-white sm:block" title={expanded ? 'Perkecil' : 'Perbesar'} aria-label={expanded ? 'Shrink panel' : 'Expand panel'}>{expanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</button>
          <button onClick={() => setOpen(false)} className="rounded-full p-1.5 text-white/70 hover:bg-white/10 hover:text-white" aria-label="Close"><X size={17} /></button>
        </header>
        <div className="flex items-center justify-between gap-2 border-b border-line bg-white px-3 py-2">
          <Segmented size="xs" value={tab} onChange={setTab} options={[{ value: 'chat', label: <span className="flex items-center gap-1"><MessageSquareText size={12} />Chat</span> }, { value: 'insights', label: <span className="flex items-center gap-1"><Lightbulb size={12} />Insights</span> }]} />
          {tab === 'insights' && <Segmented size="xs" value={lang} onChange={setLang} options={[{ value: 'id', label: 'ID' }, { value: 'en', label: 'EN' }]} />}
        </div>

        {tab === 'chat' ? (
          <>
            <div className="thin-scroll relative flex-1 space-y-3 overflow-auto p-3" data-testid="chat">
              {drag && <div className="pointer-events-none absolute inset-2 z-10 flex items-center justify-center rounded-2xl border-2 border-dashed border-brand bg-brand-mint/80 text-[13px] font-semibold text-brand-600">Lepaskan gambar di sini</div>}
              {!msgs.length && (
                <div className="text-[12px] text-ink-2">
                  <div className="flex items-start gap-2 rounded-2xl border border-line bg-white px-3 py-2.5 text-ink"><Bot size={15} className="mt-0.5 shrink-0 text-brand" /><p>Halo! Saya <b>Citilink AI</b>. Tanyakan apa saja, seperti ke ChatGPT atau Gemini: data kargo di dashboard ini, berita industri, menulis email/laporan, menjelaskan istilah, sampai menganalisis gambar yang Anda unggah.</p></div>
                  <p className="mt-3 px-1 text-[11px] font-semibold uppercase tracking-wider text-ink-2">Coba tanyakan</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">{EXAMPLES.map((e) => <button key={e} onClick={() => ask(e)} className="rounded-full border border-line bg-white px-2.5 py-1 text-left text-[11.5px] text-ink hover:border-brand/40 hover:text-brand-600">{e}</button>)}</div>
                </div>
              )}
              {msgs.map((m, i) => (
                <div key={i} className={m.role === 'user' ? 'flex justify-end' : ''}>
                  {m.role === 'user' ? (
                    <div className="max-w-[88%] space-y-1.5">
                      {m.images?.length ? <div className="flex flex-wrap justify-end gap-1.5">{m.images.map((src, j) => <button key={j} onClick={() => setPreview(src)}><img src={src} alt="" className="h-24 max-w-[160px] rounded-xl border border-line object-cover" /></button>)}</div> : m.images ? <div className="text-right text-[10.5px] text-ink-2">[gambar terlampir]</div> : null}
                      {m.text && <div className="whitespace-pre-wrap rounded-2xl rounded-br-md bg-brand px-3 py-2 text-[13px] text-white">{m.text}</div>}
                    </div>
                  ) : (
                    <div className="group flex items-start gap-2" data-testid="ai-answer">
                      <span className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-night text-lime"><Sparkles size={12} /></span>
                      <div className="min-w-0 flex-1">
                        <div className="rounded-2xl rounded-tl-md border border-line bg-white px-3 py-2">
                          {m.text ? <Markdown text={m.text} streaming={m.streaming} /> : m.streaming ? <span className="flex items-center gap-1.5 text-[12px] text-ink-2"><span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand" /><span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand [animation-delay:.15s]" /><span className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand [animation-delay:.3s]" />Berpikir…</span> : null}
                          {m.error && <div className="mt-1 flex items-start gap-1.5 text-[12px] text-danger"><AlertTriangle size={13} className="mt-0.5 shrink-0" /><span title={m.error}>AI tidak dapat dihubungi. {m.error.length > 150 ? m.error.slice(0, 150) + '…' : m.error}{' '}Coba lagi, atau isi GEMINI_API_KEY gratis di file .env server untuk koneksi yang stabil.</span></div>}
                        </div>
                        {!m.streaming && (
                          <div className="mt-1 flex items-center gap-1 pl-1 text-[10.5px] text-ink-2">
                            {m.text && <button onClick={() => copy(m.text, i)} className="rounded p-1 hover:bg-white hover:text-ink" title="Salin">{copied === i ? <Check size={12} /> : <Copy size={12} />}</button>}
                            {i === msgs.length - 1 && <button onClick={regenerate} className="rounded p-1 hover:bg-white hover:text-ink" title="Jawab ulang"><RotateCcw size={12} /></button>}
                            {m.meta?.providerLabel && <span className="truncate">{m.meta.providerLabel}{m.meta.model ? ` · ${m.meta.model}` : ''}</span>}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ))}
              <div ref={end} />
            </div>
            <form onSubmit={(e) => { e.preventDefault(); ask(q); }} className="border-t border-line bg-white p-2.5 sm:p-3">
              {imgs.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-2">
                  {imgs.map((src, j) => (
                    <div key={j} className="relative"><img src={src} alt="" className="h-14 w-14 rounded-lg border border-line object-cover" />
                      <button type="button" onClick={() => setImgs((x) => x.filter((_, k) => k !== j))} className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-night text-white" aria-label="Remove image"><X size={11} /></button></div>
                  ))}
                </div>
              )}
              <div className="flex items-end gap-1.5 rounded-[22px] border border-line bg-surface-2/60 p-1.5 focus-within:border-brand/50 focus-within:bg-white">
                <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }} />
                <button type="button" onClick={() => fileRef.current?.click()} disabled={imgs.length >= 4} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-2 hover:bg-brand-mint hover:text-brand-600 disabled:opacity-40" title="Unggah gambar (atau tempel / seret ke sini)" aria-label="Upload image"><ImagePlus size={17} /></button>
                <textarea ref={input} rows={1} value={q} onChange={(e) => setQ(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); ask(q); } }}
                  onPaste={(e) => { const f = Array.from(e.clipboardData.files || []); if (f.length) { e.preventDefault(); addFiles(f); } }}
                  placeholder="Tanya apa saja… (Shift+Enter untuk baris baru)" className="max-h-40 min-h-[36px] min-w-0 flex-1 resize-none bg-transparent px-1 py-2 text-[13px] leading-snug outline-none" data-testid="ai-input" />
                {busy
                  ? <button type="button" onClick={() => abortRef.current?.abort()} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-night text-white" aria-label="Stop"><Square size={13} fill="currentColor" /></button>
                  : <button disabled={!q.trim() && !imgs.length} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand text-white hover:bg-brand-600 disabled:opacity-40" aria-label="Send"><Send size={15} /></button>}
              </div>
              <p className="mt-1.5 px-1 text-[10px] leading-snug text-ink-2">AI dapat keliru; angka dashboard diambil dari analytics engine sesuai filter aktif. Gambar dikirim ke penyedia AI gratis yang dikonfigurasi di server.</p>
            </form>
          </>
        ) : (
          <div className="thin-scroll flex-1 space-y-2.5 overflow-auto p-3">
            <div className="flex flex-wrap items-center gap-1.5 px-1 text-[11px] text-ink-2"><Badge tone="gray"><Cpu size={11} />Rule-based engine</Badge>Insight otomatis untuk filter saat ini</div>
            {!ins.data ? <Spinner /> : ins.data.insights.length ? ins.data.insights.map((i) => <InsightCard key={i.id} i={i} compact={!expanded} />) : <Notice>No data for the current filters.</Notice>}
          </div>
        )}
      </section>

      {preview && <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/80 p-4" onClick={() => setPreview(null)}><img src={preview} alt="" className="max-h-full max-w-full rounded-xl" /></div>}
    </>
  );
}
