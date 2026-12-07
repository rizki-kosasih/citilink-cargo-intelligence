# Known Limitations (honest list)

## Data
1. **Actual gross weight** is empty (July) / absent (August). All weight KPIs use chargeable weight; gross weight is never substituted.
2. **Basic fare** in the source is a kilogram value (once per AWB), not money. A monetary basic-fare KPI cannot be produced.
3. **Discount** semantics are unverified; revenue is shown as `total_revenue` without deducting `discount`.
4. **Status Route DOM1/DOM2** business meaning is not documented by the supplied source. The platform uses the source labels as supplied and does not infer their meaning from airport countries. August has 782 records with source value `0`; these remain `UNMAPPED` until manually classified by route in Data Management.
5. **Rate** mixes IDR and USD; it is not aggregated.
6. **Booking vs flown** is limited to lead time: booked weights are empty and only flown (`ARR`) shipments are present.
7. **Utilisation / load factor, market share** need capacity and external market data (not uploaded).
8. **Crown performance** is not computed — no verified definition. `promo_code` exists only in August.
9. **Only two months**: MoM is Jul→Aug; trends and "declining" findings are two-point comparisons (seasonality not separable). No YoY.
10. **Flight frequency** counts flights that carried cargo; flights without cargo are invisible in this data.

## 3D globe
11. Base imagery is 4096×2048 (≈ 9.8 km/pixel at the equator). Close zoom is limited (min. camera distance 1.5 Earth radii) and vector coastlines keep edges crisp, but terrain is not street-level sharp. An optional 8K texture can be dropped in (see `ASSETS_AND_LICENSES.md`).
12. Performance on the target laptop (i5-6200U / Intel HD 520) could **not be measured on real hardware** in the build environment; only software (SwiftShader) rendering was available. Draw calls and triangle counts are low (see `GLOBE_PERFORMANCE_REPORT.md`) and the app lowers resolution automatically if FPS drops, but please confirm on the laptop (Layers → shows live FPS).
13. Partner-carrier (interline) legs are drawn from itinerary text; they carry no QG revenue/flight metrics.
14. Labels are shown for the 10 busiest stations (plus the selected one) to avoid clutter.

## AI analyst
15. Without `ANTHROPIC_API_KEY`, answers come from the rule-based interpretation engine (intent keywords, English + Bahasa Indonesia). The LLM path is implemented server-side but **was not tested with a live key** in the build environment.

## Platform
16. Single-user local application: no login/roles. Intended for an internal machine or behind a corporate reverse proxy.
17. SheetJS is the npm build 0.18.5 (the newer 0.20.x is only on cdn.sheetjs.com, which was unreachable here). 0.18.5 has published advisories for **maliciously crafted** files (prototype pollution / ReDoS). Only upload trusted internal workbooks, or upgrade on a machine with internet access:
    `npm install https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`
18. Full-dataset XLSX export (≈ 156k rows) is ≈ 55 MB and takes 15–40 s on a laptop; CSV is faster.
19. PDF export is generated in the browser; the globe snapshot is included only in *Current view* mode when the globe is on screen.
