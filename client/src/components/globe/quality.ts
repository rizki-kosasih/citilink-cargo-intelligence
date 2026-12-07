import type { QualityProfile } from '../../lib/store';

export interface Profile {
  id: QualityProfile; label: string; dpr: [number, number]; antialias: boolean; dayTex: 2048 | 4096; clouds: boolean; night: boolean;
  bump: boolean; specular: boolean; coastlines: boolean; segments: number; arcPoints: number; particles: number; anisotropy: number;
}
export const PROFILES: Record<QualityProfile, Profile> = {
  high: { id: 'high', label: 'High Quality', dpr: [1, 2], antialias: true, dayTex: 4096, clouds: true, night: true, bump: true, specular: true, coastlines: true, segments: 128, arcPoints: 64, particles: 900, anisotropy: 8 },
  balanced: { id: 'balanced', label: 'Balanced', dpr: [0.9, 1.25], antialias: true, dayTex: 4096, clouds: true, night: true, bump: true, specular: true, coastlines: true, segments: 96, arcPoints: 44, particles: 480, anisotropy: 4 },
  performance: { id: 'performance', label: 'Performance', dpr: [0.7, 1], antialias: false, dayTex: 2048, clouds: false, night: false, bump: false, specular: true, coastlines: false, segments: 64, arcPoints: 28, particles: 200, anisotropy: 1 },
};

export function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

/** Device capability heuristic used only when the user has not chosen a profile. */
export function detectProfile(): { profile: QualityProfile; renderer: string } {
  let renderer = 'unknown';
  try {
    const gl = document.createElement('canvas').getContext('webgl') as WebGLRenderingContext | null;
    const ext = gl?.getExtension('WEBGL_debug_renderer_info');
    renderer = (ext && gl ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER)) || 'unknown';
  } catch { /* ignore */ }
  const r = renderer.toLowerCase();
  const mem = (navigator as any).deviceMemory as number | undefined;
  const cores = navigator.hardwareConcurrency || 4;
  if (/swiftshader|llvmpipe|software|basic render/.test(r)) return { profile: 'performance', renderer };
  if (/nvidia|geforce|rtx|radeon rx|apple m\d/.test(r) && (mem === undefined || mem >= 8) && cores >= 6) return { profile: 'high', renderer };
  return { profile: 'balanced', renderer }; // integrated GPUs such as Intel HD Graphics 520
}
