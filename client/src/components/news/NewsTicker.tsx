import { useCallback, useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import { Newspaper, Maximize2, X, RefreshCw, Pause, Play, Settings2, ExternalLink, Sparkles, Plus, Trash2, CloudLightning, Ship, Fuel, Plane, Package, Scale, TrendingUp, Building2, ChevronLeft, AlertTriangle } from 'lucide-react';
import { postJson } from '../../lib/api';
import { useApp } from '../../lib/store';

interface NewsItem { id: string; title: string; link: string; source: string; published: string | null; snippet: string; topic: string; topicLabel: string; category: string; impact: 'high' | 'medium' | 'low'; sentiment: 'risk' | 'opportunity' | 'neutral'; summary: string; analysis: string }
interface NewsPayload { updatedAt: string; items: NewsItem[]; brief: string; ai: { used: boolean; providerLabel?: string; model?: string; error?: string }; feedErrors: string[]; stale?: boolean; error?: string; nextRefreshAt: string }
interface Topic { id: string; label: string; q: string }

const DEFAULT_TOPICS: Topic[] = [
  { id: 'weather', label: 'Cuaca Penerbangan', q: 'cuaca ekstrem penerbangan BMKG' },
  { id: 'aircargo', label: 'Kargo Udara', q: 'kargo udara Indonesia' },
  { id: 'seafreight', label: 'Kargo Laut', q: 'tarif kargo laut OR ocean freight rates' },
  { id: 'fuel', label: 'Avtur & BBM', q: 'harga avtur' },
  { id: 'aviation', label: 'Industri Penerbangan', q: 'maskapai Indonesia penerbangan' },
  { id: 'citilink', label: 'Citilink', q: 'Citilink' },
  { id: 'global', label: 'Air Cargo Global', q: 'air cargo demand IATA' },
];
const TOPIC_KEY = 'citilink-news-topics-v1';
const loadTopics = (): Topic[] => { try { const t = JSON.parse(localStorage.getItem(TOPIC_KEY) || 'null'); return Array.isArray(t) && t.length ? t : DEFAULT_TOPICS; } catch { return DEFAULT_TOPICS; } };
const saveTopics = (t: Topic[]) => { try { localStorage.setItem(TOPIC_KEY, JSON.stringify(t)); } catch { /* */ } };

const CAT: Record<string, { label: string; icon: any; cls: string }> = {
  weather: { label: 'Cuaca', icon: CloudLightning, cls: 'bg-sky-100 text-sky-700' },
  seafreight: { label: 'Kargo Laut', icon: Ship, cls: 'bg-indigo-100 text-indigo-700' },
  fuel: { label: 'Avtur', icon: Fuel, cls: 'bg-amber-100 text-amber-700' },
  aircargo: { label: 'Kargo Udara', icon: Package, cls: 'bg-emerald-100 text-emerald-700' },
  aviation: { label: 'Penerbangan', icon: Plane, cls: 'bg-teal-100 text-teal-700' },
  regulation: { label: 'Regulasi', icon: Scale, cls: 'bg-violet-100 text-violet-700' },
  economy: { label: 'Ekonomi', icon: TrendingUp, cls: 'bg-rose-100 text-rose-700' },
  citilink: { label: 'Citilink', icon: Building2, cls: 'bg-lime/60 text-night' },
};
const cat = (c: string) => CAT[c] || CAT.aviation;
const IMPACT = { high: { label: 'Dampak tinggi', cls: 'bg-danger/10 text-danger' }, medium: { label: 'Dampak sedang', cls: 'bg-warn/15 text-amber-700' }, low: { label: 'Dampak rendah', cls: 'bg-slate-100 text-slate-600' } };
const SENT = { risk: '▼ Risiko', opportunity: '▲ Peluang', neutral: '• Netral' };

function ago(iso: string | null) {
  if (!iso) return '';
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (m < 60) return `${Math.max(1, m)} mnt lalu`;
  const h = Math.round(m / 60); if (h < 24) return `${h} jam lalu`;
  const d = Math.round(h / 24); return `${d} hari lalu`;
}

export default function NewsTicker() {
  const [topics, setTopics] = useState<Topic[]>(loadTopics);
  const [data, setData] = useState<NewsPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [modal, setModal] = useState<{ open: boolean; id?: string; settings?: boolean }>({ open: false });

  const load = useCallback(async (force = false, t = topics) => {
    setLoading(true); setErr(null);
    try { setData(await postJson('/api/news', { topics: t, force, lang: 'id' })); }
    catch (e: any) { setErr(e.message || String(e)); }
    finally { setLoading(false); }
  }, [topics]);
  useEffect(() => { load(false); const iv = setInterval(() => load(false), 10 * 60000); return () => clearInterval(iv); }, [load]);

  const items = data?.items || [];
  const dur = Math.max(40, items.length * 9);
  const row = (key: string) => (
    <div key={key} className="flex shrink-0 items-center" aria-hidden={key === 'b'}>
      {items.map((n) => {
        const C = cat(n.category);
        return (
          <button key={key + n.id} onClick={() => setModal({ open: true, id: n.id })} tabIndex={key === 'b' ? -1 : 0}
            className="group flex shrink-0 items-center gap-2 whitespace-nowrap px-4 text-[12.5px] text-ink hover:text-brand-600">
            <span className={clsx('inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-semibold', C.cls)}><C.icon size={11} />{C.label}</span>
            {n.impact === 'high' && <span className="h-1.5 w-1.5 rounded-full bg-danger" title="Dampak tinggi" />}
            <span className="font-medium group-hover:underline">{n.title}</span>
            <span className="text-[11px] text-ink-2">· {n.source} · {ago(n.published)}</span>
            <span className="ml-2 text-line">|</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="relative z-20 px-3 pt-1 sm:px-6" data-testid="news-ticker">
      <div className="flex items-stretch overflow-hidden rounded-[18px] border border-white/80 bg-white/70 shadow-card backdrop-blur-xl">
        <div className="flex shrink-0 items-center gap-2 bg-night px-3 py-2 text-white sm:px-4">
          <span className="relative flex h-2 w-2"><span className="absolute inset-0 animate-ping rounded-full bg-lime/80" /><span className="relative h-2 w-2 rounded-full bg-lime" /></span>
          <Newspaper size={15} className="hidden sm:block" />
          <span className="text-[11px] font-bold uppercase tracking-[0.12em]"><span className="sm:hidden">Berita</span><span className="hidden sm:inline">Berita Industri</span></span>
        </div>
        <div className={clsx('ticker-wrap ticker-mask relative min-w-0 flex-1 overflow-hidden py-2', paused && 'ticker-paused')}>
          {items.length ? (
            <div className="ticker-track" style={{ ['--ticker-dur' as any]: `${dur}s` }}>{row('a')}{row('b')}</div>
          ) : (
            <div className="flex items-center gap-2 px-4 text-[12.5px] text-ink-2">
              {loading ? <><RefreshCw size={13} className="animate-spin" />Memuat berita terbaru dan analisis AI…</> : err ? <><AlertTriangle size={13} className="text-warn" />Berita tidak dapat dimuat: {err}</> : 'Belum ada berita.'}
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-0.5 border-l border-line px-1.5">
          <button onClick={() => setPaused(!paused)} className="hidden h-8 w-8 items-center justify-center rounded-full text-ink-2 hover:bg-surface-2 hover:text-ink sm:flex" title={paused ? 'Jalankan' : 'Jeda'} aria-label={paused ? 'Play' : 'Pause'}>{paused ? <Play size={14} /> : <Pause size={14} />}</button>
          <button onClick={() => load(true)} disabled={loading} className="hidden h-8 w-8 items-center justify-center rounded-full text-ink-2 hover:bg-surface-2 hover:text-ink disabled:opacity-50 sm:flex" title="Perbarui sekarang" aria-label="Refresh news"><RefreshCw size={14} className={loading ? 'animate-spin' : ''} /></button>
          <button onClick={() => setModal({ open: true, settings: true })} className="hidden h-8 w-8 items-center justify-center rounded-full text-ink-2 hover:bg-surface-2 hover:text-ink md:flex" title="Atur topik berita" aria-label="News settings"><Settings2 size={14} /></button>
          <button onClick={() => setModal({ open: true })} className="flex h-8 items-center gap-1 rounded-full bg-brand-mint px-2.5 text-[11.5px] font-semibold text-brand-600 hover:bg-brand hover:text-white" title="Perbesar / lihat semua berita" aria-label="Expand news"><Maximize2 size={13} /><span className="hidden lg:inline">Perbesar</span></button>
        </div>
      </div>
      {modal.open && (
        <NewsModal data={data} loading={loading} err={err} initialId={modal.id} initialSettings={modal.settings} topics={topics}
          onClose={() => setModal({ open: false })} onRefresh={() => load(true)}
          onTopics={(t) => { setTopics(t); saveTopics(t); load(true, t); }} />
      )}
    </div>
  );
}

function NewsModal({ data, loading, err, initialId, initialSettings, topics, onClose, onRefresh, onTopics }: {
  data: NewsPayload | null; loading: boolean; err: string | null; initialId?: string; initialSettings?: boolean; topics: Topic[];
  onClose: () => void; onRefresh: () => void; onTopics: (t: Topic[]) => void;
}) {
  const items = data?.items || [];
  const [sel, setSel] = useState<string | null>(initialId || null);
  const [filter, setFilter] = useState<string>('all');
  const [settings, setSettings] = useState(Boolean(initialSettings));
  const [draft, setDraft] = useState<Topic[]>(topics);
  const setAiOpen = useApp((s) => s.setAiOpen);
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  useEffect(() => { if (!sel && items.length && window.innerWidth >= 768) setSel(items[0].id); }, [items, sel]);
  const cats = useMemo(() => [...new Set(items.map((n) => n.category))], [items]);
  const list = items.filter((n) => filter === 'all' || (filter === 'high' ? n.impact === 'high' : n.category === filter));
  const cur = items.find((n) => n.id === sel) || null;

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-night/50 backdrop-blur-sm sm:items-center sm:p-6" onClick={onClose}>
      <div className="flex h-[92dvh] w-full max-w-6xl flex-col overflow-hidden rounded-t-[26px] bg-surface-2 shadow-pop sm:h-[min(860px,90dvh)] sm:rounded-[26px]" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Berita industri">
        <header className="flex items-center gap-3 bg-night px-4 py-3 text-white sm:px-5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-lime text-night"><Newspaper size={17} /></span>
          <div className="min-w-0 flex-1">
            <div className="text-[14px] font-semibold">Berita & Market Intelligence</div>
            <div className="truncate text-[10.5px] text-white/60">
              {data ? <>Diperbarui {ago(data.updatedAt)} · {items.length} berita · {data.ai.used ? `Dianalisis AI (${data.ai.providerLabel})` : 'Klasifikasi kata kunci (AI tidak tersedia)'}{data.stale ? ' · data cache' : ''}</> : 'Memuat…'}
            </div>
          </div>
          <button onClick={onRefresh} disabled={loading} className="rounded-full p-2 text-white/70 hover:bg-white/10 hover:text-white disabled:opacity-50" title="Perbarui" aria-label="Refresh"><RefreshCw size={16} className={loading ? 'animate-spin' : ''} /></button>
          <button onClick={() => setSettings(!settings)} className={clsx('rounded-full p-2 hover:bg-white/10 hover:text-white', settings ? 'bg-white/15 text-white' : 'text-white/70')} title="Atur topik" aria-label="Settings"><Settings2 size={16} /></button>
          <button onClick={onClose} className="rounded-full p-2 text-white/70 hover:bg-white/10 hover:text-white" aria-label="Close"><X size={18} /></button>
        </header>

        {settings ? (
          <div className="thin-scroll flex-1 overflow-auto p-4 sm:p-6">
            <h3 className="text-[15px] font-semibold text-ink">Topik berita</h3>
            <p className="mt-1 text-[12px] text-ink-2">Atur kata kunci yang dipantau. Sistem mengambil berita terbaru (maks. 10 hari) untuk setiap topik dari Google News, lalu AI merangkum, mengklasifikasikan, dan menilai dampaknya terhadap kargo Citilink. Berita diperbarui otomatis setiap 30 menit.</p>
            <div className="mt-4 space-y-2">
              {draft.map((t, i) => (
                <div key={i} className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-2.5 sm:flex-row sm:items-center">
                  <input value={t.label} onChange={(e) => setDraft(draft.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} placeholder="Label" className="h-9 rounded-xl border border-line px-3 text-[12.5px] outline-none focus:border-brand sm:w-48" />
                  <input value={t.q} onChange={(e) => setDraft(draft.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)))} placeholder="Kata kunci pencarian (mis. cuaca bandara Soekarno-Hatta)" className="h-9 min-w-0 flex-1 rounded-xl border border-line px-3 text-[12.5px] outline-none focus:border-brand" />
                  <button onClick={() => setDraft(draft.filter((_, j) => j !== i))} className="self-end rounded-full p-2 text-ink-2 hover:bg-danger/10 hover:text-danger sm:self-auto" aria-label="Remove topic"><Trash2 size={15} /></button>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button onClick={() => draft.length < 10 && setDraft([...draft, { id: `c${Date.now()}`, label: '', q: '' }])} disabled={draft.length >= 10} className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-3 py-1.5 text-[12px] hover:border-brand/40 disabled:opacity-50"><Plus size={13} />Tambah topik</button>
              <button onClick={() => setDraft(DEFAULT_TOPICS)} className="rounded-full border border-line bg-white px-3 py-1.5 text-[12px] hover:border-brand/40">Kembalikan default</button>
              <div className="flex-1" />
              <button onClick={() => setSettings(false)} className="rounded-full px-3 py-1.5 text-[12px] text-ink-2 hover:bg-white">Batal</button>
              <button onClick={() => { const t = draft.filter((x) => x.q.trim()).map((x) => ({ ...x, label: x.label.trim() || x.q.trim() })); if (t.length) { onTopics(t); setSettings(false); } }} className="rounded-full bg-brand px-4 py-1.5 text-[12px] font-semibold text-white hover:bg-brand-600">Simpan & perbarui</button>
            </div>
          </div>
        ) : (
          <>
            {data?.brief && (
              <div className="border-b border-line bg-white px-4 py-3 sm:px-5">
                <div className="flex items-start gap-2 text-[12.5px] text-ink"><Sparkles size={15} className="mt-0.5 shrink-0 text-brand" /><p><b>Ringkasan AI: </b>{data.brief}</p></div>
              </div>
            )}
            <div className="thin-scroll flex gap-1.5 overflow-x-auto border-b border-line bg-white px-4 py-2 sm:px-5">
              {[['all', 'Semua'], ['high', 'Dampak tinggi'], ...cats.map((c) => [c, cat(c).label])].map(([v, l]) => (
                <button key={v} onClick={() => setFilter(v)} className={clsx('shrink-0 rounded-full px-3 py-1 text-[11.5px] font-medium', filter === v ? 'bg-night text-white' : 'bg-surface-2 text-ink-2 hover:text-ink')}>{l}</button>
              ))}
            </div>
            <div className="flex min-h-0 flex-1">
              <ul className={clsx('thin-scroll min-h-0 w-full overflow-auto md:w-[42%] md:border-r md:border-line', cur && 'max-md:hidden')}>
                {!items.length && <li className="p-6 text-center text-[12.5px] text-ink-2">{loading ? 'Memuat berita…' : err || 'Belum ada berita.'}</li>}
                {list.map((n) => {
                  const C = cat(n.category);
                  return (
                    <li key={n.id}>
                      <button onClick={() => setSel(n.id)} className={clsx('w-full border-b border-line px-4 py-3 text-left hover:bg-white', sel === n.id && 'bg-white md:shadow-[inset_3px_0_0_#12B76A]')}>
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span className={clsx('inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 font-semibold', C.cls)}><C.icon size={10} />{C.label}</span>
                          <span className={clsx('rounded-full px-1.5 py-0.5 font-semibold', IMPACT[n.impact].cls)}>{IMPACT[n.impact].label}</span>
                          <span className="text-ink-2">{ago(n.published)}</span>
                        </div>
                        <div className="mt-1 line-clamp-2 text-[13px] font-semibold leading-snug text-ink">{n.title}</div>
                        <div className="mt-0.5 text-[11px] text-ink-2">{n.source}</div>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <div className={clsx('thin-scroll min-h-0 flex-1 overflow-auto p-4 sm:p-6', !cur && 'max-md:hidden')}>
                {cur ? (
                  <article>
                    <button onClick={() => setSel(null)} className="mb-3 inline-flex items-center gap-1 text-[12px] text-ink-2 hover:text-ink md:hidden"><ChevronLeft size={14} />Daftar berita</button>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {(() => { const C = cat(cur.category); return <span className={clsx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold', C.cls)}><C.icon size={11} />{C.label}</span>; })()}
                      <span className={clsx('rounded-full px-2 py-0.5 font-semibold', IMPACT[cur.impact].cls)}>{IMPACT[cur.impact].label}</span>
                      <span className="rounded-full bg-surface-2 px-2 py-0.5 font-medium text-ink-2 ring-1 ring-line">{SENT[cur.sentiment]}</span>
                      <span className="text-ink-2">Topik: {cur.topicLabel}</span>
                    </div>
                    <h2 className="mt-3 text-[clamp(18px,2.2vw,24px)] font-bold leading-tight text-ink">{cur.title}</h2>
                    <div className="mt-1.5 text-[12px] text-ink-2">{cur.source} · {cur.published ? new Date(cur.published).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' }) : ''}</div>
                    {cur.summary && <div className="mt-5"><div className="text-[11px] font-bold uppercase tracking-wider text-ink-2">Ringkasan</div><p className="mt-1 text-[14px] leading-relaxed text-ink">{cur.summary}</p></div>}
                    {cur.analysis && (
                      <div className="mt-4 rounded-2xl border border-brand/20 bg-brand-mint/50 p-4">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-brand-600"><Sparkles size={13} />Analisis dampak AI untuk Citilink Cargo</div>
                        <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink">{cur.analysis}</p>
                      </div>
                    )}
                    <div className="mt-6 flex flex-wrap gap-2">
                      <a href={cur.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full bg-brand px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-brand-600"><ExternalLink size={14} />Baca berita lengkap</a>
                      <button onClick={() => { onClose(); setAiOpen(true); }} className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white px-4 py-2 text-[12.5px] font-medium text-ink hover:border-brand/40"><Sparkles size={14} className="text-brand" />Diskusikan dengan Citilink AI</button>
                    </div>
                    <p className="mt-6 text-[10.5px] text-ink-2">Sumber: {cur.source} via Google News RSS. Ringkasan dan analisis dibuat otomatis oleh AI dari judul dan cuplikan berita; baca sumber asli untuk detail lengkap.</p>
                  </article>
                ) : <div className="flex h-full items-center justify-center text-[12.5px] text-ink-2">Pilih berita untuk melihat detail.</div>}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
