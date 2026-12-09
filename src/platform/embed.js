// The game inside another site's page (itch.io, 2026-12-04): itch.io shows an HTML5 game in an <iframe> whose
// address is on its file server (html-classic.itch.zone/html/<upload>/index.html), a new address with every
// upload. There the browser applies the frame's rules: the microphone works only where the page lets the
// frame ask (itch.io does: allow="microphone"), and some browsers still refuse; a home-screen app or an
// offline copy would point at an upload that the next one replaces.
//   EMBEDDED  this page is inside a frame of another page (?embed=1 pretends so, to look at it anywhere)
//   ITCH      this copy is served by itch.io (embedded or opened in its own tab)
//   APP_HERE  the service worker (sw.js) and the "install the app" line make sense here: not in a frame,
//             not on itch.io. The game's own site (GitHub Pages, its previews) is unchanged.
//   ownTabUrl the address to open the game in a tab of its own, where the browser asks for the microphone
//             as on any site (the frame's rules no longer apply). The tab has storage of its own, so it is
//             given the frame's language (?lang=, which the tab then remembers)
const q = new URLSearchParams(location.search);

function framed() {
  try { return window.self !== window.top; } catch { return true; }   // a cross-origin parent can throw here
}
export const EMBEDDED = q.get('embed') === '1' || framed();
// itch.io's file servers: html-classic.itch.zone, html.itch.zone (and the old CDN *.ssl.hwcdn.net)
export const ITCH = /(^|\.)itch\.zone$|\.hwcdn\.net$/.test(location.hostname);
export const APP_HERE = !EMBEDDED && !ITCH;

export function ownTabUrl(lang) {
  const u = new URL(location.href);
  u.searchParams.delete('embed');
  if (lang) u.searchParams.set('lang', lang);
  return u.toString();
}
