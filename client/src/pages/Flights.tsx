import { useState } from 'react';
import { useApp, usePayload } from '../lib/store';
import { Card, Spinner, Notice, SectionTitle, KpiCard, Segmented } from '../components/ui';
import EChart from '../components/charts/EChart';
import RankChart from '../components/charts/RankChart';
import { comboStacked, columnBars, donut, periodBars, METRIC_LABEL } from '../components/charts/options';
import { MonthlyCompare } from '../components/shared';
import { INK2, SERIES, INK, grad, axisCommon } from '../lib/chartTheme';
import { fmtInt, fmtKg, fmtPct, shortDate, fmtWeightAxis } from '../lib/format';

export default function Flights() {
  const { data, error } = usePayload<any>('/api/module/flights');
  const openDrill = useApp((s) => s.openDrill);
  const [stMetric, setStMetric] = useState<'totalWeight' | 'flights'>('totalWeight');
  if (error) return <Notice tone="warn">{error}</Notice>;
  if (!data) return <Spinner />;
  const k = data.kpi.current; const m = data.kpi.comparison?.mom;
  const st = [...data.stations].sort((a: any, b: any) => b[stMetric] - a[stMetric]).slice(0, 15);
  const stationOption = {
    grid: { left: 8, right: 16, top: 28, bottom: 4, containLabel: true },
    legend: { top: 0, right: 0, icon: 'circle', textStyle: { color: INK2 }, itemWidth: 9, itemHeight: 9 },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(120,138,160,.08)' } }, valueFormatter: (v: number) => (stMetric === 'flights' ? fmtInt(v) : fmtKg(v)) },
    xAxis: { type: 'value', ...axisCommon, axisLabel: { color: INK2, formatter: (v: number) => (stMetric === 'flights' ? fmtInt(v) : fmtWeightAxis(v)) } },
    yAxis: { type: 'category', data: st.map((s: any) => `${s.key} ${s.city ? '· ' + s.city : ''}`).reverse(), ...axisCommon, splitLine: { show: false }, axisLabel: { color: INK, fontSize: 10.5, fontWeight: 500, width: 150, overflow: 'truncate' }, axisLine: { show: false } },
    series: [
      { name: stMetric === 'flights' ? 'Departures' : 'Outbound (origin)', type: 'bar', stack: 's', data: st.map((s: any) => (stMetric === 'flights' ? s.outFlights : s.outWeight)).reverse(), itemStyle: { color: grad(SERIES[0], 'h'), borderRadius: [8, 0, 0, 8] }, barMaxWidth: 14 },
      { name: stMetric === 'flights' ? 'Arrivals' : 'Inbound (destination)', type: 'bar', stack: 's', data: st.map((s: any) => (stMetric === 'flights' ? s.inFlights : s.inWeight)).reverse(), itemStyle: { color: grad(SERIES[1], 'h'), borderRadius: [0, 8, 8, 0] }, barMaxWidth: 14 },
    ],
  };
  return (
    <div>
      <div className="grid grid-cols-1 gap-3 min-[460px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <KpiCard label="Flight frequency" value={fmtInt(k.flights)} delta={m?.flights} info="Distinct flight_no + flown_date + origin + destination carrying cargo" />
        <KpiCard label="Flown weight per flight" value={fmtKg(k.cwPerFlight)} delta={m?.cwPerFlight} />
        <KpiCard label="Flown leg weight" value={fmtKg(k.flownWeight)} delta={m?.flownWeight} />
        <KpiCard label="Active stations" value={fmtInt(data.stationCount)} />
        <KpiCard label="Flight numbers" value={fmtInt(data.flightNumberCount)} sub={<span>A320 & ATR</span>} />
      </div>
      <SectionTitle>Flight trends</SectionTitle>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card title="Flight Frequency & Cargo per Flight" subtitle="Interactive combo (two aligned panels, one scale each) · daily">
          <EChart id="fl-combo" title="Flight frequency and cargo per flight" option={comboStacked(data.daily, 'flights', 'cwPerFlight', shortDate)} height={300} />
        </Card>
        <Card title="Aircraft Type Distribution" subtitle="Flown leg weight by aircraft type">
          <EChart option={donut(data.acType, 'flownWeight')} height={170} onClick={(p) => p.data?.key && openDrill({ kind: 'acType', key: p.data.key })} />
          <div className="scroll-x"><table className="mt-2 w-full text-[11.5px]"><thead className="text-ink-2"><tr><th className="text-left">Type</th><th className="text-right">Flights</th><th className="text-right">kg/flight</th><th className="text-right">AWB</th></tr></thead>
            <tbody>{data.acType.map((a: any) => <tr key={a.key} className="border-t border-line"><td className="py-0.5 font-medium">{a.key}</td><td className="text-right tabular-nums">{fmtInt(a.flights)}</td><td className="text-right tabular-nums">{fmtKg(a.cwPerFlight)}</td><td className="text-right tabular-nums">{fmtInt(a.awb)}</td></tr>)}</tbody></table></div>
        </Card>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card title="Cargo per Flight Distribution" subtitle="Number of flight legs by flown kg band"><EChart option={columnBars(data.cwPerFlightHistogram, 'flights' as any)} height={230} /></Card>
        <Card title="Weekday Pattern" subtitle="Flight legs by day of week"><EChart option={columnBars(data.weekday, 'flights')} height={230} /></Card>
        <Card title="Monthly Comparison"><MonthlyCompare rows={data.monthly} /></Card>
      </div>
      <SectionTitle>Station performance</SectionTitle>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card title="Station Ranking — Origin vs Destination" subtitle="Outbound (as leg origin) and inbound (as leg destination) · click a bar"
          actions={<Segmented size="xs" value={stMetric} onChange={setStMetric} options={[{ value: 'totalWeight', label: 'Weight' }, { value: 'flights', label: 'Flights' }]} />}>
          <EChart id="fl-stations" title="Station ranking" option={stationOption} height={440} onClick={(p) => openDrill({ kind: 'airport', key: st[st.length - 1 - p.dataIndex].key })} />
        </Card>
        <Card title="Station table" bodyClass="max-h-[460px] overflow-auto">
          <table className="w-full text-[11.5px]" data-testid="station-table"><thead className="sticky top-0 bg-white text-ink-2"><tr><th className="text-left">#</th><th className="text-left">Station</th><th className="text-right">Out</th><th className="text-right">In</th><th className="text-right">Dep.</th><th className="text-right">Arr.</th></tr></thead>
            <tbody>{data.stations.map((s: any, i: number) => (
              <tr key={s.key} className="cursor-pointer border-t border-line hover:bg-brand-mint/40" onClick={() => openDrill({ kind: 'airport', key: s.key })}>
                <td className="py-1 text-ink-2">{i + 1}</td><td className="font-medium">{s.key} <span className="font-normal text-ink-2">{s.city}</span></td><td className="text-right tabular-nums">{fmtKg(s.outWeight)}</td><td className="text-right tabular-nums">{fmtKg(s.inWeight)}</td><td className="text-right tabular-nums">{fmtInt(s.outFlights)}</td><td className="text-right tabular-nums">{fmtInt(s.inFlights)}</td></tr>))}</tbody></table>
        </Card>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Top Flight Numbers by Frequency" subtitle="Flight legs operated with cargo"><RankChart rows={data.topFlightsByFrequency} metric="flights" kind="flight" labelWidth={70} secondary="flownWeight" rowHeight={22} /></Card>
        <Card title="Station Monthly Comparison" subtitle="Outbound flown weight, top 10 origin stations">
          {data.periods.length > 1 ? <>
            <EChart option={periodBars(data.stationMonthly, data.periods, 'flownWeight')} height={260} onClick={(p) => openDrill({ kind: 'airport', key: data.stationMonthly[p.dataIndex].key })} />
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-2">{data.stationMonthly.map((s: any) => <span key={s.key}>{s.key}: <b className={s.mom?.flownWeight < 0 ? 'text-danger' : 'text-brand-600'}>{fmtPct(s.mom?.flownWeight)}</b></span>)}</div>
          </> : <Notice>Select two or more months to compare stations.</Notice>}
        </Card>
      </div>
      <p className="mt-3 text-[11px] text-ink-2">{METRIC_LABEL.flights}: only flights that carried cargo appear in the source; route utilization (load factor) requires capacity data that is not in the uploaded datasets.</p>
    </div>
  );
}
