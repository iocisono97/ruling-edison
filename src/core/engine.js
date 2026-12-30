// One duel inside the WebAssembly build of EDOPro's rules engine (ocgcore).
export const LOCATION = { DECK: 0x01, HAND: 0x02, MZONE: 0x04, SZONE: 0x08, GRAVE: 0x10, REMOVED: 0x20, EXTRA: 0x40, OVERLAY: 0x80, FZONE: 0x100, PZONE: 0x200 };
export const STATUS = { END: 0, AWAITING: 1, CONTINUE: 2 };
export const QUERY = { CODE: 0x1, POSITION: 0x2, ALIAS: 0x4, TYPE: 0x8, LEVEL: 0x10, RANK: 0x20, ATTRIBUTE: 0x40, RACE: 0x80,
  ATTACK: 0x100, DEFENSE: 0x200, BASE_ATTACK: 0x400, BASE_DEFENSE: 0x800, REASON: 0x1000, REASON_CARD: 0x2000,
  EQUIP_CARD: 0x4000, TARGET_CARD: 0x8000, OVERLAY_CARD: 0x10000, COUNTERS: 0x20000, OWNER: 0x40000, STATUS: 0x80000,
  IS_PUBLIC: 0x100000, LSCALE: 0x200000, RSCALE: 0x400000, LINK: 0x800000, IS_HIDDEN: 0x1000000, COVER: 0x2000000, END: 0x80000000 };
export const POS = { FACEUP_ATTACK: 1, FACEDOWN_ATTACK: 2, FACEUP_DEFENSE: 4, FACEDOWN_DEFENSE: 8, FACEUP: 5, FACEDOWN: 10 };

// Edison Format: MR1 + TCG rules of the time + our engine rules (see ygo-edison/src/ygo_judge/engine.py),
// A scene is a moment in the middle of a duel, not its first turn: attacks are allowed (DUEL_ATTACK_FIRST_TURN)
// and there is no first-turn draw (no DUEL_1ST_TURN_DRAW).
// 0x10000000000 (our DUEL_BATTLE_DAMAGE_SUBSTEP): battle damage triggers chain before Flip Effects, not with them.
export const DUEL_MODE_EDISON = (0x10000000000n | 0xe7d00d0720n | 0x2n) & ~0x200n;

const MASK = (1n << 64n) - 1n;
function seedWords(seed) {
  const out = [];
  for (let i = 0; i < 4; i++) {
    let x = (BigInt(seed) + BigInt(i + 1) * 0x9E3779B97F4A7C15n) & MASK;
    x = ((x ^ (x >> 30n)) * 0xBF58476D1CE4E5B9n) & MASK;
    x = ((x ^ (x >> 27n)) * 0x94D049BB133111EBn) & MASK;
    x = x ^ (x >> 31n);
    out.push(x || 1n);
  }
  return out;
}
const enc = new TextEncoder();

// Wraps an instantiated Emscripten module. `db.fill(code)` returns card stats, `db.script(name)` a Lua source.
export class EngineHost {
  constructor(M, db) {
    this.M = M; this.db = db; this.duels = new Map(); this.current = null;
    this.setcodeBufs = new Map();
    const dv = () => new DataView(M.HEAPU8.buffer);
    this.cardReader = M.addFunction((payload, code, ptr) => {
      const c = db.fill(code);
      let d = dv();
      for (let i = 0; i < 56; i++) d.setUint8(ptr + i, 0);
      d.setUint32(ptr, code, true);
      if (!c) return;
      let sp = this.setcodeBufs.get(code);
      if (sp === undefined) {
        sp = M._malloc((c.setcodes.length + 1) * 2);
        const d2 = dv();
        c.setcodes.forEach((v, i) => d2.setUint16(sp + i * 2, v, true));
        d2.setUint16(sp + c.setcodes.length * 2, 0, true);
        this.setcodeBufs.set(code, sp);
      }
      d = dv();
      d.setUint32(ptr + 4, c.alias, true); d.setUint32(ptr + 8, sp, true); d.setUint32(ptr + 12, c.type, true);
      d.setUint32(ptr + 16, c.level, true); d.setUint32(ptr + 20, c.attribute, true); d.setBigUint64(ptr + 24, BigInt(c.race), true);
      d.setInt32(ptr + 32, c.atk, true); d.setInt32(ptr + 36, c.def, true);
      d.setUint32(ptr + 40, c.lscale, true); d.setUint32(ptr + 44, c.rscale, true); d.setUint32(ptr + 48, c.link, true);
    }, 'viii');
    this.doneReader = M.addFunction(() => {}, 'vii');
    this.scriptReader = M.addFunction((payload, duel, namePtr) => {
      const name = M.UTF8ToString(namePtr).split('/').pop();
      const src = db.script(name);
      if (src == null) return 0;
      return this.loadScript(duel, src, name) ? 1 : 0;
    }, 'iiii');
    this.logHandler = M.addFunction((payload, sPtr, type) => {
      if (this.current) this.current.onLog(M.UTF8ToString(sPtr), type);
    }, 'viii');
  }

  bytes(data) { // copies bytes (Uint8Array or string) into the heap, zero-terminated
    const b = typeof data === 'string' ? enc.encode(data) : data;
    const p = this.M._malloc(b.length + 1);
    this.M.HEAPU8.set(b, p); this.M.HEAPU8[p + b.length] = 0;
    return [p, b.length];
  }

  loadScript(duel, src, name) {
    const [p, n] = this.bytes(src), [np] = this.bytes(name);
    const r = this.M._OCG_LoadScript(duel, p, n, np);
    this.M._free(p); this.M._free(np);
    return r !== 0;
  }

  create(seed, flags, onLog) {
    const M = this.M, o = M._malloc(104);
    M.HEAPU8.fill(0, o, o + 104);
    const d = new DataView(M.HEAPU8.buffer);
    seedWords(seed).forEach((w, i) => d.setBigUint64(o + i * 8, w, true));
    d.setBigUint64(o + 32, BigInt(flags), true);
    for (const base of [40, 52]) { d.setUint32(o + base, 8000, true); d.setUint32(o + base + 4, 0, true); d.setUint32(o + base + 8, 1, true); }
    d.setUint32(o + 64, this.cardReader, true); d.setUint32(o + 72, this.scriptReader, true);
    d.setUint32(o + 80, this.logHandler, true); d.setUint32(o + 88, this.doneReader, true);
    const out = M._malloc(4);
    const duel = { onLog };
    this.current = duel;
    const status = M._OCG_CreateDuel(out, o);
    duel.handle = new DataView(M.HEAPU8.buffer).getUint32(out, true);
    M._free(o); M._free(out);
    if (status !== 0) throw new Error(`OCG_CreateDuel failed with status ${status}`);
    return new EngineDuel(this, duel);
  }
}

export class EngineDuel {
  constructor(host, duel) { this.host = host; this.duel = duel; this.h = duel.handle; this.M = host.M; }
  use() { this.host.current = this.duel; }
  load(src, name) { this.use(); return this.host.loadScript(this.h, src, name); }
  start() { this.use(); this.M._OCG_StartDuel(this.h); }
  process() { this.use(); return this.M._OCG_DuelProcess(this.h); }
  _buf(fn, ...args) {
    const M = this.M, lp = M._malloc(4);
    const p = fn(this.h, lp, ...args);
    const len = new DataView(M.HEAPU8.buffer).getUint32(lp, true);
    M._free(lp);
    return M.HEAPU8.slice(p, p + len);
  }
  messages() { this.use(); return this._buf(this.M._OCG_DuelGetMessage); }
  respond(bytes) {
    this.use();
    const [p, n] = this.host.bytes(bytes);
    this.M._OCG_DuelSetResponse(this.h, p, n);
    this.M._free(p);
  }
  _info(player, loc, seq, flags) {
    const M = this.M, q = M._malloc(20);
    const d = new DataView(M.HEAPU8.buffer);
    d.setUint32(q, flags, true); d.setUint8(q + 4, player); d.setUint32(q + 8, loc, true); d.setUint32(q + 12, seq, true); d.setUint32(q + 16, 0, true);
    return q;
  }
  query(player, loc, seq, flags) {
    const q = this._info(player, loc, seq, flags);
    const r = this._buf(this.M._OCG_DuelQuery, q); this.M._free(q); return r;
  }
  queryLocation(player, loc, flags) {
    const q = this._info(player, loc, 0, flags);
    const r = this._buf(this.M._OCG_DuelQueryLocation, q); this.M._free(q); return r;
  }
  queryField() { return this._buf(this.M._OCG_DuelQueryField); }
  close() { if (this.h) { this.M._OCG_DestroyDuel(this.h); this.h = 0; } }
}
