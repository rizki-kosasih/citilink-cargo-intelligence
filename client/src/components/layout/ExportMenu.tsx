import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, FileSpreadsheet, FileText, FileType2, Loader2 } from 'lucide-react';
import { useApp } from '../../lib/store';
import { compactFilters, downloadPost } from '../../lib/api';
import { NAV } from './Sidebar';

export default function ExportMenu() {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  // The panel is portalled to <body> with a fixed position, so headers, filter bars, glass cards
  // or the globe canvas on any page can never paint over it.
  const place = () => { const r = ref.current?.getBoundingClientRect(); if (r) setPos({ top: r.bottom + 8, right: Math.max(8, window.innerWidth - r.right) }); };
  useLayoutEffect(() => { if (open) place(); }, [open]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { const t = e.target as Node; if (!ref.current?.contains(t) && !panelRef.current?.contains(t)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('resize', place); window.addEventListener('scroll', place, true);
    document.addEventListener('mousedown', onDown); window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); document.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey); };
  }, [open]);
  const filters = useApp((s) => s.filters);
  const meta = useApp((s) => s.meta);
  const page = useApp((s) => s.page);
  const notify = useApp((s) => s.notify);
  const run = async (fmt: 'csv' | 'xlsx' | 'pdf', mode: 'view' | 'full') => {
    setBusy(`${fmt}-${mode}`);
    try {
      const f = compactFilters(filters);
      if (fmt === 'pdf') {
        const { buildPdfReport } = await import('../../pdf/report');
        const name = await buildPdfReport({ mode, filters: f, meta: meta!, pageTitle: NAV.find((n) => n.id === page)?.label || '' });
        notify(`PDF report generated: ${name}`);
      } else {
        const r = await downloadPost(`/api/export/${fmt}`, { filters: f, mode }, `citilink_cargo.${fmt}`);
        notify(`${fmt.toUpperCase()} exported: ${r.name} (${(r.size / 1024 / 1024).toFixed(2)} MB)`);
      }
      setOpen(false);
    } catch (e: any) { notify(e.message || 'Export failed', 'err'); } finally { setBusy(null); }
  };
  const Item = ({ fmt, mode, icon, label, desc }: { fmt: 'csv' | 'xlsx' | 'pdf'; mode: 'view' | 'full'; icon: any; label: string; desc: string }) => {
    const Icon = icon;
    const b = busy === `${fmt}-${mode}`;
    return (
      <button onClick={() => run(fmt, mode)} disabled={!!busy} data-export={`${fmt}-${mode}`} className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-surface-2 disabled:opacity-60">
        {b ? <Loader2 size={16} className="mt-0.5 animate-spin text-brand" /> : <Icon size={16} className="mt-0.5 text-brand" />}
        <span><span className="block text-[12.5px] font-medium text-ink">{label}</span><span className="block text-[11px] text-ink-2">{desc}</span></span>
      </button>
    );
  };
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(!open)} className="flex h-9 items-center gap-1.5 rounded-full bg-brand-grad px-4 text-[12px] font-semibold text-white shadow-glow transition hover:brightness-105" data-testid="export-button" aria-haspopup="menu" aria-expanded={open}>
        {busy ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}Export
      </button>
      {open && pos && createPortal(
        <div ref={panelRef} role="menu" data-testid="export-menu" style={{ position: 'fixed', top: pos.top, right: pos.right, maxHeight: `calc(100vh - ${pos.top + 12}px)` }}
          className="fade-in z-[95] w-80 max-w-[calc(100vw-1rem)] overflow-auto rounded-2xl border border-line bg-white p-2 shadow-pop">
          <div className="px-2.5 pb-1 pt-1 text-[10.5px] font-bold uppercase tracking-wider text-ink-2">Current view (active filters)</div>
          <Item fmt="pdf" mode="view" icon={FileType2} label="PDF management report" desc="Logo, KPIs, charts, globe, AI insights, tables" />
          <Item fmt="xlsx" mode="view" icon={FileSpreadsheet} label="Excel workbook" desc="10 analysis worksheets + detailed records" />
          <Item fmt="csv" mode="view" icon={FileText} label="CSV detailed records" desc="Filtered flight-leg records" />
          <div className="mt-1 border-t border-line px-2.5 pb-1 pt-2 text-[10.5px] font-bold uppercase tracking-wider text-ink-2">Full dataset (all active data)</div>
          <Item fmt="pdf" mode="full" icon={FileType2} label="PDF management report" desc="All periods & categories" />
          <Item fmt="xlsx" mode="full" icon={FileSpreadsheet} label="Excel workbook" desc="Includes excluded/invalid records sheet" />
          <Item fmt="csv" mode="full" icon={FileText} label="CSV all records" desc="All analytic records of active datasets" />
        </div>,
        document.body,
      )}
    </div>
  );
}
