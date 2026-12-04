// Quarantined tests: known to fail (a real bug of the game that a test found, or a cause not found yet).
// Never a silent skip: every run lists them with the reason below; `QUARANTINED=run npm test` runs them
// (their failures are shown, not counted), `QUARANTINED=only npm test` runs just them, and the manual
// full-run workflow runs them. They are never in the smoke set (tests/smoke.mjs; the runner refuses).
//
// An entry: { file: '<topic>' (tests/<topic>.test.mjs), name: '<the start of the test's name>', reason, since }.
// where: 'ci' — quarantined only on GitHub's machines (CI is set there): a test that passes on a developer's machine but
// not on GitHub's slower ones; elsewhere it runs and counts as any other test.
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
  // ---- GitHub's machines only (where: 'ci'): they pass on a developer's machine; the cause there is not found yet ----
  { file: 'coop', name: 'coop (Б9): a guest in VR (IWER Quest 3) — the host closed the game', since: '2026-12-04', where: 'ci',
    reason: 'on GitHub\'s machines the wrist line «Ведучий вийшов…» did not come within 8 s in 2 runs of 2 (84 s and 45 s '
      + 'there, 17 s here); here it passes, also with every frame made 500 ms long (SLOW_FRAMES=500). Not the frames\' speed: '
      + 'to look into there (the guest in VR with a second page)' },
  { file: 'mic', name: 'real fake-microphone WAV: finger knocks on the phone body are not a shout', since: '2026-12-04', where: 'ci',
    reason: 'on GitHub\'s machines the knocks in the recording went over the shout threshold (3 times) in 1 run of 2; here '
      + 'it passes. The recording is played in real time to a busy page. tests/mic.test.mjs is changed by the open PR #46 (the '
      + 'mic bar): to look into after it is merged' },
  { file: 'mic', name: 'phone: the game\'s own sounds from the speaker are not your voice (bus analyser)', since: '2026-12-04', where: 'ci',
    reason: 'on GitHub\'s machines the game\'s sound alone (the bus at -12.9 dB, the boundaries raised by 21 dB) read as «ГОЛОС» '
      + '23 times in 1 run of 3; here it passes, also with every frame 300 or 500 ms long (4 of 4), and it was quicker there (40 s) '
      + 'than here: not the frames\' speed. If it is the protection itself on some machines, that matters on real phones: to look '
      + 'into with the bus and the level traced, after the open PR #46 (it changes tests/mic.test.mjs) is merged' },
  { file: 'guard', name: 'guard: the guard\'s phone by finger (Pixel landscape)', since: '2026-12-04', where: 'ci',
    reason: '«Схопити» by finger failed on GitHub\'s machines in 5 runs of 7 (main\'s own run too); here it passes. What its message '
      + 'showed there: right before the tap and right after it the guest\'s button said «Схопити» (its picture of the host 0.7 m '
      + 'in front, drawn, not lost) and the host\'s guard stood at the spot, armed; yet the tap sent «central», so '
      + 'humanGuard.js nearThief() was false in the one step that took the tap. In that step net.js hides a friend not heard '
      + 'from for peerLostAfter (3 s), which a page whose frames stall there could hit; not proven. The message now records the '
      + 'guest\'s picture of the others at the moment it sends (lost, drawn, where, ms since heard): to look into with it' },
  { file: 'guard', name: 'guard: the host plays the guard', since: '2026-12-04', where: 'ci',
    reason: 'on GitHub\'s machines main\'s own run failed it too, the same way (2 runs of 10 there; here it passes): the host\'s '
      + 'call worked (the alarm, «Центральна») but its line «Сторож викликав Центральну!» was already replaced by «Оля: зв\'язок…»: '
      + 'the host had not heard the guest for peerLostAfter (3 s, net.js, on the host\'s wall clock). The same 3 s as in the '
      + 'entry above (the guard\'s phone by finger); whose stall it is (the guest\'s frames, or the host\'s own while it judges) is not found' },
  { file: 'net', name: 'net: the host presses «Почати»', since: '2026-12-04', where: 'ci',
    reason: 'on GitHub\'s machines the third page (the late guest) did not load in 90 s (page.goto, the runner\'s own gate) in 2 '
      + 'runs of 10; here it passes. A third page beside two that draw in software: the machine, not the check; not found why so long' },
  { file: 'mic', name: 'phone: after a call the microphone comes back on Продовжити', since: '2026-12-04', where: 'ci',
    reason: 'on GitHub\'s machines main\'s own run failed it too (2 runs of 10 there; here it passes): «Ти змінив мікрофон чи '
      + 'навушники» did not reach the HUD line within 5 s on the wall (mic.test.mjs:343). tests/mic.test.mjs is changed by the open '
      + 'PR #46: to wait in the game\'s time there after it is merged' },
  { file: 'mic-noise', name: 'street WAV: talking over the wind is «ГОЛОС»', since: '2026-12-04', where: 'ci',
    reason: 'the test finds where the 14.5 s recording is in its loop from the shout\'s rise in m.db, which the game updates on '
      + 'its frames; with GitHub\'s slow frames that clock was off by more than the windows\' 0.6 s margins (1 run of 2: the '
      + 'voice was counted in the gap after the talk, none in the talk). Needs a loop clock from the sound itself, not wider windows' },
];
