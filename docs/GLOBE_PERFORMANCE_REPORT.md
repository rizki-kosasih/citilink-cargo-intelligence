# 3D Globe — Rendering & Performance Report

## 1. Implementation
| Requirement | Implementation |
|---|---|
| Real 3D Earth (no static image / 2D map) | Three.js + React Three Fiber; `SphereGeometry` (64–128 segments) with a custom GLSL material |
| HD surface, realistic ocean | NASA Blue Marble with bathymetry, 4096×2048 (2048 placeholder loads first, 4K swaps in progressively); anisotropic filtering (×1/4/8 by profile), trilinear mipmaps, sRGB colour management |
| Lighting & shading | Per-pixel diffuse + soft terminator; sun kept at the viewer's upper-left so the inspected hemisphere is always lit; tight ocean sun-glint from an ocean mask |
| Relief | Bump shading from NASA topography (Balanced/High) |
| Night side | NASA city lights blended on the dark limb (Balanced/High) |
| Clouds | Separate slowly-rotating layer, thinned automatically when zoomed in (Balanced/High) |
| Atmosphere | Back-face Fresnel shell (blue-green), readable on the light Citilink panel + inner rim glow |
| Crisp coastlines | Natural Earth 1:50m coastlines and borders as vector lines; more visible when zoomed in |
| Routes | Great-circle arcs; direct = solid green, transshipment = dashed orange, partner legs = light-orange dashed; width ∝ √volume (1–5.5 px); batched into ≤ 20 `LineSegments2` draw calls |
| Moving indicators | GPU point sprites travelling from origin to destination (frame-rate independent, Δt-clamped) |
| Airports | Instanced spheres (1 draw call) + invisible instanced hit-targets for easy hover/click; pulsing ring on the selected airport; occlusion-aware labels |
| Controls | camera-controls: damped drag (mouse + touch), inertia, smooth dolly, shortest-path focus transitions, reset; zoom-dependent rotate speed; auto-rotate 0.045 rad/s that pauses for 6 s after any interaction; toggle; fullscreen; layers; search (airport code/city or `AAA-BBB`) |
| Interaction | Hover tooltip; click airport/route → focus + details panel → drill-down (monthly comparison, underlying records, export); route explorer and drill drawer select paths on the globe (sync with Network module); the Earth occludes picking of far-side routes |
| No React re-render per frame | All animation in `useFrame` mutating buffers; React state changes only on hover/selection |
| Memory hygiene | Geometries, materials and textures disposed on unmount / profile change |
| Battery / GPU saving | Render loop stops when the globe is scrolled out of view (IntersectionObserver); browser pauses it on hidden tabs |
| Fallback | WebGL detection → clear message (tested with WebGL disabled); analytics remain available |

## 2. Rendering profiles
| | Performance | **Balanced (default for Intel HD 520)** | High Quality |
|---|---|---|---|
| Device pixel ratio | 0.7 – 1.0 | 0.9 – 1.25 | 1 – 2 |
| MSAA anti-aliasing | off | on | on |
| Day texture | 2048 | 4096 (progressive) | 4096 / optional 8192 |
| Night lights · bump · clouds · coastlines | – | ✓ | ✓ |
| Sphere segments | 64 | 96 | 128 |
| Arc samples | 28 | 44 | 64 |
| Moving particles | ≈ 200 | ≈ 480 | ≈ 900 |
| Anisotropy | 1 | 4 | 8 |
| Adaptive | drei `PerformanceMonitor` lowers DPR by 0.15 steps when FPS < 40 and raises it when > 58, within the profile range |

The profile is auto-recommended from the GPU string (`WEBGL_debug_renderer_info`): Intel integrated → Balanced; NVIDIA/AMD/Apple M with ≥ 6 cores → High; software renderers → Performance. The user's choice is remembered.

## 3. Measurements (build environment)
Measured in headless Chrome with **SwiftShader (CPU software rendering)** — the only renderer available here, 10–50× slower than any real GPU. Scene: full July + August network (251 QG legs + partner legs, 66 airports), viewport 1366×768.

| Profile | Draw calls | Triangles | Textures | JS heap | FPS (software renderer) |
|---|---:|---:|---:|---:|---:|
| Performance | 28 | 89,890 | 3 | 25 MB | 22 |
| Balanced | 31 | 134,258 | 5 | 29 MB | 4 |
| High | 31 | 188,186 | 5 | 26 MB | 2 |

Hiding transshipment routes reduces draw calls 31 → 19 (verified by test).

**Interpretation for the target laptop (i5-6200U, 8 GB, Intel HD 520, Windows 10):** 31 draw calls, ~134k triangles and ~60 MB of GPU texture memory (4K day map with mipmaps + four 2K maps) are well within the HD 520's capacity, so Balanced is expected to run smoothly (target ≥ 45 fps at 1366×768). This is an engineering estimate, **not a measurement on that hardware**. To verify: open the globe's *Layers* panel — it shows live FPS, draw calls and the current pixel ratio. If FPS stays below ~30, choose *Performance*; the 3D globe, routes and interaction remain fully available.

## 4. Visual verification performed
Screenshots were rendered and inspected for: texture loading, atmosphere halo, terminator/night side, clouds, coastlines, route colours/dashes, labels, selection highlight/dimming, focus animation end-state on UPG and CGK–BTH, zoomed-in close-up, all three profiles. Issues found and fixed during testing: excessive ocean glare, long-haul arcs rising too far above the globe, over-close minimum zoom (blurry), clouds obscuring close-ups.

## Airport label interaction (December 2026 revision)
- Airport code labels are clickable controls, not decorative overlays.
- Selecting an airport removes unrelated route arcs from the globe and loads the airport route explorer.
- The explorer separates direct and transshipment O&D routes. Transshipment entries retain the parent O&D route and list each itinerary leg with its operating carrier.
- Selecting a route from the explorer keeps the airport context and isolates the selected itinerary on the globe.
