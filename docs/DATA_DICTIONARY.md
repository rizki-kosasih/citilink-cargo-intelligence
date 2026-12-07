# Data Dictionary

Two parts: (A) the **standardized fields** used by the platform, with their source columns; (B) an exact profile of **every source column** in both uploaded workbooks.

## A. Standardized (canonical) fields

Source headers are matched exactly first, then case/space-insensitively. Each source column is used for at most one canonical field. Unmapped non-empty source values are preserved per record in `records.extras` (JSON, keyed by column letter + header).

| Canonical field | Type | Meaning | July source (col) | August source (col) | Notes |
|---|---|---|---|---|---|
| `awb` | text | Airway bill number (`ppp-nnnnnnnn`, prefix = issuing airline) | `airway_bill_no` (A) | `airway_bill_no` (A) | Required |
| `booking_date` | date | Booking date | `booking_date` (B) | `booking_date` (B) | Excel serial → ISO date |
| `flown_date` | date | Date the QG leg was flown | `flown_date` (C) | `flown_date` (C) | Required. Reporting month is set by dataset metadata |
| `flight_no` | text | QG flight number of this leg | `flight_no` (D) | `flight_no` (D) | Required. Basis of flight frequency |
| `ac_type` | text | Aircraft type | `ac_type` (E) | `ac_type` (E) | A320 / ATR |
| `origin`, `destination` | IATA | Origin and destination of **this flight leg** | F, G | F, G | Required |
| `agent_name` | text | Selling agent | H | H | 1 agent per AWB (verified) |
| `agent_code` | text | Agent code | I (empty) | I (empty) | Not usable |
| `agent_type` | text | AWB stock: `GA` (126-) or `CITILINK` | `agent type` (AR) | `agent type` (AF) | |
| `product` | text | Product group | J | J | July has 3 rows with value `0` |
| `commodity` | text | Commodity code + description | K | K | |
| `pieces` | number | Pieces | L | L | |
| `chargeable_weight` | kg | Chargeable weight carried on this leg | Q | M | Required. Summed over legs = flown leg weight |
| `actual_gross_weight` | kg | Actual gross weight | P (**empty**) | not present | Never replaced by chargeable weight |
| `basic_fare_raw` | kg | **Despite its name, holds kilograms**: equals `chargeable_weight` and is filled on exactly one leg per AWB | S | O | Used as AWB weight counted once |
| `rate` | number | Rate per kg (IDR for domestic, mostly USD for international legs) | R | N | Informational only — currency mixed |
| `discount` | IDR | Discount field | V | P | Shown raw; not deducted (see limitations) |
| `total_revenue` | IDR | Revenue of this leg (prorated for multi-leg AWB) | Z | S | Additive across legs |
| `usd_rate` | IDR/USD | Monthly exchange rate | `USD` (AS) | `USD` (AG) | 17,910 (Jul), 17,926 (Aug) |
| `itinerary` | text | Full routing incl. partner carriers, e.g. `PLW - CGK (GA) - TNJ (QG)` | `flight_no_transit (1)` (AE) | `flight_no_transit (1)` (U) | Basis of direct/transshipment |
| `route` | text | Journey origin–destination (O&D) | `Route` (AM) | `Route` (AC) | = itinerary end points in 99.9 % of rows |
| `status_route_src` | text | Original source classification, preserved as supplied | `Status Route` (AN) | `Status Route` (AD) | Aug: 782 rows = `0` |
| `promo_code` | text | Promo / product code | X (empty) | R | Aug only: GENERAL, MAILS, TRANSHIPMENT, CROWN, SAB, RSP PRIORITY |
| `status` | text | Shipment status | AD | T | All `ARR` |

**Columns preserved in `extras` only** (not used in calculations): July `Flown Date` (AK, duplicate of `flown_date`), `Flown Time` (empty), three blank-header columns AO–AQ (one cell `JUL`), and other completely empty columns; August `Flown Date` (AA, mixed Excel dates/serials — identical to `flown_date` after conversion), `Flown Time` (empty), `Month` (AE, `AUG`).

### Derived fields (computed in `server/engine/store.js`)

| Field | Rule |
|---|---|
| `period` | Reporting month from dataset metadata (`YYYY-MM`) |
| `sector` | `origin-destination` of the leg |
| `legScope` | Legacy diagnostic: `DOM` if both leg airports are in Indonesia, else `INTL`; not used for business-category filtering |
| `journeyScope` | Legacy diagnostic: `DOM` if every itinerary airport is in Indonesia, else `INTL`; not used for business-category filtering |
| `routeType` | `TRANSSHIPMENT` if the itinerary has > 1 segment, else `DIRECT` |
| `statusRoute` | Canonical category from source Status Route: `DOM1`, `DOM2`, `INTERNATIONAL`, or `UNMAPPED`; `0`/empty first checks manual route mapping |
| `awbW` | AWB weight in that dataset: `basic_fare` value of the AWB (fallback: max leg chargeable weight, flagged) |
| `flightLeg` | `flight_no + flown_date + origin + destination` |
| `revUsd` | `total_revenue ÷ usd_rate` |
| `leadDays` | `flown_date − booking_date` |

## B. Source column profile (exact headers)

### Cargo_July_2026.xlsx — worksheet `Sheet1` (79,688 data rows × 45 columns, header in row 1)

| Col | Header (exact) | Non-empty | Distinct | Example values |
|---|---|---:|---:|---|
| A | `airway_bill_no` | 79,688 | 70,297 | 126-02882762, 126-02882924, 126-02883005 |
| B | `booking_date` | 79,688 | 71 | 2026-06-29 00:00:00, 2026-06-30 00:00:00, 2026-07-15 00:00:00 |
| C | `flown_date` | 79,688 | 31 | 2026-07-02 00:00:00, 2026-07-01 00:00:00, 2026-07-03 00:00:00 |
| D | `flight_no` | 79,688 | 290 | QG-974, QG-416, QG-976 |
| E | `ac_type` | 79,688 | 2 | A320, ATR |
| F | `origin` | 79,688 | 39 | CGK, DPS, UPG |
| G | `destination` | 79,688 | 40 | TNJ, PNK, TJQ |
| H | `agent_name` | 79,688 | 334 | CAKRAWALA ANTARA NUSAN, MERPATI LINTAS CAKRAWA, CSC AJC AIRPORT SOEKAR |
| I | `agent_code` | 0 | 0 |  |
| J | `product` | 79,688 | 13 | Wet Cargo, Genco, Fresh Fish |
| K | `commodity` | 79,688 | 161 | 1029-LIVE SHRIMP SEEDS, 10003-CONSOL, 10001-GENERAL CARGO |
| L | `pieces` | 79,688 | 165 | 15, 2, 1 |
| M | `booking_gross_weight` | 0 | 0 |  |
| N | `volume_weight` | 0 | 0 |  |
| O | `reservation_weight` | 0 | 0 |  |
| P | `actual_gross_weight` | 0 | 0 |  |
| Q | `chargeable_weight` | 79,688 | 2,807 | 345.0, 13.0, 87.0 |
| R | `rate` | 79,688 | 806 | 35900.0, 24500.0, 15400.0 |
| S | `basic_fare` | 70,297 | 2,189 | 345.0, 13.0, 87.0 |
| T | `surcharge` | 0 | 0 |  |
| U | `basic_fare_surcharge` | 0 | 0 |  |
| V | `discount` | 79,688 | 19,326 | 0.0, 11330.55, 54450.0 |
| W | `additional_discount` | 0 | 0 |  |
| X | `promo_code` | 0 | 0 |  |
| Y | `admin_fee` | 0 | 0 |  |
| Z | `total_revenue` | 79,688 | 22,578 | 4706490.0, 159250.0, 1339800.0 |
| AA | `insurance` | 0 | 0 |  |
| AB | `vat` | 0 | 0 |  |
| AC | `nta` | 0 | 0 |  |
| AD | `status` | 79,688 | 1 | ARR |
| AE | `flight_no_transit (1)` | 79,688 | 1,031 | PLW - CGK (GA) - TNJ (, LOP - CGK (GA) - PNK (, SRG - CGK (QG) - TJQ ( |
| AF | `stopover (1)` | 0 | 0 |  |
| AG | `flight_no_transit (2)` | 0 | 0 |  |
| AH | `stopover (2)` | 0 | 0 |  |
| AI | `service` | 0 | 0 |  |
| AJ | `refund_factor` | 0 | 0 |  |
| AK | `Flown Date` | 79,688 | 31 | 2026-07-02 00:00:00, 2026-07-01 00:00:00, 2026-07-03 00:00:00 |
| AL | `Flown Time` | 0 | 0 |  |
| AM | `Route` | 79,688 | 656 | PLW-TNJ, LOP-PNK, SRG-TJQ |
| AN | `Status Route` | 79,688 | 3 | DOM2, DOM1, INTERNATIONAL |
| AO | `*(blank header)*` | 1 | 1 | JUL |
| AP | `*(blank header)*` | 0 | 0 |  |
| AQ | `*(blank header)*` | 0 | 0 |  |
| AR | `agent type` | 79,688 | 2 | GA, CITILINK |
| AS | `USD` | 79,688 | 1 | 17910 |

### Cargo_August_2026.xlsx — worksheet `Sheet1` (76,211 data rows × 33 columns, header in row 1)

| Col | Header (exact) | Non-empty | Distinct | Example values |
|---|---|---:|---:|---|
| A | `airway_bill_no` | 76,211 | 68,034 | 126-00039804, 126-00475985, 126-02890764 |
| B | `booking_date` | 76,211 | 58 | 2026-08-08 00:00:00, 2026-08-21 00:00:00, 2026-08-26 00:00:00 |
| C | `flown_date` | 76,211 | 31 | 2026-08-10 00:00:00, 2026-08-23 00:00:00, 2026-08-26 00:00:00 |
| D | `flight_no` | 76,211 | 282 | QG-500, QG-523, QG-427 |
| E | `ac_type` | 76,211 | 2 | A320, ATR |
| F | `origin` | 76,211 | 39 | DPS, SIN, UPG |
| G | `destination` | 76,211 | 40 | DIL, CGK, PNK |
| H | `agent_name` | 76,211 | 338 | GSSA SUB - AIR PLANNER, GSSA SUB - UNION AIR F, SURYAGITA NUSARAYA -IN |
| I | `agent_code` | 0 | 0 |  |
| J | `product` | 76,211 | 12 | Genco, Fresh Fish, Wet Cargo |
| K | `commodity` | 76,211 | 164 | 10001-GENERAL CARGO, 10003-CONSOL, 0300-FRESH SEAFOOD |
| L | `pieces` | 76,211 | 152 | 3, 1, 56 |
| M | `chargeable_weight` | 76,211 | 2,584 | 56.5, 10.0, 2134.0 |
| N | `rate` | 76,211 | 736 | 3.02999999999999, 33.0, 23900.0 |
| O | `basic_fare` | 68,034 | 2,123 | 56.5, 10.0, 2134.0 |
| P | `discount` | 76,211 | 17,513 | 0.0, 478170.0, 230580.0 |
| Q | `additional_discount` | 0 | 0 |  |
| R | `promo_code` | 76,211 | 6 | GENERAL, MAILS, TRANSHIPMENT |
| S | `total_revenue` | 76,211 | 20,358 | 864669.4, 396858.0, 17273008.0 |
| T | `status` | 76,211 | 1 | ARR |
| U | `flight_no_transit (1)` | 76,211 | 1,013 | SIN - DPS (GA) - DIL (, SIN - CGK (QG), UPG - CGK (QG) - JED ( |
| V | `stopover (1)` | 0 | 0 |  |
| W | `flight_no_transit (2)` | 0 | 0 |  |
| X | `stopover (2)` | 0 | 0 |  |
| Y | `service` | 0 | 0 |  |
| Z | `refund_factor` | 0 | 0 |  |
| AA | `Flown Date` | 76,211 | 62 | 2026-08-10 00:00:00, 2026-08-23 00:00:00, 2026-08-26 00:00:00 |
| AB | `Flown Time` | 0 | 0 |  |
| AC | `Route` | 76,211 | 657 | SIN-DIL, SIN-CGK, UPG-JED |
| AD | `Status Route` | 76,211 | 4 | INTERNATIONAL, DOM2, DOM1 |
| AE | `Month` | 76,211 | 1 | AUG |
| AF | `agent type` | 76,211 | 2 | GA, CITILINK |
| AG | `USD` | 76,211 | 1 | 17926 |