// Texts for players. Every text the game shows lives in a language file (src/i18n/<code>.js, a
// default export with the same keys as uk.js; tests/i18n.test.mjs checks that every language file has
// all of them); the code uses S.<section>.<key> (texts with numbers are functions). Ukrainian is the
// fallback for any missing key.
// Which language: ?lang=<code> (remembered on this device), else the one chosen in the settings
// (systems/language.js, remembered), else the browser's: Ukrainian or Russian = Ukrainian, anything else =
// English. A device that already has the game's data from before the English version keeps Ukrainian.
// The file is loaded before the game starts (top-level await), so modules may use S at load time;
// changing the language reloads the page.
import ukBase from './uk.js';
import { GAME_NAME } from './name.js';
import { loadSetting, saveSetting, allSettings } from '../settings.js';

// deep merge: the language's keys over Ukrainian
function over(base, top) {
  if (!top || typeof top !== 'object') return base;
  const out = Array.isArray(base) ? [...base] : { ...base };
  for (const [k, v] of Object.entries(top)) out[k] = v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' ? over(base[k], v) : v;
  return out;
}

const uk = ukBase;
// the languages there are files for (a new language: its file, and its name in every file's S.lang.names)
export const LANGS = Object.keys(uk.lang.names);
// the browser's choice: its preferred languages in order; Ukrainian or Russian anywhere among them = Ukrainian
export function browserLang(list = (typeof navigator !== 'undefined' && (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language])) || []) {
  return list.some((l) => /^(uk|ru)\b/i.test(String(l || ''))) ? 'uk' : 'en';
}
// No choice saved yet: a device that played before the English version (any saved setting) stays Ukrainian;
// a new one takes the browser's language, and that is saved at once (or the first saved star would make it
// «a device that played before» on the next visit)
const asked = new URLSearchParams(location.search).get('lang');
const saved = loadSetting('lang', null);
const auto = saved === null ? (Object.keys(allSettings()).length ? 'uk' : browserLang()) : null;
let lang = 'uk', strings = uk;
for (const want of [asked, saved, auto]) {
  if (!want || !/^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(want)) continue;
  if (want === 'uk') break;
  try {
    strings = over(uk, (await import(`./${want}.js`)).default);
    lang = want;
    break;
  } catch { /* no such language file: the next choice */ }
}
if (asked && (asked === 'uk' || lang === asked)) saveSetting('lang', lang);
else if (auto) saveSetting('lang', auto);

export const LANG = lang;
export const S = strings;

// Static texts of index.html: data-t="key" = textContent, data-t-html="key" = innerHTML (the text has
// markup), data-t-attr="attr:key; attr2:key2" = attributes, data-game-name = the game's name.
export const pick = (key) => key.split('.').reduce((o, k) => (o == null ? o : o[k]), S);
export function applyTexts(root = document) {
  for (const el of root.querySelectorAll('[data-t]')) el.textContent = pick(el.dataset.t);
  for (const el of root.querySelectorAll('[data-t-html]')) el.innerHTML = pick(el.dataset.tHtml);
  for (const el of root.querySelectorAll('[data-t-attr]')) {
    for (const pair of el.dataset.tAttr.split(';')) { const [a, k] = pair.split(':').map((s) => s.trim()); if (a && k) el.setAttribute(a, pick(k)); }
  }
  for (const el of root.querySelectorAll('[data-game-name]')) el.textContent = GAME_NAME;
  if (root === document) document.documentElement.lang = LANG;
}
