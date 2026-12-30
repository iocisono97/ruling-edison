// In the Damage Step: monster effects and Counter Traps that negate an activation must be offered (Edison).
import { load } from './node_env.mjs';
import { Duel } from '../../src/core/duel.js';
import { emptyScene } from '../../src/core/scenario.js';
const { host, db } = await load();
const code = (n) => { const r = db.search(n, 1)[0]; if (!r) throw new Error(n); return r.code; };
const s = emptyScene(); s.phase = 'ds';
s.players[0].monsters = [{ code: code('Lyla, Lightsworn Sorceress'), zone: 0 }];
s.players[0].hand = [code('Honest')];
s.players[1].monsters = [{ code: code('Marshmallon'), zone: 2 }];
s.players[1].hand = [code('Herald of Orange Light'), code('Shining Angel')];
s.players[1].st = [{ code: code('Solemn Judgment'), zone: 0 }, { code: code('Mirror Force'), zone: 1 }];
s.attack = { zone: 0, target: 2 };
const d = new Duel(host, db, s);
const st = () => d.state();
console.log(st().stepName, '| G1:', st().decision.options.map((o) => o.label).join(' / '));
while (!st().decision.options.some((o) => /Onest/.test(o.label))) { console.log(st().stepName, `| G${st().decision.player + 1}:`, st().decision.options.map((o) => o.label).join(' / ')); d.choose({ index: st().decision.options.length - 1 }); }
const i = st().decision.options.findIndex((o) => /Onest/.test(o.label)); d.choose({ index: i });
for (let k = 0; k < 4 && ['cards', 'place'].includes(st().decision.kind); k++) d.choose({ indices: [0] });
console.log(st().stepName, `| G${st().decision.player + 1}:`, st().decision.options.map((o) => o.label).join(' / '));
