# Assets and Licences

| Asset | File(s) | Source | Licence |
|---|---|---|---|
| Earth day texture (Blue Marble, with bathymetry) 4096×2048 & 2048×1024 | `client/public/textures/earth_day_*.jpg` | NASA Visible Earth "Blue Marble", via the three-globe example assets (github.com/vasturiano/three-globe) | NASA imagery — public domain |
| Night lights 2048×1024 | `earth_night_2048.jpg` | NASA Earth at Night (Black Marble) via three-globe examples | Public domain |
| Topography (bump) + ocean mask | `earth_aux_2048.jpg` (R = topology, G = water mask) | NASA-derived maps via three-globe examples | Public domain |
| Clouds 2048×1024 | `earth_clouds_2048.jpg` (B channel of the three.js example texture) | Solar System Scope (solarsystemscope.com/textures), via three.js examples | CC BY 4.0 — attribution shown on the globe |
| Coastlines & country borders 1:50m | `client/public/geo/world_lines_50m.json` | Natural Earth (naturalearthdata.com) | Public domain |
| Airport coordinates (4,008 airports) | `server/reference/airports.json` | OurAirports (ourairports.com/data) | Public domain |
| Inter font | npm `@fontsource/inter` | Rasmus Andersson | SIL Open Font Licence |
| Citilink logo | `client/public/brand/citilink-logo.png` | Uploaded by the user (official) | Citilink property — displayed unmodified (byte-identical, original proportions) |

**Optional 8K texture.** For sharper close-ups on the *High Quality* profile, place a NASA Blue Marble image resized to exactly 8192×4096 as `client/public/textures/earth_day_8192.jpg` (and in `client/dist/textures/` if already built). The app detects and uses it automatically on GPUs that support 8192-px textures, falling back to 4K otherwise. It is not shipped because it could not be downloaded in the build environment.
