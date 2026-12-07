# Revision notes

## Revision 3 (Dec 2026)

1. **Export menu always on top.** The Export dropdown is rendered in a portal (`ExportMenu.tsx`) with a fixed position, so the filter bar, glass cards or the globe can no longer cover it on any module (Home, Network, Flight, Agent, Commodity, Revenue, Data). Header / filter bar stacking order was also fixed so filter dropdowns open above page content.
2. **Trend lines on charts.** Every time-ordered chart now shows a straight least-squares trend line (`trendSeries` in `charts/options.ts`): green ▲ when rising, red ▼ when falling, grey ► when flat (< 1 % change), labelled with the % change over the period. Applied to daily revenue / flown-weight trends (one line per month), the flight-frequency + kg-per-flight combo (both panels), weekday pattern, cargo-per-flight distribution, booking lead-time buckets and the drill-down daily chart. Trend lines are hidden from tooltips. Ranking (Top-N), Pareto, donut, heatmap and category-comparison charts have no time order, so a trend line would be meaningless there and is not drawn.
3. **No "Unmapped" category.** Only DOM 1, DOM 2 and INT remain (filter, Home donut, Network, Commodity, Revenue, exports, AI). Records with Status Route empty/0 are classified by the source rule (route origin CGK/HLP = DOM 1, other Indonesian origin = DOM 2, foreign origin = INT), which matches 100 % of source-classified records. DOM 1 + DOM 2 + INT = All Cargo. See ROUTE_CLASSIFICATION.md.
4. **AI Cargo Analyst moved to the bottom-right corner** as a floating assistant (`components/ai/AIAssistant.tsx`) available on every module, with Ask and Insights tabs, expand/shrink and full-screen on phones. It is no longer a sidebar module (Data Management is now module 07); old `#/ai` links open the assistant.
5. **KPI info icons work on every module.** The (i) icon on each KPI card opens its definition on hover, keyboard focus or tap (portal tooltip, never clipped). Every KPI card in every module and in the drill-down drawer now has a definition.

## Earlier revisions

1. **Full numbers, no abbreviations.** Weight and revenue are written in full everywhere (KPI cards, charts, tooltips, globe, drill-down, PDF and AI insight text):
   `13,918,515 kg`, `Rp 9,880,123,456`, `US$ 9,880,123.45`. The `kt`, `t`, `mn`, `bn` shorthand is gone.
2. **KG / TON switch** in the header (next to IDR / USD). The choice is remembered in the browser. Underlying data stays in kg.
3. **Logo**: background removed (transparent PNG) so it blends with the sidebar; HD master in `client/public/brand/citilink-logo-hd.png` (4732 px wide), display version `citilink-logo.png` (2400 px).
4. **Airport route explorer** rebuilt (`client/src/components/network/AirportRouteExplorer.tsx`): fixed-height card, the route list scrolls inside it and lists every direct + transshipment route of the clicked airport label. All / Direct / Transshipment tabs, route filter box, full leg path per route.
5. **Responsive**: slide-in menu on phones/tablets, wrapping header and filter bar, auto-fitting KPI grid, globe height adapts to the screen, charts adapt legends/labels on narrow cards, wide tables scroll horizontally.
6. **Modern gradient look**: soft pastel canvas, rounded glass cards, pill controls, dark-pill navigation, gradient bars / donuts / areas / heatmap (`client/src/lib/chartTheme.ts` holds the palette).

---

## Revision v4 — Citilink AI (free LLM) + AI news ticker

- **Citilink AI** replaces the rule-based-only analyst chat. New free provider chain on the server (`server/ai/llm.js`): Gemini free tier → Groq free tier → OpenRouter free models → Anthropic (optional, paid) → Pollinations (free, keyless fallback, works with zero configuration). Automatic fail-over between providers.
- New streaming endpoint `POST /api/ai/chat` (`server/ai/chat.js`): general-purpose assistant (any topic) that also receives a compact analytics-engine snapshot for the active filters and the latest headlines, so dashboard questions use real figures. Supports up to 4 images per message (downscaled client-side). JSON body limit raised to 25 MB.
- Chat UI rewritten: Markdown answers (tables, lists, code), streaming with stop, copy, regenerate, image upload via button / paste / drag & drop, history kept in browser storage, full-screen on mobile. Rule-based *Insights* tab kept.
- **News ticker** on Executive Home above the filter bar (`client/src/components/news/NewsTicker.tsx`, `server/news/news.js`): Google News RSS per topic (weather, air cargo, sea freight, jet fuel, aviation, Citilink, global air cargo), AI summary + category + impact + Citilink impact analysis, executive brief, auto refresh every 30 minutes (server) / 10 minutes (client), cache in `data/news-cache.json`, keyword-classifier fallback. Expand modal with category filters and detail view; topic editor stored per browser.
- Executive Home: *AI Executive Insights* card removed; Cargo Classification and Direct vs Transshipment now fill the right column (2-up on tablets).
- Responsiveness: collapsible filter bar on phones, compact AI launcher on phones, `dvh` units for the chat panel.
- Other modules: filter bar stays at the top (no ticker).

---

## Revision v5 — perbaikan Citilink AI

- **Panel AI tidak lagi memanjang ke atas.** Kelas `sm:h-auto` bertabrakan dengan tinggi panel, sehingga panel ikut tinggi isi chat dan header-nya keluar layar. Sekarang tinggi tetap (680 px / 860 px saat diperbesar) dengan batas `max-h: 100dvh - 120px`.
- **Error `PAYLOAD_TOO_LARGE` diperbaiki.** Endpoint gratis tanpa key (Pollinations) hanya menerima ±16.000 karakter. Setiap penyedia kini punya batas karakter sendiri (`charBudget`), dan snapshot dashboard dibuat dalam 3 tingkat detail (full / medium / small) sesuai batas tersebut. Riwayat chat dipotong agar muat. Jika penyedia masih menolak karena terlalu besar, server otomatis mencoba ulang dengan prompt paling ringkas.
- Analisis berita AI dikirim per kelompok 8 berita agar tidak melewati batas penyedia gratis (`NEWS_AI_BATCH`).
- Pesan error di chat dipersingkat dan menyarankan pengisian `GEMINI_API_KEY`.
