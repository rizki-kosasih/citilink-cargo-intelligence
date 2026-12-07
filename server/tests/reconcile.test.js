// Reconciliation tests: engine totals vs. independent pandas audit of the source workbooks
// (see docs/DATA_VALIDATION_REPORT.md). Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../db.js';
import { seedIfEmpty } from '../seed.js';
import { loadStore, store } from '../engine/store.js';
import { select, kpis, groupBy } from '../engine/aggregate.js';

await openDb();
seedIfEmpty({ log: () => {} });
loadStore();
const near = (a, b, tol = 0.02) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b}`);

test('July 2026 totals reconcile with workbook', () => {
  const k = kpis(select({ periods: ['2026-07'] }));
  assert.equal(k.records, 79688);
  assert.equal(k.awb, 70297);
  near(k.flownWeight, 7817000.71);
  near(k.shipmentWeight, 6981650.79);
  near(k.revenue, 90807174099.94, 1);
  assert.equal(k.flights, 6597);
});
test('August 2026 totals reconcile with workbook', () => {
  const k = kpis(select({ periods: ['2026-08'] }));
  assert.equal(k.records, 76211);
  assert.equal(k.awb, 68034);
  near(k.flownWeight, 7749798.37);
  near(k.shipmentWeight, 6941107.57);
  near(k.revenue, 86171487519.79, 1);
  assert.equal(k.flights, 6481);
});
test('August Status Route categories match workbook counts (782 Status Route = 0 BDO-origin records → DOM2 by rule)', () => {
  const expected = { DOM1: 34853, DOM2: 40214 + 782, INTERNATIONAL: 362 };
  const all = select({ periods: ['2026-08'] });
  const sum = Object.entries(expected).reduce((n, [category, records]) => {
    const selected = select({ periods: ['2026-08'], scope: category });
    assert.equal(selected.length, records, `${category} records`);
    return n + selected.length;
  }, 0);
  assert.equal(sum, all.length, 'DOM1 + DOM2 + INT must reconcile to All Cargo');
});
test('July source Status Route categories match workbook counts', () => {
  const expected = { DOM1: 35644, DOM2: 43615, INTERNATIONAL: 429 };
  const all = select({ periods: ['2026-07'] });
  const sum = Object.entries(expected).reduce((n, [category, records]) => {
    const selected = select({ periods: ['2026-07'], scope: category });
    assert.equal(selected.length, records, `${category} records`);
    return n + selected.length;
  }, 0);
  assert.equal(sum, all.length);
});
test('Status Route category weight and revenue reconcile to All Cargo', () => {
  const all = kpis(select({ periods: ['2026-08'] }));
  const categories = ['DOM1', 'DOM2', 'INTERNATIONAL'].map((scope) => kpis(select({ periods: ['2026-08'], scope })));
  near(categories.reduce((s, x) => s + x.flownWeight, 0), all.flownWeight);
  near(categories.reduce((s, x) => s + x.revenue, 0), all.revenue, 1);
});
test('Agent attribution is exclusive: sum of agent shipment weight = total', () => {
  const sel = select({ periods: ['2026-07'] });
  const g = groupBy(sel, 'agent');
  near(g.reduce((s, x) => s + x.shipmentWeight, 0), kpis(sel).shipmentWeight, 0.5);
  assert.equal(g.reduce((s, x) => s + x.awb, 0), kpis(sel).awb);
});

test('Status Route inference rule reproduces every source-classified record', async () => {
  const { inferStatusRoute } = await import('../engine/statusRoute.js');
  const { airportTable, HOME_COUNTRY } = await import('../reference/airports.js');
  const ap = airportTable();
  const c = store.cols; let checked = 0, mismatch = 0;
  for (let i = 0; i < store.n; i++) if (c.statusRouteBasis[i] === 'SOURCE') { checked++; if (inferStatusRoute(c.route[i], ap[c.route[i].slice(0, 3)]?.country || null, HOME_COUNTRY) !== c.statusRoute[i]) mismatch++; }
  assert.ok(checked > 0);
  assert.equal(mismatch, 0, `${mismatch} of ${checked} source-classified records disagree with the inference rule`);
});
