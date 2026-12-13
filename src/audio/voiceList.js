// The voiced lines (plan 2026-12-12-real-sounds-v2-voice, PR 2): who has a voice pack, which lines it has in each state
// and which cause each line answers. Only names and tags here (no imports), so tools/make-voice.mjs, tools/bump-version.mjs
// and tools/build-itch.mjs can read it too. The texts are in src/i18n (voice.<who>.<state>[i]), the files in audio/voice/.
//
// A guard's pack: one list per state of the table in src/audio/barks.js. Each entry is the tag of one line:
//   ''          any cause
//   'step'      the cause it answers: taken first when that was the cause (see CAUSE in barks.js); for another cause
//               only when the state has no untagged line left
//   'step!'     the same, and a joke: at most CFG.barks.jokesPerRound of them in a round
// A guard with no pack (Valera and Zhora until their files come) keeps the old «Гм?» / «Гей!»; add his pack here (same
// states; any number of lines in each, a state may be left out: he is silent there), his texts in both languages and
// his files (make-voice.mjs), and he speaks.
export const VOICE_DIR = 'audio/voice/';
export const VOICE_LANGS = ['uk', 'en'];
export const VOICES = {
  petrovych: {
    gain: 0.3,           // on the bus: the loudest line at the level of the old synthesised «Гей!» (plan §В.5; tests/barks.test.mjs)
    lines: {
      calm: ['', '', ''],                 // «Ну що, хато, подрімаємо?» «Час чаю…» «Тихо. Аж підозріло тихо.»
      hears: ['quiet', 'step!', 'quiet'], // «Шкребеться… Миші?» «Миші так не тупають.» «Кіт? Та нема ж кота…»
      searching: ['', '', 'missing'],     // «Піду гляну…» «Киць-киць-киць…» «Тут стояло. Тепер не стоїть.» (an item is gone)
      alarm: ['', 'shout!', ''],          // «Центральна! Це не кіт!» «Миші не кричать!» «Центральна, злодій! Справжній!»
      chase: ['', '', ''],                // «Стій! Чай же холоне!» «Постав, де стояло!» «Не тупай! Хату розбудиш!»
      givesUp: ['', '', ''],              // «Причулося.» «Миші. Точно миші.» «Утекли. Піду чай доп'ю.»
      catches: ['', ''],                  // «То це ти — мій кіт?» «Є! Чаю хочеш?»
    },
  },
  // the crew's hints «in the earpiece» (not from a place in the world): one line per situation
  zoya: {
    gain: 0.24,          // the same rule
    radio: true,
    lines: { start: [''], listening: [''], tooLoud: [''], calm: [''] },
  },
};
// the file of line i (0-based) of `state` of `who` in `lang`, under VOICE_DIR
export const voiceFile = (lang, who, state, i) => `${lang}/${who}-${state}-${i + 1}.mp3`;
export const voiceFiles = (lang) => Object.entries(VOICES).flatMap(([who, v]) => Object.entries(v.lines).flatMap(([state, l]) => l.map((_, i) => voiceFile(lang, who, state, i))));
