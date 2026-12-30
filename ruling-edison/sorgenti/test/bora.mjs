import { load } from './node_env.mjs';
import { Duel } from '../../src/core/duel.js';
import { emptyScene } from '../../src/core/scenario.js';
const { host, db } = await load();
const code = (n) => { const r = db.search(n, 1)[0]; if (!r) throw new Error(n); return r.code; };
const s = emptyScene();
s.players[0].monsters = [{ code: code('Blackwing - Bora the Spear'), zone: 0 }];
s.players[0].hand = [code('Blackwing - Kalut the Moon Shadow')];
s.players[1].monsters = [{ code: code('Lyla, Lightsworn Sorceress'), zone: 4 }];
s.players[1].hand = [code('Honest')];
const d = new Duel(host, db, s);
const atk = () => { const b = d.state().board; return `Bora ${b[0].monsters[0]?.atk ?? '-'} | Lyla ${b[1].monsters[4]?.atk ?? '-'}`; };
const show = (tag) => { const st = d.state(); console.log(`${tag}: ${atk()} | ${st.decision?.title} | ${st.decision?.options.map((o) => o.label).join(' / ')} | hint ${d.lastHint ?? ''}`); };
const pick = (re) => { const i = d.state().decision.options.findIndex((o) => re.test(o.label)); if (i < 0) { show('??'); throw new Error(re); } d.choose({ index: i }); };
pick(/Battle Phase/); show('BP');
pick(/Attacca con/);
if (d.state().decision.kind === 'cards') d.choose({ indices: [0] });
for (let k = 0; k < 14 && d.decision; k++) {
  const st = d.state(); const labels = st.decision.options.map((o) => o.label).join(' / ');
  show('  ');
  if (/Onest/.test(labels) && st.decision.player === 1 && !d.chain.length) pick(/Onest/);
  else if (/Kalut/.test(labels) && st.decision.player === 0 && d.chain.length) pick(/Kalut/);
  else if (/Passa/.test(labels)) pick(/Passa/);
  else break;
}
show('end');
console.log(d.log.filter((l) => !['phase', 'turn'].includes(l.kind)).map((l) => '  · ' + l.text).join('\n'));
