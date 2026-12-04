// Quarantined tests: known to fail (a real bug of the game that a test found, or a cause not found yet).
// Never a silent skip: every run lists them with the reason below; `QUARANTINED=run npm test` runs them
// (their failures are shown, not counted), `QUARANTINED=only npm test` runs just them, and the manual
// full-run workflow runs them. They are never in the smoke set (tests/smoke.mjs; the runner refuses).
//
// An entry: { file: '<topic>' (tests/<topic>.test.mjs), name: '<the start of the test's name>', reason, since }.
// The name must match exactly one test, or every run stops: a renamed test does not fall out of the list.
// Take an entry out (in the PR that fixes its cause) once the test passes: `REPEAT=5 ONLY=<word> QUARANTINED=run npm test`.
export const QUARANTINE = [];
