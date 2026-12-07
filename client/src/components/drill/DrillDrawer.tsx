import { useEffect, useState } from 'react';
import { useApp } from '../../lib/store';
import { compactFilters, postJson } from '../../lib/api';
import { Drawer, KpiCard, Spinner, Card, Empty, Notice } from '../ui';
import EChart from '../charts/EChart';
import { dailyTrend, rankBars } from '../charts/options';
import RecordsTable from './RecordsTable';
import { fmtIdr, fmtInt, fmtKg, fmtPct, periodLabel, routeTypeLabel } from '../../lib/format';
import type { DrillKind } from '../../lib/types';

const KIND_LABEL: Record<DrillKind, string> = { route: 'Route (O&D)', sector: 'Sector / flight leg', agent: 'Agent', commodity: 'Commodity', product: 'Product', flight: 'Flight number', airport: 'Station', acType: 'Aircraft type', routeType: 'Route type', statusRoute: 'Status Route' };

export default function DrillDrawer() {
  const drill = useApp((s) => s.drill);
  const close = useApp((s) => s.closeDrill);
  const open = useApp((s) => s.openDrill);
  const filters = useApp((s) => s.filters);
  const setGlobeSel = useApp((s) => s.setGlobeSel);
  const setPage = useApp((s) => s.setPage);
  const [data, setData] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setData(null); setErr(null);
    if (!drill) return;
    postJson('/api/drill', { filters: compactFilters(filters), kind: drill.kind, key: drill.key }).then(setData).catch((e) => setErr(e.message));
  }, [drill, filters]);
  const k = data?.kpi.current; const m = data?.kpi.comparison?.mom;
  const showOnGlobe = () => {
    if (!data || !drill) return;
    if (drill.kind === 'airport') setGlobeSel({ type: 'airport', id: drill.key });
    else if (drill.kind === 'sector') { const [a, b] = drill.key.split('-'); setGlobeSel({ type: 'segment', id: `${a}-${b}-DIRECT-QG`, from: a, to: b }); }
    else if (drill.kind === 'route') {
      const path = (data.itineraries || []).flatMap((it: any) => (it.segments || []).map((s: any) => [s.from, s.to]));
      setGlobeSel({ type: 'route', id: drill.key, path: path.length ? path : [drill.key.split('-')], label: drill.key });
    }
    setPage('network'); close();
  };
  return (
    <Drawer open={!!drill} onClose={close} width={880} title={drill ? <span>{KIND_LABEL[drill.kind]}: <span className="text-brand-600">{drill.title || drill.key}</span></span> : ''}>
      {err && <Notice tone="warn">{err}</Notice>}
      {drill && !data && !err && <Spinner />}
      {drill && data && (
        <div className="space-y-4" data-testid="drill">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-ink-2">
            <span>Visualization → <b className="text-ink">Drill-down</b> → Detailed analysis → Underlying records → Export · Period: {data.periods.map(periodLabel).join(' + ')}</span>
            {['airport', 'sector', 'route'].includes(drill!.kind) && <button onClick={showOnGlobe} className="rounded-xl border border-brand/40 px-2.5 py-1 text-[12px] font-medium text-brand-600 hover:bg-brand-mint">Show on 3D globe</button>}
          </div>
          <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
            <KpiCard label="Shipment weight" value={fmtKg(k.shipmentWeight)} delta={m?.shipmentWeight} info="Each AWB counted once" />
            <KpiCard label="Flown leg weight" value={fmtKg(k.flownWeight)} delta={m?.flownWeight} />
            <KpiCard label="Unique AWB" value={fmtInt(k.awb)} delta={m?.awb} />
            <KpiCard label="Flight frequency" value={fmtInt(k.flights)} delta={m?.flights} />
            <KpiCard label="Revenue" value={fmtIdr(k.revenue)} delta={m?.revenue} />
            <KpiCard label="Revenue / flown kg" value={fmtIdr(k.revPerKg)} delta={m?.revPerKg} />
            <KpiCard label="Revenue / AWB" value={fmtIdr(k.revPerAwb)} delta={m?.revPerAwb} />
            <KpiCard label="Flown kg / flight" value={fmtKg(k.cwPerFlight)} delta={m?.cwPerFlight} />
          </div>
          <Card title="Monthly comparison (all available months)" subtitle="Other filters still apply · MoM = (current − previous) ÷ previous × 100; N/A when the previous month is missing or zero">
            <div className="scroll-x"><table className="w-full text-[12px]">
              <thead className="text-ink-2"><tr className="text-left"><th className="py-1">Period</th><th className="text-right">Shipment wt</th><th className="text-right">Flown wt</th><th className="text-right">AWB</th><th className="text-right">Flights</th><th className="text-right">Revenue</th><th className="text-right">MoM shipment</th><th className="text-right">MoM revenue</th></tr></thead>
              <tbody>{data.monthly.map((r: any) => (
                <tr key={r.key} className="border-t border-line"><td className="py-1 font-medium">{periodLabel(r.key)}</td><td className="text-right tabular-nums">{fmtKg(r.shipmentWeight)}</td><td className="text-right tabular-nums">{fmtKg(r.flownWeight)}</td><td className="text-right tabular-nums">{fmtInt(r.awb)}</td><td className="text-right tabular-nums">{fmtInt(r.flights)}</td><td className="text-right tabular-nums">{fmtIdr(r.revenue)}</td><td className="text-right">{fmtPct(r.mom?.shipmentWeight)}</td><td className="text-right">{fmtPct(r.mom?.revenue)}</td></tr>))}</tbody>
            </table></div>
          </Card>
          <Card title="Daily flown weight"><EChart option={dailyTrend(data.daily, 'flownWeight', { area: true })} height={200} /></Card>
          <div className="grid gap-3 md:grid-cols-2">
            {data.topRoutes && <Card title="Top routes (O&D)">{data.topRoutes.length ? <EChart option={rankBars(data.topRoutes, 'shipmentWeight', { labelWidth: 90 })} height={Math.max(120, data.topRoutes.length * 26)} onClick={(p) => open({ kind: 'route', key: data.topRoutes[data.topRoutes.length - 1 - p.dataIndex].key })} /> : <Empty />}</Card>}
            {data.topAgents && <Card title="Top agents by revenue">{data.topAgents.length ? <EChart option={rankBars(data.topAgents, 'revenue', { labelWidth: 150 })} height={Math.max(120, data.topAgents.length * 26)} onClick={(p) => open({ kind: 'agent', key: data.topAgents[data.topAgents.length - 1 - p.dataIndex].key })} /> : <Empty />}</Card>}
            {data.topFlights && <Card title="Top flight numbers">{<EChart option={rankBars(data.topFlights, 'flownWeight', { labelWidth: 70, secondary: 'flights' })} height={Math.max(120, data.topFlights.length * 26)} />}</Card>}
            <Card title="Sectors (flight legs)"><EChart option={rankBars(data.sectors, 'flownWeight', { labelWidth: 70, secondary: 'flights' })} height={Math.max(120, data.sectors.length * 26)} onClick={(p) => open({ kind: 'sector', key: data.sectors[data.sectors.length - 1 - p.dataIndex].key })} /></Card>
          </div>
          {data.itineraries && (
            <Card title="Itineraries (actual flight path)" subtitle="Transshipment journeys are shown per segment with the operating carrier — never as a direct line">
              <div className="scroll-x"><table className="w-full text-[12px]"><tbody>{data.itineraries.map((it: any) => (
                <tr key={it.itinerary} className="border-t border-line first:border-0"><td className="py-1.5 font-mono text-[11.5px] text-ink">{it.itinerary}</td><td className="text-right text-ink-2">{it.segments && it.segments.length > 1 ? routeTypeLabel('TRANSSHIPMENT') : routeTypeLabel('DIRECT')}</td><td className="text-right tabular-nums">{fmtKg(it.shipmentWeight)}</td><td className="text-right tabular-nums">{fmtInt(it.awb)} AWB</td></tr>))}</tbody></table></div>
            </Card>
          )}
          {data.station && (
            <div className="grid gap-3 md:grid-cols-2">
              <Card title={`Outbound from ${drill!.key}`}><EChart option={rankBars(data.outbound, 'flownWeight', { labelWidth: 70, secondary: 'flights' })} height={Math.max(120, data.outbound.length * 26)} /></Card>
              <Card title={`Inbound to ${drill!.key}`}><EChart option={rankBars(data.inbound, 'flownWeight', { labelWidth: 70, secondary: 'flights' })} height={Math.max(120, data.inbound.length * 26)} /></Card>
            </div>
          )}
          <RecordsTable filters={compactFilters(data.filters)} />
        </div>
      )}
    </Drawer>
  );
}
