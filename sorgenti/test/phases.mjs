import { load } from './node_env.mjs';
import { Duel } from '../../src/core/duel.js';
import { emptyScene } from '../../src/core/scenario.js';
const { host, db } = await load();
const code = (n) => db.search(n, 1)[0].code;
for (const phase of ['dp', 'sp', 'm1', 'bp', 'ep']) {
  const s = emptyScene(); s.phase = phase;
  s.players[0].grave = [code('Treeborn Frog')];
  s.players[0].monsters = [{ code: code('Vorse Raider'), zone: 2 }];
  s.players[0].st = [{ code: code('Dust Tornado'), zone: 0 }];
  s.players[1].st = [{ code: code('Mirror Force'), zone: 0 }];
  const d = new Duel(host, db, s);
  const st = d.state();
  console.log(phase.toUpperCase(), '→', st.phaseName, '|', st.decision?.title, '|', st.decision?.options.map((o) => o.label).join(' / '));
}
