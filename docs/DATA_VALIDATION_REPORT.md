# Data Validation Report

Audit performed 2 Dec 2026 on the uploaded files `Cargo_July_2026.xlsx` (9.99 MB) and `Cargo_August_2026.xlsx` (10.23 MB), independently in Python/pandas and again by the platform importer. Both results agree to the cent (see `KPI_DEFINITIONS.md` → Reconciliation; `npm test`).

## 1. Summary

| Check | July 2026 | August 2026 |
|---|---|---|
| Worksheets | 1 (`Sheet1`) | 1 (`Sheet1`) |
| Rows × columns | 79,688 × 45 | 76,211 × 33 |
| Identical column structure? | No — 12 extra (mostly empty) columns in July; both map to the same canonical model | |
| Unique AWB | 70,297 | 68,034 |
| Rows per AWB | 1: 61,286 · 2: 8,692 · 3: 262 · 4: 53 · 5: 4 | 1: 60,164 · 2: 7,606 · 3: 225 · 4: 37 · 5: 1 · 7: 1 |
| `basic_fare` filled | 70,297 rows = exactly 1 per AWB; always = `chargeable_weight` | 68,034 rows = exactly 1 per AWB; always = `chargeable_weight` |
| Σ chargeable weight (all leg rows) | 7,817,000.71 kg | 7,749,798.37 kg |
| Σ basic_fare (= AWB weight once) | 6,981,650.79 kg | 6,941,107.57 kg |
| Σ total_revenue | Rp 90,807,174,099.94 | Rp 86,171,487,519.79 |
| Actual gross weight | column present, **100 % empty** | column absent |
| USD rate (`USD`) | 17,910 (single value) | 17,926 (single value) |
| Flown dates | 1–31 Jul, none outside month | 1–31 Aug, none outside month |
| Status | all `ARR` | all `ARR` |
| Exact duplicate rows | 0 | 0 |
| Same AWB + flight + date twice | 1 (888-12090724, split 24 + 13 pcs; kept) | 0 |
| AWB with > 1 agent | 0 | 0 |
| Booking date after flown date | 3 | 7 |
| Zero chargeable weight rows | 41 | 21 |
| Zero revenue rows | 45 | 26 |
| `Status Route` = 0 | 0 | 782 rows (all BDO-origin routes) |
| `product` = 0 | 3 | 0 |
| Airports without reference coordinates | 0 of 66 | 0 |
| Itineraries unparseable | 0 | 0 |
| Leg not found in its itinerary | 53 | 21 |
| AWB present in both months | 149 (legs on 30/31 Jul and 1 Aug) | |
| `Flown Date` vs `flown_date` | identical | identical after converting 46,678 Excel serial numbers |

**Classification note (current platform behavior).** The 737-row airport-country international subset is a historical diagnostic. The business-category filter now uses the workbook `Status Route` field: August source counts are DOM1 34,853, DOM2 40,214, INTERNATIONAL 362, and `0`/Unmapped 782.

**Currency verification.** `total_revenue` is IDR: e.g. AWB 310-00046605 leg DPS–DIL: 100 kg × USD 1.80 × 17,910 = Rp 3,223,800 = `total_revenue`. Revenue differs between legs of the same AWB in 95 % of multi-leg AWBs (prorated), so leg revenue is additive. The `rate` column mixes IDR (domestic) and USD (most international legs) and is therefore not aggregated.

## 2. Historical August reference figures (master prompt §4)

| Reference figure | Verified value | Result |
|---|---|---|
| 737 flight-record rows | 737 rows where the QG leg touches SIN, KUL, DIL or DMK (legacy airport-country diagnostic; not the source Status Route INT category) | ✅ matches |
| 710 unique AWBs | 710 | ✅ |
| 27 AWBs with two QG legs | 27 | ✅ |
| Chargeable weight per row 268,658 kg | 268,658.4 kg | ✅ |
| Chargeable weight by unique AWB 261,938 kg | 261,937.9 kg | ✅ |
| Actual Gross Weight empty | empty in July, absent in August | ✅ |
| Currency USD | **Partly**: revenue values are IDR; column AG (`USD`) holds the IDR/USD exchange rate (17,926). USD revenue = IDR ÷ AG = US$ 93,616.19 for the 737 international rows | ⚠️ clarified |
| Flight frequency uses `flight` field | `flight_no` (+ date + leg) → 242 international flight legs in Aug | ✅ |
| Column AG = USD exchange | ✅ (in July the same column is AS) | ✅ |
| Basic fare for transit AWB counted once | `basic_fare` is filled once per AWB (and holds kg) | ✅ |

The uploaded August file is therefore the **complete** August flown-cargo extract (domestic + international), of which the historical "Internasional ags26" file is the international-leg subset.

## 3. Open questions for the data owner
1. Business meaning of `Status Route` DOM1 / DOM2 (observed: DOM1 = Jakarta-origin journeys) and the intended value for BDO routes (currently `0`).
2. Is `discount` already deducted in `total_revenue`?
3. Can `actual_gross_weight` and a monetary basic fare be provided?
4. Definition of "Crown performance" (`promo_code = CROWN` exists in August only).
5. Capacity per flight (for utilisation) and market data (for market share).

## 4. Dataset-level findings (generated from the platform database)

<!-- GENERATED:DATASETS -->

_Generated 2026-12-02 08:08 UTC by `npm run validation-report`._

## Dataset #1 — Citilink Flown Cargo — July 2026

| Item | Value |
|---|---|
| Source file | `Cargo_July_2026.xlsx` (sheet `Sheet1`, SHA-256 `c6033fcb2c44da61…`) |
| Reporting period | 2026-07 |
| Business category / scope | Flown Cargo (AWB leg level) / MIXED |
| Structure family | FLOWN_AWB_LEG |
| Validation status | **PASSED_WITH_WARNINGS** |
| Dataset status | ACTIVE |
| Source rows | 79,688 (imported: 79,688; excluded from KPIs: 0) |
| Unique AWB | 70,297 (with >1 leg: 9,011) |
| Σ chargeable_weight (rows) | 7,817,000.71 kg |
| Σ basic_fare (once per AWB) | 6,981,650.79 kg |
| Σ total_revenue | Rp 90,807,174,099.94 |
| USD rate(s) | 17910 |
| Flown date range | 2026-07-01 → 2026-07-31 |
| AWB with >1 agent | 0 |
| AWB without basic_fare / with >1 basic_fare | 0 / 0 |

**Column mapping (canonical ← source header)**

| Canonical field | Source header |
|---|---|
| awb | `airway_bill_no` |
| booking_date | `booking_date` |
| flown_date | `flown_date` |
| flight_no | `flight_no` |
| ac_type | `ac_type` |
| origin | `origin` |
| destination | `destination` |
| agent_name | `agent_name` |
| agent_code | `agent_code` |
| agent_type | `agent type` |
| product | `product` |
| commodity | `commodity` |
| pieces | `pieces` |
| chargeable_weight | `chargeable_weight` |
| actual_gross_weight | `actual_gross_weight` |
| basic_fare_raw | `basic_fare` |
| rate | `rate` |
| discount | `discount` |
| total_revenue | `total_revenue` |
| usd_rate | `USD` |
| itinerary | `flight_no_transit (1)` |
| route | `Route` |
| status_route_src | `Status Route` |
| promo_code | `promo_code` |
| status | `status` |

**Validation findings**

| Severity | Code | Finding | Count | Sample source rows (Excel row no.) |
|---|---|---|---:|---|
| WARNING | LEG_NOT_IN_ITINERARY | Flight leg (origin-destination) not found in itinerary text; globe shows leg only | 53 | 8041, 8099, 12994, 12995, 13292, 13293 |
| WARNING | PRODUCT_ZERO | Product value is "0" (placeholder in source) | 3 | 4804, 72328, 79339 |
| WARNING | BOOKING_AFTER_FLOWN | Booking date later than flown date | 3 | 64011, 79472, 79586 |
| INFO | ROUTE_ENDPOINT_MISMATCH | Route field differs from itinerary end points | 62 | 8099, 12994, 12995, 12996, 13291, 13292 |
| INFO | ZERO_REVENUE | Total revenue = 0 | 45 | 6348, 7961, 8091, 8095, 8165, 8785 |
| INFO | ZERO_WEIGHT | Chargeable weight = 0 (kept; contributes 0 kg) | 41 | 324, 6348, 7961, 8041, 8091, 8095 |
| INFO | SPLIT_SAME_FLIGHT | Same AWB on the same flight/date more than once (split pieces; both kept and counted) | 1 | 37981 |
| INFO | EMPTY_COLUMN_agent_code | Column "agent_code" (Agent Code) is completely empty | 1 |  |
| INFO | EMPTY_COLUMN_actual_gross_weight | Column "actual_gross_weight" (Actual Gross Weight (kg)) is completely empty | 1 |  |
| INFO | EMPTY_COLUMN_promo_code | Column "promo_code" (Promo Code) is completely empty | 1 |  |

## Dataset #2 — Citilink Flown Cargo — August 2026

| Item | Value |
|---|---|
| Source file | `Cargo_August_2026.xlsx` (sheet `Sheet1`, SHA-256 `23b439bffc8caac6…`) |
| Reporting period | 2026-08 |
| Business category / scope | Flown Cargo (AWB leg level) / MIXED |
| Structure family | FLOWN_AWB_LEG |
| Validation status | **PASSED_WITH_WARNINGS** |
| Dataset status | ACTIVE |
| Source rows | 76,211 (imported: 76,211; excluded from KPIs: 0) |
| Unique AWB | 68,034 (with >1 leg: 7,870) |
| Σ chargeable_weight (rows) | 7,749,798.37 kg |
| Σ basic_fare (once per AWB) | 6,941,107.57 kg |
| Σ total_revenue | Rp 86,171,487,519.79 |
| USD rate(s) | 17926 |
| Flown date range | 2026-08-01 → 2026-08-31 |
| AWB with >1 agent | 0 |
| AWB without basic_fare / with >1 basic_fare | 0 / 0 |

**Column mapping (canonical ← source header)**

| Canonical field | Source header |
|---|---|
| awb | `airway_bill_no` |
| booking_date | `booking_date` |
| flown_date | `flown_date` |
| flight_no | `flight_no` |
| ac_type | `ac_type` |
| origin | `origin` |
| destination | `destination` |
| agent_name | `agent_name` |
| agent_code | `agent_code` |
| agent_type | `agent type` |
| product | `product` |
| commodity | `commodity` |
| pieces | `pieces` |
| chargeable_weight | `chargeable_weight` |
| basic_fare_raw | `basic_fare` |
| rate | `rate` |
| discount | `discount` |
| total_revenue | `total_revenue` |
| usd_rate | `USD` |
| itinerary | `flight_no_transit (1)` |
| route | `Route` |
| status_route_src | `Status Route` |
| promo_code | `promo_code` |
| status | `status` |

**Validation findings**

| Severity | Code | Finding | Count | Sample source rows (Excel row no.) |
|---|---|---|---:|---|
| WARNING | STATUS_ROUTE_UNMAPPED | Status Route is empty or "0" in source (manual mapping available in Data Management) | 782 | 4761, 5208, 5294, 7057, 7299, 7350 |
| WARNING | LEG_NOT_IN_ITINERARY | Flight leg (origin-destination) not found in itinerary text; globe shows leg only | 21 | 6826, 7194, 9931, 9932, 13198, 13199 |
| WARNING | BOOKING_AFTER_FLOWN | Booking date later than flown date | 7 | 75981, 76077, 76078, 76080, 76119, 76184 |
| INFO | ROUTE_ENDPOINT_MISMATCH | Route field differs from itinerary end points | 34 | 3381, 5784, 6826, 9930, 9931, 9932 |
| INFO | ZERO_REVENUE | Total revenue = 0 | 26 | 2463, 2539, 9900, 28911, 29276, 40050 |
| INFO | ZERO_WEIGHT | Chargeable weight = 0 (kept; contributes 0 kg) | 21 | 9900, 28911, 29276, 40050, 42003, 46820 |
| INFO | EMPTY_COLUMN_agent_code | Column "agent_code" (Agent Code) is completely empty | 1 |  |
| INFO | NOT_IN_SOURCE_actual_gross_weight | Actual Gross Weight (kg): not present in this workbook | 1 |  |

