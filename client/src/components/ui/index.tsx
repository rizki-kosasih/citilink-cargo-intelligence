import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import { ChevronDown, Info, Loader2, Search, X, ArrowUpRight, ArrowDownRight, Minus } from 'lucide-react';
import { fmtPct } from '../../lib/format';

export function Card({ title, subtitle, actions, children, className, bodyClass, info }: { title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; bodyClass?: string; info?: string }) {
  return (
    <section className={clsx('rounded-[22px] border border-white/80 bg-white/90 shadow-card backdrop-blur-sm', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2 px-4 pt-4 sm:px-5">
          <div className="min-w-0">
            <h3 className="flex items-center gap-1.5 text-[14px] font-semibold tracking-tight text-ink">{title}{info && <InfoTip text={info} />}</h3>
            {subtitle && <p className="mt-0.5 text-[11.5px] text-ink-2">{subtitle}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
        </header>
      )}
      <div className={clsx('px-4 pb-4 pt-2.5 sm:px-5 sm:pb-5', bodyClass)}>{children}</div>
    </section>
  );
}

/**
 * Info "(i)" tooltip. Opens on hover, keyboard focus or tap/click and is portalled to <body> with a fixed
 * position, so it is never clipped by rounded/overflow-hidden cards or covered by neighbouring panels.
 */
export function InfoTip({ text, tone = 'default' }: { text: string; tone?: 'default' | 'light' }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number; above: boolean } | null>(null);
  const [pinned, setPinned] = useState(false);
  const show = () => {
    const r = ref.current?.getBoundingClientRect(); if (!r) return;
    const w = Math.min(288, window.innerWidth - 16);
    const x = Math.max(w / 2 + 8, Math.min(window.innerWidth - w / 2 - 8, r.left + r.width / 2));
    const above = r.bottom + 170 > window.innerHeight && r.top > 170;
    setPos({ x, y: above ? r.top - 8 : r.bottom + 8, above });
  };
  const hide = () => { setPos(null); setPinned(false); };
  useEffect(() => {
    if (!pos) return;
    const close = () => hide();
    const onDown = (e: MouseEvent | TouchEvent) => { if (!ref.current?.contains(e.target as Node)) hide(); };
    window.addEventListener('scroll', close, true); window.addEventListener('resize', close);
    document.addEventListener('mousedown', onDown); document.addEventListener('touchstart', onDown);
    return () => { window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close); document.removeEventListener('mousedown', onDown); document.removeEventListener('touchstart', onDown); };
  }, [pos]);
  return (
    <span ref={ref} role="button" tabIndex={0} aria-label={`Info: ${text}`} data-testid="info-tip"
      onMouseEnter={show} onMouseLeave={() => { if (!pinned) setPos(null); }} onFocus={show} onBlur={hide}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); if (pinned) hide(); else { show(); setPinned(true); } }}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); pos ? hide() : show(); } if (e.key === 'Escape') hide(); }}
      className={clsx('relative z-[1] inline-flex shrink-0 cursor-help items-center justify-center rounded-full p-0.5 outline-none transition focus-visible:ring-2 focus-visible:ring-brand/50',
        tone === 'light' ? 'text-white/80 hover:bg-white/15 hover:text-white' : 'text-ink-2/80 hover:bg-brand-mint hover:text-brand-600', pos && (tone === 'light' ? 'bg-white/15 text-white' : 'bg-brand-mint text-brand-600'))}>
      <Info size={13} />
      {pos && createPortal(
        <span role="tooltip" style={{ position: 'fixed', left: pos.x, top: pos.y, transform: `translate(-50%, ${pos.above ? '-100%' : '0'})`, width: Math.min(288, window.innerWidth - 16) }}
          className="pointer-events-none z-[100] block rounded-xl border border-line bg-white p-2.5 text-left text-[11.5px] font-normal normal-case leading-snug tracking-normal text-ink shadow-pop">{text}</span>,
        document.body,
      )}
    </span>
  );
}

export function Delta({ value, inverse = false, label }: { value: number | null | undefined; inverse?: boolean; label?: string }) {
  if (value === null || value === undefined) return <span className="text-[11px] text-ink-2" title="No comparable previous month">MoM N/A</span>;
  const up = value > 0, flat = Math.abs(value) < 0.05;
  const good = flat ? null : inverse ? !up : up;
  const Icon = flat ? Minus : up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={clsx('inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[11px] font-semibold', good === null ? 'bg-surface-2 text-ink-2' : good ? 'bg-brand-mint text-brand-600' : 'bg-[#FDE8EE] text-danger')}>
      <Icon size={12} />{fmtPct(value)}{label && <span className="ml-1 font-normal text-ink-2">{label}</span>}
    </span>
  );
}

export type KpiTone = 'default' | 'hero' | 'mint' | 'sky' | 'peach' | 'lilac';
const KPI_TONE: Record<KpiTone, { box: string; label: string; value: string; sub: string; icon: string }> = {
  default: { box: 'bg-white/90 border-white/80', label: 'text-ink-2', value: 'text-ink', sub: 'text-ink-2', icon: 'bg-brand-mint text-brand-600' },
  hero: { box: 'bg-hero-grad border-transparent shadow-glow', label: 'text-white/75', value: 'text-white', sub: 'text-white/75', icon: 'bg-lime text-night' },
  mint: { box: 'bg-gradient-to-br from-[#E4F8EE] to-white border-white/80', label: 'text-ink-2', value: 'text-ink', sub: 'text-ink-2', icon: 'bg-white text-brand-600' },
  sky: { box: 'bg-gradient-to-br from-[#E6EDFF] to-white border-white/80', label: 'text-ink-2', value: 'text-ink', sub: 'text-ink-2', icon: 'bg-white text-[#4F7CFF]' },
  peach: { box: 'bg-gradient-to-br from-[#FFEBDD] to-white border-white/80', label: 'text-ink-2', value: 'text-ink', sub: 'text-ink-2', icon: 'bg-white text-[#F2602F]' },
  lilac: { box: 'bg-gradient-to-br from-[#EEE6FF] to-white border-white/80', label: 'text-ink-2', value: 'text-ink', sub: 'text-ink-2', icon: 'bg-white text-[#7440F0]' },
};
/** Default definitions so every KPI card in every module has a working info tooltip. */
const KPI_INFO: Record<string, string> = {
  'active agents': 'Distinct agents (source agent_name) with at least one record in the current filters.',
  'revenue': 'Σ total_revenue (IDR, leg level) for the current filters. USD = IDR ÷ each dataset\'s USD rate.',
  'total revenue': 'Σ total_revenue (IDR, leg level) for the current filters. USD = IDR ÷ each dataset\'s USD rate.',
  'total revenue (idr)': 'Σ total_revenue in IDR at flight-leg level for the current filters.',
  'products': 'Distinct product codes (source product field) in the current filters.',
  'commodity codes': 'Distinct commodity codes (source commodity field) in the current filters.',
  'shipment weight': 'Chargeable weight of each unique AWB counted once (source basic_fare field), even when the AWB flies several QG legs.',
  'largest product': 'Product with the highest shipment weight, and its share of total shipment weight.',
  'flown weight per flight': 'Flown leg chargeable weight ÷ flight frequency.',
  'flown kg / flight': 'Flown leg chargeable weight ÷ flight frequency.',
  'flown leg weight': 'Chargeable weight summed over every QG flight leg (an AWB with two legs counts twice).',
  'active stations': 'Distinct airports appearing as origin or destination of a QG cargo leg.',
  'flight numbers': 'Distinct QG flight numbers that carried cargo.',
  'flight frequency': 'Distinct flight number + flown date + leg carrying cargo.',
  'unique awb': 'Distinct airway bill numbers. Transit AWBs with several QG legs are counted once.',
  'active routes (o&d)': 'Distinct origin–destination routes (source Route field). Sectors = distinct flight legs.',
  'direct share (flown wt)': 'Share of flown leg weight on direct (single-leg) journeys; the rest is transshipment.',
  'revenue per flown kg': 'Revenue ÷ flown leg chargeable weight.',
  'revenue / flown kg': 'Revenue ÷ flown leg chargeable weight.',
  'revenue per awb': 'Revenue ÷ unique AWB count.',
  'revenue / awb': 'Revenue ÷ unique AWB count.',
};
const kpiInfo = (label: string, info?: string, delta?: number | null) => {
  const base = info || KPI_INFO[label.trim().toLowerCase()] || `${label} for the current global filters.`;
  return delta === undefined ? base : `${base} Badge = change vs the previous reporting month (MoM).`;
};

export function KpiCard({ label, value, sub, delta, icon, onClick, info, compareLabel, tone = 'default' }: { label: string; value: string; sub?: ReactNode; delta?: number | null; icon?: ReactNode; onClick?: () => void; info?: string; compareLabel?: string; tone?: KpiTone }) {
  const t = KPI_TONE[tone];
  return (
    <div role={onClick ? 'button' : undefined} tabIndex={onClick ? 0 : undefined} onClick={onClick} onKeyDown={onClick ? (e) => { if (e.key === 'Enter') onClick(); } : undefined}
      className={clsx('group relative flex min-w-0 flex-col overflow-hidden rounded-[22px] border px-4 py-3.5 text-left shadow-card transition', t.box, onClick && 'cursor-pointer hover:-translate-y-0.5 hover:shadow-pop')} data-testid="kpi-card">
      {tone === 'hero' && <span className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full bg-white/10 blur-xl" />}
      <div className="flex items-center justify-between gap-2">
        <span className={clsx('flex items-center gap-1 text-[11.5px] font-medium', t.label)}>{label}<InfoTip text={kpiInfo(label, info, delta)} tone={tone === 'hero' ? 'light' : 'default'} /></span>
        {icon && <span className={clsx('flex h-7 w-7 shrink-0 items-center justify-center rounded-full', t.icon)}>{icon}</span>}
      </div>
      {/* full, unabbreviated number: wraps instead of being cut off on narrow cards */}
      <div className={clsx('mt-1.5 break-words text-[clamp(17px,1.7vw,23px)] font-bold leading-tight tracking-tight tabular-nums', t.value)}>{value}</div>
      <div className={clsx('mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]', t.sub)}>
        {delta !== undefined && <Delta value={delta} />}
        {compareLabel && delta !== undefined && delta !== null && <span>vs {compareLabel}</span>}
        {sub}
      </div>
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  return <div className="flex items-center justify-center gap-2 py-8 text-[12px] text-ink-2"><Loader2 size={16} className="animate-spin text-brand" />{label || 'Loading…'}</div>;
}
export function Empty({ text = 'No data for the current filters.' }: { text?: string }) {
  return <div className="flex h-full min-h-[120px] items-center justify-center rounded-xl border border-dashed border-line bg-surface-2/50 p-4 text-center text-[12px] text-ink-2">{text}</div>;
}
export function Badge({ children, tone = 'gray' }: { children: ReactNode; tone?: 'gray' | 'green' | 'amber' | 'red' | 'blue' }) {
  const t = { gray: 'bg-surface-2 text-ink-2 border-line', green: 'bg-brand-mint text-brand-600 border-brand/20', amber: 'bg-[#FDF3E2] text-[#9A6613] border-warn/30', red: 'bg-[#FBEAEA] text-danger border-danger/20', blue: 'bg-[#E8F0F9] text-[#2F6FAF] border-[#2F6FAF]/20' }[tone];
  return <span className={clsx('inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold', t)}>{children}</span>;
}

export function Segmented<T extends string>({ value, options, onChange, size = 'sm' }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; size?: 'sm' | 'xs' }) {
  return (
    <div className="inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full border border-white/80 bg-white/80 p-0.5 shadow-sm backdrop-blur [scrollbar-width:none]">
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)}
          className={clsx('shrink-0 whitespace-nowrap rounded-full font-semibold transition', size === 'xs' ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-[12px]', value === o.value ? 'bg-night text-white shadow-md' : 'text-ink-2 hover:bg-surface-2 hover:text-ink')}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function useClickOutside(ref: React.RefObject<HTMLElement>, fn: () => void) {
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) fn(); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [ref, fn]);
}

export function MultiSelect({ label, options, value, onChange, render, width = 260 }: { label: string; options: string[]; value: string[]; onChange: (v: string[]) => void; render?: (o: string) => ReactNode; width?: number }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setOpen(false));
  const filtered = useMemo(() => { const s = q.toUpperCase(); return (s ? options.filter((o) => o.toUpperCase().includes(s)) : options).slice(0, 300); }, [q, options]);
  const toggle = (o: string) => onChange(value.includes(o) ? value.filter((x) => x !== o) : [...value, o]);
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen(!open)}
        className={clsx('flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[12px] font-medium shadow-sm transition', value.length ? 'border-brand/40 bg-brand-mint text-brand-600' : 'border-white/80 bg-white/85 text-ink hover:border-brand/30')}>
        {label}{value.length > 0 && <span className="rounded-full bg-brand px-1.5 text-[10px] font-bold text-white">{value.length}</span>}
        <ChevronDown size={13} className="opacity-60" />
      </button>
      {open && (
        <div className="absolute left-0 top-11 z-50 max-w-[calc(100vw-2rem)] rounded-2xl border border-line bg-white p-2.5 shadow-pop" style={{ width }}>
          <div className="flex items-center gap-1.5 rounded-xl border border-line px-2">
            <Search size={13} className="text-ink-2" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${label.toLowerCase()}…`} className="h-7 w-full bg-transparent text-[12px] outline-none" />
          </div>
          <div className="mt-1.5 flex items-center justify-between px-1 text-[11px] text-ink-2">
            <span>{options.length} options</span>
            {value.length > 0 && <button className="font-medium text-brand-600 hover:underline" onClick={() => onChange([])}>Clear</button>}
          </div>
          <div className="mt-1 max-h-64 overflow-auto pr-1">
            {filtered.map((o) => (
              <label key={o} className="flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-[12px] text-ink hover:bg-surface-2">
                <input type="checkbox" className="accent-[#009B50]" checked={value.includes(o)} onChange={() => toggle(o)} />
                <span className="truncate">{render ? render(o) : o}</span>
              </label>
            ))}
            {!filtered.length && <div className="p-2 text-[12px] text-ink-2">No match</div>}
          </div>
        </div>
      )}
    </div>
  );
}

export function Drawer({ open, onClose, title, children, width = 760 }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; width?: number }) {
  useEffect(() => { const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  return (
    <div className={clsx('fixed inset-0 z-[60] transition', open ? 'pointer-events-auto' : 'pointer-events-none')}>
      <div className={clsx('absolute inset-0 bg-night/30 backdrop-blur-[2px] transition-opacity', open ? 'opacity-100' : 'opacity-0')} onClick={onClose} />
      <aside className={clsx('absolute right-0 top-0 flex h-full w-full max-w-full flex-col bg-surface-2 shadow-pop sm:rounded-l-[28px] transition-transform duration-300', open ? 'translate-x-0' : 'translate-x-full')} style={{ maxWidth: width }}>
        <header className="flex items-center justify-between border-b border-line bg-white px-4 py-3.5 sm:rounded-tl-[28px] sm:px-5">
          <div className="min-w-0 text-[15px] font-semibold text-ink">{title}</div>
          <button onClick={onClose} className="rounded-xl p-1.5 text-ink-2 hover:bg-surface-2" aria-label="Close"><X size={18} /></button>
        </header>
        <div className="flex-1 overflow-auto p-3 sm:p-5">{open && children}</div>
      </aside>
    </div>
  );
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return <div className="mb-3 mt-6 flex items-center justify-between"><h2 className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.12em] text-ink-2"><span className="h-3.5 w-1 rounded-full bg-gradient-to-b from-brand to-[#4F7CFF]" />{children}</h2>{right}</div>;
}

export function Notice({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warn' }) {
  return <div className={clsx('flex items-start gap-2 rounded-2xl border px-3.5 py-2.5 text-[11.5px] leading-snug', tone === 'warn' ? 'border-warn/30 bg-[#FDF6EA] text-[#7A5413]' : 'border-line bg-surface-2 text-ink-2')}><Info size={13} className="mt-0.5 shrink-0" /><div>{children}</div></div>;
}
