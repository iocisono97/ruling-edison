// The Edison cases of the table "Casi di test Edison e Goat" (same ids). Expected results come from the table, not from the engine.
import assert from 'node:assert/strict';
import { run } from './harness.mjs';
const eq = assert.deepEqual, ok = assert.ok;
const has = (list, card, msg) => ok(list.includes(card), `${msg || 'manca'} ${card}: ${list.join(', ')}`);
const no = (list, msg) => eq(list, [], msg);
const V = 'Vorse Raider', BTH = 'Bottomless Trap Hole', BRIO = 'Brionac, Dragon of the Ice Barrier', LADD = 'Light and Darkness Dragon', LYLA = 'Lyla, Lightsworn Sorceress',
  TT = 'Torrential Tribute', MST = 'Mystical Space Typhoon', COTH = 'Call of the Haunted', EC = 'Enemy Controller', CCA = 'Earthbound Immortal Ccapac Apu',
  GAD = 'Ancient Gear Gadjiltron Dragon', DW = 'Divine Wrath', HOL = 'Herald of Orange Light', WC = 'Gladiator Beast War Chariot', GORZ = 'Gorz the Emissary of Darkness',
  RYKO = 'Ryko, Lightsworn Hunter', PLAGUE = 'Plaguespreader Zombie', KALUT = 'Blackwing - Kalut the Moon Shadow', PETEN = 'Peten the Dark Clown', LAQ = 'Gladiator Beast Laquari', BEST = 'Gladiator Beast Bestiari';
const BEFORE = ['ds_start', 'ds_before'];

export const casi = {
  C01() {
    const r = run({ p1: { hand: ['Lightning Vortex', 'Krebons'] }, p2: { monsters: [V], st: ['Magic Jammer'], hand: ['Sangan'] } },
      [[1, 'activate', 'Lightning Vortex'], [2, 'activate', 'Magic Jammer']]);
    eq(r.p1.grave.sort(), ['Krebons', 'Lightning Vortex']); eq(r.p2.grave.sort(), ['Magic Jammer', 'Sangan']); eq(r.p2.monsters, [V]);
  },
  C02() {
    const r = run({ p1: { hand: [V], st: ['Seven Tools of the Bandit'] }, p2: { st: ['Solemn Judgment'] } },
      [[1, 'summon', V], [2, 'activate', 'Solemn Judgment'], [1, 'activate', 'Seven Tools of the Bandit']]);
    eq([r.p1.lp, r.p2.lp], [7000, 4000]); eq(r.p1.monsters, [V]);
  },
  C03() {
    const r = run({ p1: { hand: [V], st: ['Seven Tools of the Bandit', 'Dust Tornado'] }, p2: { st: ['Solemn Judgment', 'Dust Tornado'] } },
      [[1, 'summon', V], [2, 'activate', 'Solemn Judgment']]);
    const at = (o) => o.chain === 1;
    ok(r.offered(1, 'Seven Tools of the Bandit', at).length); no(r.offered(1, 'Dust Tornado', at));
    // control: Dust Tornado is usable when the chain is not headed by a Counter Trap
    const c = run({ p1: { hand: [V], st: ['Dust Tornado'] }, p2: { st: ['Trap Hole', 'Dust Tornado'] } }, [[1, 'summon', V], [2, 'activate', 'Trap Hole']]);
    ok(c.offered(1, 'Dust Tornado', at).length);
  },
  C04() {
    const s = { p1: { hand: ['Exiled Force'] }, p2: { monsters: [V], st: ['Trap Hole'] } };
    const r = run(s, [[1, 'summon', 'Exiled Force'], [1, 'activate', 'Exiled Force']]);
    no(r.offered(2, 'Trap Hole')); eq(r.chains, [['Exiled Force']]); eq(r.p2.monsters, []);
  },
  C05() {
    const r = run({ p1: { monsters: ['Krebons', V], extra: [BRIO], hand: ['Sangan'] }, p2: { monsters: [V], st: [BTH] } },
      [[1, 'spsummon', BRIO], [1, 'activate', BRIO], [2, 'activate', BTH]]);
    eq(r.chains, [[BRIO, BTH]]); no(r.offered(2, BTH, (o) => o.chain === 0)); has(r.p1.grave, 'Sangan');
  },
  C06() {
    const r = run({ p1: { hand: ['Swap Frog'], monsters: [V], st: [TT] }, p2: {} },
      [[1, 'summon', 'Swap Frog'], [1, 'activate', 'Swap Frog', { pick: ['Swap Frog'] }], [1, 'activate', TT]]);
    eq(r.chains, [['Swap Frog', TT]]); has(r.p1.hand, 'Swap Frog'); has(r.p1.grave, V);
  },
  C07() {
    const r = run({ p1: { hand: [V, 'Sangan'], grave: [PLAGUE], st: [TT] }, p2: { st: [BTH] } },
      [[1, 'summon', V], [1, 'activate', PLAGUE], [1, 'activate', TT]]);
    eq(r.chains, [[PLAGUE, TT]]); no(r.offered(2, BTH, (o) => o.chain === 0));
  },
  C08() {
    const r = run({ p1: { monsters: ['Sangan', 'Junk Synchron'], extra: [BRIO], hand: ['Krebons'], deck: ['Treeborn Frog'] }, p2: { monsters: [V], st: [BTH] } },
      [[1, 'spsummon', BRIO], [2, 'activate', BTH]]);
    eq(r.chains, [['Sangan', BTH]]); no(r.offered(1, BRIO));
  },
  C09() {
    const r = run({ p1: { hand: ['Chaos Sorcerer'], grave: ['Honest', 'Sangan'] }, p2: { monsters: [V], st: [BTH] } },
      [[1, 'spsummon', 'Chaos Sorcerer'], [1, 'activate', 'Chaos Sorcerer']]);
    no(r.offered(2, BTH, (o) => o.chain === 0)); ok(r.offered(2, BTH, (o) => o.chain === 1).length);
  },
  C11() {
    const side = { monsters: ['Sangan', 'Dupe Frog'], deck: ['Swap Frog'] };
    const r = run({ p1: { ...side, hand: ['Dark Hole'] }, p2: side }, [[1, 'activate', 'Dark Hole'], [1, 'trigger', 'Dupe Frog'], [2, 'trigger', 'Dupe Frog']]);
    eq(r.chains, [['Dark Hole'], ['Sangan', 'Sangan', 'Dupe Frog', 'Dupe Frog']]);
    eq(r.log.filter((l) => l.kind === 'chain').slice(1).map((l) => l.text.slice(0, 2)), ['G1', 'G2', 'G1', 'G2']);
  },
  C12() {
    const r = run({ p1: { monsters: ['Sangan'], hand: ['Caius the Shadow Monarch'], deck: ['Krebons'] }, p2: { monsters: [V] } },
      [[1, 'summon', 'Caius the Shadow Monarch']]);
    eq(r.chains, [['Sangan', 'Caius the Shadow Monarch']]);
  },
  C14() {
    const r = run({ p1: { monsters: ['Drill Warrior'], hand: [V] }, p2: { st: [BTH] } },
      [[1, 'activate', 'Drill Warrior', { sub: /^Discard/ }], [1, 'phase', 'Termina'], [2, 'phase', 'Termina']]);
    ok(r.log.some((l) => l.kind === 'summon' && l.card === 'Drill Warrior'), 'Drill Warrior torna in campo'); eq(r.p1.monsters, ['Drill Warrior']); has(r.p1.hand, V); no(r.offered(2, BTH));
  },
  C15() {
    const s = { p1: { hand: ['Reinforcement of the Army'], st: [COTH], grave: [V], deck: ['Exiled Force'] }, p2: { st: [BTH] } };
    const r = run(s, [[1, 'activate', 'Reinforcement of the Army'], [1, 'activate', COTH]]);
    eq(r.p1.monsters, [V]); has(r.p1.hand, 'Exiled Force'); no(r.offered(2, BTH));
    ok(run(s, [[1, 'activate', COTH]]).offered(2, BTH).length, 'controprova: Call da sola');
  },
  C16() {
    const r = run({ p1: { monsters: ['Substitoad', 'Dupe Frog'], deck: ['Treeborn Frog', 'Swap Frog'] } },
      [[1, 'activate', 'Substitoad', { pick: ['Dupe Frog', 'Treeborn Frog'] }]]);
    has(r.p1.grave, 'Dupe Frog'); has(r.p1.monsters, 'Treeborn Frog'); no(r.offered(1, 'Dupe Frog')); ok(r.missed('Dupe Frog'));
  },
  C17() {
    const base = { deck: ['Swap Frog'] };
    const t = run({ p1: { ...base, monsters: ['Dupe Frog'], hand: ['Caius the Shadow Monarch'] }, p2: { monsters: [V] } }, [[1, 'summon', 'Caius the Shadow Monarch']]);
    has(t.p1.grave, 'Dupe Frog'); no(t.offered(1, 'Dupe Frog')); ok(t.missed('Dupe Frog'));
    const y = run({ p1: { ...base, monsters: ['Dupe Frog', 'Krebons', 'Cyber Ouroboros'], extra: [BRIO] } }, [[1, 'spsummon', BRIO]]);
    has(y.p1.grave, 'Dupe Frog'); no(y.offered(1, 'Dupe Frog')); ok(y.missed('Dupe Frog'));
  },
  C18() {
    const r = run({ p1: { monsters: ['Sangan'], hand: [EC], deck: ['Krebons'] }, p2: { monsters: [V], hand: ['D.D. Crow'] } },
      [[1, 'activate', EC, { opt: 1, pick: ['Sangan', V] }], [2, 'activate', 'D.D. Crow', { pick: ['Sangan'] }]]);
    eq(r.chains, [[EC, 'D.D. Crow'], ['Sangan']]); has(r.p1.banished, 'Sangan'); eq(r.p1.hand.length, 1);
  },
  C19() {
    const r = run({ p1: { hand: [MST] }, p2: { st: [COTH], grave: ['Sacred Crane'] } }, [[1, 'activate', MST], [2, 'activate', COTH]]);
    eq(r.chains, [[MST, COTH], ['Sacred Crane']]); eq(r.p2.hand.length, 1);
  },
  C20() {
    for (const order of [['Future Visions', 'Necroface'], ['Necroface', 'Future Visions']]) {
      const r = run({ p1: { hand: ['Necroface'], field: 'Future Visions' } }, [[1, 'summon', 'Necroface']], { order });
      eq(r.chains, [order, ['Necroface']]); ok(r.p1.banished.length >= 5 && r.p2.banished.length >= 5, 'bandite 5 carte a testa');
    }
  },
  C21() {
    const r = run({ p1: { monsters: [LYLA] }, p2: { monsters: [LADD] } }, [[1, 'phase', 'Termina']]);
    const lyla = r.chains.filter((c) => c[0] === LYLA), neg = r.log.filter((l) => l.kind === 'negate');
    ok(neg.length > 1, 'annullata più volte'); eq(lyla.length, neg.length + 1); eq(r.p1.grave.length, 3);
    const s = run({ p1: { monsters: [LYLA] }, p2: { st: [['Skill Drain', 'up']] } }, [[1, 'phase', 'Termina']]);
    eq(s.chains, [[LYLA]]); eq(s.p1.grave.length, 0);
  },
  C22() {
    const r = run({ p1: { monsters: [LAQ, BEST], deck: ['Gladiator Beast Secutor', 'Gladiator Beast Murmillo'] } },
      [[1, 'phase', 'Vai alla Battle'], [1, 'attack', LAQ], [1, 'attack', BEST], [1, 'phase', 'Vai alla Main'], [1, 'trigger', LAQ], [1, 'trigger', BEST]]);
    ok(!r.chains.some((c) => c.includes(LAQ) && c.includes(BEST))); ok(r.chains.some((c) => c[0] === LAQ) && r.chains.some((c) => c[0] === BEST));
  },
  C23() {
    const r = run({ phase: 'sp', p1: { grave: ['Treeborn Frog'], hand: [EC] }, p2: { monsters: [V] } },
      [[1, 'trigger', 'Treeborn Frog'], [1, 'activate', EC, { chain: 0, opt: 1, pick: ['Treeborn Frog', V] }], [1, 'trigger', 'Treeborn Frog']]);
    eq(r.chains, [['Treeborn Frog'], [EC], ['Treeborn Frog']]); has(r.p1.monsters, 'Treeborn Frog');
    ok(r.offered(1, 'Treeborn Frog').every((o) => o.phase === 0x02 && o.turn === 1));
  },
  C24() {
    const at = (lp) => run({ p1: { lp, hand: ['Premature Burial'], grave: [V] } }).can(1, 'Premature Burial', 'activate');
    eq([at(800), at(801)], [false, true]);
  },
  C25() {
    const r = run({ phase: 'ds', attack: [0, 0], p1: { monsters: ['Spirit of the Breeze'] }, p2: { monsters: ['Spirit of the Breeze'] } });
    eq([r.p1.monsters, r.p2.monsters], [[], []]); has(r.p1.grave, 'Spirit of the Breeze'); has(r.p2.grave, 'Spirit of the Breeze');
  },
  C26() {
    const r = run({ phase: 'bp', p1: { monsters: [V], hand: ['Rush Recklessly'] }, p2: { monsters: ['Cyber Dragon'] } }, [[1, 'attack', V]]);
    const steps = new Set(r.offered(1, 'Rush Recklessly').map((o) => o.step));
    ok(steps.has('ds_start') && steps.has('ds_before'), [...steps].join()); ok(!steps.has('ds_calc'));
  },
  C34() {
    const r = run({ phase: 'm1', p1: { monsters: [V], hand: ['Sangan', 'Sangan', 'Krebons', 'Krebons', 'Krebons', 'Honest', 'Honest'] }, p2: { st: ['Raigeki Break'], hand: ['Krebons'] } },
      [[1, 'phase', 'Termina'], [2, 'phase', 'Termina']]);
    const discard = r.log.findIndex((l) => l.kind === 'move' && /scartata/.test(l.text)), next = r.log.findIndex((l, i) => i > discard && l.kind === 'turn');
    ok(discard > 0 && next > discard, 'scarto a fine turno'); ok(r.offered(2, 'Raigeki Break', (o) => o.log <= discard).length, 'prima dello scarto si può');
    no(r.offered(2, 'Raigeki Break', (o) => o.log > discard && o.log <= next));
  },
  C37() {
    const r = run({ turn: 2, p1: { field: 'Umi', st: [MST] }, p2: { hand: ['Mountain'] } }, [[2, 'activate', 'Mountain'], [1, 'activate', MST, { pick: ['Mountain'] }]]);
    eq(r.p1.field, 'Umi'); eq(r.p2.field, null); has(r.p2.grave, 'Mountain');
  },
  C38() {
    const r = run({ p1: { field: 'Geartown', hand: ['Mountain'], deck: [GAD] } }, [[1, 'activate', 'Mountain']]);
    eq(r.p1.field, 'Mountain'); has(r.p1.grave, 'Geartown'); no(r.offered(1, 'Geartown')); eq(r.p1.monsters, []);
  },
  C39() {
    const r = run({ turn: 2, p1: { field: 'Geartown', deck: [GAD] }, p2: { hand: ['Umi'] } }, [[2, 'activate', 'Umi'], [1, 'trigger', 'Geartown']]);
    eq(r.p1.field, null); eq(r.p2.field, 'Umi'); eq(r.p1.monsters, [GAD]);
  },
  C40() {
    const r = run({ p1: { field: 'Geartown', hand: ['Mountain'], deck: [GAD] } }, [[1, 'sset', 'Mountain'], [1, 'trigger', 'Geartown']]);
    has(r.p1.grave, 'Geartown'); eq(r.p1.monsters, [GAD]);
  },
  C41() {
    const r = run({ turn: 2, p1: { field: 'Geartown', deck: [GAD] }, p2: { hand: ['Umi'] } }, [[2, 'sset', 'Umi']]);
    eq(r.p1.field, 'Geartown'); eq(r.p2.field, 'Umi');
  },
  C42() {
    const r = run({ p1: { field: 'Mountain', monsters: [CCA], hand: ['Umi'] } }, [[1, 'activate', 'Umi']]);
    eq(r.p1.field, 'Umi'); eq(r.p1.monsters, []); has(r.p1.grave, CCA);
  },
  C43() {
    const r = run({ turn: 2, p1: { field: 'Mountain', monsters: [CCA] }, p2: { hand: ['Umi'] } }, [[2, 'activate', 'Umi']]);
    eq(r.p1.field, null); eq(r.p2.field, 'Umi'); eq(r.p1.monsters, [CCA]);
  },
  C44() {
    const r = run({ p1: { hand: ['Quickdraw Synchron', PETEN], deck: [PETEN] }, p2: { st: [TT] } },
      [[1, 'activate', 'Quickdraw Synchron', { pick: [PETEN] }], [1, 'trigger', PETEN], [2, 'activate', TT]]);
    eq(r.chains, [['Quickdraw Synchron'], [PETEN, TT]]);
  },
  C45() {
    const r = run({ phase: 'dp', p1: { hand: ['Brain Control'] }, p2: { st: [COTH], grave: [V] } }, [[2, 'activate', COTH], [1, 'activate', 'Brain Control', { pick: [V] }]]);
    eq(r.p1.monsters, [V]); ok(r.can(1, V, 'repos'));
    ok(!run({ p1: { hand: [V] } }, [[1, 'summon', V]]).can(1, V, 'repos'), 'controprova: evocato da P1');
  },
  C46() {
    const r = run({ p1: { hand: ['Book of Life'], grave: ['The Kick Man', 'Axe of Despair'] }, p2: { grave: ['Cyber Ouroboros'], hand: ['Krebons'] } },
      [[1, 'activate', 'Book of Life'], [1, 'trigger', 'The Kick Man'], [2, 'trigger', 'Cyber Ouroboros']]);
    eq(r.chains, [['Book of Life'], ['The Kick Man', 'Cyber Ouroboros']]);
  },
  C47() {
    const r = run({ p1: { monsters: ['Drill Warrior'], hand: ['Jinzo - Returner'], grave: ['Jinzo'] } }, [[1, 'activate', 'Drill Warrior', { sub: /^Discard/ }], [1, 'trigger', 'Jinzo - Returner']]);
    eq(r.chains, [['Drill Warrior'], ['Jinzo - Returner']]); eq(r.p1.monsters, ['Jinzo']);
  },
  C48() {
    const r = run({ p1: { monsters: [[RYKO, 'set']] }, p2: { monsters: [V] } }, [[1, 'repos', RYKO]], { effectYes: false });
    eq(r.chains, [[RYKO]]); eq(r.p2.monsters, [V]); eq(r.p1.monsters, [RYKO]); eq(r.p1.grave.length, 3);
  },
  C49() {
    const at = (lp) => { const r = run({ phase: 'sp', p1: { lp, st: [['Messenger of Peace', 'up']] } }); return [r.p1.lp, r.p1.st.length, r.p1.grave.length]; };
    eq(at(100), [100, 0, 1]); eq(at(101), [1, 1, 0]);
  },
  C50() {
    const r = run({ phase: 'sp', p1: { grave: ['Treeborn Frog'] }, p2: { monsters: ['King Tiger Wanghu'] } }, [[1, 'trigger', 'Treeborn Frog'], [1, 'trigger', 'Treeborn Frog']]);
    ok(r.chains.filter((c) => c[0] === 'Treeborn Frog').length === 2); ok(r.offered(1, 'Treeborn Frog').every((o) => o.phase === 0x02 && o.turn === 1));
  },
  C51() {
    const r = run({ p1: { hand: [MST, 'Book of Moon'] }, p2: { monsters: [LADD], st: ['Raigeki Break'] } }, [[1, 'activate', MST], [1, 'activate', 'Book of Moon', { pick: [LADD] }]]);
    eq(r.chains, [[MST, LADD, 'Book of Moon', LADD]]); eq(r.p2.st, ['Raigeki Break']); eq(r.p2.atk[LADD], 1800);
  },
  C52() {
    const S = 'Swap Frog';
    const r = run({ p1: { monsters: [S, S, 'Dupe Frog', 'Treeborn Frog'], hand: ['Substitoad'] } },
      [[1, 'activate', S, { pick: ['Dupe Frog'] }], [1, 'activate', S, { pick: ['Treeborn Frog'] }], [1, 'summon', 'Dupe Frog', { opt: 1 }], [1, 'summon', 'Treeborn Frog']]);
    eq(r.chains, [[S], [S]]); no(r.offers.filter((o) => o.done === 4 && o.action === 'summon'), 'nessuna terza evocazione');
  },
  C53() {
    const N = 'Strike Ninja', r = run({ p1: { monsters: [N, N], grave: [V, V, 'Sangan', 'Sangan'] } }, [[1, 'activate', N], [1, 'activate', N]]);
    eq(r.chains.flat(), [N, N]);
  },
  C54() {
    const SE = 'Soul Exchange', C = 'Caius the Shadow Monarch';
    const r = run({ p1: { hand: [SE, C] }, p2: { monsters: [V, 'Sangan'] } }, [[1, 'activate', SE, { pick: [V] }], [1, 'summon', C, { pick: [V, 'Sangan'] }]]);
    const end = r.log.findIndex((l) => l.kind === 'chainend');
    no(r.log.slice(0, end).filter((l) => l.kind === 'target'), 'nessun bersaglio'); has(r.p1.monsters, C); has(r.p2.grave, V);
  },
  C55() {
    const r = run({ p1: { monsters: ['Elemental HERO Prisma'], extra: ['Elemental HERO Flame Wingman'], deck: ['Elemental HERO Avian'] } }, [[1, 'activate', 'Elemental HERO Prisma', { pick: ['Elemental HERO Flame Wingman', 'Elemental HERO Avian'] }]]);
    const mv = r.log.findIndex((l) => l.kind === 'move' && l.card === 'Elemental HERO Avian'), res = r.log.findIndex((l) => l.kind === 'resolve');
    ok(res >= 0 && mv > res, 'mandato alla risoluzione'); ok(!/costo/.test(r.log[mv].text));
  },
  C56() {
    const S = 'Susa Soldier', r = run({ p1: { hand: [S] }, p2: { monsters: [LADD] } }, [[1, 'summon', S], [1, 'phase', 'Termina']]);
    const all = r.chains.filter((c) => c[0] === S), neg = r.log.filter((l) => l.kind === 'negate');
    ok(neg.length > 1); eq(all.length, neg.length + 1); has(r.p1.hand, S);
  },
  C57() {
    const r = run({ turn: 2, phase: 'ds', attack: [0, 0], p1: { monsters: ['Cyber Dragon'], hand: ['Honest'] }, p2: { monsters: [V], st: [DW], hand: ['Krebons'] } },
      [[1, 'activate', 'Honest', { at: BEFORE }], [2, 'activate', DW, { at: BEFORE }]]);
    eq(r.chains, [['Honest', DW]]);
  },
  C58() {
    const r = run({ turn: 2, phase: 'ds', attack: [0, 0], p1: { monsters: ['Cyber Dragon'], hand: ['Honest', 'Honest'] }, p2: { monsters: [V] } },
      [[1, 'activate', 'Honest', { at: 'ds_before' }], [1, 'activate', 'Honest', { at: 'ds_before', chain: 0 }]]);
    eq(r.chains, [['Honest'], ['Honest']]);
  },
  C59() {
    run({ turn: 2, phase: 'ds', attack: [0, 0], p1: { monsters: ['Cyber Dragon'], hand: ['Honest'] }, p2: { monsters: [V] } }, [[1, 'activate', 'Honest', { at: 'ds_calc' }]]);
    run({ turn: 2, phase: 'ds', attack: [0, 0], p1: { monsters: ['Blackwing - Bora the Spear'], hand: [KALUT] }, p2: { monsters: [V] } }, [[1, 'activate', KALUT, { at: 'ds_calc' }]]);
  },
  C60() {
    const r = run({ turn: 2, phase: 'ds', attack: [0, 0], p1: { monsters: ['Cyber Dragon'], hand: ['Honest', 'Honest'] }, p2: { monsters: [LAQ], st: [WC] } },
      [[1, 'activate', 'Honest', { at: 'ds_calc' }], [2, 'activate', WC, { at: 'ds_calc' }]]);
    eq(r.chains, [['Honest', WC]]); no(r.offered(1, 'Honest', (o) => o.done === 2)); eq(r.p2.monsters, []);
  },
  C61() {
    const r = run({ turn: 2, phase: 'ds', attack: [0, 0], p1: { monsters: ['Cyber Dragon'], hand: ['Honest'] }, p2: { monsters: [V], hand: [HOL, 'Shining Angel'] } },
      [[1, 'activate', 'Honest', { at: 'ds_calc' }], [2, 'activate', HOL, { at: 'ds_calc' }]]);
    eq(r.chains, [['Honest', HOL]]); ok(r.log.some((l) => l.kind === 'negate'));
  },
  C62() {
    const p1 = { grave: [PLAGUE], hand: ['Krebons'] };
    for (const [card, p2] of [[WC, { monsters: [LAQ], st: [WC] }], [HOL, { hand: [HOL, 'Shining Angel'] }]]) {
      const r = run({ p1, p2 }, [[1, 'activate', PLAGUE], [2, 'activate', card]]);
      eq(r.chains, [[PLAGUE, card]]); eq(r.p1.monsters, []);
    }
  },
  C63() {
    const s = { turn: 2, phase: 'bp', p1: { hand: [GORZ] }, p2: { monsters: [V], st: [DW, 'Solemn Judgment'], hand: [HOL, 'Shining Angel'] } };
    const r = run(s, [[2, 'attack', V], [1, 'trigger', GORZ, { at: 'ds_after' }]]), at = (o) => o.chain === 1;
    ok(r.offered(2, DW, at).length); ok(r.offered(2, HOL, at).length); no(r.offered(2, 'Solemn Judgment', (o) => o.done === 2)); has(r.p1.monsters, GORZ);
    const w = run(s, [[2, 'attack', V], [1, 'trigger', GORZ], [2, 'activate', DW]]); eq(w.p1.monsters, []); has(w.p1.grave, GORZ);
  },
  C64() {
    const r = run({ turn: 2, phase: 'ds', attack: [0, 0], p1: { monsters: ['Krebons'], hand: [GORZ] }, p2: { monsters: ['Cyber Dragon'] } });
    ok(r.p1.lp < 8000); has(r.p1.grave, 'Krebons'); no(r.offered(1, GORZ));
  },
  C65() {
    const r = run({ turn: 2, p1: { monsters: ['Mystic Tomato'], st: [['Axe of Despair', 'up', 0]] }, p2: { monsters: [V, 'Armory Arm'] } },
      [[2, 'activate', 'Armory Arm', { pick: [V] }], [2, 'phase', 'Vai alla Battle'], [2, 'attack', V]]);
    has(r.p1.grave, 'Mystic Tomato'); eq(r.p1.lp, 8000 - 500 - 2400);
  },
  C66() {
    const G = 'Machina Gearframe', r = run({ p1: { monsters: ['Cyber Dragon', G, G] } }, [[1, 'activate', G, { pick: ['Cyber Dragon'] }]]);
    eq(r.p1.st, [G]); no(r.offered(1, G, (o) => o.done === 1));
  },
  C67() {
    const F = 'Fortune Lady Light', r = run({ phase: 'dp', p1: { monsters: [[F, 'set']], deck: ['Fortune Lady Fire'] }, p2: { st: ['Compulsory Evacuation Device'] } },
      [[2, 'activate', 'Compulsory Evacuation Device'], [1, 'trigger', F]]);
    eq(r.p1.monsters, ['Fortune Lady Fire']); has(r.p1.hand, F);
  },
  C68() {
    const A = 'Airknight Parshath', r = run({ phase: 'ds', attack: [0, 0], p1: { monsters: [A] }, p2: { monsters: [[RYKO, 'set']] } });
    eq(r.chains, [[A], [RYKO]]);
  },
  // Summon Limit: a negated Summon and a negated effect count as Summons, a negated activation does not.
  C69() {
    const CS = 'Chaos Sorcerer', s = { p1: { hand: [CS, CS, V], grave: ['Honest', 'Shining Angel', 'Sangan', 'Krebons'] }, p2: { st: ['Solemn Judgment', ['Summon Limit', 'up']] } };
    const r = run(s, [[1, 'spsummon', CS], [2, 'activate', 'Solemn Judgment'], [1, 'summon', V]]);
    eq(r.p1.monsters, [V]); has(r.p1.hand, CS); no(r.offers.filter((o) => o.done === 3 && o.action === 'spsummon'));
    const c = run(s, [[1, 'summon', V]]); ok(c.offers.some((o) => o.done === 1 && o.action === 'spsummon' && o.card === CS), 'controprova: una sola evocazione');
  },
  C70() {
    const CS = 'Chaos Sorcerer', D = 'Debris Dragon';
    const s = (drain) => ({ p1: { hand: [D, CS], grave: ['Treeborn Frog', 'Shining Angel', 'Sangan'] }, p2: { st: [...(drain ? [['Skill Drain', 'up']] : []), ['Summon Limit', 'up']] } });
    const r = run(s(true), [[1, 'summon', D], [1, 'trigger', D, { pick: ['Treeborn Frog'] }]]);
    eq(r.p1.monsters, [D]); eq(r.chains, [[D]]); no(r.offers.filter((o) => o.done === 2 && o.action === 'spsummon'));
    const c = run(s(true), [[1, 'summon', D]]); ok(c.offers.some((o) => o.done === 1 && o.action === 'spsummon' && o.card === CS), 'controprova: effetto non usato');
  },
  C71() {
    const CS = 'Chaos Sorcerer', IF = 'Instant Fusion';
    const r = run({ p1: { hand: [IF, V, CS], grave: ['Shining Angel', 'Sangan'], extra: ['Musician King'] }, p2: { st: ['Dark Bribe', ['Summon Limit', 'up']] } },
      [[1, 'activate', IF], [2, 'activate', 'Dark Bribe'], [1, 'summon', V], [1, 'spsummon', CS]]);
    eq(r.p1.monsters.sort(), [CS, V].sort());
  },
  // A monster whose effect is negated by Divine Wrath stays in the Deck if it has already returned there.
  C72() {
    const r = run({ phase: 'bp', p1: { monsters: [LAQ], deck: ['Gladiator Beast Secutor'] }, p2: { st: [DW], hand: ['Krebons'] } },
      [[1, 'attack', LAQ], [1, 'phase', 'Vai alla Main'], [1, 'trigger', LAQ], [2, 'activate', DW]]);
    eq(r.chains, [[LAQ, DW]]); eq(r.p1.monsters, []); eq(r.p1.grave, []); eq(r.p1.deck, 22);
  },
  C73() {
    const E = 'Ehren, Lightsworn Monk';
    const r = run({ phase: 'ds', attack: [0, 0], p1: { monsters: [E], st: [DW], hand: ['Krebons'] }, p2: { monsters: [[RYKO, 'set']] } }, [[1, 'activate', DW, { to: RYKO }]]);
    eq(r.chains, [[E], [RYKO, DW]]); eq(r.p1.monsters, [E]); eq(r.p2.grave, []); eq(r.p2.deck, 21);
  },
  // Lumina: the target must already be in the Graveyard before the discard; the discarded monster can then be chosen.
  C74() {
    const L = 'Lumina, Lightsworn Summoner', J = 'Jain, Lightsworn Paladin', C = 'Celestia, Lightsworn Angel';
    const s = (grave, hand = [J]) => ({ p1: { monsters: [L], hand, grave } });
    no(run(s([])).offered(1, L), 'Cimitero vuoto'); no(run(s([C])).offered(1, L), 'solo Celestia'); no(run(s([V])).offered(1, L), 'nessun Fedele della Luce');
    no(run(s([LYLA], [])).offered(1, L), 'mano vuota');
    let r = run(s([LYLA]), [[1, 'activate', L, { pick: [J] }]]); eq(r.p1.monsters, [L, J]); eq(r.p1.grave, [LYLA]);
    r = run(s([LYLA, C]), [[1, 'activate', L, { pick: [LYLA] }]]); eq(r.p1.monsters, [L, LYLA]); eq(r.p1.grave.sort(), [C, J].sort());
    assert.throws(() => run(s([LYLA], [C]), [[1, 'activate', L, { pick: [C] }], [1, 'activate', L]]), /Mossa non possibile/, 'una volta per turno');
  },
};
