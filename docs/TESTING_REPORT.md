# Testing Report

Environment: Linux build server, Node.js 22.23, headless Google Chrome (Playwright) with SwiftShader WebGL. Date: 2 Dec 2026.

## 1. Data accuracy (automated — `npm test`)
The reconciliation suite includes July/August row/AWB/weight/revenue/flight totals, source Status Route category counts, additive reconciliation across DOM1 + DOM2 + INTERNATIONAL + UNMAPPED, combined-month AWB de-duplication, and exclusive agent attribution. The historical airport-country international subset is a separate diagnostic and is no longer the business-category filter. Re-run `npm test` after installing dependencies for the current revision.

## 2. Import pipeline (API + UI, on a separate test database)
| Test | Result |
|---|---|
| Import July & August workbooks (seed) | ✅ 79,688 + 76,211 rows, `PASSED_WITH_WARNINGS`, 6–7 s each |
| Upload CSV (400 Aug rows, DD/MM/YYYY dates, 3 rows with unknown airport `ZZZ`, 1 row without weight) via the UI wizard | ✅ preview, auto-mapping, suggested period Aug 2026, findings listed (missing weight = ERROR, unknown airport = WARNING); import succeeded |
| Same rows already in an active dataset | ✅ 396 rows flagged `CROSS_DATASET_DUPLICATE` and excluded; 4 modified rows kept; KPI total +3 rows only (ZZZ rows) |
| CSV with an unrelated structure | ✅ family `UNSUPPORTED`, status `FAILED`/INCOMPATIBLE, never merged |
| Re-upload identical July workbook | ✅ blocked (HTTP 409, SHA-256 match) unless explicitly allowed |
| CSV date handling | Bug found (SheetJS US-style date guessing) → fixed (CSV read as raw text, DD/MM/YYYY) |
| Original file preserved | ✅ byte-identical copy in `data/uploads`, downloadable from Data Management |

## 3. End-to-end UI acceptance (Playwright, 26/26 pass)
Home KPI row · globe renders (31 draw calls) · canvas non-empty · official logo visible · auto-rotation animates · auto-rotate toggle · layers panel · hiding transshipment reduces draw calls (31→19) · search `CGK-UPG` selects and focuses the segment · globe → drill-down drawer · drill records table · drill → "Show on 3D globe" syncs to Network module · period + Status Route category filters create active chips · reset filters · all 8 modules render without error · AI analyst answers "Which stations show declining performance?" with engine figures · USD currency toggle · **no runtime errors in the console** · WebGL-disabled browser shows the fallback message.

Bugs found by these tests and fixed: Tailwind content-path globbing on build; effect returning a Promise (`scrollIntoView`) crashing navigation; drill drawer crash on close; SPA fallback serving HTML for missing textures.

## 4. Exports (downloaded and opened)
| Export | Result |
|---|---|
| PDF current view (Aug 2026, INT) | ✅ 4 pages: logo, title, period, business category, KPI summary with MoM, globe snapshot, charts, AI insights & recommendations, tables, definitions, data sources, generation date, page numbers (rendered to PNG and inspected) |
| PDF full dataset | ✅ 4 pages, all periods |
| XLSX current view | ✅ 10 sheets (Executive Summary, KPI Summary, Business Category, Monthly Comparison, Route, Agent, Flight & Station, Commodity, Revenue, Detailed Records); KPI Summary = 737 records / 710 AWB / 261,937.9 kg — matches reference |
| XLSX full dataset | ✅ + *Excluded Records* sheet (55 MB) |
| CSV current view | ✅ 737 data rows + header |
| CSV full dataset | ✅ 155,899 rows (39.8 MB) |
| Drill-down CSV/XLSX | ✅ via records table |

## 5. 3D globe
See `GLOBE_PERFORMANCE_REPORT.md`: rendering in all three profiles, texture loading, interaction, selection/dim, focus animation, zoom limits, visual artefact fixes. **Not tested on the physical target laptop** (no GPU hardware available in the build environment).

## 6. Not tested
- LLM mode of the AI analyst with a real API key.
- Windows-specific runtime (scripts and commands written for PowerShell/cmd; Node code is platform-neutral, sql.js needs no native compilation).
- Touch gestures on a physical touch screen (implemented through camera-controls touch mappings).


## Current revision verification note
Static source checks are performed as part of this revision. A full dependency install, Vite production build, and runtime reconciliation test could not be executed in the build environment because npm registry requests failed with DNS `EAI_AGAIN`. Run `npm install`, `npm run build`, and `npm test` on a machine with npm registry access before operational use.
