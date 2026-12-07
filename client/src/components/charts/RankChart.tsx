import EChart from './EChart';
import { rankBars, MetricKey } from './options';
import { useApp } from '../../lib/store';
import type { DrillKind } from '../../lib/types';
import { Empty } from '../ui';

/** Ranked bars whose bars open the drill-down drawer. */
export default function RankChart({ rows, metric, kind, id, title, labelWidth, secondary, color, rowHeight = 26 }: { rows: any[]; metric: MetricKey; kind?: DrillKind; id?: string; title?: string; labelWidth?: number; secondary?: MetricKey; color?: string; rowHeight?: number }) {
  const openDrill = useApp((s) => s.openDrill);
  if (!rows?.length) return <Empty />;
  return (
    <EChart id={id} title={title} option={rankBars(rows, metric, { labelWidth, secondary, color })} height={Math.max(110, rows.length * rowHeight + 12)}
      onClick={kind ? (p) => { const r = rows[rows.length - 1 - p.dataIndex]; if (r) openDrill({ kind, key: r.key }); } : undefined} />
  );
}
