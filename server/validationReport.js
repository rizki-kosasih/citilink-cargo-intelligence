import { all } from './db.js';

const fmt = (n) => (n === null || n === undefined ? '—' : typeof n === 'number' ? n.toLocaleString('en-US', { maximumFractionDigits: 2 }) : String(n));
export function validationMarkdown(ids = null) {
  const ds = all(`SELECT * FROM datasets ${ids ? `WHERE id IN (${ids.map(Number).join(',')})` : ''} ORDER BY period_year, period_month, id`);
  const out = [];
  for (const d of ds) {
    const s = JSON.parse(d.summary || '{}');
    const map = JSON.parse(d.column_mapping || '{}');
    out.push(`## Dataset #${d.id} — ${d.name}`, '',
      `| Item | Value |`, `|---|---|`,
      `| Source file | \`${d.source_file}\` (sheet \`${d.sheet_name}\`, SHA-256 \`${(d.file_sha256 || '').slice(0, 16)}…\`) |`,
      `| Reporting period | ${d.period_year}-${String(d.period_month).padStart(2, '0')} |`,
      `| Business category / scope | ${d.business_category} / ${d.scope_class} |`,
      `| Structure family | ${d.structure_family} |`, `| Validation status | **${d.validation_status}** |`, `| Dataset status | ${d.status} |`,
      `| Source rows | ${fmt(d.row_count)} (imported: ${fmt(d.imported_rows)}; excluded from KPIs: ${fmt(s.excludedRows)}) |`,
      `| Unique AWB | ${fmt(s.uniqueAwb)} (with >1 leg: ${fmt(s.awbWithMultipleLegs)}) |`,
      `| Σ chargeable_weight (rows) | ${fmt(s.sumChargeableWeightRows)} kg |`, `| Σ basic_fare (once per AWB) | ${fmt(s.sumBasicFareRaw)} kg |`,
      `| Σ total_revenue | Rp ${fmt(s.sumRevenue)} |`, `| USD rate(s) | ${Object.keys(s.usdRates || {}).join(', ') || '—'} |`,
      `| Flown date range | ${(s.flownDateRange || []).join(' → ')} |`, `| AWB with >1 agent | ${fmt(s.awbMultiAgent)} |`,
      `| AWB without basic_fare / with >1 basic_fare | ${fmt(s.awbNoBasicFare)} / ${fmt(s.awbMultiBasicFare)} |`, '',
      '**Column mapping (canonical ← source header)**', '', '| Canonical field | Source header |', '|---|---|',
      ...Object.entries(map).map(([k, v]) => `| ${k} | ${v === null ? '_(not in source)_' : '`' + v + '`'} |`), '',
      '**Validation findings**', '', '| Severity | Code | Finding | Count | Sample source rows (Excel row no.) |', '|---|---|---|---:|---|',
      ...all('SELECT * FROM issues WHERE dataset_id=? ORDER BY id', [d.id]).map((i) => `| ${i.severity} | ${i.code} | ${i.message} | ${fmt(i.count)} | ${JSON.parse(i.sample || '[]').slice(0, 6).join(', ')} |`), '');
  }
  return out.join('\n');
}
