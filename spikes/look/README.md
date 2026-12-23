# Look test (spike, not part of the game)

One stretch of A12 with our own cars, wet at dusk and dry by day, to test "better our own" (2026-12-23).
`node spikes/look/build.js` writes `spikes/look/look.html`, one self-contained page to open in a browser.

- `car.js`: a car body is one smooth surface lofted from a few curves (`TYPES`); windows, lamps, seams and
  handles are painted on canvases and projected onto it. No model files, no downloaded textures.
- `main.js`: sky, wet road (a blurred planar reflection), land, trees, rail, gantry, traffic on fixed paths.
- Runs on the game's current three.js and its current renderer.
