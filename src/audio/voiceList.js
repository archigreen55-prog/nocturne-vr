// The voiced lines (plan 2026-12-12-real-sounds-v2-voice, PR 2): who has a voice pack, which lines it has in each state
// and which cause each line answers. Only names and tags here (no imports), so tools/make-voice.mjs, tools/bump-version.mjs
// and tools/build-itch.mjs can read it too. The texts are in src/i18n (voice.<who>.<state>[i]), the files in audio/voice/.
//
// A guard's pack: one list per state of the table in src/audio/barks.js. Each entry is the tag of one line:
//   ''          any cause
//   'step'      the cause it answers: taken first when that was the cause (see CAUSE in barks.js); for another cause
//               only when the state has no untagged line left
//   'step!'     the same, and a joke: at most CFG.barks.jokesPerRound of them in a round
// A guard with no pack keeps the old «Гм?» / «Гей!»; add his pack here (same states; any number of lines in each, a
// state may be left out: he is silent there), his texts in both languages and his files (make-voice.mjs), and he speaks.
// Each guard's voice follows level.guard.id (config/mansion.js: valera, zhora; the dacha: petrovych).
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
  // the mansion (14.12): the same table; tags from guards-lines.csv (nocturne-vr-docs PR #9)
  valera: {
    gain: 0.3,
    lines: {
      calm: ['', '', ''],                 // «Обхід. Пункт перший: не позіхати.» «Чай за розкладом…» «Тихо. Аж записати нема чого.»
      hears: ['quiet', 'step', 'voice'],  // «Шурхіт? Такого пункту нема.» «Хтось тупцяє. Жоро, це ти?» «Балачки вночі? Не за правилами.»
      searching: ['', '', 'missing'],     // «Мушу глянути…» «Ану, ліхтарю, шукай.» «Бракує речі. Чека ніхто не лишив.»
      alarm: ['', 'shout', ''],           // «Жоро, злодій! Це не навчання!» «Жоро, хтось репетує! Тривога!» «Стою на порозі…»
      chase: ['', '', ''],                // «Ані руш! Чек маєте?» «Крам — на полицю! Хутко!» «У крамниці не гасають!»
      givesUp: ['', '', ''],              // «Анічогісінько. Так і занотую.» «Мабуть, Жора. Завжди Жора.» «Пішли. І чека не лишили.»
      catches: ['', ''],                  // «Торбинка потрібна? Жартую.» «Пункт останній: спіймав.»
    },
  },
  zhora: {
    gain: 0.3,
    lines: {
      calm: ['', '', ''],                 // «Тихо. Нудно. Кави б.» «Валеро, я по каву…» «Горнятко порожнє. Життя теж.»
      hears: ['quiet', 'step', 'voice'],  // «Щось шарудить. А я без кави.» «Кроки? Валеро, ти ж унизу?» «Хто тут? Валеро, скажи, що ти.»
      searching: ['', '', 'missing'],     // «Іду глянути…» «Лампо, світи. Мені лячно.» «Щось зникло. Сподіваюсь, не кавоварка.»
      alarm: ['', 'shout', ''],           // «Валеро, злодій! Справжнісінький!» «Валеро, це верещав не я!» «Чимдуж до дверей!…»
      chase: ['', '', ''],                // «Стій! Бо я сам утечу!» «Облиш! З мене ж вирахують!» «Зажди! Я ж лише студент!»
      givesUp: ['', '', ''],              // «Примарилось…» «Порожньо. Валері — ані слова.» «Утекли. Фух. Тобто — шкода.»
      catches: ['', ''],                  // «Спіймав! Овва. Сам не вірю.» «Є! Валеро, що далі робити?»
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

// The guards' small sounds (14.12, guards-lines.csv «sound: …»): no words to subtitle, the same file in every language
// (audio/voice/common/). role -> the source's name. Where the game plays them (systems/voices.js `small`):
//   hm     a «?» too small for a line: the guard heard something while a line of his may not come yet
//   yawn   his yawn (brain.js idle: the old synthesised yawn)      mutter  muttering / humming on his round (step.talk)
//   ouch   a can on his head (distract.js: the old synthesised «Ай!»)
//   phew   after a chase he gave up                                ahem    before his radio call
//   tsk    an item gone (Valera's «tsk-tsk» after his line)
// Zhora's «sip» and «brr» are not here: the game has no coffee or dark-room moment for them yet.
export const SMALL = {
  petrovych: { gain: 0.3, roles: { hm: 'hm', yawn: 'yawn', ouch: 'ai', mutter: 'mutter' } },
  valera: { gain: 0.3, roles: { hm: 'hm', yawn: 'yawn', ouch: 'oi', mutter: 'mutter', phew: 'phew', ahem: 'ahem', tsk: 'tsk' } },
  zhora: { gain: 0.3, roles: { hm: 'ga', yawn: 'yawn', ouch: 'oioi', mutter: 'hum', phew: 'phew' } },
};
export const smallFile = (who, role) => `common/${who}-${role}.mp3`;
export const smallFiles = () => Object.entries(SMALL).flatMap(([who, s]) => Object.keys(s.roles).map((r) => smallFile(who, r)));
// every file of every language and the small sounds, once each
export const allVoiceFiles = () => [...new Set([...VOICE_LANGS.flatMap((l) => voiceFiles(l)), ...smallFiles()])];
