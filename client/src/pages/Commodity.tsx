import { useApp, usePayload } from '../lib/store';
import { Card, Spinner, Notice, SectionTitle, KpiCard, Badge } from '../components/ui';
import { useMoney } from '../components/shared';
import EChart from '../components/charts/EChart';
import RankChart from '../components/charts/RankChart';
import { donut, heatmap, periodBars } from '../components/charts/options';
import { INK2, SERIES, OTHER, GRID, INK, grad, axisCommon } from '../lib/chartTheme';
import { fmtInt, fmtKg, fmtPct, periodLabel, statusRouteLabel } from '../lib/format';

export default function Commodity() {
  const { data, error } = usePayload<any>('/api/module/commodity');
  const openDrill = useApp((s) => s.openDrill);
  const money = useMoney();
  if (error) return <Notice tone="warn">{error}</Notice>;
  if (!data) return <Spinner />;
  const k = data.kpi.current;
  // Product mix by source Status Route as 100% bars (shares, single axis)
  const products = data.products.slice(0, 7).map((p: any) => p.key);
  const scopes = ['DOM1', 'DOM2', 'INTERNATIONAL'];
  const tot = Object.fromEntries(scopes.map((s) => [s, data.statusRouteMix.filter((x: any) => x.key.startsWith(s + '|')).reduce((a: number, x: any) => a + x.shipmentWeight, 0)]));
  const mixOption = {
    grid: { left: 8, right: 12, top: 30, bottom: 4, containLabel: true },
    legend: { top: 0, type: 'scroll', icon: 'circle', textStyle: { color: INK2, fontSize: 10.5 }, itemWidth: 9, itemHeight: 9 },
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow', shadowStyle: { color: 'rgba(120,138,160,.08)' } }, valueFormatter: (v: number) => fmtPct(v, false) },
    xAxis: { type: 'value', max: 100, ...axisCommon, axisLabel: { color: INK2, formatter: '{value}%' } },
    yAxis: { type: 'category', data: scopes.map(statusRouteLabel), ...axisCommon, splitLine: { show: false }, axisLine: { show: false }, axisLabel: { color: INK, fontWeight: 500 } },
    series: [...products, 'Other'].map((p: string, i: number) => ({
      name: p, type: 'bar', stack: 'x', barMaxWidth: 34, itemStyle: { color: grad(p === 'Other' ? OTHER : SERIES[i % SERIES.length], 'h'), borderColor: '#fff', borderWidth: 2, borderRadius: 6 },
      data: scopes.map((s) => {
        const v = p === 'Other' ? data.statusRouteMix.filter((x: any) => x.key.startsWith(s + '|') && !products.includes(x.key.split('|')[1])).reduce((a: number, x: any) => a + x.shipmentWeight, 0) : data.statusRouteMix.find((x: any) => x.key === `${s}|${p}`)?.shipmentWeight || 0;
        return tot[s] ? Math.round((v / tot[s]) * 1000) / 10 : 0;
      }),
    })),
  };
  return (
    <div>
      <div className="grid grid-cols-1 gap-3 min-[460px]:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Products" value={fmtInt(data.products.length)} />
        <KpiCard label="Commodity codes" value={fmtInt(data.commodityCount)} />
        <KpiCard label="Shipment weight" value={fmtKg(k.shipmentWeight)} delta={data.kpi.comparison?.mom.shipmentWeight} />
        <KpiCard label="Largest product" value={data.products[0]?.key || 'N/A'} sub={<span>{fmtPct((data.products[0]?.shipmentWeight / k.shipmentWeight) * 100, false)} of weight</span>} />
      </div>
      <SectionTitle>Commodity distribution</SectionTitle>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Commodity Distribution (product)" subtitle="Shipment weight">
          <EChart id="cm-products" title="Product distribution" option={donut(data.products, 'shipmentWeight')} height={230} onClick={(p) => p.data?.key && p.data.key !== '__other' && openDrill({ kind: 'product', key: p.data.key })} />
        </Card>
        <Card title="Commodity Ranking" subtitle="Top 20 commodity codes by shipment weight" className="lg:col-span-2" bodyClass="max-h-[300px] overflow-auto">
          <RankChart id="cm-rank" title="Commodity ranking" rows={data.commodities} metric="shipmentWeight" kind="commodity" labelWidth={220} secondary="awb" rowHeight={21} />
        </Card>
        <Card title="Revenue by Commodity" subtitle="Top 15 commodity codes" className="lg:col-span-2"><RankChart rows={data.revenueByCommodity} metric={money.revKey} kind="commodity" labelWidth={220} secondary="shipmentWeight" rowHeight={22} /></Card>
        <Card title="Commodity Mix by Status Route" subtitle="Share of shipment weight within each source category"><EChart option={mixOption} height={260} /></Card>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Commodity by Route" subtitle="Products × top 10 O&D routes (shipment weight)">
          <EChart option={heatmap({ rows: data.commodityByRoute.rows, cols: data.commodityByRoute.cols, cells: data.commodityByRoute.cells }, 'shipmentWeight', 10)} height={340} onClick={(p) => openDrill({ kind: 'product', key: data.commodityByRoute.rows[p.value[1]] })} />
        </Card>
        <Card title="Monthly Commodity Trends" subtitle={data.periods.length > 1 ? 'Shipment weight per product and month' : 'Select two or more months'}>
          {data.periods.length > 1 ? <>
            <EChart id="cm-monthly" title="Monthly commodity trends" option={periodBars(data.monthlyProducts.slice(0, 8), data.periods, 'shipmentWeight')} height={260} onClick={(p) => openDrill({ kind: 'product', key: data.monthlyProducts[p.dataIndex].key })} />
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-ink-2">{data.monthlyProducts.slice(0, 12).map((s: any) => <span key={s.key}>{s.key}: <b className={s.mom?.shipmentWeight < 0 ? 'text-danger' : 'text-brand-600'}>{fmtPct(s.mom?.shipmentWeight)}</b></span>)}</div>
          </> : <Notice>Only one month selected.</Notice>}
        </Card>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Crown Performance" subtitle="Not calculated — definition not verified">
          <Notice tone="warn">{data.crown.message}</Notice>
          {data.crown.crownRows && <div className="mt-2 text-[12px] text-ink">Raw source count: <b>{fmtInt(data.crown.crownRows.records)}</b> leg records with promo_code = CROWN ({fmtKg(data.crown.crownRows.shipmentWeight)}, {fmtInt(data.crown.crownRows.awb)} AWB). <Badge tone="amber">Unverified definition</Badge></div>}
        </Card>
        <Card title="Promo code categories (source field)" subtitle={data.promoCodes.periodsWithData.length ? `Available only for ${data.promoCodes.periodsWithData.map(periodLabel).join(', ')}` : 'Not present in the selected datasets'}>
          <div className="scroll-x"><table className="w-full text-[11.5px]"><thead className="text-ink-2"><tr><th className="text-left">promo_code</th><th className="text-right">Records</th><th className="text-right">AWB</th><th className="text-right">Shipment wt</th><th className="text-right">Revenue</th></tr></thead>
            <tbody>{data.promoCodes.rows.map((r: any) => <tr key={r.key} className="border-t border-line"><td className="py-0.5 font-medium">{r.key}</td><td className="text-right">{fmtInt(r.records)}</td><td className="text-right">{fmtInt(r.awb)}</td><td className="text-right">{fmtKg(r.shipmentWeight)}</td><td className="text-right">{money.fmt(r.revenue, r.revenueUsd)}</td></tr>)}</tbody></table></div>
        </Card>
      </div>
    </div>
  );
}
