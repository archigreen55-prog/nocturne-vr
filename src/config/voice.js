// The voiced lines (plan 2026-12-12-real-sounds-v2-voice §В.3): when a guard (and Zoya) may speak, so a line is never
// said twice in a row and they do not talk over each other. src/audio/barks.js applies them; the lines are listed in
// src/audio/voiceList.js.
export const barks = {
  gap: 2.5,            // s of silence after any line before the next one (except «caught»: it always goes)
  sameLine: 45,        // s before the same line may come again (and never twice in a row)
  wait: 1.5,           // s a line waits while another one is playing; then it is dropped
  jokesPerRound: 2,    // the lines that answer their cause with a joke («Миші так не тупають.»): at most this many a round
  causeLife: 4,        // s a heard noise stays «the cause» of what the guard says next
  calmNear: 12,        // m: the calm lines only within this distance of a player (else nobody hears them)
  calmFirst: 30,       // s into the round before the first calm line
  fade: 0.08,          // s: a more important line cuts the one playing with this fade
  minShow: 3.5,        // s a subtitle stays at least (else the line's length + 0.5 s)
  // s before the same state may speak again (per speaker)
  stateGap: { calm: 90, hears: 6, searching: 12, alarm: 8, chase: 7, givesUp: 10, catches: 0 },
  // who interrupts whom: a higher number cuts a lower one; a lower or equal one waits (`wait`)
  priority: { catches: 7, alarm: 6, chase: 5, hears: 4, hint: 3.5, searching: 3, givesUp: 2, calm: 1 },
  // s before the same small sound of the same guard again (voiceList.js SMALL; systems/voices.js small)
  smallGap: { hm: 6, yawn: 30, mutter: 10, ouch: 0, phew: 20, ahem: 10, tsk: 20 },
  // a guard's line from his place (audio/audio.js Voice3D.speech): a voice must be heard wherever its subtitle shows,
  // a phone speaker included. Linear fall-off from `ref` m to `max` m down to 1 - rolloff (-10.5 dB), then flat; behind a
  // wall x occK (-5 dB) and a low-pass at occLp Hz (speech stays intelligible; a phone speaker has little under 600 Hz).
  // Never louder than the voice within `ref` m (the microphone test's case).
  speech: { ref: 1.5, max: 14, rolloff: 0.7, occLp: 2000, occK: 0.56 },
  // Zoya's hints «in the earpiece»: a band-pass like a radio
  radio: { low: 350, high: 3400 },
  listenNear: 8,       // m: Zoya says «Він слухає. Замри.» when a guard stops to listen this close to you
};
