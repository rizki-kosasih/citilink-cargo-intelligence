# Data Model

## Storage (SQLite file `data/cargo.db`, via sql.js — no native build tools needed on Windows)

```
datasets ─┬─< records          (1 row per source row; standardized fields + extras JSON + flags)
          └─< issues           (validation findings with sample Excel row numbers)
status_route_map               (manual Status Route classification per journey route)
airport_override               (manually verified airport coordinates)
data/uploads/<id>_<file>       (original workbook, byte-for-byte, SHA-256 in datasets.file_sha256)
```

### `datasets`
`id, name, business_category, scope_class (DOMESTIC|INTERNATIONAL|MIXED|NOT_APPLICABLE), period_year, period_month, data_source, source_file, stored_file, file_sha256, sheet_name, upload_date, validation_status (PASSED|PASSED_WITH_WARNINGS|PASSED_WITH_ERRORS|FAILED), status (ACTIVE|ARCHIVED|INCOMPATIBLE), structure_family (FLOWN_AWB_LEG|UNSUPPORTED), row_count, imported_rows, column_mapping (JSON canonical→source header), header_list, usd_rate, notes, summary (JSON audit figures)`

### `records`
`id, dataset_id, src_row (Excel row number), awb, booking_date, flown_date, flight_no, ac_type, origin, destination, agent_name, agent_code, agent_type, product, commodity, pieces, chargeable_weight, actual_gross_weight, basic_fare_raw, rate, discount, total_revenue, usd_rate, itinerary, route, status_route_src, promo_code, status, extras (JSON of unmapped non-empty source cells), flags (bitmask)`

| Flag | Bit | Effect |
|---|---:|---|
| INVALID (missing/invalid required field) | 1 | excluded from KPIs |
| DUPLICATE (exact duplicate source row) | 2 | excluded |
| OUT_OF_PERIOD | 4 | included, warned |
| UNKNOWN_AIRPORT | 8 | included, not drawn on globe |
| ITINERARY_ISSUE | 16 | included; globe shows leg only |
| STATUS_UNMAPPED | 32 | included as `UNMAPPED` |
| ZERO_WEIGHT | 64 | included |
| SPLIT_SAME_FLIGHT | 128 | included (split pieces of one AWB on one flight) |
| BOOKING_AFTER_FLOWN | 256 | included, warned |
| CROSS_DATASET_DUP | 512 | excluded (row already in another ACTIVE dataset) |

## Analytical layer
At start-up and after each data change, ACTIVE + compatible records are loaded into an in-memory columnar store (typed arrays) with derived fields (see Data Dictionary). All modules, exports and AI insights call the same functions: `select(filters)`, `kpis()`, `groupBy()`, `pivot()`, `monthly()`, `kpiWithComparison()`. 155,899 records load in ≈3.5 s; a module payload takes ≈0.2–0.4 s on the build server.

## API (REST, JSON)
| Method & path | Purpose |
|---|---|
| `GET /api/meta` | datasets, periods, filter options, AI status |
| `POST /api/module/{home|network|flights|agents|commodity|revenue}` | module payload for `{filters}` |
| `POST /api/globe` | segments + airports for the globe |
| `POST /api/drill` | `{kind, key}` drill-down (KPIs, monthly, top lists, itineraries) |
| `POST /api/records` | paged/sorted/searchable underlying records |
| `POST /api/ai/insights`, `POST /api/ai/ask` | AI interpretation (rule-based, optional LLM) |
| `POST /api/datasets/analyze` (multipart), `/analyze/:token`, `/commit` | upload → preview/mapping/validation → import |
| `GET/PATCH/DELETE /api/datasets/:id`, `GET …/source`, `GET …/validation.md` | registry, metadata, archive, original file, report |
| `GET/PUT /api/mappings/status-route`, `/api/mappings/airports` | manual classification & coordinates |
| `POST /api/export/{csv|xlsx}` | `{filters, mode: view|full}` |

Filters object: `periods, datasetIds, dateFrom, dateTo, scope (ALL|DOM|INTL), statusRoute, origin, destination, route, sector, routeType, agent, flightNo, commodity, product, acType, agentType, airport` (all lists optional).
