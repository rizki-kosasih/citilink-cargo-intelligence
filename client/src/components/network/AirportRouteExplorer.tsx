import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { ArrowRight, MapPinned, Search, X } from 'lucide-react';
import { useApp } from '../../lib/store';
import { Card, Spinner, Notice } from '../ui';
import { useMoney } from '../shared';
import { fmtInt, fmtKg } from '../../lib/format';

type Seg = { from: string; to: string; carrier?: string };
type RouteRow = { route: string; type: 'DIRECT' | 'TRANSSHIPMENT'; relation: string; segments: Seg[]; shipmentWeight: number; awb: number; revenue: number; revenueUsd?: number | null };
type Tab = 'ALL' | 'DIRECT' | 'TRANSSHIPMENT';

const TYPE_DOT: Record<string, string> = { DIRECT: 'linear-gradient(135deg,#5EE7A0,#00A057)', TRANSSHIPMENT: 'linear-gradient(135deg,#FFC27D,#F2602F)' };
const nodesOf = (segs: Seg[]) => (segs.length ? [segs[0].from, ...segs.map((s) => s.to)] : []);
const keyOf = (r: RouteRow) => `${r.route}|${nodesOf(r.segments).join('>')}|${r.type}`;

/**
 * Airport route explorer: a fixed-height card whose list scrolls inside the card.
 * Shows EVERY direct and transshipment route that touches the selected airport label.
 */
export default function AirportRouteExplorer({ airport, data, loading, error }: { airport: string | null; data: any; loading: boolean; error: string | null }) {
  const globeSel = useApp((s) => s.globeSel);
  const setGlobeSel = useApp((s) => s.setGlobeSel);
  const money = useMoney();
  const [tab, setTab] = useState<Tab>('ALL');
  const [q, setQ] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => { setTab('ALL'); setQ(''); scroller.current?.scrollTo({ top: 0 }); }, [airport]);
  useEffect(() => { scroller.current?.scrollTo({ top: 0 }); }, [tab, q]);

  const all: RouteRow[] = useMemo(() => data?.routes || [], [data]);
  const direct = useMemo(() => all.filter((r) => r.type === 'DIRECT'), [all]);
  const trans = useMemo(() => all.filter((r) => r.type === 'TRANSSHIPMENT'), [all]);
  const rows = useMemo(() => {
    const base = tab === 'DIRECT' ? direct : tab === 'TRANSSHIPMENT' ? trans : all;
    const s = q.trim().toUpperCase();
    return s ? base.filter((r) => r.route.toUpperCase().includes(s) || nodesOf(r.segments).join(' ').includes(s)) : base;
  }, [all, direct, trans, tab, q]);
  const totalWeight = useMemo(() => all.reduce((n, r) => n + (r.shipmentWeight || 0), 0), [all]);

  const pick = (r: RouteRow) => {
    const path = r.segments.map((s) => [s.from, s.to]);
    setGlobeSel({ type: 'route', id: r.route, path, label: keyOf(r), airport: airport || undefined });
  };

  return (
    <Card
      title={<span className="flex items-center gap-2"><MapPinned size={15} className="text-brand" />Airport route explorer</span>}
      subtitle={airport ? `All routes connected to ${airport} · direct and transshipment` : 'Click an airport label on the globe to explore its routes'}
      className="flex h-[560px] flex-col xl:h-[720px]" bodyClass="flex min-h-0 flex-1 flex-col !pb-3">
      {!airport ? (
        <div className="flex min-h-[200px] flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-line bg-surface-2/50 p-5 text-center text-[12px] text-ink-2">
          <span className="mb-2 rounded-full bg-white p-3 text-brand shadow-card"><MapPinned size={20} /></span>
          <b className="text-ink">Select an airport label on the globe</b>
          <span className="mt-1">The list will show every origin-destination route that touches the airport, with its actual legs.</span>
        </div>
      ) : loading ? <div className="py-10"><Spinner /></div>
        : error ? <Notice tone="warn">{error}</Notice>
        : (
          <>
            {/* summary */}
            <div className="flex shrink-0 items-center justify-between gap-2 rounded-2xl bg-hero-grad p-3 text-white">
              <div className="min-w-0">
                <div className="text-[22px] font-bold leading-none tracking-tight">{airport}</div>
                <div className="mt-1 text-[11px] text-white/75">{fmtInt(all.length)} routes · {fmtKg(totalWeight)}</div>
              </div>
              <button onClick={() => setGlobeSel(null)} className="flex shrink-0 items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/25"><X size={12} />Clear airport</button>
            </div>
            {/* tabs + search */}
            <div className="mt-2.5 flex shrink-0 flex-wrap items-center gap-2">
              <div className="inline-flex max-w-full overflow-x-auto rounded-full border border-line bg-surface-2 p-0.5 [scrollbar-width:none]" role="tablist">
                {([['ALL', 'All', all.length], ['DIRECT', 'Direct', direct.length], ['TRANSSHIPMENT', 'Transshipment', trans.length]] as const).map(([k, l, n]) => (
                  <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                    className={clsx('shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-semibold transition', tab === k ? 'bg-night text-white shadow' : 'text-ink-2 hover:text-ink')}>
                    {l} <span className={clsx('ml-0.5 tabular-nums', tab === k ? 'text-lime' : 'text-ink-2/70')}>{n}</span>
                  </button>
                ))}
              </div>
              <label className="flex h-7 min-w-[110px] flex-1 items-center gap-1.5 rounded-full border border-line bg-white px-2.5 text-[11px]">
                <Search size={12} className="text-ink-2" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter route…" className="w-full bg-transparent outline-none placeholder:text-ink-2/70" aria-label="Filter routes" />
              </label>
            </div>
            {/* scrollable list — every route of the airport */}
            <div ref={scroller} className="thin-scroll mt-2.5 min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain pr-1" data-testid="airport-route-list">
              {rows.length === 0 && <p className="rounded-xl bg-surface-2 px-3 py-4 text-center text-[11.5px] text-ink-2">No {tab === 'ALL' ? '' : tab.toLowerCase() + ' '}routes match for this airport.</p>}
              {rows.map((r, idx) => {
                const nodes = nodesOf(r.segments);
                const selected = globeSel?.type === 'route' && globeSel.label === keyOf(r);
                return (
                  <button key={`${keyOf(r)}-${idx}`} onClick={() => pick(r)}
                    className={clsx('block w-full rounded-2xl border px-3 py-2.5 text-left transition', selected ? 'border-brand bg-brand-mint shadow-sm' : 'border-line bg-white hover:border-brand/40 hover:bg-surface-2/60')}>
                    <div className="flex items-start justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: TYPE_DOT[r.type] }} />
                        <b className="truncate text-[12.5px] text-ink">{r.route}</b>
                        <span className="shrink-0 rounded-full bg-surface-2 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-ink-2">{r.type === 'DIRECT' ? 'Direct' : 'Transship'}</span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-[11.5px] font-bold tabular-nums text-ink">{fmtKg(r.shipmentWeight)}</span>
                        <span className="block text-[10px] tabular-nums text-ink-2">{money.fmt(r.revenue, r.revenueUsd)}</span>
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-1 gap-y-1 text-[10.5px] text-ink-2">
                      {nodes.map((n, i) => (
                        <Fragment key={`${n}-${i}`}>
                          {i > 0 && (
                            <span className="inline-flex items-center gap-0.5 text-ink-2/70"><ArrowRight size={10} />{r.segments[i - 1]?.carrier && r.segments[i - 1].carrier !== 'QG' && <em className="not-italic text-[9px] text-[#C26A1A]">{r.segments[i - 1].carrier}</em>}</span>
                          )}
                          <span className={clsx('rounded-md px-1.5 py-0.5 font-semibold', n === airport ? 'bg-night text-white' : 'bg-surface-2 text-ink')}>{n}</span>
                        </Fragment>
                      ))}
                      <span className="ml-1">· {r.relation} · {fmtInt(r.awb)} AWB</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}
    </Card>
  );
}
