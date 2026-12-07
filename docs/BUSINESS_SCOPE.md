# Business Scope — Citilink Cargo Intelligence

_Status: based on an audit of the two uploaded workbooks on 2 Dec 2026. Nothing here is inferred from file names._

## 1. What the uploaded datasets actually contain

| Item | `Cargo_July_2026.xlsx` | `Cargo_August_2026.xlsx` |
|---|---|---|
| Worksheet | `Sheet1` | `Sheet1` |
| Grain | one row = one AWB on one Citilink (QG) flight leg | same |
| Data rows | 79,688 | 76,211 |
| Unique AWB | 70,297 | 68,034 |
| Flown dates | 1–31 Jul 2026 (all rows) | 1–31 Aug 2026 (all rows) |
| Shipment status | `ARR` only (flown/arrived) | `ARR` only |
| Carrier of rows | QG flight numbers only (`QG-xxx`); partner legs appear only inside the itinerary text | same |
| Aircraft | A320, ATR | A320, ATR |
| Source Status Route — DOM 1 | 35,644 rows | 34,853 rows |
| Source Status Route — DOM 2 | 43,615 rows | 40,214 rows |
| Source Status Route — INT | 429 rows | 362 rows |
| Source Status Route — Unmapped (`0`) | 0 rows | 782 rows |
| Revenue currency | IDR (`total_revenue`); USD rate column `USD` = 17,910 | IDR; `USD` = 17,926 |

**Conclusion:** both files are mixed flown-cargo extracts at AWB-leg level. The global business categories are the workbook source Status Route values DOM1, DOM2, and INTERNATIONAL. August also contains 782 source rows marked `0`, kept separately as UNMAPPED until classified. Airport-country-derived domestic/international metrics are retained only as legacy diagnostics; they no longer drive the business-category filter.

## 2. Business categories supported

| Dimension | Values | Source |
|---|---|---|
| Business category (global filter) | `DOM1`, `DOM2`, `INTERNATIONAL`, `UNMAPPED` | Canonicalized from workbook `Status Route`; empty/`0` first checks manual route mapping, then remains UNMAPPED |
| Legacy leg/journey scope | `DOM`, `INTL`, `UNKNOWN` | Derived from airport countries; diagnostic only, not used as business category |
| Route type | `DIRECT` / `TRANSSHIPMENT` | Derived from itinerary segment count |
| Product | Genco, AV, Wet Cargo, Vegetables, Fruit, Pharmaceuticals, Fresh Fish, VAL, FoodStufs, HEA, HUM, DG, `0` | Workbook `product` |
| Agent type (AWB stock) | `GA` (AWB prefix 126) / `CITILINK` (888 and other prefixes) | Workbook `agent type` |
| Dataset business category | Configurable per dataset (Flown Cargo, Domestic Cargo, International Cargo, Mail, Courier, Other) | Set by the user at upload |

The platform architecture covers **Citilink's overall cargo business**: any future workbook for another month, another scope (domestic-only, international-only) or another category can be uploaded, classified manually and either merged (compatible structure) or kept separate (incompatible structure).

## 3. Metrics that are available vs. not available

| Requested metric | Available? | Notes |
|---|---|---|
| Chargeable weight (leg & unique AWB) | ✅ | `chargeable_weight` per leg; AWB weight from `basic_fare` (see KPI definitions) |
| Actual gross weight | ❌ | Column empty in July, absent in August. Never substituted. |
| Unique AWB, pieces | ✅ | |
| Flight frequency | ✅ | Only flights that carried cargo |
| Revenue, revenue/kg, revenue/AWB | ✅ | IDR, leg-level prorated revenue |
| Basic fare (monetary) | ❌ | Column `basic_fare` holds **kilograms**, not money |
| Agent performance / contribution | ✅ | One agent per AWB (verified) |
| Booking vs flown | ⚠️ partial | Booking-to-flown lead time only. Booked weights are empty, so booked-not-flown cannot be measured |
| Route utilisation / load factor | ❌ | Needs capacity data |
| Market share | ❌ | Needs external market data |
| Crown performance | ❌ | No verified definition. `promo_code = CROWN` (Aug only, 107 rows) shown as a raw category |
| Month-on-month | ✅ | Jul → Aug 2026. YoY not possible (no 2025 data) |
