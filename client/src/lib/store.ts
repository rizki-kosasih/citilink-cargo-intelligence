import { create } from 'zustand';
import { useEffect, useRef, useState } from 'react';
import type { DrillKind, Filters, Meta } from './types';
import { compactFilters, getJson, postJson } from './api';
import { getWeightUnit, setWeightUnitValue, type WeightUnit } from './format';

export const EMPTY_FILTERS: Filters = {
  periods: [], datasetIds: [], dateFrom: null, dateTo: null, scope: 'ALL', statusRoute: [], origin: [], destination: [], route: [], sector: [],
  routeType: [], agent: [], flightNo: [], commodity: [], product: [], acType: [], agentType: [], airport: [],
};

export type PageId = 'home' | 'network' | 'flights' | 'agents' | 'commodity' | 'revenue' | 'data';
const PAGES: PageId[] = ['home', 'network', 'flights', 'agents', 'commodity', 'revenue', 'data'];
export type QualityProfile = 'high' | 'balanced' | 'performance';

interface DrillState { kind: DrillKind; key: string; title?: string }
export interface GlobeSelection { type: 'segment' | 'airport' | 'route'; id: string; from?: string; to?: string; path?: string[][]; label?: string; airport?: string }

interface AppState {
  page: PageId;
  setPage: (p: PageId) => void;
  meta: Meta | null;
  metaError: string | null;
  loadMeta: () => Promise<void>;
  filters: Filters;
  setFilter: <K extends keyof Filters>(k: K, v: Filters[K]) => void;
  setFilters: (f: Partial<Filters>) => void;
  resetFilters: () => void;
  currency: 'IDR' | 'USD';
  setCurrency: (c: 'IDR' | 'USD') => void;
  weightUnit: WeightUnit;
  setWeightUnit: (u: WeightUnit) => void;
  navOpen: boolean;
  /** Floating AI Cargo Analyst panel (bottom-right). */
  aiOpen: boolean;
  setAiOpen: (o: boolean) => void;
  setNavOpen: (o: boolean) => void;
  drill: DrillState | null;
  openDrill: (d: DrillState) => void;
  closeDrill: () => void;
  globeSel: GlobeSelection | null;
  setGlobeSel: (s: GlobeSelection | null) => void;
  quality: QualityProfile;
  setQuality: (q: QualityProfile) => void;
  toast: { text: string; tone: 'ok' | 'err' } | null;
  notify: (text: string, tone?: 'ok' | 'err') => void;
}

const savedQuality = (() => { try { return localStorage.getItem('cci.quality') as QualityProfile | null; } catch { return null; } })();
const initialHash = location.hash.replace('#/', '');
const initialPage: PageId = PAGES.includes(initialHash as PageId) ? (initialHash as PageId) : 'home';
if (initialHash === 'ai') { try { history.replaceState(null, '', '#/home'); } catch { /* ignore */ } }

export const useApp = create<AppState>((set, get) => ({
  page: initialPage,
  setPage: (p) => { location.hash = `/${p}`; set({ page: p, navOpen: false }); },
  meta: null,
  metaError: null,
  loadMeta: async () => {
    try { set({ meta: await getJson('/api/meta'), metaError: null }); } catch (e: any) { set({ metaError: e.message }); }
  },
  filters: EMPTY_FILTERS,
  setFilter: (k, v) => set({ filters: { ...get().filters, [k]: v } }),
  setFilters: (f) => set({ filters: { ...get().filters, ...f } }),
  resetFilters: () => set({ filters: EMPTY_FILTERS }),
  currency: 'IDR',
  setCurrency: (c) => set({ currency: c }),
  weightUnit: getWeightUnit(),
  setWeightUnit: (u) => { setWeightUnitValue(u); set({ weightUnit: u }); },
  navOpen: false,
  aiOpen: initialHash === 'ai',
  setAiOpen: (o) => set({ aiOpen: o }),
  setNavOpen: (o) => set({ navOpen: o }),
  drill: null,
  openDrill: (d) => set({ drill: d }),
  closeDrill: () => set({ drill: null }),
  globeSel: null,
  setGlobeSel: (s) => set({ globeSel: s }),
  quality: savedQuality || 'balanced',
  setQuality: (q) => { try { localStorage.setItem('cci.quality', q); } catch { /* ignore */ } set({ quality: q }); },
  toast: null,
  notify: (text, tone = 'ok') => { set({ toast: { text, tone } }); setTimeout(() => set({ toast: null }), 4200); },
}));

window.addEventListener('hashchange', () => {
  const h = location.hash.replace('#/', '');
  // legacy #/ai links open the floating AI assistant on top of the current module
  if (h === 'ai') { useApp.setState({ aiOpen: true }); history.replaceState(null, '', `#/${useApp.getState().page}`); return; }
  if (PAGES.includes(h as PageId) && h !== useApp.getState().page) useApp.setState({ page: h as PageId });
});

const cache = new Map<string, any>();
/** Fetches a server payload for the current global filters (plus optional extras). */
export function usePayload<T = any>(url: string | null, extra: Record<string, unknown> = {}, deps: unknown[] = []) {
  const filters = useApp((s) => s.filters);
  const version = useApp((s) => s.meta?.version);
  const [state, setState] = useState<{ data: T | null; loading: boolean; error: string | null }>({ data: null, loading: !!url, error: null });
  const req = useRef(0);
  const body = { filters: compactFilters(filters), ...extra };
  const key = url ? `${version}|${url}|${JSON.stringify(body)}` : '';
  useEffect(() => {
    if (!url) return;
    const id = ++req.current;
    if (cache.has(key)) { setState({ data: cache.get(key), loading: false, error: null }); return; }
    setState((s) => ({ data: s.data, loading: true, error: null }));
    postJson(url, body)
      .then((d) => { if (cache.size > 60) cache.clear(); cache.set(key, d); if (id === req.current) setState({ data: d, loading: false, error: null }); })
      .catch((e) => { if (id === req.current) setState((s) => ({ data: s.data, loading: false, error: e.message })); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ...deps]);
  return state;
}
export const clearPayloadCache = () => cache.clear();
