import { ReactNode } from 'react';
import clsx from 'clsx';
import { Lightbulb, AlertTriangle, TrendingUp, Info, Scale, FileStack, PlaneTakeoff, Wallet, Gauge, Users, Route } from 'lucide-react';
import type { Insight, MonthlyRow, KpiBlock } from '../lib/types';
import { useApp } from '../lib/store';
import { fmtIdr, fmtInt, fmtKg, fmtPct, fmtUsd, periodLabel } from '../lib/format';
import { Delta, KpiCard, Badge } from './ui';
import { SERIES, GRADIENTS } from '../lib/chartTheme';
import type { MetricKey } from './charts/options';

export function useMoney() {
  const currency = useApp((s) => s.currency);
  return {
    currency,
    revKey: (currency === 'USD' ? 'revenueUsd' : 'revenue') as MetricKey,
    fmt: (idr: number | null | undefined, usd?: number | null) => (currency === 'USD' ? fmtUsd(usd) : fmtIdr(idr)),
  };
}

export function InsightCard({ i, compact = false }: { i: Insight; compact?: boolean }) {
  const Icon = i.severity === 'warning' ? AlertTriangle : i.severity === 'positive' ? TrendingUp : i.id === 'data-quality' ? Info : Lightbulb;
  return (
    <article className={clsx('rounded-2xl border bg-white/90 p-3.5', i.severity === 'warning' ? 'border-warn/40' : i.severity === 'positive' ? 'border-brand/30' : 'border-line')} data-testid="insight">
      <div className="flex items-start gap-2.5">
        <span className={clsx('mt-0.5 rounded-full p-1.5', i.severity === 'warning' ? 'bg-[#FFF1DC] text-[#C77A0A]' : 'bg-brand-mint text-brand-600')}><Icon size={14} /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5"><h4 className="text-[12.5px] font-semibold text-ink">{i.title}</h4><Badge>{i.category}</Badge><Badge tone={i.confidence === 'High' ? 'green' : 'amber'}>{i.confidence} confidence</Badge></div>
          <p className="mt-1 text-[12px] leading-relaxed text-ink">{i.finding}</p>
          {!compact && i.metrics.length > 0 && (
            <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-0.5 sm:grid-cols-2">
              {i.metrics.slice(0, 6).map((m, k) => <div key={k} className="flex justify-between gap-2 border-b border-dashed border-line py-0.5 text-[11.5px]"><dt className="truncate text-ink-2">{m.label}</dt><dd className="shrink-0 font-medium tabular-nums text-ink">{m.value}</dd></div>)}
            </dl>
          )}
          <p className="mt-2 rounded-xl bg-surface-2 px-2.5 py-1.5 text-[11.5px] text-ink"><b className="text-brand-600">Recommendation: </b>{i.recommendation}</p>
          {!compact && <p className="mt-1.5 text-[10.5px] text-ink-2">Period: {i.period} · Source: {i.source}{i.limitations ? ` · Limitations: ${i.limitations}` : ''}</p>}
        </div>
      </div>
    </article>
  );
}

const CMP_METRICS: { k: keyof MonthlyRow; label: string; f: (v: any) => string }[] = [
  { k: 'shipmentWeight', label: 'Shipment weight', f: fmtKg }, { k: 'flownWeight', label: 'Flown leg weight', f: fmtKg }, { k: 'awb', label: 'Unique AWB', f: fmtInt },
  { k: 'flights', label: 'Flight frequency', f: fmtInt }, { k: 'revenue', label: 'Revenue', f: fmtIdr }, { k: 'revPerKg', label: 'Revenue / flown kg', f: fmtIdr },
];
/** Small multiples (one per metric, same scale within a metric) — avoids dual axes. */
export function MonthlyCompare({ rows }: { rows: MonthlyRow[] }) {
  if (rows.length < 1) return null;
  return (
    <div className="space-y-2.5" data-testid="monthly-compare">
      {CMP_METRICS.map((m) => {
        const max = Math.max(...rows.map((r) => Number(r[m.k]) || 0), 1);
        const last = rows[rows.length - 1];
        return (
          <div key={m.k as string}>
            <div className="flex items-center justify-between text-[11.5px]"><span className="font-medium text-ink">{m.label}</span>{rows.length > 1 && <Delta value={last.mom?.[m.k as string] ?? null} />}</div>
            <div className="mt-1 space-y-1">
              {rows.map((r, i) => (
                <div key={r.key} className="flex items-center gap-2 text-[11px]">
                  <span className="w-14 shrink-0 text-ink-2">{periodLabel(r.key)}</span>
                  <div className="h-2.5 min-w-[40px] flex-1 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full" style={{ width: `${((Number(r[m.k]) || 0) / max) * 100}%`, background: `linear-gradient(90deg, ${GRADIENTS[i % GRADIENTS.length][0]}, ${GRADIENTS[i % GRADIENTS.length][1]})` }} /></div>
                  <span className="shrink-0 text-right font-semibold tabular-nums text-ink">{m.f(r[m.k])}</span>
                </div>
              ))}
            </div>
          </div>
        );
      })}
      {rows.length === 1 && <p className="text-[11px] text-ink-2">Only one reporting month in the current selection — MoM is N/A.</p>}
    </div>
  );
}

export function KpiRow({ kpi, extra }: { kpi: KpiBlock; extra?: ReactNode }) {
  const k = kpi.current; const m = kpi.comparison?.mom; const prev = kpi.comparison ? periodLabel(kpi.comparison.previousPeriod) : undefined;
  const money = useMoney();
  return (
    <div className="grid grid-cols-1 gap-3 min-[460px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" data-testid="kpi-row">
      <KpiCard tone="hero" icon={<Scale size={14} />} label="Total Chargeable Weight" value={fmtKg(k.shipmentWeight)} delta={m?.shipmentWeight} compareLabel={prev} info="Shipment weight: chargeable weight of each unique AWB counted once (source basic_fare field). Flown leg weight counts every QG leg." sub={<span>Flown legs {fmtKg(k.flownWeight)}</span>} />
      <KpiCard tone="sky" icon={<FileStack size={14} />} label="Unique AWB" value={fmtInt(k.awb)} delta={m?.awb} compareLabel={prev} sub={<span>{fmtInt(k.records)} leg records</span>} info="Distinct airway bill numbers. Transit AWBs with several QG legs are counted once." />
      <KpiCard tone="mint" icon={<PlaneTakeoff size={14} />} label="Flight Frequency" value={fmtInt(k.flights)} delta={m?.flights} compareLabel={prev} info="Distinct flight number + flown date + leg carrying cargo (from the flight_no field)." sub={<span>{fmtKg(k.cwPerFlight)}/flight</span>} />
      <KpiCard tone="peach" icon={<Wallet size={14} />} label="Total Revenue" value={money.fmt(k.revenue, k.revenueUsd)} delta={m?.revenue} compareLabel={prev} info="Σ total_revenue (IDR, leg-level). USD = IDR ÷ dataset USD rate." />
      <KpiCard tone="lilac" icon={<Gauge size={14} />} label="Avg Revenue per KG" value={money.currency === 'USD' ? (k as any).revPerKgUsd != null ? `US$ ${(k as any).revPerKgUsd.toFixed(3)}` : 'N/A' : fmtIdr(k.revPerKg)} delta={m?.revPerKg} compareLabel={prev} info="Revenue ÷ flown leg chargeable weight." />
      <KpiCard icon={<Users size={14} />} label="Active Agents" value={fmtInt(k.agents)} delta={m?.agents} compareLabel={prev} />
      <KpiCard icon={<Route size={14} />} label="Active Routes" value={fmtInt(k.routes)} delta={m?.routes} compareLabel={prev} sub={<span>{fmtInt(k.sectors)} sectors</span>} info="Distinct O&D routes (source Route field); sectors = distinct flight legs." />
      {extra}
    </div>
  );
}
export { fmtPct };
