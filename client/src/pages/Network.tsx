import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { useApp, usePayload } from '../lib/store';
import { compactFilters, postJson } from '../lib/api';
import { Card, Spinner, Notice, SectionTitle, KpiCard } from '../components/ui';
import { useMoney } from '../components/shared';
import GlobeView from '../components/globe/GlobeView';
import AirportRouteExplorer from '../components/network/AirportRouteExplorer';
import EChart from '../components/charts/EChart';
import RankChart from '../components/charts/RankChart';
import { donut, paretoChart, periodBars, columnBars } from '../components/charts/options';
import { ROUTE_COLORS } from '../lib/chartTheme';
import { fmtInt, fmtKg, fmtPct, routeTypeLabel, statusRouteLabel } from '../lib/format';

export default function Network() {
  const { data, error } = usePayload<any>('/api/module/network');
  const globeSel = useApp((s) => s.globeSel);
  const setGlobeSel = useApp((s) => s.setGlobeSel);
  const openDrill = useApp((s) => s.openDrill);
  const filters = useApp((s) => s.filters);
  const money = useMoney();
  const [airportRoutes, setAirportRoutes] = useState<any>(null);
  const [airportRoutesLoading, setAirportRoutesLoading] = useState(false);
  const [airportRoutesError, setAirportRoutesError] = useState<string | null>(null);
  const selectedAirport = globeSel?.type === 'airport' ? globeSel.id : globeSel?.airport || null;
  useEffect(() => {
    let cancelled = false;
    if (!selectedAirport) { setAirportRoutes(null); setAirportRoutesError(null); setAirportRoutesLoading(false); return; }
    setAirportRoutesLoading(true); setAirportRoutesError(null);
    postJson('/api/airport-routes', { filters: compactFilters(filters), airport: selectedAirport })
      .then((result) => { if (!cancelled) setAirportRoutes(result); })
      .catch((err: any) => { if (!cancelled) setAirportRoutesError(err.message || 'Unable to load airport routes'); })
      .finally(() => { if (!cancelled) setAirportRoutesLoading(false); });
    return () => { cancelled = true; };
  }, [selectedAirport, filters]);
  if (error) return <Notice tone="warn">{error}</Notice>;
  if (!data) return <Spinner />;
  const k = data.kpi.current;
  const rt = Object.fromEntries(data.routeType.map((r: any) => [r.key, r]));
  const directShare = k.flownWeight ? ((rt.DIRECT?.flownWeight || 0) / k.flownWeight) * 100 : null;
  const byStatusRouteType = ['DOM1', 'DOM2', 'INTERNATIONAL'].map((s) => ({ key: statusRouteLabel(s), byPeriod: Object.fromEntries(['DIRECT', 'TRANSSHIPMENT'].map((t) => [t, data.routeTypeByStatusRoute.find((x: any) => x.key === `${s}|${t}`) || null])) }));
  const statusRoute = data.statusRoute.filter((r: any) => r.key !== 'UNMAPPED');
  const statusRouteRows = statusRoute.map((r: any) => ({ ...r, key: statusRouteLabel(r.key) }));
  return (
    <div>
      <div className="grid grid-cols-1 gap-3 min-[460px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <KpiCard label="Active routes (O&D)" value={fmtInt(data.routeCount)} sub={<span>{fmtInt(data.sectorCount)} flight-leg sectors</span>} />
        <KpiCard label="Shipment weight" value={fmtKg(k.shipmentWeight)} delta={data.kpi.comparison?.mom.shipmentWeight} />
        <KpiCard label="Direct share (flown wt)" value={fmtPct(directShare, false)} sub={<span>Transshipment {fmtPct(directShare === null ? null : 100 - directShare, false)}</span>} />
        <KpiCard label="Top-5 route share" value={fmtPct(data.contribution[4]?.cumulative, false)} info="Cumulative share of shipment weight of the 5 largest O&D routes" />
        <KpiCard label="Market share" value="N/A" info={data.marketShare.reason} sub={<span>needs market data</span>} />
      </div>
      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <GlobeView height={720} variant="full" />
        <AirportRouteExplorer airport={selectedAirport} data={airportRoutes} loading={airportRoutesLoading} error={airportRoutesError} />
      </div>

      <SectionTitle>Route performance</SectionTitle>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Top 10 Routes (O&D)" subtitle="Shipment weight · click to drill down"><RankChart id="net-top-routes" title="Top 10 routes" rows={data.topRoutes} metric="shipmentWeight" kind="route" labelWidth={90} secondary={money.revKey} /></Card>
        <Card title="Route Contribution" subtitle="Share of shipment weight and cumulative share (Pareto), top 25 routes">
          <EChart id="net-pareto" title="Route contribution" option={paretoChart(data.contribution)} height={300} onClick={(p) => openDrill({ kind: 'route', key: data.contribution[p.dataIndex].key })} />
        </Card>
        <Card title="DOM 1 Route Analysis" subtitle="Routes classified as DOM 1 in source Status Route"><RankChart rows={data.dom1Routes} metric="shipmentWeight" kind="route" labelWidth={90} secondary={money.revKey} /></Card>
        <Card title="DOM 2 Route Analysis" subtitle="Routes classified as DOM 2 in source Status Route"><RankChart rows={data.dom2Routes} metric="shipmentWeight" kind="route" labelWidth={90} secondary={money.revKey} /></Card>
        <Card className="lg:col-span-2" title="INT Route Analysis" subtitle="Routes classified as International in source Status Route"><RankChart rows={data.internationalRoutes} metric="shipmentWeight" kind="route" labelWidth={90} secondary={money.revKey} /></Card>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card title="Direct vs Transshipment" subtitle="Flown leg weight">
          <EChart option={donut(data.routeType, 'flownWeight', ROUTE_COLORS, routeTypeLabel)} height={180} onClick={(p) => p.data?.key && openDrill({ kind: 'routeType', key: p.data.key, title: routeTypeLabel(p.data.key) })} />
          <div className="mt-1 grid grid-cols-2 gap-2 text-[11.5px]">
            {data.routeType.map((r: any) => <div key={r.key} className="rounded-xl bg-surface-2 p-2"><div className="text-ink-2">{routeTypeLabel(r.key)}</div><div className="font-semibold">{fmtInt(r.awb)} AWB · {money.fmt(r.revenue, r.revenueUsd)}</div></div>)}
          </div>
        </Card>
        <Card title="Route Type by Status Route" subtitle="Flown weight split by DOM 1, DOM 2 and INT">
          <EChart option={periodBars(byStatusRouteType, ['DIRECT', 'TRANSSHIPMENT'], 'flownWeight', 110, routeTypeLabel, [ROUTE_COLORS.DIRECT, ROUTE_COLORS.TRANSSHIPMENT])} height={220} />
        </Card>
        <Card title="Status Route Classification" subtitle="Normalized source categories" info="DOM 1, DOM 2 and INT come from the source Status Route field. Records with Status Route empty/0 are classified by the same source rule (route origin CGK/HLP = DOM 1, other Indonesian origin = DOM 2, foreign origin = INT), so the three categories always add up to All Cargo.">
          <EChart option={columnBars(statusRouteRows, 'shipmentWeight', undefined, { trend: false })} height={210} onClick={(p) => statusRoute[p.dataIndex] && openDrill({ kind: 'statusRoute', key: statusRoute[p.dataIndex].key })} />
        </Card>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Sector Analysis (flight legs)" subtitle="Top 15 sectors by flown weight"><RankChart rows={data.sectors} metric="flownWeight" kind="sector" labelWidth={70} secondary="flights" rowHeight={22} /></Card>
        <Card title="Monthly Route Comparison" subtitle="Top 10 routes, shipment weight per reporting month">
          {data.periods.length > 1
            ? <EChart id="net-monthly" title="Monthly route comparison" option={periodBars(data.monthlyRoutes, data.periods, 'shipmentWeight')} height={330} onClick={(p) => openDrill({ kind: 'route', key: data.monthlyRoutes[p.dataIndex].key })} />
            : <Notice>Select at least two months (or All months) to compare routes month-on-month.</Notice>}
          {data.periods.length > 1 && (
            <div className="scroll-x"><table className="mt-2 w-full text-[11.5px]"><thead className="text-ink-2"><tr><th className="text-left">Route</th><th className="text-right">MoM weight</th><th className="text-right">MoM AWB</th><th className="text-right">MoM revenue</th></tr></thead>
              <tbody>{data.monthlyRoutes.map((r: any) => <tr key={r.key} className="border-t border-line"><td className="py-0.5 font-medium">{r.key}</td><td className="text-right">{fmtPct(r.mom?.shipmentWeight)}</td><td className="text-right">{fmtPct(r.mom?.awb)}</td><td className="text-right">{fmtPct(r.mom?.revenue)}</td></tr>)}</tbody></table></div>
          )}
        </Card>
      </div>
    </div>
  );
}
