// A trial on a page of its own: ?demo=<name>. '' = the normal game (always, unless the address asks for a known trial).
// A trial changes nothing of the game: systems/index.js loads its systems only then, settings.js gives the page a storage
// of its own (no stars, no money, no settings of the game change).
const KNOWN = ['domovyk'];
const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('demo');
export const DEMO = KNOWN.includes(asked) ? asked : '';
