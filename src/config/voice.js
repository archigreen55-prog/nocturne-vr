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
  // Zoya's hints «in the earpiece»: a band-pass like a radio
  radio: { low: 350, high: 3400 },
  listenNear: 8,       // m: Zoya says «Він слухає. Замри.» when a guard stops to listen this close to you
};
