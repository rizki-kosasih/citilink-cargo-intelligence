# Route Classification

## 1. Three route concepts (never mixed)

| Concept | Field | Example | Used for |
|---|---|---|---|
| **Flight leg / sector** | `origin`–`destination` of the record | `CGK-UPG` | Flights, stations, flown weight, globe QG arcs |
| **Journey route (O&D)** | `Route` | `PLW-TNJ` | Route performance, agent route mix |
| **Itinerary** | `flight_no_transit (1)` | `PLW - CGK (GA) - TNJ (QG)` | Direct vs transshipment, true path on the globe |

Itinerary grammar: `ORIGIN - AIRPORT (CARRIER) - AIRPORT (CARRIER) …`; each `(XX)` is the carrier operating the segment that ends at the airport before it. All 1,031 (Jul) and 1,013 (Aug) distinct itinerary strings parse without error. Carriers present: QG, GA, SL, VJ, AK, 5J, QZ, EY, NZ, 6E, MH.

## 2. Direct vs Transshipment
- **DIRECT** — itinerary has exactly one segment (or no itinerary).
- **TRANSSHIPMENT** — itinerary has two or more segments, whether the connection is QG–QG (online transit) or interline with a partner (e.g. GA).
- Classification is an AWB attribute: Jul 58,698 direct / 11,599 transshipment AWB; Aug 57,345 / 10,689.
- The source `promo_code = TRANSHIPMENT` (Aug only) is a commercial code and is **not** used for this classification.

## 3. Cargo business category — source Status Route (global classification)

The global business-category filter and all category-level analytics use the workbook's **Status Route** field, not airport-country inference. Values are normalized centrally in `server/engine/statusRoute.js`:

| Canonical category | Accepted source values | Display label |
|---|---|---|
| `DOM1` | `DOM1`, `DOM 1`, `DOMESTIC1` | DOM 1 |
| `DOM2` | `DOM2`, `DOM 2`, `DOMESTIC2` | DOM 2 |
| `INTERNATIONAL` | `INT`, `INTL`, `INTERNATIONAL` | INT |

There is **no Unmapped category**. If the source value is empty, `0` or unrecognized, the engine first checks the manual `status_route_map` by route; if there is no manual value it applies the source rule (`inferStatusRoute`):

| O&D route origin | Category |
|---|---|
| CGK or HLP (Jakarta) | DOM 1 |
| any other Indonesian airport | DOM 2 |
| airport outside Indonesia | INT |

This rule reproduces **every** source-classified Jul/Aug 2026 record (154,335 records, 0 exceptions — asserted in `reconcile.test.js`). In the seed data it only applies to the 782 Aug 2026 records with Status Route = `0` (all BDO-origin routes → DOM 2). The workbook value is preserved in `statusRouteSrc`, the basis (`SOURCE` / `MANUAL` / `RULE`) in `statusRouteBasis`, and Data Management lists the rule-classified routes so they can be overridden.

`All Cargo` = DOM 1 + DOM 2 + INT exactly.

The older derived `legScope` and `journeyScope` fields remain available for technical/diagnostic context only. They do **not** drive the global category filter, Home split, Network route groups, Commodity mix, Revenue category split, AI category insight, or exports.

## 4. Source Status Route observations

The supplied seed workbooks contain these source counts (before any manual route mapping):

| Reporting month | DOM 1 | DOM 2 | INT | Unmapped (`0`) | Total |
|---|---:|---:|---:|---:|---:|
| July 2026 | 35,644 | 43,615 | 429 | 0 | 79,688 |
| August 2026 | 34,853 | 40,214 | 362 | 782 | 76,211 |

These counts describe the source labels, not a separately inferred airport-country definition.

## 5. Globe drawing rules
- Every QG leg is drawn from actual records (`origin → destination`, direction preserved; reverse direction drawn on a slightly higher arc).
- Transshipment journeys are drawn **segment by segment**, including partner-carrier segments taken from the itinerary (thinner, light-orange dashed, labelled with the carrier; no QG flights or revenue attributed to them). A direct line between journey origin and destination is never drawn for a transit shipment.
- Direct = solid Citilink green; transshipment = dashed orange. Line width ∝ √(flown weight), clamped to 1–5.5 px.
- Coordinates: OurAirports snapshot (4,008 airports with IATA codes). All 66 airports in the two datasets are matched; unknown codes are listed in Data Management and are not drawn until a user enters verified coordinates.
