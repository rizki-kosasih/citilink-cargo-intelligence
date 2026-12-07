import { lazy, Suspense, useEffect, Component, ReactNode } from 'react';
import clsx from 'clsx';
import { CheckCircle2, AlertTriangle, Menu } from 'lucide-react';
import { useApp } from './lib/store';
import Sidebar, { NAV } from './components/layout/Sidebar';
import FilterBar from './components/layout/FilterBar';
import ExportMenu from './components/layout/ExportMenu';
import DrillDrawer from './components/drill/DrillDrawer';
import AIAssistant from './components/ai/AIAssistant';
import NewsTicker from './components/news/NewsTicker';
import { Segmented, Spinner } from './components/ui';

const pages = {
  home: lazy(() => import('./pages/Home')),
  network: lazy(() => import('./pages/Network')),
  flights: lazy(() => import('./pages/Flights')),
  agents: lazy(() => import('./pages/Agents')),
  commodity: lazy(() => import('./pages/Commodity')),
  revenue: lazy(() => import('./pages/Revenue')),
  data: lazy(() => import('./pages/DataManagement')),
};

class Boundary extends Component<{ children: ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) { return { err }; }
  componentDidCatch(err: Error) { console.error(err); }
  render() {
    if (this.state.err) return <div className="m-6 rounded-2xl border border-danger/30 bg-white p-5 text-[13px]"><b className="text-danger">This view failed to render.</b><div className="mt-1 text-ink-2">{this.state.err.message}</div><button className="mt-3 rounded-lg bg-brand px-3 py-1.5 text-white" onClick={() => this.setState({ err: null })}>Retry</button></div>;
    return this.props.children;
  }
}

export default function App() {
  const page = useApp((s) => s.page);
  const meta = useApp((s) => s.meta);
  const metaError = useApp((s) => s.metaError);
  const loadMeta = useApp((s) => s.loadMeta);
  const toast = useApp((s) => s.toast);
  const currency = useApp((s) => s.currency);
  const setCurrency = useApp((s) => s.setCurrency);
  const weightUnit = useApp((s) => s.weightUnit);
  const setWeightUnit = useApp((s) => s.setWeightUnit);
  const setNavOpen = useApp((s) => s.setNavOpen);
  useEffect(() => { loadMeta(); }, [loadMeta]);
  const nav = NAV.find((n) => n.id === page)!;
  const Page = pages[page];
  return (
    <div className="flex min-h-screen" data-unit={weightUnit} data-currency={currency}>
      <Sidebar />
      <main className="min-w-0 flex-1">
        <div className="relative z-40 lg:sticky lg:top-0">
          <header className="relative z-20 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 bg-white/60 px-3 py-3 backdrop-blur-xl sm:px-6 lg:bg-transparent lg:pt-5">
            <div className="flex min-w-0 items-center gap-2.5">
              <button onClick={() => setNavOpen(true)} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-night text-white shadow-md lg:hidden" aria-label="Open menu"><Menu size={18} /></button>
              <div className="min-w-0">
                <div className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-brand-600">Module {nav.n}</div>
                <h1 className="truncate text-[clamp(20px,2.4vw,28px)] font-bold leading-tight tracking-tight text-ink">{nav.label}</h1>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {<Segmented size="xs" value={weightUnit} onChange={setWeightUnit} options={[{ value: 'KG', label: 'KG' }, { value: 'TON', label: 'TON' }]} />}
              {page !== 'data' && <Segmented size="xs" value={currency} onChange={setCurrency} options={[{ value: 'IDR', label: 'IDR' }, { value: 'USD', label: 'USD' }]} />}
              <ExportMenu />
            </div>
          </header>
          {page === 'home' && <Boundary><NewsTicker /></Boundary>}
          {page !== 'data' && <FilterBar />}
        </div>
        <div className="p-3 pb-24 sm:p-6 sm:pb-28">
          {metaError && <div className="mb-4 rounded-2xl border border-danger/30 bg-white p-4 text-[13px] text-danger">Cannot reach the API server: {metaError}. Start it with <code>npm start</code>.</div>}
          {!meta && !metaError ? <Spinner label="Loading platform…" /> : (
            <Boundary key={page}><Suspense fallback={<Spinner />}><div className="fade-in"><Page /></div></Suspense></Boundary>
          )}
        </div>
      </main>
      <Boundary><DrillDrawer /></Boundary>
      <Boundary><AIAssistant /></Boundary>
      {toast && (
        <div className={clsx('fixed bottom-5 left-1/2 z-[80] flex max-w-[92vw] -translate-x-1/2 items-center gap-2 rounded-full border bg-white px-4 py-2.5 text-[12.5px] shadow-pop', toast.tone === 'err' ? 'border-danger/30 text-danger' : 'border-brand/30 text-ink')} data-testid="toast">
          {toast.tone === 'err' ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} className="text-brand" />}{toast.text}
        </div>
      )}
    </div>
  );
}
