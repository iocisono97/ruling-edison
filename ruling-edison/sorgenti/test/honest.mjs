import { load } from './node_env.mjs';
import { Duel } from '../../src/core/duel.js';
import { emptyScene } from '../../src/core/scenario.js';
const { host, db } = await load();
const code = (n) => { const r = db.search(n, 1)[0]; if (!r) throw new Error('no card ' + n); return r.code; };
const s = emptyScene();
s.players[0].monsters = [{ code: code('Vorse Raider'), zone: 2, pos: 'atk' }];
s.players[1].monsters = [{ code: code('Ryko, Lightsworn Hunter'), zone: 2, pos: 'atk' }];
s.players[1].hand = [code('Honest')];
const d = new Duel(host, db, s);
const show = () => { const st = d.state(); console.log('>>', st.phaseName, '|', st.decision?.title); st.decision?.options.forEach((o, i) => console.log(`   [${i}] ${o.label}`)); };
const pick = (re) => { const i = d.state().decision.options.findIndex((o) => re.test(o.label)); if (i < 0) { show(); throw new Error('no option ' + re); } d.choose({ index: i }); };
show();
pick(/Battle Phase/); show();
pick(/Attacca con/); show();
let guard = 0;
while (d.decision && !d.state().decision.options.some((o) => /Onest|Honest/.test(o.label)) && guard++ < 10) {
  const st = d.state(); if (st.decision.kind === 'cards') { d.choose({ indices: [0] }); continue; }
  pick(/Passa/); show();
}
console.log('Honest offered in:', d.state().phaseName);
pick(/Onest|Honest/); show();
while (d.decision && /Passa/.test(d.state().decision.options.map((o) => o.label).join())) { pick(/Passa/); }
console.log(d.log.slice(-8).map((l) => '  · ' + l.text).join('\n'));
