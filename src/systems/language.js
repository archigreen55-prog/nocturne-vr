// The game's language: a small switch in the settings' heading (index.html #langsel; not a row: the settings'
// 12 rows fill two columns on a small phone), as many buttons as there are language files (src/i18n/index.js
// LANGS), each language in its own letters (УКР / ENG; the full name on hover). A choice is saved on
// this device and reloads the page on the settings (the texts are read once, when the page loads); with no
// choice saved the game follows the browser (src/i18n/index.js).
import { S, LANG, LANGS } from '../i18n/index.js';
import { saveSetting } from '../settings.js';

export const language = {
  id: 'language',
  init() {
    const sel = typeof document !== 'undefined' && document.getElementById('langsel');
    if (!sel) return;
    for (const code of LANGS) {
      const o = document.createElement('option');
      o.value = code; o.textContent = S.lang.short[code] || code; o.lang = code; o.title = S.lang.names[code] || code;
      sel.append(o);
    }
    sel.value = LANG;
    sel.addEventListener('change', () => {
      if (sel.value === LANG) return;
      saveSetting('lang', sel.value);
      // index.html keeps a short loading screen over the reload, as for a change of house (world/maps.js)
      try { sessionStorage.setItem('nocturne.mapSwitch', '1'); } catch { /* opaque */ }
      const u = new URL(location.href);
      u.searchParams.delete('lang'); u.searchParams.set('page', 'settings');
      location.replace(u.href);
    });
  },
};
