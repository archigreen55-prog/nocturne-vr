// Small per-viewer settings kept in localStorage (may be unavailable: then defaults apply).
// Test builds under /preview/<branch>/ share the main site's origin, so they save under their own
// prefix (a test build cannot spoil a player's calibration or stars) and, until they have saved a
// value of their own, read the main site's.
import { DEMO } from './demo.js';

export const PREVIEW = /\/preview\//.test(location.pathname);
// A trial (?demo=…, src/demo.js) saves under a prefix of its own and reads the game's only for what belongs to the device
// (language, brightness, look speed ...): its stars, money and tricks never reach the game's, nor the other way round.
const OWN = PREVIEW ? 'nocturne.preview.' : 'nocturne.';
const PREFIX = DEMO ? OWN.replace('nocturne.', 'nocturne-demo.') : OWN;
const DEVICE = new Set(['lang', 'voiceLang', 'lookSpeed', 'brightness', 'outdoor', 'quality', 'qualityAuto', 'fpsCap', 'feedback', 'gyro', 'streetSounds']);

export function loadSetting(key, fallback) {
  try {
    let v = localStorage.getItem(PREFIX + key);
    if (v === null && DEMO && DEVICE.has(key)) v = localStorage.getItem(OWN + key);
    if (v === null && PREVIEW && (!DEMO || DEVICE.has(key))) v = localStorage.getItem('nocturne.' + key);
    return v === null ? fallback : JSON.parse(v);
  } catch { return fallback; }
}
export function saveSetting(key, value) {
  try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch { /* storage blocked */ }
}
// Can this browser keep the game's data at all (a private window may refuse)? Plan 2026-11-19, task 3.
export function storageWorks() {
  try { const k = PREFIX + 'storageCheck'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return true; } catch { return false; }
}
// All saved settings of this build (for the report)
export function allSettings() {
  const out = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k.startsWith('nocturne.')) continue;
      try { out[k] = JSON.parse(localStorage.getItem(k)); } catch { out[k] = localStorage.getItem(k); }
    }
  } catch { /* storage blocked */ }
  return out;
}
