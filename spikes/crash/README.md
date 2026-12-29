# Crash test (spike, not part of the game)

Does a crash convince, with our own flat sliding model and our own car bodies? Plan: `docs/specs/F-70-crash.md`.
`node spikes/crash/build.js` writes `spikes/crash/crash.html`, one self-contained page to open in a browser. Sound on.
Nine set crashes (keys 1–9), three views (C), dry or wet, again (R). It reads from `src/`; the game never imports from here.

- `../../src/crashBody.js` (was `body.js`, now the game's own): the sliding model. Flat rigid bodies, tyres with a limit, outlines that give way in strips, two walls. No Three.js.
- `drivers.js`: the nine cases, and the stand-ins behind: they brake, stop with a gap and go round one at a time.
- `../../src/crashDents.js`: bends the car body by the outline `crashBody.js` left, with folds; dead lamps, white glass, a missing bumper.
- `../../src/crashDebris.js`, `seat.js`, `../../src/crashSound.js`: what flies and lies about; the inside of the car, its mirrors and the cracked
  windscreen; the sound, made by code.
- `main.js`: puts it on the game's own road and light.

| Tool | What it does |
|---|---|
| `check.js [--brief]` | the model, headless, in about 10 s: momentum, energy, stopping distances, walls, all cases dry and wet |
| `shots.js <dir> [cases] [views] [dry or wet] [moments] [yaw]` | stills of the built page at set moments after the hit |
| `live.js <dir>` | uses the page as a person does, in real time, and reports slow frames |
| `listen.js` | renders the sound without speakers: does it clip, how soon is it quiet |
| `clip.js [name]` | films three crashes for the play item |
