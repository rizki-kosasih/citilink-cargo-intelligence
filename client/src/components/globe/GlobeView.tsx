import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, ThreeEvent } from '@react-three/fiber';
import { PerformanceMonitor, useProgress } from '@react-three/drei';
import clsx from 'clsx';
import { Pause, Play, Plus, Minus, RotateCcw, Maximize2, Minimize2, Search, Layers, Gauge, X, ArrowRight, Plane, MapPin } from 'lucide-react';
import { usePayload, useApp, type QualityProfile } from '../../lib/store';
import type { GlobeAirport, GlobeData, GlobeSegment } from '../../lib/types';
import { fmtIdr, fmtInt, fmtKg, routeTypeLabel } from '../../lib/format';
import { Earth, Clouds, Atmosphere, SunRig, Coastlines } from './Earth';
import { RouteLayer } from './RouteLayer';
import { AirportLayer } from './AirportLayer';
import { CameraRig, GlobeApi } from './CameraRig';
import { PROFILES, hasWebGL, detectProfile } from './quality';

export const globeCaptureRef: { current: (() => string | null) | null } = { current: null };

type Hover = { kind: 'seg'; seg: GlobeSegment } | { kind: 'ap'; ap: GlobeAirport } | null;

function Loader() {
  const { progress, active } = useProgress();
  if (!active) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
      <div className="rounded-xl border border-line bg-white/90 px-4 py-3 text-[12px] text-ink shadow-pop backdrop-blur">
        Loading HD Earth textures… <b>{Math.round(progress)}%</b>
        <div className="mt-2 h-1 w-48 overflow-hidden rounded bg-surface-2"><div className="h-full bg-brand transition-all" style={{ width: `${progress}%` }} /></div>
      </div>
    </div>
  );
}

export default function GlobeView({ height = 560, variant = 'home' }: { height?: number | string; variant?: 'home' | 'full' }) {
  const { data, loading, error } = usePayload<GlobeData>('/api/globe');
  const quality = useApp((s) => s.quality);
  const setQuality = useApp((s) => s.setQuality);
  const globeSel = useApp((s) => s.globeSel);
  const setGlobeSel = useApp((s) => s.setGlobeSel);
  const openDrill = useApp((s) => s.openDrill);
  const profile = PROFILES[quality];
  const [dpr, setDpr] = useState(profile.dpr[1]);
  useEffect(() => setDpr(profile.dpr[1]), [profile]);
  const [autoRotate, setAutoRotate] = useState(true);
  const [layers, setLayers] = useState({ direct: true, trans: true, partner: true, airports: true, labels: true });
  const [showLayers, setShowLayers] = useState(false);
  const [fs, setFs] = useState(false);
  const [visible, setVisible] = useState(true);
  const [q, setQ] = useState('');
  const [hover, setHover] = useState<Hover>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<GlobeApi | null>(null);
  const statsRef = useRef<HTMLSpanElement | null>(null);
  const webgl = useMemo(hasWebGL, []);
  const detected = useMemo(detectProfile, []);

  useEffect(() => { globeCaptureRef.current = () => apiRef.current?.capture() ?? null; return () => { globeCaptureRef.current = null; }; }, []);
  // pause rendering when the globe is scrolled out of view (saves battery/GPU on laptops)
  useEffect(() => {
    if (!boxRef.current) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.02 });
    io.observe(boxRef.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => { const h = () => setFs(document.fullscreenElement === boxRef.current); document.addEventListener('fullscreenchange', h); return () => document.removeEventListener('fullscreenchange', h); }, []);

  const coords = useMemo(() => new Map((data?.airports || []).map((a) => [a.code, a])), [data]);
  const segments = useMemo(() => (data?.segments || []).filter((s) => (s.type === 'DIRECT' ? layers.direct : layers.trans) && (s.qg || layers.partner)), [data, layers]);
  // Airport selection is a hard filter: unrelated arcs are removed from the scene,
  // not merely dimmed. The selected airport's inbound/outbound legs remain visible.
  const visibleSegments = useMemo(() => {
    const airportCode = globeSel?.type === 'airport' ? globeSel.id : globeSel?.airport;
    if (!airportCode) return segments;
    // Once a route is chosen from the airport explorer, show only that itinerary's legs.
    if (globeSel?.type === 'route' && globeSel.path?.length) {
      const pairs = new Set(globeSel.path.map((p) => p.join('-')));
      return segments.filter((s) => pairs.has(`${s.from}-${s.to}`));
    }
    return segments.filter((s) => s.from === airportCode || s.to === airportCode);
  }, [segments, globeSel]);
  const airportsShown = useMemo(() => {
    if (!data) return [];
    const used = new Set(visibleSegments.flatMap((s) => [s.from, s.to]));
    const airportCode = globeSel?.type === 'airport' ? globeSel.id : globeSel?.airport;
    if (airportCode) used.add(airportCode);
    return data.airports.filter((a) => used.has(a.code) || (!globeSel && a.qgStation));
  }, [data, visibleSegments, globeSel]);

  // selection → highlighted segments + related airports
  const { highlight, related } = useMemo(() => {
    if (!globeSel || !data) return { highlight: null, related: null };
    let hs: GlobeSegment[] = [];
    if (globeSel.type === 'segment') hs = data.segments.filter((s) => s.id === globeSel.id || (s.from === globeSel.from && s.to === globeSel.to && s.type === data.segments.find((x) => x.id === globeSel.id)?.type));
    if (globeSel.type === 'airport') hs = data.segments.filter((s) => s.from === globeSel.id || s.to === globeSel.id);
    if (globeSel.type === 'route' && globeSel.path) { const pairs = new Set(globeSel.path.map((p) => p.join('-'))); hs = data.segments.filter((s) => pairs.has(`${s.from}-${s.to}`)); }
    const rel = new Set(hs.flatMap((s) => [s.from, s.to])); if (globeSel.type === 'airport') rel.add(globeSel.id);
    return { highlight: new Set(hs.map((s) => s.id)), related: rel };
  }, [globeSel, data]);

  // camera focus when the selection changes (also when selected from other modules)
  useEffect(() => {
    if (!globeSel || !data) return;
    const api = apiRef.current; if (!api) return;
    if (globeSel.type === 'airport') { const a = coords.get(globeSel.id); if (a) api.focusLatLon(a.lat, a.lon, 1.7); }
    else if (globeSel.type === 'segment' && globeSel.from && globeSel.to) { const a = coords.get(globeSel.from), b = coords.get(globeSel.to); if (a && b) api.focusPair(a, b); }
    else if (globeSel.type === 'route' && globeSel.path?.length) { const a = coords.get(globeSel.path[0][0]), b = coords.get(globeSel.path[globeSel.path.length - 1][1]); if (a && b) api.focusPair(a, b); }
  }, [globeSel, data, coords]);

  const moveTip = (e?: ThreeEvent<PointerEvent>) => {
    if (!e || !tipRef.current || !boxRef.current) return;
    const r = boxRef.current.getBoundingClientRect();
    tipRef.current.style.transform = `translate(${e.nativeEvent.clientX - r.left + 14}px, ${e.nativeEvent.clientY - r.top + 14}px)`;
  };
  const onHoverSeg = (s: GlobeSegment | null, e?: ThreeEvent<PointerEvent>) => { setHover((h) => (s ? (h?.kind === 'seg' && h.seg.id === s.id ? h : { kind: 'seg', seg: s }) : h?.kind === 'seg' ? null : h)); moveTip(e); document.body.style.cursor = s ? 'pointer' : ''; };
  const onHoverAp = (a: GlobeAirport | null, e?: ThreeEvent<PointerEvent>) => { setHover((h) => (a ? (h?.kind === 'ap' && h.ap.code === a.code ? h : { kind: 'ap', ap: a }) : h?.kind === 'ap' ? null : h)); moveTip(e); document.body.style.cursor = a ? 'pointer' : ''; };
  const selectSeg = (s: GlobeSegment) => setGlobeSel({ type: 'segment', id: s.id, from: s.from, to: s.to, label: `${s.from} → ${s.to}` });
  const selectAp = (a: GlobeAirport) => setGlobeSel({ type: 'airport', id: a.code, label: a.code });

  const searchOptions = useMemo(() => {
    if (!data) return [];
    const ap = data.airports.map((a) => ({ id: a.code, label: `${a.code} — ${a.city || a.name}`, kind: 'ap' as const }));
    const sg = [...new Map(data.segments.map((s) => [`${s.from}-${s.to}`, s])).values()].map((s) => ({ id: s.id, label: `${s.from}-${s.to} (${s.qg ? 'QG' : s.carrier})`, kind: 'seg' as const }));
    return [...ap, ...sg];
  }, [data]);
  const runSearch = (text: string) => {
    if (!data) return;
    const t = text.trim().toUpperCase(); if (!t) return;
    const pair = /^([A-Z0-9]{3})\s*[-–>]+\s*([A-Z0-9]{3})/.exec(t);
    if (pair) { const s = data.segments.find((x) => x.from === pair[1] && x.to === pair[2]) || data.segments.find((x) => x.from === pair[2] && x.to === pair[1]); if (s) { selectSeg(s); setQ(''); return; } }
    const a = data.airports.find((x) => x.code === t.slice(0, 3)) || data.airports.find((x) => (x.city || '').toUpperCase().includes(t) || x.name.toUpperCase().includes(t));
    if (a) { selectAp(a); setQ(''); }
  };

  const maxQ = Math.max(1, ...(data?.segments || []).filter((s) => s.qg).map((s) => s.flownWeight));
  const minQ = Math.min(...(data?.segments || []).filter((s) => s.qg).map((s) => s.flownWeight).concat([maxQ]));
  const missing = Object.keys(data?.missingCoordinates || {});
  const selSeg = globeSel?.type === 'segment' ? data?.segments.find((s) => s.id === globeSel.id) : null;
  const selAp = globeSel?.type === 'airport' ? data?.airports.find((a) => a.code === globeSel.id) : null;

  if (!webgl) {
    return (
      <div className="flex items-center justify-center rounded-xl border border-line bg-surface-2 p-8 text-center text-[13px] text-ink-2" style={{ height }}>
        <div><b className="text-ink">WebGL is not available in this browser.</b><br />The 3D globe needs hardware acceleration. Enable it in browser settings (chrome://settings → System → “Use graphics acceleration”) or use a current Chrome/Edge. All analytics remain available in the charts below.</div>
      </div>
    );
  }
  return (
    <div ref={boxRef} className={clsx('globe-panel relative min-w-0 overflow-hidden rounded-[26px] border border-white/80 shadow-card', fs && 'rounded-none')} style={{ height: fs ? '100vh' : typeof height === 'number' ? `clamp(440px, 74vh, ${height}px)` : height }} data-testid="globe">
      <Canvas key={profile.id} dpr={dpr} frameloop={visible ? 'always' : 'never'} flat
        camera={{ fov: 38, near: 0.05, far: 50, position: [0, 0, 3] }}
        gl={{ antialias: profile.antialias, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: false }}
        onCreated={({ raycaster }) => { (raycaster.params as any).Line2 = { threshold: 5 }; }}
        >
        <PerformanceMonitor bounds={() => [40, 58]} flipflops={4} onDecline={() => setDpr((d) => Math.max(profile.dpr[0], Math.round((d - 0.15) * 100) / 100))} onIncline={() => setDpr((d) => Math.min(profile.dpr[1], Math.round((d + 0.1) * 100) / 100))} />
        <SunRig />
        {/* invisible occluder: the Earth blocks picking of routes on the far side and clears selection on click */}
        <mesh onPointerMove={(e) => { e.stopPropagation(); onHoverSeg(null); onHoverAp(null); }} onClick={(e) => { e.stopPropagation(); setGlobeSel(null); }}>
          <sphereGeometry args={[1, 48, 24]} />
          <meshBasicMaterial colorWrite={false} depthWrite={false} />
        </mesh>
        <Suspense fallback={null}>
          <Earth profile={profile} />
          {profile.clouds && <Clouds profile={profile} />}
        </Suspense>
        <Atmosphere profile={profile} />
        {profile.coastlines && <Coastlines />}
        {data && <RouteLayer segments={visibleSegments} coords={coords} profile={profile} highlight={highlight} onHover={onHoverSeg} onSelect={selectSeg} />}
        {data && layers.airports && <AirportLayer key={airportsShown.length} airports={airportsShown} selected={globeSel?.type === 'airport' ? globeSel.id : globeSel?.airport || null} related={related} onHover={onHoverAp} onSelect={selectAp} showLabels={layers.labels} />}
        <CameraRig apiRef={apiRef} autoRotate={autoRotate} statsRef={statsRef} />
      </Canvas>
      <Loader />
      {(loading && !data) && <div className="absolute inset-0 flex items-center justify-center text-[12px] text-ink-2">Loading cargo network…</div>}
      {error && <div className="absolute left-3 top-3 rounded-lg bg-white px-3 py-2 text-[12px] text-danger shadow-pop">{error}</div>}

      {/* title + search */}
      <div className="pointer-events-none absolute left-3 top-3 z-20 flex max-w-[calc(100%-4.5rem)] flex-col gap-2">
        <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/70 bg-white/90 px-3.5 py-2 shadow-card backdrop-blur">
          <Search size={14} className="text-ink-2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && runSearch(q)} list="globe-search" placeholder="Find airport or route (e.g. UPG, CGK-BTH)" className="w-[min(14rem,52vw)] bg-transparent text-[12px] outline-none placeholder:text-ink-2/80" aria-label="Search airport or route" />
          <datalist id="globe-search">{searchOptions.map((o) => <option key={o.kind + o.id} value={o.label.split(' ')[0]}>{o.label}</option>)}</datalist>
        </div>
        {(selSeg || selAp) && (
          <div className="pointer-events-auto max-h-[52vh] w-[min(300px,calc(100vw-5.5rem))] overflow-auto rounded-2xl border border-white/80 bg-white/95 p-3.5 text-[12px] shadow-pop backdrop-blur" data-testid="globe-selection">
            <div className="flex items-start justify-between">
              <div className="font-semibold text-ink">
                {selSeg ? <span className="flex items-center gap-1">{selSeg.from}<ArrowRight size={13} />{selSeg.to}</span> : <span className="flex items-center gap-1"><MapPin size={13} className="text-brand" />{selAp!.code} · {selAp!.city || selAp!.name}</span>}
                <div className="text-[11px] font-normal text-ink-2">{selSeg ? `${routeTypeLabel(selSeg.type)} · ${selSeg.qg ? 'Citilink (QG) flight leg' : `Partner carrier ${selSeg.carrier} (interline leg)`}` : `${selAp!.name}, ${selAp!.countryName}`}</div>
              </div>
              <button onClick={() => setGlobeSel(null)} className="rounded p-0.5 text-ink-2 hover:bg-surface-2" aria-label="Clear selection"><X size={14} /></button>
            </div>
            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
              {selSeg && selSeg.qg && <><Stat k="Flown weight" v={fmtKg(selSeg.flownWeight)} /><Stat k="Unique AWB" v={fmtInt(selSeg.awb)} /><Stat k="Flight frequency" v={fmtInt(selSeg.flights)} /><Stat k="Revenue" v={fmtIdr(selSeg.revenue)} /></>}
              {selSeg && !selSeg.qg && <><Stat k="Connecting AWB" v={fmtInt(selSeg.awb)} /><Stat k="AWB weight" v={fmtKg(selSeg.shipmentWeight)} /></>}
              {selAp && <><Stat k="Outbound (flown)" v={fmtKg(selAp.outWeight)} /><Stat k="Inbound (flown)" v={fmtKg(selAp.inWeight)} /><Stat k="Departures" v={fmtInt(selAp.outFlights)} /><Stat k="Arrivals" v={fmtInt(selAp.inFlights)} /></>}
            </dl>
            {selSeg && selSeg.topRoutes.length > 0 && <div className="mt-2 text-[11px] text-ink-2">O&D routes using this leg: <span className="text-ink">{selSeg.topRoutes.join(', ')}</span></div>}
            {selSeg && !selSeg.qg && <div className="mt-2 text-[11px] text-ink-2">Not flown by Citilink — shown because transshipment itineraries connect through it. No QG revenue or flights on this leg.</div>}
            <button onClick={() => selSeg ? openDrill({ kind: 'sector', key: `${selSeg.from}-${selSeg.to}`, title: `Sector ${selSeg.from}-${selSeg.to}` }) : openDrill({ kind: 'airport', key: selAp!.code, title: `Station ${selAp!.code}` })}
              disabled={!!selSeg && !selSeg.qg}
              className="mt-2.5 w-full rounded-full bg-brand-grad px-3 py-2 text-[12px] font-semibold text-white shadow-glow hover:brightness-105 disabled:bg-line disabled:bg-none disabled:text-ink-2 disabled:shadow-none">
              Detailed analysis, monthly comparison & records
            </button>
          </div>
        )}
      </div>

      {/* compact controls */}
      <div className="absolute right-3 top-3 z-20 flex flex-col items-end gap-1.5">
        <div className="flex flex-col overflow-hidden rounded-2xl border border-white/70 bg-white/90 shadow-card backdrop-blur">
          <Ctl title={autoRotate ? 'Auto-rotate ON (click to pause)' : 'Auto-rotate OFF'} onClick={() => setAutoRotate(!autoRotate)} active={autoRotate}>{autoRotate ? <Pause size={15} /> : <Play size={15} />}</Ctl>
          <Ctl title="Zoom in" onClick={() => apiRef.current?.zoomIn()}><Plus size={15} /></Ctl>
          <Ctl title="Zoom out" onClick={() => apiRef.current?.zoomOut()}><Minus size={15} /></Ctl>
          <Ctl title="Reset view" onClick={() => { setGlobeSel(null); apiRef.current?.reset(); }}><RotateCcw size={15} /></Ctl>
          <Ctl title={fs ? 'Exit fullscreen' : 'Fullscreen'} onClick={() => (fs ? document.exitFullscreen() : boxRef.current?.requestFullscreen())}>{fs ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</Ctl>
          <Ctl title="Layers & quality" onClick={() => setShowLayers(!showLayers)} active={showLayers}><Layers size={15} /></Ctl>
        </div>
        {showLayers && (
          <div className="w-56 max-w-[70vw] rounded-2xl border border-white/80 bg-white/95 p-3 text-[12px] shadow-pop backdrop-blur">
            <div className="mb-1.5 font-semibold text-ink">Layers</div>
            {([['direct', 'Direct routes'], ['trans', 'Transshipment routes'], ['partner', 'Partner-carrier legs'], ['airports', 'Airports'], ['labels', 'Airport labels']] as const).map(([k, l]) => (
              <label key={k} className="flex cursor-pointer items-center gap-2 py-0.5 text-ink"><input type="checkbox" className="accent-[#009B50]" checked={layers[k]} onChange={() => setLayers({ ...layers, [k]: !layers[k] })} />{l}</label>
            ))}
            <div className="mb-1 mt-2.5 flex items-center gap-1 font-semibold text-ink"><Gauge size={13} />Rendering profile</div>
            {(['high', 'balanced', 'performance'] as QualityProfile[]).map((p) => (
              <label key={p} className="flex cursor-pointer items-center gap-2 py-0.5 text-ink"><input type="radio" name="q" className="accent-[#009B50]" checked={quality === p} onChange={() => setQuality(p)} />{PROFILES[p].label}{detected.profile === p && <span className="text-[10px] text-ink-2">(recommended)</span>}</label>
            ))}
            <div className="mt-1.5 text-[10.5px] leading-snug text-ink-2">GPU: {detected.renderer.slice(0, 60)}<br /><span ref={statsRef}>— fps</span> · DPR {dpr}</div>
          </div>
        )}
      </div>

      {/* legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-20 max-w-[calc(100%-1.5rem)] rounded-2xl border border-white/70 bg-white/90 px-3 py-2 text-[11px] text-ink shadow-card backdrop-blur">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="flex items-center gap-1.5"><svg width="26" height="6"><line x1="0" y1="3" x2="26" y2="3" stroke="#14B46A" strokeWidth="3" strokeLinecap="round" /></svg>Direct</span>
          <span className="flex items-center gap-1.5"><svg width="26" height="6"><line x1="0" y1="3" x2="26" y2="3" stroke="#F08A1D" strokeWidth="3" strokeDasharray="5 3" /></svg>Transshipment</span>
          <span className="flex items-center gap-1.5"><span className="inline-block h-2 w-2 rounded-full border border-ink/40 bg-white" />QG station</span>
          <span className="flex items-center gap-1.5"><span className="inline-block h-2 w-2 rounded-full bg-[#FFD3A1]" />Partner airport</span>
        </div>
        <div className="mt-1 hidden items-center gap-2 text-ink-2 sm:flex">
          Line width ∝ √ flown weight:
          <svg width="70" height="10"><path d="M0 5 L70 5" stroke="#9AA6A0" strokeWidth="1" /><path d="M0 5 L70 5" stroke="#14B46A" strokeWidth="1" strokeDasharray="0" /><polygon points="0,4.5 70,1 70,9 0,5.5" fill="#14B46A" opacity=".5" /></svg>
          <span>{fmtKg(minQ)} → {fmtKg(maxQ)}</span>
        </div>
      </div>
      <div className="pointer-events-none absolute bottom-3 right-3 z-20 hidden text-right text-[10px] text-ink-2/90 xl:block">
        {data && <div className="rounded bg-white/70 px-1.5 py-0.5">{fmtInt(data.segments.filter((s) => s.qg).length)} QG legs · {fmtInt(data.airports.length)} airports{missing.length ? ` · missing coords: ${missing.join(', ')}` : ''}</div>}
        <div className="mt-0.5 rounded bg-white/70 px-1.5 py-0.5">Imagery: NASA Blue Marble · Clouds © Solar System Scope (CC BY 4.0) · Coastlines: Natural Earth</div>
      </div>

      {/* hover tooltip */}
      <div ref={tipRef} className={clsx('pointer-events-none absolute left-0 top-0 z-30 min-w-[180px] max-w-[260px] rounded-xl border border-line bg-white px-3 py-2 text-[11.5px] shadow-pop transition-opacity', hover ? 'opacity-100' : 'opacity-0')}>
        {hover?.kind === 'seg' && (<>
          <div className="flex items-center gap-1 font-semibold text-ink"><Plane size={12} className={hover.seg.type === 'DIRECT' ? 'text-brand' : 'text-[#C9701E]'} />{hover.seg.from} → {hover.seg.to} <span className="font-normal text-ink-2">· {routeTypeLabel(hover.seg.type)}{hover.seg.qg ? '' : ` · ${hover.seg.carrier}`}</span></div>
          <div className="mt-0.5 text-ink-2">{hover.seg.qg ? <>Flown {fmtKg(hover.seg.flownWeight)} · {fmtInt(hover.seg.awb)} AWB · {fmtInt(hover.seg.flights)} flights</> : <>{fmtInt(hover.seg.awb)} connecting AWB · {fmtKg(hover.seg.shipmentWeight)}</>}</div>
        </>)}
        {hover?.kind === 'ap' && (<>
          <div className="font-semibold text-ink">{hover.ap.code} <span className="font-normal text-ink-2">· {hover.ap.name}</span></div>
          <div className="mt-0.5 text-ink-2">{hover.ap.city}{hover.ap.city ? ', ' : ''}{hover.ap.countryName}{hover.ap.qgStation ? ` · ${fmtKg(hover.ap.totalWeight)} handled` : ' · partner airport'}</div>
        </>)}
      </div>
    </div>
  );
}

function Ctl({ children, onClick, title, active }: { children: React.ReactNode; onClick: () => void; title: string; active?: boolean }) {
  return <button type="button" title={title} aria-label={title} onClick={onClick} className={clsx('flex h-8 w-8 items-center justify-center border-b border-line/70 text-ink last:border-b-0 hover:bg-brand-mint', active && 'bg-brand-mint text-brand-600')}>{children}</button>;
}
function Stat({ k, v }: { k: string; v: string }) {
  return <div><dt className="text-[10.5px] text-ink-2">{k}</dt><dd className="font-semibold tabular-nums text-ink">{v}</dd></div>;
}
