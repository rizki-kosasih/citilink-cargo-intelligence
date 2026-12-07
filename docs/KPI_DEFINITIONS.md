# KPI Definitions

All KPIs are computed by one engine (`server/engine/aggregate.js`) over the **included** flight-leg records of ACTIVE datasets that match the active filters. Rows flagged INVALID, exact DUPLICATE or CROSS_DATASET_DUP are excluded from every KPI (but stay visible in Data Management and the full-dataset XLSX export).

Notation: _R_ = set of included leg records after filters; _A(R)_ = distinct AWBs in _R_.

| KPI | Formula | Grain / notes |
|---|---|---|
| **Flight-leg records** | `|R|` | Rows, not shipments |
| **Unique AWB** | `|A(R)|` | Each AWB counted once even if it has several QG legs or appears in two months |
| **Flown leg weight (kg)** | `Σ chargeable_weight` over _R_ | Leg tonnage. A 2-leg transit AWB contributes its weight twice — correct for flights, stations and sectors |
| **Shipment weight / Total Chargeable Weight (kg)** | `Σ_{a ∈ A(R)} W(a)` with `W(a) = max(awbW)` over the AWB's records in _R_ | `awbW` = the source `basic_fare` value, which equals chargeable weight on exactly **one** leg per AWB. Transit AWB counted once. Fallback if an AWB has no `basic_fare`: max leg chargeable weight (flagged) |
| **Flight frequency** | distinct `(flight_no, flown_date, origin, destination)` in _R_ | Uses the `flight_no` field. Counts operated legs that carried cargo |
| **Flown kg per flight** | Flown leg weight ÷ Flight frequency | |
| **Revenue (IDR)** | `Σ total_revenue` over _R_ | Source revenue is leg-level and prorated across legs, so the sum does not duplicate AWB revenue |
| **Revenue (USD)** | `Σ total_revenue ÷ usd_rate` (row-level rate of its dataset) | Each month converted at its own rate (Jul 17,910; Aug 17,926 IDR/USD) |
| **Average revenue per kg** | Revenue ÷ Flown leg weight | "Yield per flown kg". Multi-leg journeys have lower per-leg yield by construction |
| **Revenue per AWB** | Revenue ÷ Unique AWB | |
| **Active agents / routes / sectors** | distinct `agent_name` / `Route` / `origin-destination` | Route = journey O&D; sector = flight leg |
| **Agent contribution** | Agent revenue ÷ total revenue | Exclusive: every AWB has exactly one agent in source (0 conflicts in Jul & Aug) |
| **Concentration (HHI)** | `Σ (agent revenue share %)²` | 0–10,000 |
| **Station outbound / inbound** | Flown leg weight where station = leg origin / leg destination | Station total = outbound + inbound |
| **Direct / Transshipment share** | Flown leg weight by route type ÷ total | Route type from itinerary segment count |
| **Booking lead time** | `flown_date − booking_date` of the AWB's first included record | Days |
| **MoM %** | `((current − previous) ÷ previous) × 100` | Previous = the immediately preceding calendar month that exists in the data. **N/A** if it does not exist, or the previous value is 0. Never labelled YoY |

### Grouped KPIs
`groupBy(dimension)` applies the same formulas per group. For AWB-level metrics by sector/station/route, an AWB that touches several groups is counted once **in each** group (so the sum over sectors can exceed the total — expected and labelled). For agents, commodity and product (AWB attributes) groups are exclusive and add up to the total (unit-tested).

### What is deliberately NOT calculated
- **Monetary basic fare** — `basic_fare` holds kilograms.
- **Net revenue after discount** — the `discount` field is shown raw; whether it is already netted in `total_revenue` cannot be verified (79 % of single-leg rows already satisfy `revenue = chargeable_weight × rate`).
- **Actual gross weight** — empty in source; chargeable weight is never substituted.
- **Utilisation / load factor, market share, Crown performance** — missing capacity data, market data and a verified definition.

### Reconciliation (automated, `npm test`)
| Check | Expected (independent pandas audit) | Engine |
|---|---|---|
| Jul rows / AWB / flown kg / AWB kg / revenue / flights | 79,688 / 70,297 / 7,817,000.71 / 6,981,650.79 / 90,807,174,099.94 / 6,597 | ✅ equal |
| Aug rows / AWB / flown kg / AWB kg / revenue / flights | 76,211 / 68,034 / 7,749,798.37 / 6,941,107.57 / 86,171,487,519.79 / 6,481 | ✅ equal |
| Aug Status Route categories | DOM1 34,853; DOM2 40,214 + 782 (Status Route = 0, BDO origin → DOM2 by rule) = 40,996; INTERNATIONAL 362 records | asserted against source workbook |
| Jul + Aug unique AWB | 70,297 + 68,034 − 149 shared AWB = 138,182 | ✅ equal |
| DOM1 + DOM2 + INTERNATIONAL = All Cargo | additive at leg level | tested in `reconcile.test.js` |
| Σ agent shipment weight = total | exclusive attribution | ✅ |

### Business category filter
The global `scope` filter is driven by canonical `statusRoute`, not airport-country-derived `legScope`. `ALL` includes every eligible record; `DOM1`, `DOM2` and `INTERNATIONAL` are mutually exclusive record categories that add up to `ALL` (see ROUTE_CLASSIFICATION.md for records whose source Status Route is empty/0).
