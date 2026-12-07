import * as THREE from 'three';

export const R = 1;
/** Matches THREE.SphereGeometry UV layout (u=0 at lon −180°) so markers align with the equirectangular texture. */
export function latLonToVec3(lat: number, lon: number, r = R, out = new THREE.Vector3()) {
  const phi = THREE.MathUtils.degToRad(90 - lat);
  const theta = THREE.MathUtils.degToRad(lon + 180);
  return out.set(-r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
}

/** Great-circle arc between two airports with a smooth altitude profile. Returns flat xyz array. */
export function arcPoints(a: THREE.Vector3, b: THREE.Vector3, n: number, heightMul = 1) {
  const an = a.clone().normalize(), bn = b.clone().normalize();
  const angle = an.angleTo(bn);
  const maxH = Math.min(THREE.MathUtils.clamp(0.02 + angle * 0.3, 0.025, 0.3) * heightMul, 0.34); // long-haul arcs stay close to the globe
  const out = new Float32Array(n * 3);
  const sinA = Math.sin(angle) || 1e-6;
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    if (angle < 1e-5) v.copy(an);
    else {
      const w1 = Math.sin((1 - t) * angle) / sinA, w2 = Math.sin(t * angle) / sinA;
      v.set(an.x * w1 + bn.x * w2, an.y * w1 + bn.y * w2, an.z * w1 + bn.z * w2);
    }
    const h = 1.004 + Math.sin(Math.PI * t) * maxH;
    v.normalize().multiplyScalar(h);
    out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z;
  }
  return { points: out, angle, length: angle * (1 + maxH) };
}

/** Camera spherical angles (camera-controls convention) that look at a point on the globe. */
export function anglesFor(v: THREE.Vector3) {
  const n = v.clone().normalize();
  return { azimuth: Math.atan2(n.x, n.z), polar: Math.acos(THREE.MathUtils.clamp(n.y, -1, 1)) };
}
