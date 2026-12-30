// node sorgenti/test/edison/esegui.mjs [C01 C02 ...] [-v]
import { casi } from './casi.mjs';
const args = process.argv.slice(2), only = args.filter((a) => /^C\d+/.test(a)), bad = [];
for (const [id, fn] of Object.entries(casi)) {
  if (only.length && !only.includes(id)) continue;
  try { fn(); if (args.includes('-v')) console.log('ok  ', id); } catch (e) { bad.push(id); console.log('ERRORE', id, String(e.message).slice(0, 500)); if (e.trace) console.log(e.trace); }
}
const n = only.length || Object.keys(casi).length;
console.log(`${n - bad.length} di ${n} casi Edison corretti${bad.length ? '; sbagliati: ' + bad.join(', ') : ''}`);
process.exitCode = bad.length ? 1 : 0;
