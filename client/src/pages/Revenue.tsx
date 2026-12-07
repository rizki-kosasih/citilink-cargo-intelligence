import { useApp, usePayload } from '../lib/store';
import { Card, Spinner, Notice, SectionTitle, KpiCard } from '../components/ui';
import { MonthlyCompare, useMoney } from '../components/shared';
import EChart from '../components/charts/EChart';
import RankChart from '../components/charts/RankChart';
import { dailyTrend, donut } from '../components/charts/options';
import { SCOPE_COLORS, ROUTE_COLORS } from '../lib/chartTheme';
import { fmtIdr, fmtInt, fmtNum, fmtPct, fmtUsd, periodLabel, routeTypeLabel, statusRouteLabel } from '../lib/format';

export default function Revenue() {
  const { data, error } = usePayload<any>('/api/module/revenue');
  const openDrill = useApp((s) => s.openDrill);
  const money = useMoney();
  if (error) return <Notice tone="warn">{error}</Notice>;
  if (!data) return <Spinner />;
  const k = data.kpi.current; const m = data.kpi.comparison?.mom;
  return (
    <div>
      <div className="grid grid-cols-1 gap-3 min-[460px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard label="Total revenue (IDR)" value={fmtIdr(k.revenue)} delta={m?.revenue} />
        <KpiCard label="Total revenue (USD)" value={fmtUsd(k.revenueUsd)} delta={m?.revenueUsd} info="IDR ÷ each dataset's own USD rate" />
        <KpiCard label="Revenue per flown kg" value={money.currency === 'USD' ? `US$ ${fmtNum(k.revPerKgUsd, 3)}` : fmtIdr(k.revPerKg)} delta={m?.revPerKg} />
        <KpiCard label="Revenue per AWB" value={fmtIdr(k.revPerAwb)} delta={m?.revPerAwb} />
        <KpiCard label="Basic Fare" value="Not monetary" info={data.basicFare.note} sub={<span>used as AWB weight</span>} />
        <KpiCard label="Discount (source field)" value={fmtIdr(data.discount.sumSource)} info={data.discount.note} sub={<span>not deducted</span>} />
      </div>
      <SectionTitle>Revenue performance</SectionTitle>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card title="Daily Revenue" subtitle="By reporting month"><EChart id="rv-daily" title="Daily revenue" option={dailyTrend(data.daily, money.revKey, { area: true })} height={270} /></Card>
        <Card title="Monthly Revenue Comparison & Growth" subtitle="MoM growth shown only for consecutive months"><MonthlyCompare rows={data.monthly} /></Card>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Revenue by Route (O&D)" subtitle="Top 15"><RankChart id="rv-route" title="Revenue by route" rows={data.byRoute} metric={money.revKey} kind="route" labelWidth={90} secondary="shipmentWeight" rowHeight={22} /></Card>
        <Card title="Revenue by Agent" subtitle="Top 15"><RankChart id="rv-agent" title="Revenue by agent" rows={data.byAgent} metric={money.revKey} kind="agent" labelWidth={200} secondary="shipmentWeight" rowHeight={22} /></Card>
        <Card title="Revenue by Commodity" subtitle="Top 15 commodity codes"><RankChart rows={data.byCommodity} metric={money.revKey} kind="commodity" labelWidth={220} rowHeight={22} /></Card>
        <Card title="Yield by Route" subtitle="Revenue per flown kg, routes with ≥ 5,000 kg flown"><RankChart rows={data.yieldByRoute} metric="revPerKg" kind="route" labelWidth={90} secondary="flownWeight" rowHeight={22} color="#2F6FAF" /></Card>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card title="Revenue by Cargo Category" subtitle="Revenue grouped by source Status Route"><EChart option={donut(data.byStatusRoute, money.revKey, SCOPE_COLORS, statusRouteLabel)} height={170} /></Card>
        <Card title="By Route Type"><EChart option={donut(data.byRouteType, money.revKey, ROUTE_COLORS, routeTypeLabel)} height={170} /></Card>
        <Card title="By Product"><EChart option={donut(data.byProduct, money.revKey)} height={170} onClick={(p) => p.data?.key && p.data.key !== '__other' && openDrill({ kind: 'product', key: p.data.key })} /></Card>
      </div>
      <div className="mt-4">
        <Card title="Currency Analysis" subtitle={data.currency.note}>
          <div className="scroll-x"><table className="w-full text-[12px]"><thead className="text-ink-2"><tr><th className="text-left">Period</th><th className="text-right">USD rate (IDR/USD)</th><th className="text-right">Revenue IDR</th><th className="text-right">Revenue USD</th><th className="text-right">Rev/kg IDR</th><th className="text-left pl-4">Dataset</th></tr></thead>
            <tbody>{data.currency.fx.map((f: any) => { const mm = data.monthly.find((x: any) => x.key === f.period); return (
              <tr key={f.period} className="border-t border-line"><td className="py-1 font-medium">{periodLabel(f.period)}</td><td className="text-right tabular-nums">{f.usdRate.map((r: number) => fmtInt(r)).join(', ') || 'N/A'}</td><td className="text-right tabular-nums">{fmtIdr(mm?.revenue, false)}</td><td className="text-right tabular-nums">{fmtUsd(mm?.revenueUsd, false)}</td><td className="text-right tabular-nums">{fmtIdr(mm?.revPerKg)}</td><td className="pl-4 text-ink-2">{f.datasets.join(', ')}</td></tr>); })}</tbody></table></div>
          {data.monthly.length > 1 && <p className="mt-2 text-[11px] text-ink-2">Revenue growth (MoM, IDR): <b className="text-ink">{fmtPct(data.monthly[data.monthly.length - 1].mom?.revenue)}</b>; USD growth also reflects the exchange-rate change between months.</p>}
        </Card>
      </div>
    </div>
  );
}
