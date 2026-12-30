// Which G2 cards the engine offers at each Battle Phase moment (Edison 7-timing Damage Step checks).
import { load } from './node_env.mjs';
import { Duel, STEPS } from '../../src/core/duel.js';
import { emptyScene } from '../../src/core/scenario.js';
const { host, db } = await load();
const code = (n) => { const r = db.search(n, 1)[0]; if (!r) throw new Error(n); return r.code; };
export function scene(phase = 'bp') {
  const s = emptyScene(); s.phase = phase;
  s.players[0].monsters = [{ code: code('Vorse Raider'), zone: 0 }];
  s.players[1].monsters = [{ code: code('Injection Fairy Lily'), zone: 2 }];
  s.players[1].st = ['Mirror Force', 'Shrink', 'Forbidden Chalice', 'Book of Moon', 'Compulsory Evacuation Device'].map((n, i) => ({ code: code(n), zone: i }));
  s.players[1].hand = [code('Honest'), code('Kuriboh'), code('My Body as a Shield'), code('Enemy Controller')];
  s.attack = { zone: 0, target: 2 };
  return s;
}
const d = new Duel(host, db, scene(process.argv[2] || 'bp'));
const pick = (re) => { const i = d.state().decision.options.findIndex((o) => re.test(o.label)); if (i < 0) throw new Error(re); d.choose({ index: i }); };
console.log('start:', d.state().stepName || d.state().phaseName);
if (process.argv[2] !== 'ds') {
if (d.state().phaseName !== 'Battle Phase') { pick(/Battle Phase/); }
while (d.decision && d.state().decision.kind === 'chain') pick(/Passa/);
}
if (process.argv[2] !== 'ds' && d.state().decision.kind === 'battle') { pick(/Attacca con/); if (d.state().decision.kind === 'cards') d.choose({ indices: [0] }); }
for (let k = 0; k < 40 && d.decision; k++) {
  const st = d.state(), dec = st.decision;
  if (dec.kind === 'battle') break;
  const acts = dec.options.filter((o) => o.action === 'activate').map((o) => o.label.replace('Attiva ', ''));
  if (dec.player === 1 && dec.kind === 'chain') console.log(`${(st.stepName || st.phaseName).padEnd(42)} G2: ${acts.join(', ') || '—'}`);
  if (dec.kind === 'chain') pick(/Passa/); else if (dec.kind === 'cards') d.choose({ indices: [0] }); else d.choose({ index: dec.options.length - 1 });
}
