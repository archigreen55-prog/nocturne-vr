// The voice's language (PR 2): «Мова голосу / Voice language» in the settings — «як у грі» (the default: the game's
// language, if there are voices in it, else Ukrainian), «українська» or «англійська». The subtitles always stay in the
// game's language, so an English player may hear the Ukrainian voices with English subtitles. Saved on this device.
import { LANG } from '../i18n/index.js';
import { loadSetting, saveSetting } from '../settings.js';
import { VOICE_LANGS } from './voiceList.js';

export const VOICE_CHOICES = ['game', ...VOICE_LANGS];
let choice = loadSetting('voiceLang', 'game');
if (!VOICE_CHOICES.includes(choice)) choice = 'game';
export const voiceChoice = () => choice;
export const voiceLang = () => (choice !== 'game' ? choice : VOICE_LANGS.includes(LANG) ? LANG : 'uk');
export function setVoiceChoice(c) {
  if (!VOICE_CHOICES.includes(c)) return;
  choice = c;
  saveSetting('voiceLang', c);
}
