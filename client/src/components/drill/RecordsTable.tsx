import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { ChevronLeft, ChevronRight, Search, FileSpreadsheet, FileText, ArrowUpDown } from 'lucide-react';
import { postJson, downloadPost } from '../../lib/api';
import { useApp } from '../../lib/store';
import { Spinner } from '../ui';
import { fmtNum } from '../../lib/format';

const SHOW = ['dataset', 'srcRow', 'awb', 'date', 'flight', 'ac', 'sector', 'route', 'routeType', 'statusRoute', 'agent', 'product', 'commodity', 'pieces', 'cw', 'awbW', 'rev', 'itinerary'];
const NUM = new Set(['srcRow', 'pieces', 'cw', 'awbW', 'rev', 'revUsd', 'rate', 'discount']);

export default function RecordsTable({ filters, pageSize = 20, title = 'Underlying records' }: { filters: Record<string, unknown>; pageSize?: number; title?: string }) {
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState({ key: 'date', dir: 'desc' as 'asc' | 'desc' });
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const notify = useApp((s) => s.notify);
  const fk = JSON.stringify(filters);
  useEffect(() => { setPage(1); }, [fk, search]);
  useEffect(() => {
    setLoading(true);
    postJson('/api/records', { filters, page, pageSize, sort: sort.key, dir: sort.dir, search }).then(setData).catch((e) => notify(e.message, 'err')).finally(() => setLoading(false));
  }, [fk, page, sort, search, pageSize]);
  const cols = (data?.columns || []).filter((c: any) => SHOW.includes(c.key));
  const pages = data ? Math.max(1, Math.ceil(data.total / pageSize)) : 1;
  const exp = async (fmt: 'csv' | 'xlsx') => { try { const r = await downloadPost(`/api/export/${fmt}`, { filters, mode: 'view' }, `records.${fmt}`); notify(`Exported ${r.name}`); } catch (e: any) { notify(e.message, 'err'); } };
  return (
    <div className="rounded-2xl border border-line bg-white" data-testid="records-table">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
        <div className="text-[12.5px] font-semibold text-ink">{title} <span className="font-normal text-ink-2">· {data ? fmtNum(data.total, 0) : '…'} flight-leg records</span></div>
        <div className="flex items-center gap-1.5">
          <form onSubmit={(e) => { e.preventDefault(); setSearch(q); }} className="flex h-7 items-center gap-1 rounded-xl border border-line px-2">
            <Search size={12} className="text-ink-2" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="AWB, flight, agent, route" className="w-40 bg-transparent text-[11.5px] outline-none" />
          </form>
          <button onClick={() => exp('csv')} className="flex h-7 items-center gap-1 rounded-xl border border-line px-2 text-[11.5px] text-ink hover:border-brand/40"><FileText size={12} />CSV</button>
          <button onClick={() => exp('xlsx')} className="flex h-7 items-center gap-1 rounded-xl border border-line px-2 text-[11.5px] text-ink hover:border-brand/40"><FileSpreadsheet size={12} />XLSX</button>
        </div>
      </div>
      <div className="max-h-[420px] overflow-auto">
        {!data && loading ? <Spinner /> : (
          <table className="w-full min-w-[1100px] text-[11px]">
            <thead className="sticky top-0 z-10 bg-surface-2 text-ink-2">
              <tr>{cols.map((c: any) => (
                <th key={c.key} className={clsx('cursor-pointer whitespace-nowrap px-2 py-1.5 font-semibold hover:text-ink', NUM.has(c.key) ? 'text-right' : 'text-left')} onClick={() => setSort({ key: c.key, dir: sort.key === c.key && sort.dir === 'desc' ? 'asc' : 'desc' })}>
                  <span className="inline-flex items-center gap-1">{c.label}{sort.key === c.key && <ArrowUpDown size={10} />}</span>
                </th>))}</tr>
            </thead>
            <tbody className={clsx(loading && 'opacity-50')}>
              {data?.rows.map((r: any, i: number) => (
                <tr key={i} className="border-t border-line/70 hover:bg-brand-mint/30">
                  {cols.map((c: any) => <td key={c.key} className={clsx('whitespace-nowrap px-2 py-1 text-ink', NUM.has(c.key) && 'text-right tabular-nums')} title={String(r[c.key] ?? '')}>{NUM.has(c.key) && r[c.key] !== null ? fmtNum(r[c.key], c.key === 'rev' || c.key === 'srcRow' || c.key === 'pieces' ? 0 : 2) : String(r[c.key] ?? '—').slice(0, 42)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div className="flex items-center justify-between border-t border-line px-3 py-1.5 text-[11px] text-ink-2">
        <span>Source row = Excel row number in the original workbook (traceability).</span>
        <div className="flex items-center gap-1">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="rounded p-1 hover:bg-surface-2 disabled:opacity-40"><ChevronLeft size={14} /></button>
          <span>Page {page} / {pages}</span>
          <button disabled={page >= pages} onClick={() => setPage(page + 1)} className="rounded p-1 hover:bg-surface-2 disabled:opacity-40"><ChevronRight size={14} /></button>
        </div>
      </div>
    </div>
  );
}
