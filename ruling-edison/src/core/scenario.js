// A scene set up in the app, turned into an EDOPro puzzle script (port of ygo_judge/scenario.py).
// Engine player 0 is always the turn player: ui player `scene.turn` plays first.
import { DUEL_MODE_EDISON } from './engine.js';

export const T = { MONSTER: 0x1, SPELL: 0x2, TRAP: 0x4, NORMAL: 0x10, EFFECT: 0x20, FUSION: 0x40, RITUAL: 0x80,
  TRAPMONSTER: 0x100, SPIRIT: 0x200, UNION: 0x400, GEMINI: 0x800, TUNER: 0x1000, SYNCHRO: 0x2000, TOKEN: 0x4000,
  QUICKPLAY: 0x10000, CONTINUOUS: 0x20000, EQUIP: 0x40000, FIELD: 0x80000, COUNTER: 0x100000, FLIP: 0x200000,
  TOON: 0x400000, XYZ: 0x800000, PENDULUM: 0x1000000, SPSUMMON: 0x2000000, LINK: 0x4000000 };
export const EXTRA = T.FUSION | T.SYNCHRO | T.XYZ | T.LINK;
export const FILLER = 39552864; // Mystical Shine Ball: vanilla, no archetype

export const isExtra = (c) => (c.type & T.MONSTER) && (c.type & EXTRA);
const needsProc = (c) => (c.type & T.MONSTER) && (c.type & (EXTRA | T.RITUAL | T.SPSUMMON));
function naturalSummon(c) {
  if (c.type & T.SYNCHRO) return 'SUMMON_TYPE_SYNCHRO';
  if (c.type & T.FUSION) return 'SUMMON_TYPE_FUSION';
  if (c.type & T.RITUAL) return 'SUMMON_TYPE_RITUAL';
  if (c.type & T.XYZ) return 'SUMMON_TYPE_XYZ';
  return c.type & T.SPSUMMON ? 'SUMMON_TYPE_SPECIAL' : 'SUMMON_TYPE_NORMAL';
}
const POSITIONS = { atk: 'POS_FACEUP_ATTACK', def: 'POS_FACEUP_DEFENSE', set: 'POS_FACEDOWN_DEFENSE' };

export function emptyPlayer() {
  return { lp: 8000, hand: [], deck: [], filler: 20, extra: [], grave: [], banished: [], monsters: [], st: [], field: null };
}
export function emptyScene() {
  return { v: 1, title: '', turn: 0, phase: 'm1', seed: 1, players: [emptyPlayer(), emptyPlayer()] };
}

export class SceneError extends Error {}

export function buildPuzzle(scene, db) {
  const lines = ['--Simulatore ruling Edison', `Debug.ReloadFieldBegin(${DUEL_MODE_EDISON},0)`];
  let count = 0;
  const placed = {}; // "e:zone" -> var for S/T equips
  const card = (code) => {
    const c = db.get(code);
    if (!c) throw new SceneError(`Carta sconosciuta (${code}).`);
    return c;
  };
  const add = (c, p, location, seq, pos, proc = false) => {
    const v = `c${++count}`;
    lines.push(`local ${v}=Debug.AddCard(${c.code},${p},${p},${location},${seq},${pos}${proc ? ',true' : ''})`);
    return v;
  };
  const equips = [];
  for (let e = 0; e < 2; e++) {
    const ps = scene.players[(e + scene.turn) % 2];
    lines.push(`Debug.SetPlayerInfo(${e},${Math.max(1, ps.lp | 0)},0,1)`);
  }
  for (let e = 0; e < 2; e++) {
    const ui = (e + scene.turn) % 2, ps = scene.players[ui], who = `G${ui + 1}`;
    for (let i = 0; i < (ps.filler || 0); i++) add(card(FILLER), e, 'LOCATION_DECK', 0, 'POS_FACEDOWN');
    for (const code of [...ps.deck].reverse()) {
      const c = card(code);
      if (isExtra(c)) throw new SceneError(`${db.name(code)} va nell'Extra Deck, non nel Deck.`);
      add(c, e, 'LOCATION_DECK', 0, 'POS_FACEDOWN');
    }
    for (const code of ps.extra) {
      const c = card(code);
      if (!isExtra(c)) throw new SceneError(`${db.name(code)} non è un mostro dell'Extra Deck.`);
      add(c, e, 'LOCATION_EXTRA', 0, 'POS_FACEDOWN');
    }
    for (const code of ps.hand) {
      const c = card(code);
      if (isExtra(c)) throw new SceneError(`${db.name(code)} è un mostro dell'Extra Deck: non può stare in mano.`);
      add(c, e, 'LOCATION_HAND', 0, 'POS_FACEDOWN');
    }
    for (const [location, list] of [['LOCATION_GRAVE', ps.grave], ['LOCATION_REMOVED', ps.banished]]) {
      for (const entry of list) {
        const code = typeof entry === 'object' ? entry.code : entry;
        const c = card(code);
        const proper = needsProc(c) ? (typeof entry === 'object' && entry.proper === false ? false : true) : false;
        const v = add(c, e, location, 0, typeof entry === 'object' && entry.facedown ? 'POS_FACEDOWN' : 'POS_FACEUP', proper);
        if (proper) lines.push(`Debug.PreSummon(${v},${naturalSummon(c)},${isExtra(c) ? 'LOCATION_EXTRA' : 'LOCATION_HAND'})`);
      }
    }
    const used = new Set();
    for (const m of ps.monsters) {
      const c = card(m.code);
      if (!(c.type & T.MONSTER)) throw new SceneError(`${db.name(m.code)} non è un mostro.`);
      const seq = m.zone ?? [0, 1, 2, 3, 4].find((s) => !used.has(s));
      if (seq === undefined) throw new SceneError(`${who} non ha zone mostri libere.`);
      if (used.has(seq)) throw new SceneError(`${who}: due mostri nella zona ${seq + 1}.`);
      used.add(seq);
      const proper = m.proper ?? true;
      const v = add(c, e, 'LOCATION_MZONE', seq, POSITIONS[m.pos || 'atk'], needsProc(c) && proper);
      const summon = m.summoned || naturalSummon(c);
      lines.push(`Debug.PreSummon(${v},${summon},${isExtra(c) ? 'LOCATION_EXTRA' : 'LOCATION_HAND'})`);
      placed[`${e}:m${seq}`] = v;
      for (const [name, n] of Object.entries(m.counters || {})) lines.push(`Debug.PreAddCounter(${v},${name},${n})`);
    }
    const usedSt = new Set();
    for (const s of ps.st) {
      const c = card(s.code);
      const seq = s.zone ?? [0, 1, 2, 3, 4].find((z) => !usedSt.has(z));
      if (seq === undefined) throw new SceneError(`${who} non ha zone Magie/Trappole libere.`);
      if (usedSt.has(seq)) throw new SceneError(`${who}: due carte nella zona Magie/Trappole ${seq + 1}.`);
      usedSt.add(seq);
      const v = add(c, e, 'LOCATION_SZONE', seq, s.faceup ? 'POS_FACEUP' : 'POS_FACEDOWN');
      placed[`${e}:s${seq}`] = v;
      if (s.equip) equips.push([v, s.equip, e, db.name(s.code)]);
    }
    if (ps.field) {
      const c = card(ps.field.code);
      add(c, e, 'LOCATION_FZONE', 0, ps.field.faceup === false ? 'POS_FACEDOWN' : 'POS_FACEUP');
    }
  }
  if (scene.phase === 'ds') {
    const me = scene.players[scene.turn], opp = scene.players[1 - scene.turn], a = scene.attack || {};
    const attacker = me.monsters.find((m) => m.zone === a.zone);
    if (!attacker) throw new SceneError(`Per partire dal Damage Step scegli il mostro di G${scene.turn + 1} che attacca.`);
    if ((attacker.pos || 'atk') !== 'atk') throw new SceneError(`${db.name(attacker.code)} deve essere in Posizione di Attacco per attaccare.`);
    if (opp.monsters.length && !opp.monsters.some((m) => m.zone === a.target)) throw new SceneError('Per partire dal Damage Step scegli il mostro attaccato.');
  }
  for (const [v, eq, e, name] of equips) { // equip.side: 0 = own monster, 1 = opponent's
    const target = placed[`${eq.side ? 1 - e : e}:m${eq.zone}`];
    if (!target) throw new SceneError(`${name}: non c'è un mostro da equipaggiare in quella zona.`);
    lines.push(`Debug.PreEquip(${v},${target})`);
  }
  lines.push('Debug.ReloadFieldEnd()');
  return lines.join('\n') + '\n';
}
