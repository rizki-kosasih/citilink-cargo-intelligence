import clsx from 'clsx';
import { LayoutDashboard, Globe2, PlaneTakeoff, Users, Package, Wallet, Sparkles, Database, X } from 'lucide-react';
import { useApp, type PageId } from '../../lib/store';
import { fmtInt, periodsLabel } from '../../lib/format';

export const NAV: { id: PageId; n: string; label: string; icon: any; desc: string }[] = [
  { id: 'home', n: '01', label: 'Executive Home', icon: LayoutDashboard, desc: 'Centralized overview of Citilink cargo performance' },
  { id: 'network', n: '02', label: 'Network & Route', icon: Globe2, desc: 'Routes, sectors, direct vs transshipment on the 3D globe' },
  { id: 'flights', n: '03', label: 'Flight & Station', icon: PlaneTakeoff, desc: 'Flight frequency, cargo per flight, aircraft and stations' },
  { id: 'agents', n: '04', label: 'Agent & Sales', icon: Users, desc: 'Agent performance, contribution, growth and ranking' },
  { id: 'commodity', n: '05', label: 'Cargo & Commodity', icon: Package, desc: 'Products, commodities, mix and trends' },
  { id: 'revenue', n: '06', label: 'Revenue & Financial', icon: Wallet, desc: 'Revenue, yield, currency and growth' },
  { id: 'data', n: '07', label: 'Data Management', icon: Database, desc: 'Upload, validate, classify and manage datasets' },
];

export default function Sidebar() {
  const page = useApp((s) => s.page);
  const setPage = useApp((s) => s.setPage);
  const meta = useApp((s) => s.meta);
  const navOpen = useApp((s) => s.navOpen);
  const setNavOpen = useApp((s) => s.setNavOpen);
  const active = meta?.datasets.filter((d) => d.status === 'ACTIVE') || [];
  return (
    <>
      {/* mobile / tablet: dimmed backdrop behind the slide-in menu */}
      <div className={clsx('fixed inset-0 z-[65] bg-night/40 backdrop-blur-sm transition-opacity lg:hidden', navOpen ? 'opacity-100' : 'pointer-events-none opacity-0')} onClick={() => setNavOpen(false)} />
      <aside className={clsx('fixed inset-y-0 left-0 z-[70] w-[272px] max-w-[86vw] p-3 transition-transform duration-300 lg:sticky lg:top-0 lg:z-auto lg:h-screen lg:w-[256px] lg:max-w-none lg:shrink-0 lg:translate-x-0', navOpen ? 'translate-x-0' : '-translate-x-full')}>
        <div className="flex h-full flex-col rounded-[26px] bg-white shadow-card ring-1 ring-white">
          <div className="relative px-5 pb-3 pt-5">
            {/* transparent HD logo — sits directly on the sidebar surface, no tile behind it */}
            <img src="/brand/citilink-logo.png" alt="Citilink — Garuda Indonesia Group" width={2400} height={742} decoding="async" className="block h-auto w-[172px] select-none" draggable={false} />
            <div className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-brand-mint px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.14em] text-brand-600">
              <span className="h-1.5 w-1.5 rounded-full bg-brand" />Cargo Intelligence
            </div>
            <button onClick={() => setNavOpen(false)} className="absolute right-3 top-3 rounded-full p-1.5 text-ink-2 hover:bg-surface-2 lg:hidden" aria-label="Close menu"><X size={18} /></button>
          </div>
          <nav className="thin-scroll flex-1 space-y-1 overflow-y-auto px-3 pb-3 pt-1">
            {NAV.map((n) => {
              const Icon = n.icon;
              const on = page === n.id;
              return (
                <button key={n.id} onClick={() => setPage(n.id)} title={n.desc} data-nav={n.id}
                  className={clsx('group flex w-full items-center gap-3 rounded-full px-3 py-2.5 text-left text-[12.5px] font-semibold transition',
                    on ? 'bg-night text-white shadow-lg shadow-night/20' : 'text-ink hover:bg-surface-2')}>
                  <span className={clsx('flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition', on ? 'bg-lime text-night' : 'bg-surface-2 text-ink-2 group-hover:bg-white group-hover:text-ink')}><Icon size={15} /></span>
                  <span className="flex-1">{n.label}</span>
                  <span className={clsx('text-[10px] tabular-nums', on ? 'text-white/60' : 'text-ink-2/60')}>{n.n}</span>
                </button>
              );
            })}
          </nav>
          <div className="m-3 rounded-2xl bg-gradient-to-br from-[#E4F8EE] via-white to-[#E6EDFF] p-3 text-[11px] text-ink-2 ring-1 ring-white">
            <div className="flex items-center gap-1.5 font-semibold text-ink"><span className="h-1.5 w-1.5 rounded-full bg-brand shadow-[0_0_0_3px_rgba(18,183,106,.2)]" />{active.length} active dataset{active.length === 1 ? '' : 's'}</div>
            <div className="mt-1">{meta ? `${periodsLabel(meta.periods)} · ${fmtInt(meta.records)} records` : 'Loading…'}</div>
            <button onClick={() => { useApp.getState().setAiOpen(true); setNavOpen(false); }} className="mt-1 inline-flex items-center gap-1 font-medium text-brand-600 hover:underline"><Sparkles size={11} />Citilink AI · {meta?.ai.llmEnabled ? (meta.ai.providerLabel || 'AI aktif') : 'Rule-based'}</button>
          </div>
        </div>
      </aside>
    </>
  );
}
