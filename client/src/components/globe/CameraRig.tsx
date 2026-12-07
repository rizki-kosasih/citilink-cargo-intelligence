import { useEffect, useRef, MutableRefObject } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { CameraControls } from '@react-three/drei';
import CameraControlsImpl from 'camera-controls';
const A = CameraControlsImpl.ACTION;
import { anglesFor, latLonToVec3 } from './geo';

export interface GlobeApi {
  zoomIn: () => void; zoomOut: () => void; reset: () => void;
  focusLatLon: (lat: number, lon: number, dist?: number) => void;
  focusPair: (a: { lat: number; lon: number }, b: { lat: number; lon: number }) => void;
  capture: () => string | null;
}
export const HOME_VIEW = { lat: -2.5, lon: 117.5, dist: 2.75 };

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export function CameraRig({ apiRef, autoRotate, statsRef }: { apiRef: MutableRefObject<GlobeApi | null>; autoRotate: boolean; statsRef?: MutableRefObject<HTMLSpanElement | null> }) {
  const ctl = useRef<CameraControls>(null);
  const { gl, scene, camera } = useThree();
  const lastInteract = useRef(0);
  const busyUntil = useRef(0);
  const frames = useRef({ n: 0, t: 0 });

  const go = (azimuth: number, polar: number, dist: number) => {
    const c = ctl.current; if (!c) return;
    busyUntil.current = performance.now() + 1600;
    const az = c.azimuthAngle + wrap(azimuth - c.azimuthAngle); // shortest path, no sudden spins
    c.rotateTo(az, THREE.MathUtils.clamp(polar, 0.25, Math.PI - 0.25), true);
    c.dollyTo(dist, true);
  };
  useEffect(() => {
    const c = ctl.current; if (!c) return;
    const v = latLonToVec3(HOME_VIEW.lat, HOME_VIEW.lon, 1);
    const { azimuth, polar } = anglesFor(v);
    c.setPosition(Math.sin(polar) * Math.sin(azimuth) * HOME_VIEW.dist, Math.cos(polar) * HOME_VIEW.dist, Math.sin(polar) * Math.cos(azimuth) * HOME_VIEW.dist, false);
    c.setTarget(0, 0, 0, false);
    const onStart = () => { lastInteract.current = performance.now(); };
    c.addEventListener('controlstart', onStart);
    c.addEventListener('control', onStart);
    apiRef.current = {
      zoomIn: () => { lastInteract.current = performance.now(); c.dollyTo(Math.max(c.minDistance, c.distance * 0.8), true); },
      zoomOut: () => { lastInteract.current = performance.now(); c.dollyTo(Math.min(c.maxDistance, c.distance * 1.28), true); },
      reset: () => { const t = anglesFor(latLonToVec3(HOME_VIEW.lat, HOME_VIEW.lon)); go(t.azimuth, t.polar, HOME_VIEW.dist); },
      focusLatLon: (lat, lon, dist = 1.75) => { lastInteract.current = performance.now(); const t = anglesFor(latLonToVec3(lat, lon)); go(t.azimuth, t.polar, dist); },
      focusPair: (a, b) => {
        lastInteract.current = performance.now();
        const va = latLonToVec3(a.lat, a.lon), vb = latLonToVec3(b.lat, b.lon);
        const ang = va.angleTo(vb);
        const mid = va.add(vb).normalize();
        const t = anglesFor(mid);
        go(t.azimuth, t.polar, THREE.MathUtils.clamp(1.65 + ang * 2.4, 1.75, 3.6));
      },
      capture: () => { try { gl.render(scene, camera); return gl.domElement.toDataURL('image/png'); } catch { return null; } },
    };
    return () => { c.removeEventListener('controlstart', onStart); c.removeEventListener('control', onStart); apiRef.current = null; };
  }, []);
  useFrame((state, dt) => {
    const c = ctl.current; if (!c) return;
    const now = performance.now();
    // rotation speed scales with zoom so close-up inspection stays precise
    const k = THREE.MathUtils.clamp((c.distance - 1) / 2.2, 0.1, 1);
    c.azimuthRotateSpeed = c.polarRotateSpeed = 0.9 * k;
    // slow, delta-time based auto-rotation that pauses for 6 s after any interaction
    if (autoRotate && now - lastInteract.current > 6000 && now > busyUntil.current) c.rotate(-Math.min(dt, 0.1) * 0.045, 0, false);
    {
      const f = frames.current; f.n++; f.t += dt;
      if (f.t >= 0.5) {
        const fps = Math.round(f.n / f.t);
        if (statsRef?.current) statsRef.current.textContent = `${fps} fps · ${state.gl.info.render.calls} draws`;
        (window as any).__globeStats = { fps, calls: state.gl.info.render.calls, triangles: state.gl.info.render.triangles, textures: state.gl.info.memory.textures, geometries: state.gl.info.memory.geometries, dpr: state.gl.getPixelRatio() };
        f.n = 0; f.t = 0;
      }
    }
  });
  return (
    <CameraControls ref={ctl} makeDefault minDistance={1.5} maxDistance={6} smoothTime={0.45} draggingSmoothTime={0.12}
      dollySpeed={0.45} truckSpeed={0} minPolarAngle={0.2} maxPolarAngle={Math.PI - 0.2}
      mouseButtons={{ left: A.ROTATE, middle: A.DOLLY, right: A.NONE, wheel: A.DOLLY }} touches={{ one: A.TOUCH_ROTATE, two: A.TOUCH_DOLLY, three: A.NONE }} />
  );
}
