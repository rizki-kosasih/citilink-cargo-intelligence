import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree, useLoader } from '@react-three/fiber';
import type { Profile } from './quality';
import { latLonToVec3 } from './geo';

// Textures (see docs/ASSETS_AND_LICENSES.md):
//  - Day: NASA Blue Marble (public domain), 4096×2048 / 2048×1024
//  - Night lights: NASA Earth at Night (public domain)
//  - Aux: R = NASA topography (bump), G = ocean mask (specular)
//  - Clouds: Solar System Scope (CC BY 4.0)
const TEX = (n: string) => `/textures/${n}`;

const earthVertex = /* glsl */ `
varying vec2 vUv; varying vec3 vN; varying vec3 vPos;
void main(){
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPos = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const earthFragment = /* glsl */ `
uniform sampler2D dayMap; uniform sampler2D nightMap; uniform sampler2D auxMap;
uniform vec3 sunDir; uniform float useNight; uniform float useBump; uniform float useSpec; uniform vec2 texel; uniform float bumpScale; uniform vec3 atmoColor;
varying vec2 vUv; varying vec3 vN; varying vec3 vPos;
void main(){
  vec3 N0 = normalize(vN);
  vec3 N = N0;
  vec3 V = normalize(cameraPosition - vPos);
  vec4 aux = texture2D(auxMap, vUv);
  float water = smoothstep(0.35, 0.65, aux.g);
  if (useBump > 0.5) {
    float h = aux.r;
    float hx = texture2D(auxMap, vUv + vec2(texel.x, 0.0)).r - h;
    float hy = texture2D(auxMap, vUv + vec2(0.0, texel.y)).r - h;
    vec3 T = normalize(cross(vec3(0.0, 1.0, 0.0), N0) + vec3(1e-5));
    vec3 B = normalize(cross(N0, T));
    N = normalize(N0 + bumpScale * (hx * T - hy * B) * (1.0 - water));
  }
  float ndl = dot(N, sunDir);
  float dayF = smoothstep(-0.18, 0.32, dot(N0, sunDir));
  vec3 day = texture2D(dayMap, vUv).rgb;
  vec3 col = day * (0.30 + 0.95 * clamp(ndl, 0.0, 1.0));
  col = mix(col * 0.62, col, dayF);
  if (useNight > 0.5) {
    vec3 night = texture2D(nightMap, vUv).rgb;
    col += night * vec3(1.0, 0.86, 0.62) * (1.0 - dayF) * 0.85;
  }
  if (useSpec > 0.5) {
    vec3 H = normalize(sunDir + V);
    float s = pow(max(dot(N0, H), 0.0), 140.0) * water;   // tight, subtle sun glint on oceans
    col += vec3(0.70, 0.80, 0.90) * s * 0.22 * dayF;
  }
  float rim = pow(1.0 - max(dot(N0, V), 0.0), 2.6);
  col = mix(col, atmoColor, rim * 0.55);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;
const cloudFragment = /* glsl */ `
uniform sampler2D cloudMap; uniform vec3 sunDir; uniform float opacity;
varying vec2 vUv; varying vec3 vN; varying vec3 vPos;
void main(){
  vec3 N = normalize(vN);
  float c = texture2D(cloudMap, vUv).r;
  float a = smoothstep(0.22, 0.95, c) * opacity;
  float ndl = clamp(dot(N, sunDir), 0.0, 1.0);
  float dayF = smoothstep(-0.2, 0.3, dot(N, sunDir));
  vec3 col = vec3(1.0) * (0.55 + 0.5 * ndl);
  gl_FragColor = vec4(col, a * (0.35 + 0.65 * dayF));
  #include <colorspace_fragment>
}`;
const atmoVertex = /* glsl */ `
varying vec3 vN; varying vec3 vPosV;
void main(){ vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vPosV = mv.xyz; gl_Position = projectionMatrix * mv; }`;
const atmoFragment = /* glsl */ `
uniform vec3 color; uniform float strength;
varying vec3 vN; varying vec3 vPosV;
void main(){
  vec3 V = normalize(-vPosV);
  // Back faces: dot(N,V) ≈ -0.45 where the line of sight grazes the Earth's limb, → 0 at the halo's outer edge.
  float fres = -dot(normalize(vN), V);
  float i = pow(clamp(fres * 2.2, 0.0, 1.0), 2.2) * strength;
  gl_FragColor = vec4(color, i);
  #include <colorspace_fragment>
}`;

export const SUN = new THREE.Vector3(1, 0.4, 1).normalize();

function useTex(url: string, srgb: boolean, anisotropy: number) {
  const t = useLoader(THREE.TextureLoader, url);
  const gl = useThree((s) => s.gl);
  useMemo(() => {
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = Math.min(anisotropy, gl.capabilities.getMaxAnisotropy());
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
  }, [t, srgb, anisotropy, gl]);
  return t;
}

export function Earth({ profile }: { profile: Profile }) {
  const gl = useThree((s) => s.gl);
  const day2k = useTex(TEX('earth_day_2048.jpg'), true, profile.anisotropy);
  const aux = useTex(TEX('earth_aux_2048.jpg'), false, 1);
  const night = useTex(TEX('earth_night_2048.jpg'), true, 1);
  const mat = useMemo(() => new THREE.ShaderMaterial({
    vertexShader: earthVertex, fragmentShader: earthFragment,
    uniforms: {
      dayMap: { value: day2k }, nightMap: { value: night }, auxMap: { value: aux }, sunDir: { value: SUN.clone() },
      useNight: { value: profile.night ? 1 : 0 }, useBump: { value: profile.bump ? 1 : 0 }, useSpec: { value: profile.specular ? 1 : 0 },
      texel: { value: new THREE.Vector2(1 / 2048, 1 / 1024) }, bumpScale: { value: 2.2 }, atmoColor: { value: new THREE.Color('#7fd6c0') },
    },
  }), [day2k, night, aux, profile]);
  // Progressive loading: swap in the 4096 px Blue Marble once it has downloaded.
  useEffect(() => {
    if (profile.dayTex !== 4096) return;
    let disposed = false; let hi: THREE.Texture | null = null;
    const load = (url: string, fallback?: string) => new THREE.TextureLoader().load(url, (t) => {
      if (disposed) { t.dispose(); return; }
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(profile.anisotropy, gl.capabilities.getMaxAnisotropy());
      hi?.dispose(); hi = t; mat.uniforms.dayMap.value = t;
    }, undefined, () => { if (fallback && !disposed) load(fallback); });
    // High profile: use an optional 8K NASA Blue Marble if it has been placed in /textures (see docs). Falls back to 4K.
    const maxTex = gl.capabilities.maxTextureSize;
    if (profile.id === 'high' && maxTex >= 8192) load(TEX('earth_day_8192.jpg'), TEX('earth_day_4096.jpg'));
    else load(TEX('earth_day_4096.jpg'));
    return () => { disposed = true; hi?.dispose(); };
  }, [profile, mat, gl]);
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame(() => { /* sunDir uniform shared via SUN, updated by SunRig */ mat.uniforms.sunDir.value.copy(SUN); });
  return (
    <mesh material={mat} renderOrder={0}>
      <sphereGeometry args={[1, profile.segments, Math.round(profile.segments / 2)]} />
    </mesh>
  );
}

export function Clouds({ profile }: { profile: Profile }) {
  const tex = useTex(TEX('earth_clouds_2048.jpg'), false, 1);
  const ref = useRef<THREE.Mesh>(null);
  const mat = useMemo(() => new THREE.ShaderMaterial({ vertexShader: earthVertex, fragmentShader: cloudFragment, transparent: true, depthWrite: false, uniforms: { cloudMap: { value: tex }, sunDir: { value: SUN.clone() }, opacity: { value: 0.42 } } }), [tex]);
  useEffect(() => () => mat.dispose(), [mat]);
  const cam = useThree((s) => s.camera);
  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.y += Math.min(dt, 0.1) * 0.004;
    mat.uniforms.sunDir.value.copy(SUN);
    // thinner clouds when zoomed in so the inspected region stays visible
    mat.uniforms.opacity.value = 0.42 * THREE.MathUtils.clamp((cam.position.length() - 1.35) / 1.3, 0.3, 1);
  });
  return <mesh ref={ref} material={mat} renderOrder={1}><sphereGeometry args={[1.006, Math.round(profile.segments * 0.75), Math.round(profile.segments * 0.375)]} /></mesh>;
}

export function Atmosphere({ profile }: { profile: Profile }) {
  const mat = useMemo(() => new THREE.ShaderMaterial({ vertexShader: atmoVertex, fragmentShader: atmoFragment, side: THREE.BackSide, transparent: true, depthWrite: false, uniforms: { color: { value: new THREE.Color('#3fb8a5') }, strength: { value: 0.95 } } }), []);
  useEffect(() => () => mat.dispose(), [mat]);
  return <mesh material={mat} renderOrder={-1}><sphereGeometry args={[1.12, 64, 32]} /></mesh>;
}

/** Keeps the sun at the viewer's upper-left so the inspected hemisphere is always lit (soft terminator at the limb). */
export function SunRig() {
  const cam = useThree((s) => s.camera);
  const tmp = useMemo(() => ({ d: new THREE.Vector3(), r: new THREE.Vector3(), u: new THREE.Vector3() }), []);
  useFrame(() => {
    tmp.d.copy(cam.position).normalize();
    tmp.r.crossVectors(cam.up, tmp.d).normalize();
    tmp.u.crossVectors(tmp.d, tmp.r).normalize();
    SUN.copy(tmp.d).multiplyScalar(0.82).addScaledVector(tmp.r, -0.62).addScaledVector(tmp.u, 0.42).normalize();
  });
  return null;
}

/** Natural Earth 1:50m coastlines + borders as crisp vector lines (sharp at any zoom). */
export function Coastlines() {
  const cam = useThree((s) => s.camera);
  const ref = useRef<{ coast?: THREE.LineSegments; border?: THREE.LineSegments }>({});
  const group = useRef<THREE.Group>(null);
  useEffect(() => {
    let alive = true;
    const made: THREE.Object3D[] = [];
    fetch('/geo/world_lines_50m.json').then((r) => r.json()).then((j: { coast: number[][]; borders: number[][] }) => {
      if (!alive || !group.current) return;
      const build = (lines: number[][], radius: number, color: string, opacity: number) => {
        let n = 0; for (const l of lines) n += (l.length / 2 - 1);
        const pos = new Float32Array(n * 6); let k = 0; const v = new THREE.Vector3();
        for (const l of lines) for (let i = 0; i < l.length - 2; i += 2) {
          latLonToVec3(l[i + 1], l[i], radius, v); pos[k++] = v.x; pos[k++] = v.y; pos[k++] = v.z;
          latLonToVec3(l[i + 3], l[i + 2], radius, v); pos[k++] = v.x; pos[k++] = v.y; pos[k++] = v.z;
        }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        const m = new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
        const ls = new THREE.LineSegments(g, m); ls.renderOrder = 2; ls.raycast = () => {};
        group.current!.add(ls); made.push(ls);
        return ls;
      };
      ref.current.coast = build(j.coast, 1.0012, '#eafff5', 0.3);
      ref.current.border = build(j.borders, 1.0012, '#ffffff', 0.14);
    }).catch(() => { /* optional layer */ });
    return () => {
      alive = false;
      for (const o of made) { (o as THREE.LineSegments).geometry.dispose(); ((o as THREE.LineSegments).material as THREE.Material).dispose(); o.removeFromParent(); }
    };
  }, []);
  useFrame(() => {
    const d = cam.position.length();
    const k = THREE.MathUtils.clamp((3.2 - d) / 1.8, 0, 1); // more visible when zoomed in
    if (ref.current.coast) (ref.current.coast.material as THREE.LineBasicMaterial).opacity = 0.16 + 0.42 * k;
    if (ref.current.border) (ref.current.border.material as THREE.LineBasicMaterial).opacity = 0.06 + 0.22 * k;
  });
  return <group ref={group} />;
}
