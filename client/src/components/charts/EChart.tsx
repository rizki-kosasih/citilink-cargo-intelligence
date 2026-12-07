import { useEffect, useRef, useState } from 'react';
import * as echarts from 'echarts/core';
import { BarChart, LineChart, PieChart, HeatmapChart, TreemapChart, ScatterChart } from 'echarts/charts';
import { GridComponent, TooltipComponent, LegendComponent, VisualMapComponent, DataZoomComponent, MarkLineComponent, TitleComponent, DatasetComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { baseTextStyle, tooltipBase } from '../../lib/chartTheme';

echarts.use([BarChart, LineChart, PieChart, HeatmapChart, TreemapChart, ScatterChart, GridComponent, TooltipComponent, LegendComponent, VisualMapComponent, DataZoomComponent, MarkLineComponent, TitleComponent, DatasetComponent, CanvasRenderer]);

/** Registry so the PDF report can capture the charts currently on screen. */
export const chartRegistry = new Map<string, { inst: echarts.ECharts; title: string }>();

type Bucket = 'wide' | 'narrow';
const bucketOf = (w: number): Bucket => (w < 460 ? 'narrow' : 'wide');

/** Responsive tweaks applied on narrow containers (phones / small tablets) without touching the option builders. */
function adapt(option: any, bucket: Bucket, width: number) {
  if (bucket === 'wide' || !option) return option;
  const o = { ...option };
  const series = Array.isArray(o.series) ? o.series : [];
  if (series[0]?.type === 'pie') {
    o.legend = { ...(o.legend || {}), orient: 'horizontal', type: 'scroll', left: 'center', right: 'auto', top: 'auto', bottom: 0 };
    o.series = series.map((s: any, i: number) => (i === 0 ? { ...s, center: ['50%', '40%'], radius: ['50%', '70%'] } : s));
  }
  if (o.yAxis && !Array.isArray(o.yAxis) && o.yAxis.type === 'category' && o.yAxis.axisLabel?.width) {
    o.yAxis = { ...o.yAxis, axisLabel: { ...o.yAxis.axisLabel, width: Math.max(52, Math.min(o.yAxis.axisLabel.width, Math.round(width * 0.3))) } };
    if (o.grid && !Array.isArray(o.grid) && o.grid.right > 100) o.grid = { ...o.grid, right: 112 };
  }
  return o;
}

interface Props {
  option: any;
  height?: number | string;
  onClick?: (p: any) => void;
  id?: string;
  title?: string;
  className?: string;
}
export default function EChart({ option, height = 280, onClick, id, title, className }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const inst = useRef<echarts.ECharts | null>(null);
  const clickRef = useRef(onClick);
  clickRef.current = onClick;
  const [bucket, setBucket] = useState<Bucket>('wide');
  const [width, setWidth] = useState(800);
  useEffect(() => {
    if (!el.current) return;
    const c = echarts.init(el.current, undefined, { renderer: 'canvas' });
    inst.current = c;
    c.on('click', (p) => clickRef.current?.(p));
    const ro = new ResizeObserver(() => { c.resize(); const w = el.current?.clientWidth || 800; setWidth(Math.round(w / 20) * 20); setBucket(bucketOf(w)); });
    ro.observe(el.current);
    return () => { ro.disconnect(); if (id) chartRegistry.delete(id); c.dispose(); inst.current = null; };
  }, []);
  useEffect(() => {
    if (!inst.current) return;
    const opt = adapt(option, bucket, width);
    inst.current.setOption({ animationDuration: 700, animationEasing: 'cubicOut', textStyle: baseTextStyle, tooltip: { ...tooltipBase, ...(opt.tooltip || {}) }, ...opt }, true);
    if (opt.tooltip) inst.current.setOption({ tooltip: { ...tooltipBase, ...opt.tooltip } });
    if (id) chartRegistry.set(id, { inst: inst.current, title: title || id });
  }, [option, id, title, bucket, width]);
  const isPie = option?.series?.[0]?.type === 'pie';
  const h = typeof height === 'number' && isPie && bucket === 'narrow' ? height + 56 : height;
  return <div ref={el} className={className} style={{ height: h, width: '100%', cursor: onClick ? 'pointer' : 'default' }} />;
}
