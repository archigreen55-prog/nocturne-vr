# Mic bar: fixed zones ("speedometer") — plan, 2026-12-01

Owner's phone test, 01.12: (1) in full silence the bar is 25–35 % filled; (2) the blue/yellow/red
zones change width during play, sometimes blue covers nearly everything and red disappears.

## Cause

- `Mic.barPos(db)` (`src/audio/mic.js:495`) maps linearly from `floorDb − 10` to `shoutDb + 12`, so the
  live floor itself always sits ~20 % in, plus the floor's own wobble.
- The zones are drawn at `barPos(whisperEff)` / `barPos(shoutEff)` (HUD) or `barPos(whisperDb)` /
  `barPos(shoutDb)` (start, wrist, board). These move with the live noise floor and the game's bleed
  (`gameInMic + maskWhisper`), so the zone widths move on screen.

## What changes (display only)

Detection, thresholds (`whisperDb`, `shoutDb`, `whisperEff`, `shoutEff`, `whisperLow`), difficulty and
calibration are untouched. Only the number → screen position mapping changes.

### Fixed zone widths

| zone | colour | width | screen span |
|---|---|---|---|
| ШЕПІТ (quiet) | blue | 40 % | 0 – 40 % |
| ГОЛОС (voice) | yellow | 35 % | 40 – 75 % |
| КРИК (shout) | red | 25 % | 75 – 100 % |

New config `CFG.mic.bar = { quiet: 0.40, voice: 0.35, deadBand: 3, shoutSpan: 12 }` (shout width = the
rest, 0.25; `deadBand` = the display dead band, separate from the detection `CFG.mic.deadBand`; `shoutSpan`
= dB above the shout threshold that fill the red zone, same 12 dB as today's `hi`). Widths confirmed by
the owner.

### Mapping (one function: `Mic.barPos(db)` rewritten, plus exported `barEdges()`)

```
f  = nf.db + CFG.mic.bar.deadBand     // the LIVE floor (audio/noiseFloor.js) + 3 dB display dead band → 0
w  = whisperEff                       // the voice boundary in effect now (what detection uses)
s  = max(shoutEff, w + 1)             // the shout threshold in effect now; guard: at least 1 dB over w
Q  = bar.quiet (0.40), V = Q + bar.voice (0.75)
lo = min(f, w − 1)                    // guard: floor never above the boundary

db ≤ lo        → 0
lo < db < w    → Q · (db − lo) / (w − lo)
w ≤ db < s     → Q + (V − Q) · (db − w) / (s − w)
db ≥ s         → V + (1 − V) · min(1, (db − s) / shoutSpan)
```

So: current live floor (+ wobble up to 3 dB) → 0 %, current voice boundary → exactly the end of blue,
current shout threshold → exactly the end of yellow, above it → red, capped at 100 %. Since the
level crosses a zone edge on screen exactly when the game changes ШЕПІТ/ГОЛОС/КРИК, the colour of the
fill and the zone it is in always agree. (The shout itself is decided on the instant level `db`, the
fill shows the smoothed `env` — as today; unchanged.)

`barEdges() = { whisper: Q, shout: V }` (from config) — the fixed positions of the zones and the two
white threshold ticks.

### Files

- `src/config/mic.js` — add `bar: { quiet, voice, deadBand, shoutSpan }`; move the stray "floor's own wobble"
  comment from `longShout` back to `deadBand` where it belongs.
- `src/audio/mic.js` — rewrite `barPos(db)` as above; export `barEdges()`; keep the last 5 s of the live
  floor and the level (`floorLog`) and expose `floorWobble`.
- `src/debug/report.js` — `mic.bar`: `liveFloorDb`, `deadBandDb`, `whisperEffDb`, `shoutEffDb`, `pos`, and
  `wobble5s` = `{ secs, floorDb (max − min of the live floor), levelDb (max − min of the level),
  levelOverFloorMaxDb }` — to tune `bar.deadBand` from a real test.
- `src/ui/hud.js` — zones and ticks from `barEdges()` (constant; no per-frame left/width changes),
  fill from `mic.barPos(mic.env)`.
- `src/ui/start.js` (calibration screen) — same; the dot opacity keeps using `barPos(env)`.
- `src/ui/wrist.js` — both bars (breath-hold mini bar and the calibration bar) via `barPos` + `barEdges()`.
- `src/ui/board.js` — same.
- `tests/mic.test.mjs` — new cases for `barPos` (below).
- Version bump via `node tools/bump-version.mjs` (adds the next suffix, e.g. `…noise.3` → `…noise.4`
  or a new `.bar.1` segment — whichever the tool produces/you prefer).

Start/wrist/board switch from `whisperDb/shoutDb` to the mapping's `whisperEff/shoutEff` implicitly
(through `barPos`); outside a round the game is quiet, so there they equal the calibrated values.

## Tests (only mic/HUD ones, no full `npm test`)

New unit cases in `tests/mic.test.mjs`:
- `env = nf.db` → 0; `env = nf.db + 2.9` (wobble under the 3 dB display dead band) → 0;
- `env = whisperEff` → 0.40; `env = shoutEff` → 0.75; `env = shoutEff + 12` and `+40` → 1;
- monotonic over a sweep from −100 to 0 dBFS;
- game bleed raising `whisperEff` by 10 dB: `barEdges()` unchanged, `barPos(whisperEff)` still 0.40;
- floor above the boundary (guard) → no NaN/negative, monotonic;
- `shoutEff − whisperEff` < 1 dB (and shoutEff under whisperEff) → treated as 1 dB, no NaN, monotonic;
- the report's `mic.bar` (live floor, 5 s wobble, whisperEff, shoutEff).

Run: `node tests/mic.test.mjs`, `tests/mic-noise.test.mjs`, `tests/hud-panel.test.mjs`,
`tests/startline.test.mjs`, `tests/suspicion-hud.test.mjs`.

## What a tester should see (phone)

1. Silent room, mic on: the bar is **empty** (small wobble does not light it).
2. The three zones are always 40 / 35 / 25 % wide, in the calibration screen, the HUD, on the wrist
   and on the board — they never move, including when the game gets loud or the room gets noisy.
3. Whisper: fill stays inside blue. Normal voice: fill crosses the first tick into yellow at the
   same moment the label turns ГОЛОС. Shout: crosses the second tick into red as КРИК appears.
4. In a noisy place / during loud game sounds the bar still starts empty at the (raised) floor; you
   just need to be louder to reach the ticks — the ticks themselves stay put.

## Amendments (owner, 01.12, with «роби»)

a) Display dead band `CFG.mic.bar.deadBand = 3` dB, separate from the detection `CFG.mic.deadBand` (2):
   on the owner's phone the floor's wobble in silence looked like 3–6 dB.
b) 0 % is the LIVE noise floor: `mic.nf.db` (the `NoiseFloor` in audio/noiseFloor.js), not the calibrated
   silence.
c) Second segment guarded: `shoutEff − whisperEff < 1` dB is treated as 1 dB. Tested.
d) Debug report `mic.bar`: live floor, its 5 s wobble (max − min), whisperEff, shoutEff (see Files).
