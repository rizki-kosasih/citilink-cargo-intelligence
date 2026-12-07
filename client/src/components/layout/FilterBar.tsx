import { useState } from 'react';
import clsx from 'clsx';
import { RotateCcw, SlidersHorizontal, X, CalendarRange } from 'lucide-react';
import { useApp } from '../../lib/store';
import { MultiSelect, Segmented } from '../ui';
import { periodLabel, routeTypeLabel, statusRouteLabel } from '../../lib/format';
import type { Filters } from '../../lib/types';

const LABELS: Partial<Record<keyof Filters, string>> = {
  periods: 'Period', datasetIds: 'Dataset', origin: 'Origin', destination: 'Destination', route: 'Route', sector: 'Sector', routeType: 'Route type', agent: 'Agent',
  flightNo: 'Flight', commodity: 'Commodity', product: 'Product', acType: 'Aircraft', agentType: 'Agent type', statusRoute: 'Status Route', airport: 'Airport',
};

export default function FilterBar() {
  const meta = useApp((s) => s.meta);
  const f = useApp((s) => s.filters);
  const setFilter = useApp((s) => s.setFilter);
  const reset = useApp((s) => s.resetFilters);
  const [more, setMore] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  if (!meta) return null;
  const o = meta.options;
  const ms = (k: keyof Filters, label: string, opts: string[], render?: (x: string) => string) => (
    <MultiSelect label={label} options={opts} value={f[k] as string[]} onChange={(v) => setFilter(k, v as any)} render={render} />
  );
  const chips: { k: keyof Filters; v: string; label: string }[] = [];
  for (const k of Object.keys(LABELS) as (keyof Filters)[]) {
    const val = f[k];
    if (Array.isArray(val)) for (const v of val) chips.push({ k, v: String(v), label: `${LABELS[k]}: ${k === 'periods' ? periodLabel(String(v)) : k === 'datasetIds' ? meta.datasets.find((d) => d.id === Number(v))?.name || v : k === 'routeType' ? routeTypeLabel(String(v)) : v}` });
  }
  if (f.scope !== 'ALL') chips.push({ k: 'scope', v: f.scope, label: `Category: ${statusRouteLabel(f.scope)}` });
  if (f.dateFrom || f.dateTo) chips.push({ k: 'dateFrom', v: '', label: `Dates: ${f.dateFrom || '…'} → ${f.dateTo || '…'}` });
  const removeChip = (c: (typeof chips)[number]) => {
    if (c.k === 'scope') setFilter('scope', 'ALL');
    else if (c.k === 'dateFrom') { setFilter('dateFrom', null); setFilter('dateTo', null); }
    else setFilter(c.k, (f[c.k] as any[]).filter((x) => String(x) !== c.v) as any);
  };
  const togglePeriod = (p: string) => setFilter('periods', f.periods.includes(p) ? f.periods.filter((x) => x !== p) : [...f.periods, p].sort());
  return (
    <div className="relative z-10 px-3 pb-3 pt-1 sm:px-6" data-testid="filterbar"><div className="rounded-[22px] border border-white/80 bg-white/60 p-2.5 shadow-card backdrop-blur-xl">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex max-w-full items-center gap-0.5 overflow-x-auto rounded-full border border-white/80 bg-white/80 p-0.5 shadow-sm [scrollbar-width:none]" role="group" aria-label="Reporting period">
          <button onClick={() => setFilter('periods', [])} className={clsx('shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] font-semibold transition', !f.periods.length ? 'bg-night text-white shadow-md' : 'text-ink-2 hover:bg-surface-2 hover:text-ink')}>All months</button>
          {meta.periods.map((p) => (
            <button key={p} onClick={() => togglePeriod(p)} className={clsx('shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] font-semibold transition', f.periods.includes(p) ? 'bg-night text-white shadow-md' : 'text-ink-2 hover:bg-surface-2 hover:text-ink')}>{periodLabel(p)}</button>
          ))}
        </div>
        <Segmented value={f.scope} onChange={(v) => setFilter('scope', v)} options={[{ value: 'ALL', label: 'All Cargo' }, { value: 'DOM1', label: 'DOM 1' }, { value: 'DOM2', label: 'DOM 2' }, { value: 'INTERNATIONAL', label: 'INT' }]} />
        <button onClick={() => setMobileOpen(!mobileOpen)} className={clsx('flex h-9 items-center gap-1.5 rounded-full border bg-white/85 px-3.5 text-[12px] font-medium shadow-sm md:hidden', mobileOpen ? 'border-brand/40 text-brand-600' : 'border-white/80 text-ink')} aria-expanded={mobileOpen}><SlidersHorizontal size={13} />Filter{chips.length ? ` (${chips.length})` : ''}</button>
        <div className={clsx('contents', !mobileOpen && 'max-md:hidden')}>
        {ms('routeType', 'Route type', o.routeType, routeTypeLabel)}
        {ms('origin', 'Origin', o.origin)}
        {ms('destination', 'Destination', o.destination)}
        {ms('route', 'Route', o.route)}
        {ms('agent', 'Agent', o.agent)}
        <button onClick={() => setMore(!more)} className={clsx('flex h-9 items-center gap-1.5 rounded-full border bg-white/85 px-3.5 text-[12px] font-medium shadow-sm', more ? 'border-brand/40 text-brand-600' : 'border-white/80 text-ink hover:border-brand/30')}><SlidersHorizontal size={13} />More filters</button>
        </div>
        {chips.length > 0 && <button onClick={reset} className="ml-auto flex h-9 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium text-ink-2 hover:bg-white hover:text-danger" data-testid="reset-filters"><RotateCcw size={13} />Reset filters</button>}
      </div>
      {more && (mobileOpen || typeof window === 'undefined' || window.innerWidth >= 768) && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {ms('flightNo', 'Flight No', o.flightNo)}
          {ms('commodity', 'Commodity', o.commodity)}
          {ms('product', 'Product', o.product)}
          {ms('acType', 'Aircraft', o.acType)}
          {ms('sector', 'Sector (leg)', o.sector)}
          {ms('statusRoute', 'Status Route', o.statusRoute)}
          {ms('agentType', 'Agent type', o.agentType)}
          <MultiSelect label="Dataset" options={meta.datasets.filter((d) => d.status === 'ACTIVE').map((d) => String(d.id))} value={f.datasetIds.map(String)} onChange={(v) => setFilter('datasetIds', v.map(Number))} render={(id) => meta.datasets.find((d) => d.id === Number(id))?.name || id} />
          <div className="flex h-9 items-center gap-1.5 rounded-full border border-white/80 bg-white/85 px-3 text-[12px] text-ink shadow-sm">
            <CalendarRange size={13} className="text-ink-2" />
            <input type="date" value={f.dateFrom || ''} min={meta.dateRange[0]} max={meta.dateRange[1]} onChange={(e) => setFilter('dateFrom', e.target.value || null)} className="bg-transparent outline-none" aria-label="From date" />
            <span className="text-ink-2">→</span>
            <input type="date" value={f.dateTo || ''} min={meta.dateRange[0]} max={meta.dateRange[1]} onChange={(e) => setFilter('dateTo', e.target.value || null)} className="bg-transparent outline-none" aria-label="To date" />
          </div>
        </div>
      )}
      {chips.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5" data-testid="active-filters">
          {chips.map((c) => (
            <span key={c.k + c.v} className="inline-flex items-center gap-1 rounded-full border border-brand/25 bg-brand-mint py-0.5 pl-2.5 pr-1 text-[11px] font-medium text-brand-600">
              {c.label}<button onClick={() => removeChip(c)} className="rounded-full p-0.5 hover:bg-white" aria-label={`Remove ${c.label}`}><X size={11} /></button>
            </span>
          ))}
        </div>
      )}
    </div></div>
  );
}
