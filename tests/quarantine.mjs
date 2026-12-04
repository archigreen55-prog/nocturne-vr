// Quarantined tests: known to fail (a real bug of the game that a test found, or a cause not found yet).
// Never a silent skip: every run lists them with the reason below; `QUARANTINED=run npm test` runs them
// (their failures are shown, not counted), `QUARANTINED=only npm test` runs just them, and the manual
// full-run workflow runs them. They are never in the smoke set (tests/smoke.mjs; the runner refuses).
//
// An entry: { file: '<topic>' (tests/<topic>.test.mjs), name: '<the start of the test's name>', reason, since }.
// The name must match exactly one test, or every run stops: a renamed test does not fall out of the list.
// Take an entry out (in the PR that fixes its cause) once the test passes: `REPEAT=5 ONLY=<word> QUARANTINED=run npm test`.
export const QUARANTINE = [
  // ---- real bugs of the game that a test found (not fixed here: a test-only change) ----
  { file: 'campaign', name: 'the board at the van on a PC: the note «— Колекціонер»', since: '2026-12-04',
    reason: 'GAME BUG: the campaign\'s note on the board (src/ui/board.js drawNote) never draws the Collector\'s signature; '
      + 'texts stage А (94b0026) moved «— Колекціонер» out of the lines into story.sign, which only the old contract page draws' },
  { file: 'geometry', name: 'geometry: no two surfaces in one place on any map', since: '2026-12-04',
    reason: 'GAME BUG: the dacha\'s flowerbed (bef2691, src/world/level.js flowerbed) — each bloom is two crossing boxes at '
      + 'the same height, so their bottom faces lie in one plane (7 flowers, 0.0036 m² each): they flicker' },
  // ---- the game changed and the test was not updated; which one is right is the owner's call ----
  { file: 'throw', name: 'PC: G held = aim (an arc and a ring where it lands)', since: '2026-12-04',
    reason: 'since 4f12fdb (owner 15.11, Р2: «not at every rustle») a calm guard only glances at a noise while suspicion is '
      + 'under 25; a thrown can is 10, so a single can no longer brings him to look (and to carry it to the bin) as this test '
      + 'expects. A lure, like Шепотун\'s echo (e.look), or only a glance now? Owner to decide; then the game or the test changes' },
  { file: 'throw', name: 'throwing, the rules: a bottle breaks', since: '2026-12-04',
    reason: 'the same as the test above (4f12fdb, Р2): the first can on the floor gets a glance, the guard never takes it '
      + '(can1: false), so «a second can makes it angrier» cannot happen either' },
];
