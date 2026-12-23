// The smoke set: `npm run smoke` (SMOKE=1), and GitHub Actions on every pull request and every push to main
// (.github/workflows/tests.yml). A few minutes, and green on main: only tests that are quick, need no luck and no wall
// clock (they step the game themselves), measured stable (REPEAT=5) on this container and on GitHub's machines.
// One or a few per part of the game, so a change that breaks a part shows here; the whole set is `npm test`.
//
// An entry: { file: '<topic>' (tests/<topic>.test.mjs), name: '<the start of the test's name>' }; the name must match
// exactly one test, or every run stops (a renamed test does not silently fall out). A quarantined test
// (tests/quarantine.mjs) cannot be here. A smoke test that turns out flaky: fix it, or move it out of here and into
// the quarantine with its reason — never just delete the line.
export const SMOKE = [
  // the page loads, everywhere
  { file: 'boot', name: 'boot: a module of the game fails once on the first visit' },
  { file: 'boot', name: 'boot: a module fails every time' },
  { file: 'platform', name: 'detection table (Android, iPhone, iPad, Quest, PC)' },
  { file: 'platform', name: 'PC: loads clean, mode "комп\'ютер"' },
  { file: 'platform', name: 'Android phone: mode "телефон"' },
  { file: 'platform', name: 'three.js (vendor/) does not load' },
  { file: 'version', name: 'version: a change to a served file' },
  { file: 'i18n', name: 'texts: no player text in code outside src/i18n/' },
  { file: 'story', name: 'texts: every customer / crew / card line ≤ 48 characters' },
  // menus and settings
  { file: 'menu', name: 'menu (1.12): «Грати» has the three difficulty buttons' },
  { file: 'menu', name: 'menu (S3): a small phone (667 x 280, landscape)' },
  { file: 'settings', name: 'settings in the menu (phone, 667x375)' },
  { file: 'crewGuide', name: 'crew guide: ?page=crew shows the five buy cards' },
  // the campaign and the economy
  { file: 'campaign', name: '«Грати» (T1): a new player' },
  { file: 'campaign2', name: 'campaign v2: the ladder 0–9' },
  { file: 'campaign2', name: 'campaign v2 (16.11): the round\'s end has «Ще раз»' },
  { file: 'campaign2', name: 'campaign v2: three stars on any difficulty' },
  { file: 'economy', name: 'the shop: not enough money, buying, owned' },
  { file: 'economy', name: 'contracts open by stars' },
  // a round: PC, phone, VR
  { file: 'pc', name: 'PC round: deliver an item, leave, verdict and stars' },
  { file: 'players', name: 'players[]: guard, lurker, round clock and steps' },
  { file: 'startline', name: 'start line, the dacha: the lane and the apron do not start the clock' },
  { file: 'phone-controls', name: 'phone: a finger on a board button presses it' },
  { file: 'phone-ui', name: 'iPhone landscape (UA in Chromium)' },
  { file: 'breath', name: 'breath tank in the game' },
  { file: 'sprint', name: 'running logic: 2.8 m/s' },
  { file: 'vr', name: 'VR regression (IWER Quest 3)' },
  // the guard, stealth, noise
  { file: 'hearing', name: 'hearing (15.11) in the dacha' },
  { file: 'hearing', name: 'shout (15.11)' },
  { file: 'stealth-house', name: 'stealth (crouch)' },
  { file: 'hud-panel', name: 'watchers (game/watchers.js)' },
  { file: 'rings', name: 'wave rings' },
  // the microphone
  { file: 'mic', name: 'fake microphone: permission' },
  { file: 'mic', name: 'mic protection, deterministic' },
  { file: 'mic', name: 'Р6 (owner 14.11)' },
  { file: 'mic-noise', name: 'street, deterministic' },
  // the maps
  { file: 'loot', name: 'loot (dacha)' },
  { file: 'loot', name: 'loot (mansion)' },
  { file: 'mansion', name: 'mansion (M4): 12 of the 15 items' },
  { file: 'reach', name: 'reach (dacha)' },
  { file: 'path', name: 'path: where the player walks' },
  { file: 'geometry', name: 'geometry: no furniture, rug or picture through a wall' },
  { file: 'yard', name: 'yard: the van is 10–15 m from the front door' },
  { file: 'style', name: 'style (S0): every lit material comes from the factory' },
  // the trial night «Домовики» (?demo=domovyk): a whole night, and that the normal game stays as it is
  { file: 'domovyk', name: 'domovyk: a whole night' },
  { file: 'domovyk', name: 'domovyk: the normal game stays as it is' },
  // friends
  { file: 'net', name: 'net: room code, invitation link' },
  { file: 'net', name: 'net (W8c): the TURN Worker' },
  { file: 'itch', name: 'TURN Worker: GitHub Pages and itch.io' },
];
