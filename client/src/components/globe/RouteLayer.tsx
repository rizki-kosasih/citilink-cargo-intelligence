import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree, ThreeEvent } from '@react-three/fiber';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import type { GlobeSegment } from '../../lib/types';
import type { Profile } from './quality';
import { arcPoints, latLonToVec3 } from './geo';

export const ROUTE_GL_COLORS = {
  direct: new THREE.Color('#25D883'), trans: new THREE.Color('#FF962B'), partner: new THREE.Color('#FFC27D'),
  directHi: new THREE.Color('#C8FFE2'), transHi: new THREE.Color('#FFE3BC'), dim: new THREE.Color('#4E5B55'),
};

export interface Arc { seg: GlobeSegment; points: Float32Array; n: number; length: number; width: number; value: number }

interface Props {
  segments: GlobeSegment[];
  coords: Map<string, { lat: number; lon: number }>;
  profile: Profile;
  highlight: Set<string> | null;
  onHover: (seg: GlobeSegment | null, e?: ThreeEvent<PointerEvent>) => void;
  onSelect: (seg: GlobeSegment) => void;
}

export function buildArcs(segments: GlobeSegment[], coords: Props['coords'], n: number): Arc[] {
  const val = (s: GlobeSegment) => (s.qg ? s.flownWeight : s.shipmentWeight);
  const maxQ = Math.max(1, ...segments.filter((s) => s.qg).map(val));
  const maxP = Math.max(1, ...segments.filter((s) => !s.qg).map(val));
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  return segments.flatMap((s) => {
    const ca = coords.get(s.from), cb = coords.get(s.to);
    if (!ca || !cb) return [];
    latLonToVec3(ca.lat, ca.lon, 1, a); latLonToVec3(cb.lat, cb.lon, 1, b);
    const h = (s.type === 'TRANSSHIPMENT' ? 1.32 : 1) * (s.from > s.to ? 1.12 : 1) * (s.qg ? 1 : 1.18);
    const { points, length } = arcPoints(a, b, n, h);
    const v = val(s);
    // Width proportional to √volume, clamped to a readable 1–5.5 px band; bucketed to limit draw calls.
    const raw = 1 + 4.5 * Math.sqrt(v / (s.qg ? maxQ : maxP)) * (s.qg ? 1 : 0.6);
    const width = Math.round(Math.min(5.5, Math.max(1, raw)) * 2) / 2;
    return [{ seg: s, points, n, length, width, value: v }];
  });
}

export function RouteLayer({ segments, coords, profile, highlight, onHover, onSelect }: Props) {
  const size = useThree((s) => s.size);
  const arcs = useMemo(() => buildArcs(segments, coords, profile.arcPoints), [segments, coords, profile.arcPoints]);

  // ---- batched fat lines: one LineSegments2 per (type, carrier, width) bucket ----
  const batches = useMemo(() => {
    const groups = new Map<string, number[]>();
    arcs.forEach((a, i) => { const k = `${a.seg.type}|${a.seg.qg ? 'QG' : 'P'}|${a.width}`; (groups.get(k) || groups.set(k, []).get(k)!).push(i); });
    return [...groups.entries()].map(([k, idx]) => {
      const [type, carrier, w] = k.split('|');
      let nSeg = 0; for (const i of idx) nSeg += arcs[i].n - 1;
      const pos = new Float32Array(nSeg * 6); const segOf = new Int32Array(nSeg);
      let p = 0, s = 0;
      for (const i of idx) {
        const pts = arcs[i].points;
        for (let j = 0; j < arcs[i].n - 1; j++) { for (let q = 0; q < 6; q++) pos[p++] = pts[j * 3 + q]; segOf[s++] = i; }
      }
      const geom = new LineSegmentsGeometry(); geom.setPositions(pos);
      const dashed = type === 'TRANSSHIPMENT';
      const mat = new LineMaterial({ linewidth: Number(w), vertexColors: true, dashed, dashSize: carrier === 'P' ? 0.012 : 0.018, gapSize: 0.012, worldUnits: false, transparent: false, depthWrite: true });
      const obj = new LineSegments2(geom, mat);
      if (dashed) obj.computeLineDistances();
      obj.renderOrder = 3;
      obj.userData = { segOf, idx, nSeg, type, carrier };
      return obj;
    });
  }, [arcs]);
  useEffect(() => () => { for (const b of batches) { b.geometry.dispose(); (b.material as LineMaterial).dispose(); } }, [batches]);
  useEffect(() => { for (const b of batches) (b.material as LineMaterial).resolution.set(size.width, size.height); }, [batches, size]);

  // colours: base / highlighted / dimmed
  useEffect(() => {
    for (const b of batches) {
      const { segOf, nSeg } = b.userData as { segOf: Int32Array; nSeg: number };
      const col = new Float32Array(nSeg * 6);
      for (let s = 0; s < nSeg; s++) {
        const arc = arcs[segOf[s]];
        const isHi = highlight ? highlight.has(arc.seg.id) : false;
        const c = highlight && !isHi ? ROUTE_GL_COLORS.dim
          : arc.seg.type === 'DIRECT' ? (isHi ? ROUTE_GL_COLORS.directHi : ROUTE_GL_COLORS.direct)
          : !arc.seg.qg ? (isHi ? ROUTE_GL_COLORS.transHi : ROUTE_GL_COLORS.partner) : (isHi ? ROUTE_GL_COLORS.transHi : ROUTE_GL_COLORS.trans);
        col.set([c.r, c.g, c.b, c.r, c.g, c.b], s * 6);
      }
      (b.geometry as LineSegmentsGeometry).setColors(col);
    }
  }, [batches, arcs, highlight]);

  // ---- animated particles following the actual flight direction (from → to) ----
  const particles = useMemo(() => {
    const total = arcs.reduce((s, a) => s + a.value, 0) || 1;
    const items: { arc: number; t: number; speed: number }[] = [];
    arcs.forEach((a, i) => {
      const k = Math.max(1, Math.min(10, Math.round((profile.particles * a.value) / total)));
      for (let j = 0; j < k; j++) items.push({ arc: i, t: Math.random(), speed: 0.085 / Math.max(0.05, a.length) });
    });
    const count = Math.min(items.length, profile.particles + arcs.length);
    const list = items.slice(0, count);
    const geom = new THREE.BufferGeometry();
    const pos = new Float32Array(list.length * 3), col = new Float32Array(list.length * 3), alpha = new Float32Array(list.length), psize = new Float32Array(list.length);
    list.forEach((p, i) => {
      const s = arcs[p.arc].seg;
      const c = s.type === 'DIRECT' ? new THREE.Color('#EFFFF6') : new THREE.Color('#FFE6C4');
      col.set([c.r, c.g, c.b], i * 3); alpha[i] = 1; psize[i] = 2.2 + arcs[p.arc].width * 0.55;
    });
    geom.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geom.setAttribute('pColor', new THREE.BufferAttribute(col, 3));
    geom.setAttribute('pAlpha', new THREE.BufferAttribute(alpha, 1));
    geom.setAttribute('pSize', new THREE.BufferAttribute(psize, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { pixelRatio: { value: 1 } },
      vertexShader: `attribute vec3 pColor; attribute float pAlpha; attribute float pSize; uniform float pixelRatio; varying vec3 vC; varying float vA;
        void main(){ vC = pColor; vA = pAlpha; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = pSize * pixelRatio * (2.4 / -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vC; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.12, d) * vA; if (a < 0.02) discard; gl_FragColor = vec4(mix(vC, vec3(1.0), smoothstep(0.25,0.0,d)*0.6), a); }`,
    });
    const pts = new THREE.Points(geom, mat); pts.renderOrder = 4; pts.raycast = () => {}; pts.frustumCulled = false;
    return { pts, list };
  }, [arcs, profile.particles]);
  useEffect(() => () => { particles.pts.geometry.dispose(); (particles.pts.material as THREE.Material).dispose(); }, [particles]);
  useEffect(() => {
    const a = particles.pts.geometry.getAttribute('pAlpha') as THREE.BufferAttribute;
    particles.list.forEach((p, i) => { a.array[i] = highlight && !highlight.has(arcs[p.arc].seg.id) ? 0.12 : 1; });
    a.needsUpdate = true;
  }, [particles, highlight, arcs]);
  const gl = useThree((s) => s.gl);
  useFrame((_, dt) => {
    const d = Math.min(dt, 0.1); // frame-rate independent, clamped after tab switches
    const pos = particles.pts.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    (particles.pts.material as THREE.ShaderMaterial).uniforms.pixelRatio.value = gl.getPixelRatio();
    for (let i = 0; i < particles.list.length; i++) {
      const p = particles.list[i];
      p.t += d * p.speed; if (p.t >= 1) p.t -= 1;
      const a = arcs[p.arc]; const f = p.t * (a.n - 1); const j = Math.min(a.n - 2, Math.floor(f)); const u = f - j; const P = a.points;
      arr[i * 3] = P[j * 3] + (P[j * 3 + 3] - P[j * 3]) * u;
      arr[i * 3 + 1] = P[j * 3 + 1] + (P[j * 3 + 4] - P[j * 3 + 1]) * u;
      arr[i * 3 + 2] = P[j * 3 + 2] + (P[j * 3 + 5] - P[j * 3 + 2]) * u;
    }
    pos.needsUpdate = true;
  });

  const segFromEvent = (e: ThreeEvent<PointerEvent | MouseEvent>) => {
    const ud = e.object.userData as { segOf?: Int32Array };
    if (!ud.segOf || e.faceIndex === undefined || e.faceIndex === null) return null;
    const ai = ud.segOf[e.faceIndex];
    return ai === undefined ? null : arcs[ai].seg;
  };
  return (
    <group>
      {batches.map((b) => (
        <primitive key={b.uuid} object={b}
          onPointerMove={(e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); onHover(segFromEvent(e), e); }}
          onPointerOut={() => onHover(null)}
          onClick={(e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); const s = segFromEvent(e); if (s) onSelect(s); }} />
      ))}
      <primitive object={particles.pts} />
    </group>
  );
}
