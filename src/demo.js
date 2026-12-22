// Which demo this page runs: ?demo=voice («Голос рухає»), else '' — the normal game. A demo is a trial of one rule on
// a page of its own: it keeps its own storage (settings.js), so the player's stars, money and settings stay as they are.
const KNOWN = ['voice'];
const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('demo');
export const DEMO = KNOWN.includes(asked) ? asked : '';
