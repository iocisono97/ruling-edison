// The explanations written for single cards (src/core/rulings.js), checked together with what the engine offers.
// node sorgenti/test/ruling-carte.mjs [-v]
import assert from 'node:assert/strict';
import { load } from './node_env.mjs';
import { Duel } from '../../src/core/duel.js';
import { emptyScene } from '../../src/core/scenario.js';
import { explain } from '../../src/core/explain.js';
import { whyCan } from '../../src/core/why.js';

const { host, db } = await load();
const code = (n) => { const c = db.search(n, 1)[0]; assert.equal(c?.name_en, n); return c.code; };
const LUMINA = 'Lumina, Lightsworn Summoner', JAIN = 'Jain, Lightsworn Paladin', LYLA = 'Lyla, Lightsworn Sorceress', CELESTIA = 'Celestia, Lightsworn Angel', V = 'Vorse Raider', GRAG = 'Gragonith, Lightsworn Dragon';

function ask({ grave = [], hand = [], others = [], opp, phase = 'm1', turn = 0 }) {
  const s = emptyScene(); s.phase = phase; s.turn = turn;
  Object.assign(s.players[0], { grave: grave.map(code), hand: hand.map(code), monsters: [LUMINA, ...others].map((n, zone) => ({ code: code(n), zone, pos: 'atk' })) });
  if (opp) s.players[1].monsters = [{ code: code(opp), zone: 0, pos: 'atk' }];
  const d = new Duel(host, db, s);
  try {
    const i = d.decision.options.findIndex((o) => o.action === 'activate' && o.code === code(LUMINA));
    const e = explain(d, db, { player: 0, loc: 0x04, seq: 0, code: code(LUMINA) }, d.board()[0].monsters[0], (alt) => new Duel(host, db, alt, []));
    const out = { can: i >= 0, rules: e.reasons.map((r) => r.rule), text: e.reasons.map((r) => r.text).join('\n'), how: i >= 0 ? whyCan(d, db, i, () => new Duel(host, db, s, d.responses)) : '' };
    if (process.argv.includes('-v')) console.log(JSON.stringify({ grave, hand, others, opp, phase, turn }), '\n  ', out.how || out.text);
    return out;
  } finally { d.close(); }
}
const TARGET = ['Bersaglio nel Cimitero'];
let r = ask({ hand: [JAIN] }); assert.equal(r.can, false); assert.deepEqual(r.rules, TARGET); assert.match(r.text, /prima di attivare/);
r = ask({ hand: [JAIN], grave: [CELESTIA] }); assert.equal(r.can, false); assert.deepEqual(r.rules, TARGET); assert.match(r.text, /Celestia.*\(Livello 5\) non va bene/);
r = ask({ hand: [JAIN], grave: [CELESTIA, GRAG, V] }); assert.deepEqual(r.rules, TARGET); assert.match(r.text, /Livello 5\) e .*Livello 6\) non vanno bene/); assert.ok(!r.text.includes(db.name(code(V))));
r = ask({ grave: [LYLA] }); assert.equal(r.can, false); assert.deepEqual(r.rules, ['Costo']);
r = ask({ hand: [JAIN], grave: [LYLA], others: [V, V, V, V] }); assert.equal(r.can, false); assert.deepEqual(r.rules, ['Zone Mostro']);
// The ruling is silent when something else is the reason.
r = ask({ hand: [JAIN], grave: [LYLA], opp: 'Archlord Kristya' }); assert.equal(r.can, false); assert.deepEqual(r.rules, ['Effetto di un\'altra carta']);
r = ask({ hand: [JAIN], phase: 'ep' }); assert.ok(!r.rules.includes(TARGET[0]));
// Usable: the tip appears only when a valid monster can be discarded.
r = ask({ hand: [JAIN], grave: [LYLA] }); assert.ok(r.can); assert.match(r.how, /scartare Jain.*proprio quella carta\.$/);
r = ask({ hand: [CELESTIA], grave: [LYLA] }); assert.ok(r.can); assert.doesNotMatch(r.how, /scartare/);
console.log('Ruling delle carte corretti');
