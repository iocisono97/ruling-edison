import { load } from './node_env.mjs';
import { Duel } from '../../src/core/duel.js';
import { emptyScene } from '../../src/core/scenario.js';
import { explain } from '../../src/core/explain.js';
const { host, db } = await load();
const code = (n) => { const r = db.search(n, 1)[0]; if (!r) throw new Error(n); return r.code; };
const make = (alt) => new Duel(host, db, alt, []);
const why = (d, player, loc, seq, c) => { const t0 = Date.now(); const e = explain(d, db, { player, loc, seq, code: c }, null, make); console.log(' ', e.title, `(${Date.now() - t0} ms)`); e.reasons.forEach((r) => console.log('   -', r.rule, '|', r.text)); };

// 1. Necrovalley stops Barbaros Ur (Machine only in the GY)
let s = emptyScene();
s.players[0].hand = [code('Beast Machine King Barbaros'), code('Beast King Barbaros')];
s.players[0].grave = [code('Cyber Dragon')];
s.players[0].field = { code: code('Necrovalley'), faceup: true };
let d = new Duel(host, db, s);
console.log('1. Necrovalle');
why(d, 0, 0x02, 0, s.players[0].hand[0]);

// 2. Royal Decree stops a set trap (opponent's)
s = emptyScene();
s.players[0].st = [{ code: code('Dust Tornado'), zone: 0 }];
s.players[1].st = [{ code: code('Mystical Space Typhoon'), zone: 0 }];
s.players[1].monsters = [{ code: code('Jinzo'), zone: 2 }];
d = new Duel(host, db, s);
console.log('2. Jinzo');
why(d, 0, 0x08, 0, s.players[0].st[0].code);

// 3. After a choice: undo/resume replay keeps the same state
s = emptyScene();
s.players[0].hand = [code('Vorse Raider')];
s.players[1].st = [{ code: code('Solemn Judgment'), zone: 2 }];
d = new Duel(host, db, s);
let i = d.state().decision.options.findIndex((o) => /Evocazione Normale/.test(o.label)); d.choose({ index: i });
d.choose({ indices: [2] });
const r = d.responses.map((x) => x); const before = d.state().decision.title;
const d2 = new Duel(host, db, s, r);
console.log('3. Replay:', before === d2.state().decision.title ? 'uguale' : 'DIVERSO', '|', d2.state().decision.title);
