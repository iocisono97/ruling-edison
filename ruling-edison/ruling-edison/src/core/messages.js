// Decoder for the engine's binary messages (port of ygo_judge/messages.py).
export const MSG = {
  RETRY: 1, HINT: 2, WIN: 5, SELECT_BATTLECMD: 10, SELECT_IDLECMD: 11, SELECT_EFFECTYN: 12, SELECT_YESNO: 13,
  SELECT_OPTION: 14, SELECT_CARD: 15, SELECT_CHAIN: 16, SELECT_PLACE: 18, SELECT_POSITION: 19, SELECT_TRIBUTE: 20,
  SORT_CHAIN: 21, SELECT_COUNTER: 22, SELECT_SUM: 23, SELECT_DISFIELD: 24, SORT_CARD: 25, SELECT_UNSELECT_CARD: 26,
  CONFIRM_DECKTOP: 30, CONFIRM_CARDS: 31, SHUFFLE_DECK: 32, SHUFFLE_HAND: 33, REFRESH_DECK: 34, SWAP_GRAVE_DECK: 35,
  SHUFFLE_SET_CARD: 36, REVERSE_DECK: 37, DECK_TOP: 38, SHUFFLE_EXTRA: 39, NEW_TURN: 40, NEW_PHASE: 41,
  CONFIRM_EXTRATOP: 42, MOVE: 50, POS_CHANGE: 53, SET: 54, SWAP: 55, FIELD_DISABLED: 56, SUMMONING: 60, SUMMONED: 61,
  SPSUMMONING: 62, SPSUMMONED: 63, FLIPSUMMONING: 64, FLIPSUMMONED: 65, CHAINING: 70, CHAINED: 71, CHAIN_SOLVING: 72,
  CHAIN_SOLVED: 73, CHAIN_END: 74, CHAIN_NEGATED: 75, CHAIN_DISABLED: 76, CARD_SELECTED: 80, RANDOM_SELECTED: 81,
  BECOME_TARGET: 83, DRAW: 90, DAMAGE: 91, RECOVER: 92, EQUIP: 93, LPUPDATE: 94, UNEQUIP: 95, CARD_TARGET: 96,
  CANCEL_TARGET: 97, PAY_LPCOST: 100, ADD_COUNTER: 101, REMOVE_COUNTER: 102, ATTACK: 110, BATTLE: 111,
  ATTACK_DISABLED: 112, DAMAGE_STEP_START: 113, DAMAGE_STEP_END: 114, MISSED_EFFECT: 120, BE_CHAIN_TARGET: 121,
  CREATE_RELATION: 122, RELEASE_RELATION: 123, TOSS_COIN: 130, TOSS_DICE: 131, ROCK_PAPER_SCISSORS: 132, HAND_RES: 133,
  ANNOUNCE_RACE: 140, ANNOUNCE_ATTRIB: 141, ANNOUNCE_CARD: 142, ANNOUNCE_NUMBER: 143, CARD_HINT: 160, TAG_SWAP: 161,
  RELOAD_FIELD: 162, AI_NAME: 163, SHOW_HINT: 164, PLAYER_HINT: 165, MATCH_KILL: 170, CUSTOM_MSG: 180, REMOVE_CARDS: 190,
};
const NAMES = Object.fromEntries(Object.entries(MSG).map(([k, v]) => [v, k]));
export const PROMPTS = new Set(['SELECT_BATTLECMD', 'SELECT_IDLECMD', 'SELECT_EFFECTYN', 'SELECT_YESNO', 'SELECT_OPTION',
  'SELECT_CARD', 'SELECT_CHAIN', 'SELECT_PLACE', 'SELECT_POSITION', 'SELECT_TRIBUTE', 'SORT_CHAIN', 'SELECT_COUNTER',
  'SELECT_SUM', 'SELECT_DISFIELD', 'SORT_CARD', 'SELECT_UNSELECT_CARD', 'ROCK_PAPER_SCISSORS', 'ANNOUNCE_RACE',
  'ANNOUNCE_ATTRIB', 'ANNOUNCE_CARD', 'ANNOUNCE_NUMBER']);

export class Reader {
  constructor(bytes) { this.b = bytes; this.v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); this.p = 0; }
  u8() { const x = this.v.getUint8(this.p); this.p += 1; return x; }
  i8() { const x = this.v.getInt8(this.p); this.p += 1; return x; }
  u16() { const x = this.v.getUint16(this.p, true); this.p += 2; return x; }
  u32() { const x = this.v.getUint32(this.p, true); this.p += 4; return x; }
  i32() { const x = this.v.getInt32(this.p, true); this.p += 4; return x; }
  // u64 as a Number: effect descriptions (code << 20 | index) and bit sets stay below 2^53.
  u64() { const lo = this.v.getUint32(this.p, true), hi = this.v.getUint32(this.p + 4, true); this.p += 8; return hi * 4294967296 + lo; }
  loc() { return { con: this.u8(), loc: this.u8(), seq: this.u32(), pos: this.u32() }; }
  shortLoc() { return { con: this.u8(), loc: this.u8(), seq: this.u8(), pos: 0 }; }
  midLoc() { return { con: this.u8(), loc: this.u8(), seq: this.u32(), pos: 0 }; }
  list(n, f) { const out = []; for (let i = 0; i < n; i++) out.push(f()); return out; }
}

const cards = (r, loc) => r.list(r.u32(), () => ({ code: r.u32(), loc: loc() }));
const effects = (r, loc) => r.list(r.u32(), () => ({ code: r.u32(), loc: loc(), desc: r.u64(), mode: r.u8() }));
const chainCount = (r) => ({ chain: r.u8() });
const playerAmount = (r) => ({ player: r.u8(), amount: r.u32() });
const targets = (r) => ({ cards: r.list(r.u32(), () => r.loc()) });
const twoCards = (r) => ({ card: r.loc(), target: r.loc() });
const counter = (r) => ({ counter: r.u16(), loc: r.shortLoc(), count: r.u16() });
const results = (r) => ({ player: r.u8(), results: r.list(r.u8(), () => r.u8()) });
const options = (r) => ({ player: r.u8(), options: r.list(r.u8(), () => r.u64()) });
const confirm = (r) => ({ player: r.u8(), cards: cards(r, () => r.midLoc()) });
const sort = (r) => ({ player: r.u8(), cards: r.list(r.u32(), () => ({ code: r.u32(), loc: { con: r.u8(), loc: r.u32(), seq: r.u32(), pos: 0 } })) });

const DECODERS = {
  HINT: (r) => ({ type: r.u8(), player: r.u8(), value: r.u64() }),
  WIN: (r) => ({ player: r.u8(), reason: r.u8() }),
  SELECT_BATTLECMD: (r) => {
    const d = { player: r.u8() };
    d.activate = effects(r, () => r.midLoc());
    d.attack = r.list(r.u32(), () => ({ code: r.u32(), loc: r.shortLoc(), direct: r.u8() }));
    d.to_m2 = r.u8(); d.to_ep = r.u8();
    return d;
  },
  SELECT_IDLECMD: (r) => {
    const d = { player: r.u8() };
    d.summon = cards(r, () => r.midLoc()); d.spsummon = cards(r, () => r.midLoc()); d.repos = cards(r, () => r.shortLoc());
    d.mset = cards(r, () => r.midLoc()); d.sset = cards(r, () => r.midLoc()); d.activate = effects(r, () => r.midLoc());
    d.to_bp = r.u8(); d.to_ep = r.u8(); d.shuffle = r.u8();
    return d;
  },
  SELECT_EFFECTYN: (r) => ({ player: r.u8(), code: r.u32(), loc: r.loc(), desc: r.u64() }),
  SELECT_YESNO: (r) => ({ player: r.u8(), desc: r.u64() }),
  SELECT_OPTION: options,
  SELECT_CARD: (r) => { const d = { player: r.u8(), cancelable: r.u8(), min: r.u32(), max: r.u32() }; d.cards = cards(r, () => r.loc()); return d; },
  SELECT_CHAIN: (r) => {
    const d = { player: r.u8(), spe_count: r.u8(), forced: r.u8(), hint: r.u32(), hint_opponent: r.u32() };
    d.chains = r.list(r.u32(), () => ({ code: r.u32(), loc: r.loc(), desc: r.u64(), mode: r.u8() }));
    return d;
  },
  SELECT_PLACE: (r) => ({ player: r.u8(), count: r.u8(), blocked: r.u32() }),
  SELECT_DISFIELD: (r) => ({ player: r.u8(), count: r.u8(), blocked: r.u32() }),
  SELECT_POSITION: (r) => ({ player: r.u8(), code: r.u32(), positions: r.u8() }),
  SELECT_TRIBUTE: (r) => {
    const d = { player: r.u8(), cancelable: r.u8(), min: r.u32(), max: r.u32() };
    d.cards = r.list(r.u32(), () => ({ code: r.u32(), loc: r.midLoc(), release: r.u8() }));
    return d;
  },
  SORT_CHAIN: sort, SORT_CARD: sort,
  SELECT_COUNTER: (r) => {
    const d = { player: r.u8(), counter: r.u16(), count: r.u16() };
    d.cards = r.list(r.u32(), () => ({ code: r.u32(), loc: r.shortLoc(), counters: r.u16() }));
    return d;
  },
  SELECT_SUM: (r) => {
    const d = { player: r.u8(), at_least: r.u8(), sum: r.u32(), min: r.u32(), max: r.u32() };
    d.must = r.list(r.u32(), () => ({ code: r.u32(), loc: r.loc(), param: r.u32() }));
    d.cards = r.list(r.u32(), () => ({ code: r.u32(), loc: r.loc(), param: r.u32() }));
    return d;
  },
  SELECT_UNSELECT_CARD: (r) => {
    const d = { player: r.u8(), finishable: r.u8(), cancelable: r.u8(), min: r.u32(), max: r.u32() };
    d.select = cards(r, () => r.loc()); d.unselect = cards(r, () => r.loc());
    return d;
  },
  ROCK_PAPER_SCISSORS: (r) => ({ player: r.u8() }),
  ANNOUNCE_RACE: (r) => ({ player: r.u8(), count: r.u8(), available: r.u64() }),
  ANNOUNCE_ATTRIB: (r) => ({ player: r.u8(), count: r.u8(), available: r.u32() }),
  ANNOUNCE_CARD: options, ANNOUNCE_NUMBER: options,
  CONFIRM_DECKTOP: confirm, CONFIRM_EXTRATOP: confirm, CONFIRM_CARDS: confirm,
  NEW_TURN: (r) => ({ player: r.u8() }),
  NEW_PHASE: (r) => ({ phase: r.u16() }),
  MOVE: (r) => ({ code: r.u32(), from: r.loc(), to: r.loc(), reason: r.u32() }),
  POS_CHANGE: (r) => ({ code: r.u32(), loc: r.shortLoc(), from: r.u8(), to: r.u8() }),
  SET: (r) => ({ code: r.u32(), loc: r.loc() }),
  SWAP: (r) => ({ code: r.u32(), loc: r.loc(), code2: r.u32(), loc2: r.loc() }),
  FIELD_DISABLED: (r) => ({ blocked: r.u32() }),
  SUMMONING: (r) => ({ code: r.u32(), loc: r.loc() }),
  SPSUMMONING: (r) => ({ code: r.u32(), loc: r.loc() }),
  FLIPSUMMONING: (r) => ({ code: r.u32(), loc: r.loc() }),
  CHAINING: (r) => ({ code: r.u32(), loc: r.loc(), player: r.u8(), from_location: r.u8(), from_sequence: r.u32(), desc: r.u64(), chain: r.u32() }),
  CHAINED: chainCount, CHAIN_SOLVING: chainCount, CHAIN_SOLVED: chainCount, CHAIN_NEGATED: chainCount, CHAIN_DISABLED: chainCount,
  CARD_SELECTED: targets, BECOME_TARGET: targets,
  RANDOM_SELECTED: (r) => ({ player: r.u8(), cards: r.list(r.u32(), () => r.loc()) }),
  DRAW: (r) => ({ player: r.u8(), cards: r.list(r.u32(), () => ({ code: r.u32(), pos: r.u32() })) }),
  DAMAGE: playerAmount, RECOVER: playerAmount, LPUPDATE: playerAmount, PAY_LPCOST: playerAmount,
  EQUIP: twoCards, CARD_TARGET: twoCards, CANCEL_TARGET: twoCards,
  ADD_COUNTER: counter, REMOVE_COUNTER: counter,
  ATTACK: (r) => ({ attacker: r.loc(), target: r.loc() }),
  BATTLE: (r) => ({ attacker: r.loc(), atk: r.u32(), def: r.u32(), attacker_destroyed: r.u8(), target: r.loc(), target_atk: r.u32(), target_def: r.u32(), target_destroyed: r.u8() }),
  MISSED_EFFECT: (r) => ({ loc: r.loc(), code: r.u32() }),
  TOSS_COIN: results, TOSS_DICE: results,
  HAND_RES: (r) => ({ hands: r.u8() }),
  CARD_HINT: (r) => ({ loc: r.loc(), type: r.u8(), value: r.u64() }),
  PLAYER_HINT: (r) => ({ player: r.u8(), type: r.u8(), value: r.u64() }),
  MATCH_KILL: (r) => ({ code: r.u32() }),
};

// Splits an OCG_DuelGetMessage buffer (u32 length + message, repeated) into messages.
export function decode(buf) {
  const out = [], v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let pos = 0;
  while (pos + 4 <= buf.length) {
    const size = v.getUint32(pos, true);
    const body = buf.subarray(pos + 4, pos + 4 + size);
    pos += 4 + size;
    if (!body.length) continue;
    const name = NAMES[body[0]] || `MSG_${body[0]}`;
    const dec = DECODERS[name];
    const msg = { name, data: {} };
    if (dec) {
      try { msg.data = dec(new Reader(body.subarray(1))); } catch (e) { msg.data = { decode_error: String(e) }; }
    }
    out.push(msg);
  }
  return out;
}
