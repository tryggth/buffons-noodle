# Buffon’s Noodle & Cauchy–Crofton Arc Length

An interactive, zero-dependency web application for live demonstrations of **Buffon’s Noodle** and the **Cauchy–Crofton formula** — estimating the arc length of any curve (and the perimeter of its rubber-band convex hull) purely from random straight lines and crossing counts.

**Live demo:** <https://tryggth.github.io/buffons-noodle/>

## Features

- **Mode A — Random Lines (Cauchy–Crofton)** *(default)*
  - Samples single Hesse-normal lines `x cos θ + y sin θ = p` with `θ ~ Unif[0, π)` and `p ~ Unif[−R, R]` inside a bounding disk of radius `R ≥ 1.25` (auto-expanded when a freehand drawing extends past `1.17`).
  - Tracks both the full crossing-count estimator `L̂ = πR · (Total Crossings / Lines)` and the 1-bit hit/miss convex-hull estimator `Hull̂ = 2πR · (Hits / Lines)`.
  - Keeps a fading trail of recent hitting and missing lines alongside terracotta crossing markers on the active line.
- **Mode B — Plank Floor (Buffon’s Noodle)**
  - Configurable plank spacing `D ∈ {0.25, 0.50, 0.75, 1.00}` with estimator `L̂ = (πD / 2) · (Total Crossings / Tosses)`.
  - Two visual perspectives: **Drop Floor onto Noodle** (fixed curve, random plank grid) and **Toss Noodle onto Floor** (fixed horizontal planks, rigidly rotated and shifted curve).
- **Calibrated Shapes & Freehand Drawing**
  - **Unit Needle** (`L = 1.0000`, degenerate hull `2.0000`), **Equilateral Triangle** (`L = 3.0000`), **Unit Square** (`L = 4.0000`), **Circle** (diameter `1`, 128-gon, `L ≈ π`), and **Reuleaux Triangle** (constant width `1`, 3 circular arcs, `L ≈ π` — illustrating Barbier’s theorem).
  - **Pentagram** (10-edge outline, `L = 10/φ ≈ 6.1803`) and **Full Pentagram** (unicursal 5-chord `{5/2}` star with interior chords, `L = 5φ ≈ 8.0902`), both sharing the exact unit-side pentagon convex hull `Perim(conv) = 5.0000`.
  - **Draw Freehand**: pointer-captured mouse/touch sketching with minimum world step `0.015`, 1-pass endpoint-preserving open Chaikin smoothing, optional **multiple disconnected strokes** (to demonstrate linearity of expectation and gap sensitivity in the 1-bit hull estimator), `Clear Drawing`, and a **Show Rubber-Band Convex Hull** overlay (2D monotone chain).
  - True length `L` and line-crossing checks always run on the identical polyline segment list, with zero discretization bias.
- **2D Coordinate Interpretation Overlay**
  - Toggleable overlay on the latest (top) displayed line showing the normal angle `θ` (in degrees and `π`-radians), the signed perpendicular offset (`p`, `φ`, or `y`) from the origin (or reference plank), and the right-angle mark.
- **Interactive 3D Distribution View**
  - Switch between **2D Drop Arena** and a drag-to-orbit **3D Distribution** plot showing the actual generated coordinate pairs on the base plane (colored by `n = 0`, `n = 1–2`, `n ≥ 3`) beneath a smooth boundary-corrected 2D Gaussian kernel surface (`28 × 28` grid).
  - Supports **Density `f(θ, p)`** (converging to the flat uniform plane `1 / Area`) and **Crossings `n(θ, p)`** (the Cauchy–Crofton integrand whose volume equals `2L`), plus a `Reset View` button.
- **Simulation Controls, Convergence Chart & Tooltips**
  - `+1 Toss`, `+10`, `+100`, `+1,000`, `Auto-Run` (with logarithmic speed slider from `2 /s` to `1,500 /s`), and `Reset Tosses` (clears simulation counters and plots without erasing a freehand drawing).
  - Uniform power-of-2 downsampled convergence chart plotting `L̂` (and `Hull̂` in Mode A) against exact reference lines across arbitrarily long runs.
  - Hover/focus tooltips precisely defining every shape, readout box, and arena control.

## Running Locally

No build step or dependencies are required — everything runs in pure HTML5 Canvas, CSS, and ES6 JavaScript:

- Open `index.html` directly in any modern browser, **or**
- Serve it locally with Python:

  ```bash
  python3 -m http.server 8000
  ```

  and visit `http://localhost:8000/`.

### Keyboard Shortcuts

- `Space` — Start / pause `Auto-Run`
- `T` — `+1 Toss`
- `R` — `Reset Tosses`
- `Esc` — Dismiss an open hover/focus tooltip

## Repository Layout

- `index.html` — Layout, controls, canvas containers, and inline SVG favicon
- `styles.css` — Academic palette, projector-friendly typography, tooltips, and responsive grid
- `app.js` — Geometry/sampling engine, 2D coordinate overlay, 3D orbit renderer, and UI controller
- `docs/buffons-noodle-context-and-pioneers.pdf` — Brief companion slide PDF (historical context and pioneers)

## Notes

All assets are self-contained and offline-ready with zero external CDN links, fonts, or packages.
