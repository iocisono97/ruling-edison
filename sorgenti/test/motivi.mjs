// The precise reasons found by src/core/diagnose.js: what they say, and that the published Edison rulings behind them hold.
// node sorgenti/test/motivi.mjs [-v]
import assert from 'node:assert/strict';
import { load } from './node_env.mjs';
import { Duel } from '../../src/core/duel.js';
import { emptyScene } from '../../src/core/scenario.js';
import { explain } from '../../src/core/explain.js';

const { host, db } = await load();
const code = (n) => { const c = db.search(n, 1)[0]; assert.equal(c?.name_en, n); return c.code; };
const V = 'Vorse Raider', JAIN = 'Jain, Lightsworn Paladin', S = 'Scapegoat';

// loc: hand, mz (monster in Attack), st (Set in the scene, so usable), up (face-up Spell/Trap)
function ask(name, loc = 'hand', { p = {}, o = {}, phase = 'm1' } = {}) {
  const s = emptyScene(), c = code(name); s.phase = phase;
  [p, o].forEach((q, i) => {
    const t = s.players[i], arr = (x) => [].concat(x);
    for (const k of ['lp', 'filler']) if (q[k] !== undefined) t[k] = q[k];
    for (const k of ['hand', 'grave', 'deck', 'extra']) t[k] = (q[k] || []).map(code);
    t.monsters = (q.monsters || []).map((m, zone) => ({ code: code(arr(m)[0]), zone, pos: arr(m)[1] || 'atk' }));
    t.st = (q.st || []).map((m, zone) => ({ code: code(arr(m)[0]), zone, faceup: arr(m)[1] === 'up' }));
  });
  const me = s.players[0], ref = { player: 0, code: c, loc: { hand: 2, mz: 4, st: 8, up: 8 }[loc] };
  if (loc === 'hand') me.hand.push(c);
  else if (loc === 'mz') { ref.seq = me.monsters.length; me.monsters.push({ code: c, zone: ref.seq, pos: 'atk' }); }
  else { ref.seq = me.st.length; me.st.push({ code: c, zone: ref.seq, faceup: loc === 'up' }); }
  const d = new Duel(host, db, s);
  try {
    const b = d.board()[0], before = JSON.stringify(d.state());
    if (loc === 'hand') ref.seq = b.hand.findIndex((x) => x.code === c);
    const r = explain(d, db, ref, loc === 'hand' ? null : loc === 'mz' ? b.monsters[ref.seq] : b.st[ref.seq], (alt) => new Duel(host, db, alt, []));
    assert.equal(JSON.stringify(d.state()), before, 'la domanda ha cambiato il duello');
    if (process.argv.includes('-v')) console.log(`${name}${r.can ? ': si può usare' : ''}\n${r.can ? '' : r.reasons.map((x) => `   ${x.rule} | ${x.text}`).join('\n')}`);
    return { can: r.can, rules: r.reasons.map((x) => x.rule).join('+'), text: r.reasons.map((x) => x.text).join('\n') };
  } finally { d.close(); }
}
const no = (name, loc, scene, rules, text) => { const r = ask(name, loc, scene); assert.equal(r.can, false, name); assert.equal(r.rules, rules, `${name}: ${r.text}`); assert.match(r.text, text); assert.doesNotMatch(r.text, /undefined|null|NaN/); };
const yes = (name, loc, scene) => assert.equal(ask(name, loc, scene).can, true, name);

// Rulings published on https://www.edisonformat.com/rulings
no('Fossil Excavation', 'st', { p: { hand: ['Sabersaurus'], grave: [V] } }, 'Bersaglio', /non è di Tipo Dinosauro.*già prima di attivare/);
yes('Fossil Excavation', 'st', { p: { hand: [V], grave: ['Sabersaurus'] } });
no('Solar Recharge', 'hand', { p: { hand: [JAIN], filler: 3 } }, 'Deck', /troppo poche carte \(3\)/);
yes('Solar Recharge', 'hand', { p: { hand: [JAIN], filler: 4 } });
no('Scapegoat', 'hand', { p: { monsters: [V, V] } }, 'Zone', /solo 3 Zone Mostro/);
yes('Scapegoat', 'hand', { p: { monsters: [V] } });
no('Reptilianne Spawn', 'hand', { p: { monsters: [V, V, V, V], grave: ['Reptilianne Medusa'] } }, 'Zone', /solo 1 Zona Mostro libera/);
no('Pot of Avarice', 'hand', { p: { grave: [V, V, V, V, V], filler: 1 } }, 'Deck', /ce n'è solo 1/);
no('Reinforcement of the Army', 'hand', {}, 'Requisito', /tuo Deck non c'è una carta adatta/);
no('Destruction of Destiny', 'st', { p: { filler: 2 } }, 'Deck', /3 carte.*solo 2/);
no('Lonefire Blossom', 'mz', {}, 'Requisito', /Deck/);
no('Level Modulation', 'hand', { p: { grave: ['Armed Dragon LV5'] }, o: { filler: 1 } }, 'Deck', /avversario dovrebbe pescare 2/);
no('Fiendish Chain', 'st', { o: { monsters: [V] } }, 'Bersaglio', /non è un Mostro con Effetto/);
no('XX-Saber Gottoms', 'mz', { p: { monsters: ['XX-Saber Fulhelmknight'] } }, 'Requisito', /mano avversaria/);
no('Zombie Master', 'mz', { p: { hand: ['Pyramid Turtle'] } }, 'Bersaglio', /non basta avere/);
no('Reasoning', 'hand', { o: { monsters: ['Archlord Kristya'] } }, 'Effetto di un\'altra carta', /Kristya|Cristya/i);
no('Dark Armed Dragon', 'hand', { p: { grave: ['Sangan', 'Sangan', 'Sangan', 'Dark Grepher'] } }, 'Evocazione Speciale', /esattamente 3.*sono 4.*di più/);
no('Judgment Dragon', 'hand', { p: { grave: [JAIN, JAIN, 'Lumina, Lightsworn Summoner'] } }, 'Evocazione Speciale', /almeno 4.*sono 2/);
// Worked out by the engine from the card itself
no('Brionac, Dragon of the Ice Barrier', 'mz', { o: { monsters: [V] } }, 'Costo', /mano è vuota/);
no('Mirror Force', 'st', {}, 'Momento', /dichiara un attacco/);
no('Torrential Tribute', 'st', {}, 'Momento', /quando un mostro viene Evocato, e/);
no('Brain Control', 'hand', { p: { lp: 800 }, o: { monsters: [V] } }, 'Costo', /800 Life Point/);
no('Book of Moon', 'hand', { o: { monsters: [[V, 'set']] } }, 'Bersaglio', /coperti non vanno bene/);
no('Icarus Attack', 'st', { o: { monsters: [V] } }, 'Costo', /Tributo/);
no('Allure of Darkness', 'hand', { p: { st: [S, S, S, S, S] } }, 'Zone', /Magie\/Trappole sono tutte occupate/);
no('Archlord Kristya', 'hand', {}, 'Evocazione Speciale', /esattamente 4/);
// Another card is the reason: it must still be named, and nothing else
no('Dust Tornado', 'st', { o: { monsters: ['Jinzo'], st: [S] } }, 'Effetto di un\'altra carta', /Jinzo/);
no('Call of the Haunted', 'st', { p: { grave: [V] }, o: { monsters: ['Archlord Kristya'] } }, 'Effetto di un\'altra carta', /senza questa carta/);
no('Rescue Cat', 'mz', { p: { deck: ['X-Saber Airbellum', 'X-Saber Airbellum'] }, o: { st: [['Macro Cosmos', 'up']] } }, 'Effetto di un\'altra carta', /Macro/);
console.log('Motivi corretti');
