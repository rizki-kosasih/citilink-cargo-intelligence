import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree, ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import type { GlobeAirport } from '../../lib/types';
import { latLonToVec3 } from './geo';

interface Props {
  airports: GlobeAirport[];
  selected: string | null;
  related: Set<string> | null;
  onHover: (a: GlobeAirport | null, e?: ThreeEvent<PointerEvent>) => void;
  onSelect: (a: GlobeAirport) => void;
  showLabels: boolean;
}
const C_STATION = new THREE.Color('#FFFFFF'), C_PARTNER = new THREE.Color('#FFD3A1'), C_DIM = new THREE.Color('#8A9690'), C_SEL = new THREE.Color('#FFE14D');

export function AirportLayer({ airports, selected, related, onHover, onSelect, showLabels }: Props) {
  const dots = useRef<THREE.InstancedMesh>(null);
  const hits = useRef<THREE.InstancedMesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  const cam = useThree((s) => s.camera);
  const max = useMemo(() => Math.max(1, ...airports.map((a) => a.totalWeight)), [airports]);
  const placed = useMemo(() => airports.map((a) => {
    const p = latLonToVec3(a.lat, a.lon, 1.003);
    const r = a.qgStation ? 0.0042 + 0.0075 * Math.sqrt(a.totalWeight / max) : 0.0034;
    return { a, p, r };
  }), [airports, max]);
  useEffect(() => {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    placed.forEach(({ a, p, r }, i) => {
      s.setScalar(r); m.compose(p, q, s); dots.current?.setMatrixAt(i, m);
      s.setScalar(Math.max(r * 2.6, 0.012)); m.compose(p, q, s); hits.current?.setMatrixAt(i, m);
      const c = a.code === selected ? C_SEL : related && !related.has(a.code) ? C_DIM : a.qgStation ? C_STATION : C_PARTNER;
      dots.current?.setColorAt(i, c);
    });
    if (dots.current) { dots.current.instanceMatrix.needsUpdate = true; if (dots.current.instanceColor) dots.current.instanceColor.needsUpdate = true; dots.current.computeBoundingSphere(); }
    if (hits.current) { hits.current.instanceMatrix.needsUpdate = true; hits.current.computeBoundingSphere(); }
  }, [placed, selected, related]);
  const sel = placed.find((x) => x.a.code === selected);
  useFrame(({ clock }) => {
    if (!ring.current) return;
    ring.current.visible = !!sel;
    if (sel) {
      ring.current.position.copy(sel.p);
      ring.current.lookAt(sel.p.clone().multiplyScalar(2));
      const k = 1 + 0.35 * Math.sin(clock.elapsedTime * 3);
      ring.current.scale.setScalar(k);
    }
  });
  // labels for the busiest stations (+ the selected one), hidden on the far side of the globe
  const labels = useMemo(() => {
    const top = placed.filter((x) => x.a.qgStation).sort((a, b) => b.a.totalWeight - a.a.totalWeight).slice(0, 10);
    if (sel && !top.includes(sel)) top.push(sel);
    return top;
  }, [placed, sel]);
  const labelRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  useFrame(() => {
    const camDir = tmp.copy(cam.position).normalize();
    const dist = cam.position.length();
    labels.forEach((l, i) => {
      const el = labelRefs.current[i]; if (!el) return;
      const facing = l.p.clone().normalize().dot(camDir);
      const show = showLabels && facing > 0.25 && (dist < 2.6 || i < 6 || l.a.code === selected);
      el.style.opacity = show ? String(Math.min(1, (facing - 0.25) * 4)) : '0';
    });
  });
  return (
    <group>
      <instancedMesh ref={dots} args={[undefined, undefined, Math.max(1, placed.length)]} renderOrder={5} raycast={() => null}>
        <sphereGeometry args={[1, 14, 10]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={hits} args={[undefined, undefined, Math.max(1, placed.length)]}
        onPointerMove={(e) => { e.stopPropagation(); if (e.instanceId !== undefined) onHover(placed[e.instanceId].a, e); }}
        onPointerOut={() => onHover(null)}
        onClick={(e) => { e.stopPropagation(); if (e.instanceId !== undefined) onSelect(placed[e.instanceId].a); }}>
        <sphereGeometry args={[1, 8, 6]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </instancedMesh>
      <mesh ref={ring} visible={false} renderOrder={6} raycast={() => null}>
        <ringGeometry args={[0.014, 0.019, 40]} />
        <meshBasicMaterial color="#FFE14D" transparent opacity={0.95} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      {labels.map((l, i) => (
        <Html key={l.a.code} position={l.p.clone().multiplyScalar(1.012)} center zIndexRange={[30, 0]} style={{ pointerEvents: 'auto' }}>
          <button
            ref={(el) => { labelRefs.current[i] = el; }}
            type="button"
            className="globe-label cursor-pointer"
            title={`Explore routes connected to ${l.a.code}`}
            aria-label={`Select airport ${l.a.code}`}
            onPointerEnter={() => onHover(l.a)}
            onPointerLeave={() => onHover(null)}
            onClick={(e) => { e.stopPropagation(); onSelect(l.a); }}
            style={{ opacity: 0 }}
          >{l.a.code}</button>
        </Html>
      ))}
    </group>
  );
}
