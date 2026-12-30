// Prints the engine's battle messages and the timing of each chain window.
import { load } from './node_env.mjs';
import { Duel } from '../../src/core/duel.js';
import { emptyScene } from '../../src/core/scenario.js';
const { host, db } = await load();
const code = (n) => { const r = db.search(n, 1)[0]; if (!r) throw new Error(n); return r.code; };
const s = emptyScene();
s.players[0].monsters = [{ code: code('Vorse Raider'), zone: 0 }];
s.players[0].hand = [code('Rush Recklessly')];
s.players[1].monsters = [{ code: code('Ryko, Lightsworn Hunter'), zone: 2, pos: 'set' }, { code: code('Herald of Orange Light'), zone: 3 }];
s.players[1].st = [{ code: code('Mirror Force'), zone: 0 }, { code: code('Shrink'), zone: 1 }, { code: code('Solemn Judgment'), zone: 2 }];
s.players[1].hand = [code('Honest'), code('Kuriboh')];
const d = new Duel(host, db, s);
const orig = d.record.bind(d);
d.record = (m) => { if (['ATTACK', 'BATTLE', 'DAMAGE_STEP_START', 'DAMAGE_STEP_END', 'NEW_PHASE', 'FLIPSUMMONING', 'POS_CHANGE', 'CHAINING', 'MOVE'].includes(m.name)) console.log('   msg', m.name, m.name === 'NEW_PHASE' ? m.data.phase.toString(16) : ''); orig(m); };
const oask = d.ask.bind(d);
d.ask = (m) => { if (m.name === 'SELECT_CHAIN') console.log(`   chain window p${m.data.player} hint ${m.data.hint.toString(16)} opp ${m.data.hint_opponent.toString(16)} spe ${m.data.spe_count} forced ${m.data.forced}`); return oask(m); };
const pick = (re) => { const i = d.state().decision.options.findIndex((o) => re.test(o.label)); if (i < 0) throw new Error(re); d.choose({ index: i }); };
pick(/Battle Phase/);
while (d.state().decision.kind !== 'battle') pick(/Passa/);
pick(/Attacca con/);
for (let k = 0; k < 30 && d.decision; k++) {
  const st = d.state().decision;
  console.log(`G${st.player + 1} ${st.kind}: ${st.options.map((o) => o.label).join(' / ')}`);
  if (st.kind === 'cards') d.choose({ indices: [0] });
  else if (st.kind === 'yesno') d.choose({ index: 1 });
  else if (st.options.some((o) => /Passa/.test(o.label))) pick(/Passa/);
  else if (st.kind === 'battle') break;
  else d.choose({ index: 0 });
}
