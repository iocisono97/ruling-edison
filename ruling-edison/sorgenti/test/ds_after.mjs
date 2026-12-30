// After damage calculation, Edison has separate chains: battle damage triggers, then Flip Effects, then destroyed by battle.
import assert from 'assert';
import { load } from './node_env.mjs';
import { Duel } from '../../src/core/duel.js';
import { emptyScene } from '../../src/core/scenario.js';
import { explain } from '../../src/core/explain.js';
const { host, db } = await load();
const code = (n) => { const r = db.search(n, 1)[0]; if (!r) throw new Error(n); return r.code; };
const GORZ = code('Gorz the Emissary of Darkness');
function run(att, def, pos, { hand1 = [], deck1 = [], deck0 = [] } = {}) {
  const s = emptyScene(); s.phase = 'ds'; s.attack = { zone: 0, target: 2 };
  s.players[0].monsters = [{ code: code(att), zone: 0 }]; s.players[0].deck = deck0.map(code);
  if (def) s.players[1].monsters = [{ code: code(def), zone: 2, pos }];
  s.players[1].hand = hand1.map(code); s.players[1].deck = deck1.map(code);
  const d = new Duel(host, db, s), chains = []; let gorz = false, why = '';
  for (let k = 0; k < 40 && d.decision; k++) {
    const q = d.state().decision;
    if (q.kind === 'battle' || q.kind === 'idle') break;
    if (q.options.some((o) => o.code === GORZ && o.action === 'activate')) gorz = true;
    if (!why && q.player === 1 && d.step === 'ds_effects' && s.players[1].hand.length)
      why = explain(d, db, { player: 1, loc: 2, seq: 0, code: s.players[1].hand[0] }, null).reasons.map((r) => r.text).join(' ');
    if (['cards', 'place'].includes(q.kind)) d.choose({ indices: [0] });
    else d.choose({ index: q.kind === 'yesno' ? 0 : q.options.length - 1 });
  }
  let cur = null;
  for (const l of d.log) { if (l.kind === 'chain') { if (!cur) chains.push(cur = []); cur.push(l.code); } if (l.kind === 'chainend') cur = null; }
  d.close();
  return { chains: chains.map((c) => c.map((x) => db.get(x).name_en)), gorz, why };
}
const eq = (name, got, want) => { assert.deepStrictEqual(got, want, name); console.log('ok', name); };
const A = 'Airknight Parshath', R = 'Ryko, Lightsworn Hunter';
eq('danno poi Scoperta', run(A, R, 'set').chains, [[A], [R]]);
eq('danno poi "dopo aver combattuto"', run(A, 'D.D. Warrior Lady', 'atk').chains, [[A], ['D.D. Warrior Lady']]);
eq('danno poi distrutto in battaglia', run(A, 'Mystic Tomato', 'atk', { deck1: ['Mystic Tomato'] }).chains, [[A], ['Mystic Tomato']]);
eq('Scoperta da sola', run('Vorse Raider', R, 'set').chains, [[R]]);
const g = run(A, R, 'set', { hand1: ['Gorz the Emissary of Darkness'] });
eq('Gorz non si attiva se il mostro attaccato è ancora in campo', g.gorz, false);
eq('Gorz si attiva con attacco diretto', run(A, null, null, { hand1: ['Gorz the Emissary of Darkness'] }).gorz, true);
console.log(g.why);
