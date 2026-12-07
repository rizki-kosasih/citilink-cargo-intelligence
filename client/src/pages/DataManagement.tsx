import { Fragment, useEffect, useState } from 'react';
import clsx from 'clsx';
import { Upload, FileCheck2, Archive, RotateCcw, Download, FileText, ChevronDown, ChevronRight, Save, MapPin, Route as RouteIcon } from 'lucide-react';
import { useApp, clearPayloadCache } from '../lib/store';
import { getJson, postJson, sendJson } from '../lib/api';
import { Card, Spinner, Notice, Badge, SectionTitle } from '../components/ui';
import { fmtInt, fmtKg, fmtIdr, periodLabel } from '../lib/format';
import type { Dataset } from '../lib/types';

const SCOPES = [['MIXED', 'Mixed (domestic + international)'], ['DOMESTIC', 'Domestic'], ['INTERNATIONAL', 'International'], ['NOT_APPLICABLE', 'Not applicable']];
const CATEGORIES = ['Flown Cargo (AWB leg level)', 'Domestic Cargo', 'International Cargo', 'Mail', 'Courier / Express', 'Other'];
const statusTone = (s: string) => (s === 'PASSED' ? 'green' : s === 'PASSED_WITH_WARNINGS' ? 'amber' : 'red') as any;

export default function DataManagement() {
  const notify = useApp((s) => s.notify);
  const loadMeta = useApp((s) => s.loadMeta);
  const [list, setList] = useState<Dataset[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [detail, setDetail] = useState<any>(null);
  const refresh = async () => { const r = await getJson('/api/datasets'); setList(r.datasets); };
  const afterChange = async () => { clearPayloadCache(); await Promise.all([refresh(), loadMeta()]); };
  useEffect(() => { refresh(); }, []);
  useEffect(() => { if (open !== null) { setDetail(null); getJson(`/api/datasets/${open}`).then(setDetail); } }, [open]);
  const patch = async (id: number, body: any, msg: string) => { try { await sendJson(`/api/datasets/${id}`, 'PATCH', body); notify(msg); await afterChange(); } catch (e: any) { notify(e.message, 'err'); } };
  return (
    <div className="space-y-5">
      <Card title="Dataset history & registry" subtitle="Every upload is preserved (original file + SHA-256). Archived datasets are excluded from analytics but never deleted.">
        {!list ? <Spinner /> : (
          <div className="overflow-auto">
            <div className="scroll-x"><table className="w-full min-w-[980px] text-[12px]" data-testid="dataset-table">
              <thead className="text-ink-2"><tr className="text-left"><th className="py-1.5"></th><th>Dataset</th><th>Category</th><th>Dom/Intl</th><th>Period</th><th className="text-right">Rows</th><th>Validation</th><th>Status</th><th>Uploaded</th><th className="text-right">Actions</th></tr></thead>
              <tbody>
                {list.map((d) => (
                  <Fragment key={d.id}>
                    <tr className="border-t border-line align-top">
                      <td className="py-2"><button onClick={() => setOpen(open === d.id ? null : d.id)} className="rounded p-0.5 hover:bg-surface-2">{open === d.id ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</button></td>
                      <td className="py-2"><div className="font-semibold text-ink">{d.name}</div><div className="text-[11px] text-ink-2">{d.source_file} · {d.data_source}</div></td>
                      <td>{d.business_category}</td><td>{d.scope_class}</td><td>{d.period_year && d.period_month ? periodLabel(`${d.period_year}-${String(d.period_month).padStart(2, '0')}`) : '—'}</td>
                      <td className="text-right tabular-nums">{fmtInt(d.row_count)}</td>
                      <td><Badge tone={statusTone(d.validation_status)}>{d.validation_status.replace(/_/g, ' ')}</Badge></td>
                      <td><Badge tone={d.status === 'ACTIVE' ? 'green' : d.status === 'ARCHIVED' ? 'gray' : 'red'}>{d.status}</Badge></td>
                      <td className="text-ink-2">{d.upload_date?.slice(0, 10)}</td>
                      <td className="text-right">
                        <div className="inline-flex gap-1">
                          <a href={`/api/datasets/${d.id}/source`} className="rounded-md border border-line p-1.5 hover:border-brand/40" title="Download original file"><Download size={13} /></a>
                          <a href={`/api/datasets/${d.id}/validation.md`} className="rounded-md border border-line p-1.5 hover:border-brand/40" title="Download validation report"><FileText size={13} /></a>
                          {d.status === 'ACTIVE' && <button onClick={() => patch(d.id, { status: 'ARCHIVED' }, `Archived "${d.name}"`)} className="rounded-md border border-line p-1.5 hover:border-warn" title="Archive (exclude from analytics)"><Archive size={13} /></button>}
                          {d.status === 'ARCHIVED' && <button onClick={() => patch(d.id, { status: 'ACTIVE' }, `Restored "${d.name}"`)} className="rounded-md border border-line p-1.5 hover:border-brand/40" title="Restore"><RotateCcw size={13} /></button>}
                        </div>
                      </td>
                    </tr>
                    {open === d.id && (
                      <tr key={`${d.id}-x`}><td colSpan={10} className="bg-surface-2/60 p-3">
                        {!detail ? <Spinner /> : <DatasetDetail detail={detail} onSave={(b) => patch(d.id, b, 'Metadata saved')} />}
                      </td></tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table></div>
          </div>
        )}
      </Card>
      <UploadWizard onDone={afterChange} />
      <div className="grid gap-5 xl:grid-cols-2">
        <StatusRouteMapping onDone={afterChange} />
        <AirportMapping onDone={afterChange} />
      </div>
      <Card title="Export management" subtitle="Use the Export button (top right) on any module">
        <ul className="list-disc space-y-1 pl-5 text-[12px] text-ink">
          <li><b>Export Current View</b> applies all active global filters — CSV (detailed records), XLSX (Executive Summary, KPI Summary, Business Category, Monthly Comparison, Route, Agent, Flight & Station, Commodity, Revenue, Detailed Records) and PDF (logo, KPIs, charts, globe snapshot, AI insights, tables, sources).</li>
          <li><b>Export Full Dataset</b> ignores filters (except dataset selection) and the XLSX adds an <i>Excluded Records</i> sheet so nothing is silently dropped.</li>
          <li>Each drill-down drawer can export its own underlying records.</li>
        </ul>
      </Card>
    </div>
  );
}

function DatasetDetail({ detail, onSave }: { detail: any; onSave: (b: any) => void }) {
  const d = detail.dataset; const s = d.summary || {};
  const [form, setForm] = useState({ name: d.name, business_category: d.business_category, scope_class: d.scope_class, period_year: d.period_year, period_month: d.period_month, data_source: d.data_source, notes: d.notes || '' });
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr]">
      <div>
        <div className="mb-2 text-[12px] font-semibold text-ink">Metadata (manual classification)</div>
        <MetaForm value={form} onChange={setForm} />
        <button onClick={() => onSave(form)} className="mt-2 flex items-center gap-1.5 rounded-xl bg-brand px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-brand-600"><Save size={13} />Save metadata</button>
        <div className="mt-3 grid grid-cols-2 gap-2 text-[11.5px]">
          {[['Unique AWB', fmtInt(s.uniqueAwb)], ['AWB with >1 leg', fmtInt(s.awbWithMultipleLegs)], ['Σ chargeable wt (rows)', fmtKg(s.sumChargeableWeightRows)], ['Σ basic_fare (once/AWB)', fmtKg(s.sumBasicFareRaw)], ['Σ revenue', fmtIdr(s.sumRevenue)], ['USD rate', Object.keys(s.usdRates || {}).join(', ')], ['Flown dates', (s.flownDateRange || []).join(' → ')], ['Excluded rows', fmtInt(s.excludedRows)]].map(([k, v]) => (
            <div key={k} className="rounded-xl bg-white p-2"><div className="text-ink-2">{k}</div><div className="font-semibold text-ink">{v}</div></div>))}
        </div>
      </div>
      <div>
        <div className="mb-2 text-[12px] font-semibold text-ink">Validation findings ({detail.issues.length})</div>
        <IssueList issues={detail.issues} />
      </div>
    </div>
  );
}

function IssueList({ issues }: { issues: any[] }) {
  return (
    <div className="max-h-[340px] overflow-auto rounded-xl border border-line bg-white">
      <table className="w-full text-[11.5px]">
        <thead className="sticky top-0 bg-surface-2 text-ink-2"><tr><th className="px-2 py-1 text-left">Severity</th><th className="text-left">Finding</th><th className="text-right">Count</th><th className="px-2 text-left">Sample Excel rows</th></tr></thead>
        <tbody>{issues.map((i: any) => (
          <tr key={i.code} className="border-t border-line"><td className="px-2 py-1"><Badge tone={i.severity === 'ERROR' ? 'red' : i.severity === 'WARNING' ? 'amber' : 'gray'}>{i.severity}</Badge></td><td className="py-1 text-ink">{i.message}<div className="font-mono text-[10px] text-ink-2">{i.code}</div></td><td className="text-right tabular-nums">{fmtInt(i.count)}</td><td className="px-2 text-ink-2">{(i.sample || []).slice(0, 5).join(', ')}</td></tr>))}</tbody>
      </table>
    </div>
  );
}

function MetaForm({ value, onChange }: { value: any; onChange: (v: any) => void }) {
  const set = (k: string, v: any) => onChange({ ...value, [k]: v });
  const inp = 'h-8 w-full rounded-xl border border-line bg-white px-2 text-[12px] outline-none focus:border-brand/50';
  return (
    <div className="grid grid-cols-2 gap-2 text-[11.5px]">
      <label className="col-span-2">Dataset name *<input className={inp} value={value.name || ''} onChange={(e) => set('name', e.target.value)} /></label>
      <label>Business category<select className={inp} value={value.business_category} onChange={(e) => set('business_category', e.target.value)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
      <label>Domestic / International<select className={inp} value={value.scope_class} onChange={(e) => set('scope_class', e.target.value)}>{SCOPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      <label>Reporting month *<select className={inp} value={value.period_month || ''} onChange={(e) => set('period_month', Number(e.target.value))}><option value="">—</option>{Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>{periodLabel(`2000-${String(i + 1).padStart(2, '0')}`).split(' ')[0]}</option>)}</select></label>
      <label>Reporting year *<input type="number" className={inp} value={value.period_year || ''} onChange={(e) => set('period_year', Number(e.target.value))} /></label>
      <label className="col-span-2">Data source<input className={inp} value={value.data_source || ''} onChange={(e) => set('data_source', e.target.value)} /></label>
      <label className="col-span-2">Notes<input className={inp} value={value.notes || ''} onChange={(e) => set('notes', e.target.value)} /></label>
    </div>
  );
}

function UploadWizard({ onDone }: { onDone: () => Promise<void> }) {
  const notify = useApp((s) => s.notify);
  const [busy, setBusy] = useState<string | null>(null);
  const [an, setAn] = useState<any>(null);
  const [mapping, setMapping] = useState<Record<string, number | null>>({});
  const [meta, setMeta] = useState<any>({ business_category: CATEGORIES[0], scope_class: 'MIXED', data_source: 'Citilink Cargo system export' });
  const [allowDup, setAllowDup] = useState(false);
  const upload = async (file: File) => {
    setBusy('Reading & validating workbook…'); setAn(null);
    try {
      const fd = new FormData(); fd.append('file', file);
      const res = await fetch('/api/datasets/analyze', { method: 'POST', body: fd });
      const j = await res.json(); if (!res.ok) throw new Error(j.error);
      setAn(j); setMapping(j.mapping);
      setMeta((m: any) => ({ ...m, name: file.name.replace(/\.(xlsx|xls|xlsm|csv)$/i, ''), period_year: j.summary.suggestedPeriod?.year, period_month: j.summary.suggestedPeriod?.month }));
    } catch (e: any) { notify(e.message, 'err'); } finally { setBusy(null); }
  };
  const revalidate = async (sheetName?: string) => {
    setBusy('Re-validating…');
    try { const j = await postJson(`/api/datasets/analyze/${an.token}`, { mapping, meta, sheetName }); setAn(j); if (sheetName) setMapping(j.mapping); } catch (e: any) { notify(e.message, 'err'); } finally { setBusy(null); }
  };
  const commit = async () => {
    setBusy('Importing dataset…');
    try {
      const r = await postJson('/api/datasets/commit', { token: an.token, mapping, meta: { ...meta, allowDuplicateFile: allowDup } });
      notify(`Imported dataset #${r.id}: ${fmtInt(r.summary.rows)} rows, status ${r.status}`); setAn(null); await onDone();
    } catch (e: any) { notify(e.message, 'err'); } finally { setBusy(null); }
  };
  return (
    <Card title={<span className="flex items-center gap-1.5"><Upload size={15} className="text-brand" />Upload a new dataset (XLSX / CSV)</span>}
      subtitle="Upload → preview & column mapping → validation → classification → import. Classification is set by you, never inferred from the filename.">
      <label className={clsx('flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-line bg-surface-2/50 px-4 py-6 text-center transition hover:border-brand/50', busy && 'pointer-events-none opacity-60')}>
        <Upload size={22} className="text-brand" />
        <span className="mt-1.5 text-[13px] font-medium text-ink">{busy || 'Choose a workbook (.xlsx, .xls, .csv) — up to 80 MB'}</span>
        <span className="text-[11px] text-ink-2">Large files (≈80k rows) take 5–20 s to validate on a laptop.</span>
        <input type="file" accept=".xlsx,.xls,.xlsm,.csv" className="hidden" data-testid="upload-input" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      </label>
      {an && (
        <div className="mt-4 space-y-4" data-testid="upload-preview">
          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            <b>{an.fileName}</b>
            <span className="text-ink-2">Sheet:</span>
            <select value={an.sheetName} onChange={(e) => revalidate(e.target.value)} className="h-7 rounded-xl border border-line px-2">{an.sheets.map((s: any) => <option key={s.name} value={s.name}>{s.name} ({fmtInt(s.rows)} rows)</option>)}</select>
            <Badge tone={an.family === 'FLOWN_AWB_LEG' ? 'green' : 'red'}>Structure: {an.family}</Badge>
            <Badge tone={statusTone(an.validationStatus)}>{an.validationStatus.replace(/_/g, ' ')}</Badge>
            <span className="text-ink-2">{fmtInt(an.summary.rows)} rows · {fmtInt(an.summary.uniqueAwb)} unique AWB · flown {an.summary.flownDateRange?.join(' → ')}</span>
          </div>
          {an.family !== 'FLOWN_AWB_LEG' && <Notice tone="warn">Required fields for the flown AWB-leg model are not mapped (AWB, flown date, flight no, origin, destination, chargeable weight). The file can still be stored, but it will be marked INCOMPATIBLE and never merged into analytics.</Notice>}
          <div className="grid gap-4 xl:grid-cols-2">
            <div>
              <div className="mb-1.5 text-[12px] font-semibold">Column mapping</div>
              <div className="max-h-[360px] overflow-auto rounded-xl border border-line">
                <table className="w-full text-[11.5px]"><thead className="sticky top-0 bg-surface-2 text-ink-2"><tr><th className="px-2 py-1 text-left">Standard field</th><th className="text-left">Source column</th></tr></thead>
                  <tbody>{an.canonical.map((f: any) => (
                    <tr key={f.key} className="border-t border-line"><td className="px-2 py-1">{f.label}{f.required && <span className="text-danger"> *</span>}</td>
                      <td className="pr-2"><select value={mapping[f.key] ?? ''} onChange={(e) => setMapping({ ...mapping, [f.key]: e.target.value === '' ? null : Number(e.target.value) })} className={clsx('h-7 w-full rounded border px-1', f.required && mapping[f.key] == null ? 'border-danger/50' : 'border-line')}>
                        <option value="">— not in source —</option>{an.headers.map((h: string, i: number) => <option key={i} value={i}>{an.columnLetters[i]}: {h}</option>)}</select></td></tr>))}</tbody></table>
              </div>
            </div>
            <div>
              <div className="mb-1.5 text-[12px] font-semibold">Classification & reporting period</div>
              <MetaForm value={meta} onChange={setMeta} />
              <div className="mt-2 rounded-xl bg-surface-2 p-2 text-[11.5px] text-ink-2">Suggested period from flown dates: <b className="text-ink">{an.summary.suggestedPeriod ? periodLabel(`${an.summary.suggestedPeriod.year}-${String(an.summary.suggestedPeriod.month).padStart(2, '0')}`) : 'n/a'}</b> · USD rate(s): {Object.keys(an.summary.usdRates || {}).join(', ') || 'none'}</div>
              <label className="mt-2 flex items-center gap-2 text-[11.5px] text-ink"><input type="checkbox" checked={allowDup} onChange={(e) => setAllowDup(e.target.checked)} className="accent-[#009B50]" />Allow re-import of an identical file (normally blocked)</label>
              <div className="mt-3 flex gap-2">
                <button onClick={() => revalidate()} className="flex items-center gap-1.5 rounded-xl border border-line px-3 py-1.5 text-[12px] font-medium hover:border-brand/40"><FileCheck2 size={13} />Validate with this mapping</button>
                <button onClick={commit} disabled={!meta.name || !meta.period_month || !meta.period_year || !!busy} className="rounded-xl bg-brand px-3 py-1.5 text-[12px] font-semibold text-white hover:bg-brand-600 disabled:opacity-50" data-testid="commit-upload">Import dataset</button>
                <button onClick={() => setAn(null)} className="rounded-xl px-3 py-1.5 text-[12px] text-ink-2 hover:text-danger">Cancel</button>
              </div>
            </div>
          </div>
          <div>
            <div className="mb-1.5 text-[12px] font-semibold">Validation findings</div>
            <IssueList issues={an.issues} />
          </div>
          <div>
            <div className="mb-1.5 text-[12px] font-semibold">Source preview (first 15 rows, unmodified)</div>
            <div className="max-h-[300px] overflow-auto rounded-xl border border-line"><table className="text-[11px]"><thead className="sticky top-0 bg-surface-2 text-ink-2"><tr>{an.headers.map((h: string, i: number) => <th key={i} className="whitespace-nowrap px-2 py-1 text-left">{an.columnLetters[i]}: {h}</th>)}</tr></thead>
              <tbody>{an.preview.map((r: any[], i: number) => <tr key={i} className="border-t border-line">{r.map((v, j) => <td key={j} className="whitespace-nowrap px-2 py-0.5">{v === null ? '' : String(v).slice(0, 40)}</td>)}</tr>)}</tbody></table></div>
          </div>
        </div>
      )}
    </Card>
  );
}

function StatusRouteMapping({ onDone }: { onDone: () => Promise<void> }) {
  const notify = useApp((s) => s.notify);
  const [d, setD] = useState<any>(null);
  const [edit, setEdit] = useState<Record<string, string>>({});
  const load = () => getJson('/api/mappings/status-route').then(setD);
  useEffect(() => { load(); }, []);
  const save = async (route: string) => { try { await sendJson('/api/mappings/status-route', 'PUT', { route, status: edit[route] || '' }); notify(`Status Route for ${route} saved`); await load(); await onDone(); } catch (e: any) { notify(e.message, 'err'); } };
  return (
    <Card title={<span className="flex items-center gap-1.5"><RouteIcon size={14} className="text-brand" />Status Route classification (source value empty / 0)</span>} subtitle="These routes are classified automatically into DOM 1, DOM 2 or INT. You can override a route here; source data is never overwritten.">
      {!d ? <Spinner /> : d.unmappedInSource.length === 0 ? <Notice>All records carry a Status Route in the source — nothing was auto-classified.</Notice> : (
        <div className="max-h-[320px] overflow-auto"><div className="scroll-x"><table className="w-full text-[12px]"><thead className="text-ink-2"><tr><th className="text-left">Route</th><th className="text-right">Records</th><th className="text-right">Flown wt</th><th className="pl-3 text-left">Classification</th><th className="pl-2 text-left">Basis</th><th></th></tr></thead>
          <tbody>{d.unmappedInSource.map((u: any) => (
            <tr key={u.route} className="border-t border-line"><td className="py-1 font-medium">{u.route}</td><td className="text-right">{fmtInt(u.records)}</td><td className="text-right">{fmtKg(u.weight)}</td>
              <td className="pl-3"><select value={edit[u.route] ?? (u.basis === 'MANUAL' ? u.current : '')} onChange={(e) => setEdit({ ...edit, [u.route]: e.target.value })} className="h-7 rounded border border-line px-1"><option value="">{`Auto (rule) → ${u.basis === 'RULE' ? u.current : 'rule'}`}</option>{d.knownValues.map((v: string) => <option key={v}>{v}</option>)}</select></td><td className="pl-2 text-[11px] text-ink-2">{u.basis === 'MANUAL' ? 'Manual' : 'Rule'}</td>
              <td className="text-right"><button onClick={() => save(u.route)} className="rounded-md border border-line px-2 py-0.5 text-[11px] hover:border-brand/40">Save</button></td></tr>))}</tbody></table></div></div>
      )}
      <p className="mt-2 text-[11px] text-ink-2">Rule (reproduces 100% of source-classified Jul/Aug 2026 records): route origin CGK/HLP = DOM 1 · other Indonesian origin = DOM 2 · origin outside Indonesia = INT.</p>
    </Card>
  );
}

function AirportMapping({ onDone }: { onDone: () => Promise<void> }) {
  const notify = useApp((s) => s.notify);
  const [d, setD] = useState<any>(null);
  const [f, setF] = useState<any>({ iata: '', name: '', city: '', country: 'ID', lat: '', lon: '', note: '' });
  const load = () => getJson('/api/mappings/airports').then(setD);
  useEffect(() => { load(); }, []);
  const save = async () => { try { await sendJson('/api/mappings/airports', 'PUT', { ...f, iata: f.iata.toUpperCase(), lat: Number(f.lat), lon: Number(f.lon) }); notify(`Airport ${f.iata} saved`); await load(); await onDone(); } catch (e: any) { notify(e.message, 'err'); } };
  const inp = 'h-8 rounded-xl border border-line px-2 text-[12px] outline-none focus:border-brand/50';
  return (
    <Card title={<span className="flex items-center gap-1.5"><MapPin size={14} className="text-brand" />Airport coordinate mapping</span>} subtitle={d ? `${fmtInt(d.count)} reference airports · ${d.source}` : ''}>
      {!d ? <Spinner /> : (<>
        {d.missing.length ? <Notice tone="warn">Airports without coordinates (not drawn on the globe): <b>{d.missing.join(', ')}</b>. Enter verified coordinates below.</Notice> : <Notice>All airport codes in the active datasets have verified reference coordinates — nothing was guessed.</Notice>}
        <div className="mt-3 grid grid-cols-3 gap-2 text-[11.5px]">
          <input className={inp} placeholder="IATA" value={f.iata} onChange={(e) => setF({ ...f, iata: e.target.value })} />
          <input className={inp} placeholder="Country (ISO-2)" value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })} />
          <input className={inp} placeholder="City" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} />
          <input className={clsx(inp, 'col-span-3')} placeholder="Airport name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          <input className={inp} placeholder="Latitude" value={f.lat} onChange={(e) => setF({ ...f, lat: e.target.value })} />
          <input className={inp} placeholder="Longitude" value={f.lon} onChange={(e) => setF({ ...f, lon: e.target.value })} />
          <button onClick={save} disabled={!f.iata || f.lat === '' || f.lon === ''} className="rounded-xl bg-brand text-[12px] font-semibold text-white disabled:opacity-50">Save airport</button>
        </div>
        {d.overrides.length > 0 && <div className="scroll-x"><table className="mt-3 w-full text-[11.5px]"><tbody>{d.overrides.map((o: any) => <tr key={o.iata} className="border-t border-line"><td className="py-1 font-medium">{o.iata}</td><td>{o.name}</td><td>{o.country}</td><td className="tabular-nums">{o.lat}, {o.lon}</td><td className="text-ink-2">{o.note}</td></tr>)}</tbody></table></div>}
      </>)}
    </Card>
  );
}
