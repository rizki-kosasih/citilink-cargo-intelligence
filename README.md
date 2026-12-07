# CITILINK CARGO INTELLIGENCE

Enterprise cargo business-intelligence platform for Citilink: DOM 1, DOM 2, and INT cargo categories, multi-dataset, multi-month, with an interactive HD 3D Earth globe, seven analytical modules, a floating AI cargo analyst (bottom-right), trend lines on time charts, data management and CSV/XLSX/PDF exports.

**Stack:** React 18 + Vite + TypeScript + Tailwind CSS · Three.js + React Three Fiber + Drei · ECharts · Node.js + Express REST API · SQLite (sql.js, no native build tools) · SheetJS · jsPDF.

---

## 1. Installation on Windows 10 (step by step)

1. Install **Node.js LTS** (version 20 or 22) from <https://nodejs.org> — accept the defaults.
2. Extract `citilink-cargo-intelligence.zip`, e.g. to `C:\CitilinkCargo`.
3. Open **PowerShell** (Start → type *PowerShell*) and run:

```powershell
cd C:\CitilinkCargo\citilink-cargo-intelligence
node -v                      # should print v20.x or v22.x
npm install                  # first time only, 1–3 minutes
npm run build                # builds the web app (≈ 10 s)
npm start                    # starts the server
```

4. Open **http://localhost:3000** in Chrome or Edge.
5. To stop: press `Ctrl + C` in the PowerShell window. Next time only `npm start` is needed.

One-click alternative: right-click `start.ps1` → *Run with PowerShell* (or double-click `start.bat`). If PowerShell blocks scripts:

```powershell
powershell -ExecutionPolicy Bypass -File .\start.ps1
```

On the **first** `npm start` the July and August 2026 workbooks in `data\seed\` are imported automatically into `data\cargo.db` (≈ 30–60 s on a laptop; progress is shown in PowerShell). Later starts take a few seconds. If `cargo.db` is deleted, the import simply runs again.

### Citilink AI & berita (`.env`) — gratis
```powershell
Copy-Item .env.example .env
notepad .env
```
- **Tanpa key apa pun**, Citilink AI langsung aktif melalui endpoint publik gratis Pollinations (tanpa daftar).
- **Disarankan:** buat key **Google Gemini gratis** di <https://aistudio.google.com/apikey> (tanpa kartu kredit), lalu isi `GEMINI_API_KEY=...`. Kualitas jawaban dan analisis gambar jauh lebih baik dan lebih stabil.
- Alternatif gratis lain: `GROQ_API_KEY` (<https://console.groq.com/keys>) dan `OPENROUTER_API_KEY` (model `:free`). Jika satu penyedia gagal/limit habis, server otomatis mencoba penyedia berikutnya.
- Restart server (`Ctrl+C`, lalu `npm start`) setelah mengubah `.env`. Penyedia aktif tampil di header panel AI dan di log PowerShell.
- `PORT=3000` — ganti jika port 3000 dipakai.

**Fitur Citilink AI** (tombol kanan bawah, semua modul): chat umum seperti ChatGPT/Gemini/Claude, menjawab pertanyaan data dashboard sesuai filter aktif, unggah gambar (tombol, tempel `Ctrl+V`, atau seret), jawaban streaming, tombol stop, salin, jawab ulang, riwayat tersimpan di browser.

**Ticker berita** (Executive Home, di atas filter): berita terbaru dari Google News RSS untuk topik cuaca penerbangan, kargo udara, kargo laut, avtur, industri penerbangan, Citilink, dan air cargo global. AI merangkum, mengklasifikasikan, dan menilai dampaknya; diperbarui otomatis tiap 30 menit. Klik **Perbesar** untuk daftar lengkap + detail, dan ikon ⚙ untuk mengatur topik/kata kunci.

> Catatan privasi: pertanyaan, gambar, dan ringkasan data dashboard dikirim ke penyedia AI yang dipakai. Untuk data sensitif, gunakan key milik perusahaan dan set `AI_DISABLE_KEYLESS=1`.

### Other commands
```powershell
npm test                     # reconciliation tests (engine totals vs. audited workbook figures)
npm run seed -- --force      # re-import the seed workbooks (creates new dataset versions)
npm run validation-report    # regenerate docs\DATA_VALIDATION_REPORT.md from the database
npm run dev                  # developer mode with hot reload: http://localhost:5173
```

### Graphics
Use Chrome or Edge with hardware acceleration ON (`chrome://settings/system` → *Use graphics acceleration when available*). The globe auto-detects the GPU and recommends **Balanced** for Intel HD Graphics 520; change via the *Layers* button on the globe (High / Balanced / Performance).

---

## 2. Folder structure

```
citilink-cargo-intelligence/
├─ package.json, package-lock.json, start.ps1, start.bat, .env.example
├─ server/                         Node.js + Express API
│  ├─ index.js                     server entry (serves API + built web app)
│  ├─ config.js, db.js, seed.js    paths, SQLite persistence, first-run import
│  ├─ import/                      canonical.js (field model), parser.js (SheetJS), importer.js (validation), itinerary.js
│  ├─ engine/                      store.js (in-memory column store), aggregate.js (ALL KPI formulas), modules.js (module payloads)
│  ├─ ai/                          rules.js (interpretation engine), analyst.js (Q&A + optional LLM)
│  ├─ export/exporter.js           CSV + XLSX
│  ├─ routes/api.js                REST endpoints
│  ├─ reference/airports.json      OurAirports coordinates (public domain)
│  ├─ scripts/                     seed.js, validation-report.js
│  └─ tests/reconcile.test.js      reconciliation tests
├─ client/                         React + Vite + TypeScript web app
│  ├─ public/textures, geo, brand  Earth textures, coastlines, official logo (unmodified)
│  └─ src/
│     ├─ pages/                    8 modules: Home, Network, Flights, Agents, Commodity, Revenue, AIAnalyst, DataManagement
│     ├─ components/globe/         GlobeView, Earth (shaders), RouteLayer, AirportLayer, CameraRig, quality profiles
│     ├─ components/charts|drill|layout|ui
│     ├─ pdf/report.ts             PDF management report
│     └─ lib/                      store (filters), api, format, chart theme
├─ data/
│  ├─ cargo.db                     SQLite database
│  ├─ uploads/                     original uploaded workbooks (byte-for-byte)
│  └─ seed/                        initial workbooks + seed.json metadata
└─ docs/                           governance & reports (see below)
```

## 3. Documentation
| File | Content |
|---|---|
| `docs/BUSINESS_SCOPE.md` | what the datasets contain, categories, available/unavailable metrics |
| `docs/DATA_DICTIONARY.md` | canonical fields + exact source column profile of both workbooks |
| `docs/DATA_VALIDATION_REPORT.md` | audit results, reference-figure verification, per-dataset findings |
| `docs/KPI_DEFINITIONS.md` | every formula + reconciliation table |
| `docs/DATA_MODEL.md` | tables, flags, API |
| `docs/DATA_MERGING_RULES.md` | how datasets/months/categories are combined |
| `docs/ROUTE_CLASSIFICATION.md` | leg vs O&D vs itinerary, direct/transshipment, dom/intl, Status Route |
| `docs/TESTING_REPORT.md` | what was tested and how |
| `docs/GLOBE_PERFORMANCE_REPORT.md` | 3D globe rendering & performance |
| `docs/KNOWN_LIMITATIONS.md` | honest list of gaps |
| `docs/ASSETS_AND_LICENSES.md` | texture, map and airport data licences |

## 4. Monthly operation
Data Management → *Upload a new dataset* → choose the workbook → check the column mapping and validation findings → set reporting month/year and dataset `scope_class` metadata → **Import dataset**. Record-level business categories are driven separately by the workbook Status Route field. Archive a dataset to exclude it without deleting it.


## Latest revision
See `docs/REVISION_NOTES.md` (full-number formatting, KG/TON switch, transparent HD logo, scrollable airport route explorer, responsive layout, gradient theme).
