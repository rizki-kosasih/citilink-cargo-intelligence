import type { Filters } from './types';

async function handle(res: Response) {
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`;
    try { const j = await res.json(); msg = j.error || msg; } catch { /* not json */ }
    throw new Error(msg);
  }
  return res.json();
}
export const getJson = (url: string) => fetch(url).then(handle);
export const postJson = (url: string, body: unknown) =>
  fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).then(handle);
export const sendJson = (url: string, method: 'PUT' | 'PATCH' | 'DELETE', body?: unknown) =>
  fetch(url, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(handle);

export async function downloadPost(url: string, body: unknown, fallbackName: string) {
  const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`Export failed (${res.status})`);
  const blob = await res.blob();
  const cd = res.headers.get('content-disposition') || '';
  const name = /filename="([^"]+)"/.exec(cd)?.[1] || fallbackName;
  saveBlob(blob, name);
  return { name, size: blob.size };
}
export function saveBlob(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
/** Remove empty values so the server receives a compact filter object. */
export function compactFilters(f: Filters) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(f)) {
    if (Array.isArray(v) ? v.length : v !== null && v !== '' && v !== 'ALL') out[k] = v;
  }
  return out;
}
