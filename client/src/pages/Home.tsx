import { useApp, usePayload } from '../lib/store';
import { Card, Spinner, Notice, SectionTitle, Segmented } from '../components/ui';
import { KpiRow, MonthlyCompare, useMoney } from '../components/shared';
import GlobeView from '../components/globe/GlobeView';
import EChart from '../components/charts/EChart';
import RankChart from '../components/charts/RankChart';
import { comboStacked, dailyTrend, donut } from '../components/charts/options';
import { SCOPE_COLORS, ROUTE_COLORS } from '../lib/chartTheme';
import { fmtInt, fmtKg, periodsLabel, routeTypeLabel, statusRouteLabel, shortDate } from '../lib/format';
import { useState } from 'react';

export default function Home() {
  const { data, loading, error } = usePayload<any>('/api/module/home');
  const openDrill = useApp((s) => s.openDrill);
    const money = useMoney();
  const [routeMetric, setRouteMetric] = useState<'shipmentWeight' | 'revenue'>('shipmentWeight');
  if (error) return <Notice tone="warn">{error}</Notice>;
  if (!data) return <Spinner />;
  const k = data.kpi.current;
  if (!k.records) return <Notice tone="warn">No records match the current filters. Reset filters to see the full network.</Notice>;
  return (
    <div className={loading ? 'opacity-70 transition-opacity' : ''}>
      <KpiRow kpi={data.kpi} />
      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div>
          <GlobeView height={620} />
          <p className="mt-1.5 text-[11px] text-ink-2">Drag to rotate · scroll to zoom · click a route or airport for details. Routes reflect the active filters ({periodsLabel(data.kpi.periods)}).</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:flex xl:h-[clamp(440px,74vh,620px)] xl:flex-col">
          <Card className="xl:flex-1" title="Cargo Classification" subtitle="Flown leg weight by source Status Route" info="DOM 1, DOM 2 and INT come from the source Status Route field. Records with Status Route empty/0 are classified by the same source rule (route origin CGK/HLP = DOM 1, other Indonesian origin = DOM 2, foreign origin = INT), so the three categories always add up to All Cargo.">
            <EChart id="home-scope" title="Cargo Classification" option={donut(data.statusRouteSplit, 'flownWeight', SCOPE_COLORS, statusRouteLabel)} height={210} onClick={(p) => p.data?.key && useApp.getState().setFilter('scope', p.data.key)} />
          </Card>
          <Card className="xl:flex-1" title="Direct vs Transshipment" subtitle="Share of flown leg weight">
            <EChart option={donut(data.routeType, 'flownWeight', ROUTE_COLORS, routeTypeLabel)} height={210} onClick={(p) => p.data?.key && openDrill({ kind: 'routeType', key: p.data.key, title: routeTypeLabel(p.data.key) })} />
          </Card>
        </div>
      </div>

      <SectionTitle>Commercial & network leaders</SectionTitle>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Top 10 Routes (O&D)" subtitle="Click a bar to drill down" actions={<Segmented size="xs" value={routeMetric} onChange={setRouteMetric} options={[{ value: 'shipmentWeight', label: 'Weight' }, { value: 'revenue', label: 'Revenue' }]} />}>
          <RankChart id="home-top-routes" title="Top 10 routes" rows={[...data.topRoutes].sort((a, b) => b[routeMetric] - a[routeMetric])} metric={routeMetric === 'revenue' ? money.revKey : 'shipmentWeight'} kind="route" labelWidth={90} />
        </Card>
        <Card title="Top 10 Agents" subtitle="By revenue · click a bar for agent analysis">
          <RankChart id="home-top-agents" title="Top 10 agents" rows={data.topAgents} metric={money.revKey} kind="agent" labelWidth={190} secondary="shipmentWeight" />
        </Card>
      </div>

      <SectionTitle>Trends</SectionTitle>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Revenue Trend" subtitle="Daily revenue by reporting month (aligned by day of month)">
          <EChart id="home-revenue-trend" title="Revenue trend" option={dailyTrend(data.daily, money.revKey, { area: true })} height={250} />
        </Card>
        <Card title="Flight Performance" subtitle="Daily flight frequency and flown weight per flight ">
          <EChart id="home-flight-perf" title="Flight performance" option={comboStacked(data.daily, 'flights', 'cwPerFlight', shortDate)} height={250} />
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card title="Cargo Sector Distribution" subtitle="Top flight legs by flown weight">
          <RankChart id="home-sectors" title="Cargo sectors" rows={data.sectorDist.slice(0, 10)} metric="flownWeight" kind="sector" labelWidth={70} secondary="flights" rowHeight={22} />
        </Card>
        <Card title="Monthly Performance Comparison" subtitle="Each metric on its own scale; MoM vs previous month">
          <MonthlyCompare rows={data.monthly} />
        </Card>
        <Card title="Product Mix" subtitle="Shipment weight by product">
          <EChart id="home-products" title="Product mix" option={donut(data.productMix, 'shipmentWeight')} height={200} onClick={(p) => p.data?.key && p.data.key !== '__other' && openDrill({ kind: 'product', key: p.data.key })} />
          <Card title="Recent Cargo Activity" className="mt-2 border-0 shadow-none" bodyClass="px-0 pb-0">
            <div className="text-[11.5px] text-ink-2">Latest flown date: <b className="text-ink">{data.recent.date}</b> · {fmtKg(data.recent.kpi?.flownWeight)} · {fmtInt(data.recent.kpi?.flights)} flights</div>
            <ul className="mt-1.5 divide-y divide-line text-[11.5px]">
              {data.recent.flights.slice(0, 5).map((f: any) => (
                <li key={f.key} className="flex justify-between py-1"><span className="font-medium text-ink">{f.key}</span><span className="tabular-nums text-ink-2">{fmtKg(f.flownWeight)} · {fmtInt(f.awb)} AWB</span></li>
              ))}
            </ul>
          </Card>
        </Card>
      </div>
    </div>
  );
}
