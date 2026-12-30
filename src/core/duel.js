// A duel driven one decision at a time (port of ygo_judge/duel.py), with Italian texts.
// Every response is recorded, so undo rebuilds the duel from the scene: the engine is deterministic.
import { decode, PROMPTS } from './messages.js';
import { LOCATION as L, STATUS, QUERY as Q, POS } from './engine.js';
import { buildPuzzle, T } from './scenario.js';

export const PHASES = { 0x01: 'Draw Phase', 0x02: 'Standby Phase', 0x04: 'Main Phase 1', 0x08: 'Battle Phase', 0x10: 'Battle Step',
  0x20: 'Damage Step', 0x40: 'Calcolo dei danni', 0x80: 'End Step', 0x100: 'Main Phase 2', 0x200: 'End Phase' };
const POSNAME = { 1: 'in Attacco scoperto', 2: 'in Attacco coperto', 4: 'in Difesa scoperta', 8: 'in Difesa coperta' };
const HINT = { EVENT: 1, MESSAGE: 2, SELECTMSG: 3, OPSELECTED: 4, RACE: 6, ATTRIB: 7, CODE: 8, NUMBER: 9, CARD: 10 };
const R = { DESTROY: 0x1, RELEASE: 0x2, MATERIAL: 0x8, SUMMON: 0x10, BATTLE: 0x20, EFFECT: 0x40, COST: 0x80, RULE: 0x400,
  SPSUMMON: 0x800, DISCARD: 0x4000, DRAW: 0x2000000 };
export const STATUS_DISABLED = 0x1, STATUS_SET_TURN = 0x10;
const BOARD_QUERY = Q.CODE | Q.POSITION | Q.TYPE | Q.LEVEL | Q.ATTACK | Q.DEFENSE | Q.BASE_ATTACK | Q.BASE_DEFENSE |
  Q.OVERLAY_CARD | Q.COUNTERS | Q.OWNER | Q.STATUS | Q.EQUIP_CARD;
const MAX_AUTO = 500;
// Where a scene starts: Draw Phase, Standby Phase, Main Phase 1, Battle Phase or End Phase of the turn player.
export const START_PHASES = { dp: 0x01, sp: 0x02, m1: 0x04, bp: 0x08, ds: 0x20, ep: 0x200 };
// Battle Phase moments, named as in the Edison (2010) Battle Phase and 7-timing Damage Step.
export const STEPS = {
  start: ['Battle Phase', 'Start Step'], declare: ['Battle Step', 'dichiarazione d\'attacco'], before_ds: ['Battle Step', 'prima del Damage Step'],
  ds_start: ['Damage Step', 'inizio'], ds_before: ['Damage Step', 'prima del calcolo dei danni'], ds_calc: ['Damage Step', 'calcolo dei danni'],
  ds_after: ['Damage Step', 'dopo il calcolo dei danni'], ds_effects: ['Damage Step', 'risoluzione degli effetti'], ds_end: ['Damage Step', 'fine'], battle_step: ['Battle Step', ''],
};
const TIMING = { ATTACK: 0x1000, DAMAGE_STEP: 0x2000, DAMAGE_CAL: 0x4000, BATTLE_PHASE: 0x1000000 };

const i32 = (v) => { const b = new Uint8Array(4); new DataView(b.buffer).setInt32(0, v, true); return b; };
const idle = (kind, index = 0) => i32((index << 16) | kind);
const concat = (parts) => { const n = parts.reduce((a, p) => a + p.length, 0), out = new Uint8Array(n); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
const u32s = (vals) => { const b = new Uint8Array(vals.length * 4), d = new DataView(b.buffer); vals.forEach((v, i) => d.setUint32(i * 4, v, true)); return b; };
const sameBytes = (a, b) => a && b && a.length === b.length && a.every((x, i) => x === b[i]);

export class ChoiceError extends Error {}
export class EngineFault extends Error {}

export class Duel {
  // opts.stopEmptyChain: stop at chain windows with no response while a chain is open (to ask "why not?")
  constructor(host, db, scene, responses = [], opts = {}) {
    this.host = host; this.db = db; this.scene = scene; this.opts = { stopEmptyChain: true, ...opts };
    this.log = []; this.errors = []; this.responses = [];
    this.turn = 0; this.turnPlayer = 0; this.phase = 0;
    this.lp = [0, 1].map((e) => scene.players[this.ui(e)].lp);
    this.chain = []; this.lastChain = []; this.selectHint = {}; this.eventHint = '';
    this.decision = null; this.result = ''; this.retry = false; this.tributed = false; this.started = false; this.answers = []; this.step = ''; this.battle = null;
    this.puzzle = buildPuzzle(scene, db);
    this.engine = host.create(scene.seed || 1, 0, (text, type) => { if (type === 0) this.errors.push(text.trim()); });
    try {
      for (const lib of ['constant.lua', 'utility.lua'])
        if (!this.engine.load(db.script(lib) || '', lib)) throw new EngineFault(`Impossibile caricare ${lib}`);
      if (!this.engine.load(this.puzzle, 'scenario.lua')) throw new EngineFault('La scena non è valida per il motore: ' + this.errors.slice(-3).join(' | '));
      this.ensureValid();
      decode(this.engine.messages());
      this.engine.start();
      this.run();
      this.autoplay();
      for (const [resp, chosen] of responses) {
        if (!chosen) continue; // automatic answers are given again by autoplay
        this.answers.push(this.sigOf(resp));
        this.send(resp, true); this.autoplay();
      }
    } catch (e) { this.engine.close(); throw e; }
  }

  ui(e) { return (e + this.scene.turn) % 2; } // engine player -> app player
  who(e) { return `G${this.ui(e) + 1}`; }
  close() { this.engine.close(); }
  // Runs a small Lua script and returns what it prints. Only for throwaway copies of a duel (see why.js).
  ask_lua(src) {
    const out = [], before = this.engine.duel.onLog;
    this.engine.duel.onLog = (text) => out.push(text.trim());
    try { this.engine.load(src, 'why.lua'); } finally { this.engine.duel.onLog = before; }
    return out;
  }
  ensureValid() {
    if (this.errors.length) throw new EngineFault('Errore del motore o di uno script: la simulazione non è affidabile. ' + this.errors.slice(-3).join(' | '));
  }

  run() {
    for (let i = 0; i < 100000; i++) {
      const status = this.engine.process();
      this.ensureValid();
      let prompt = null;
      for (const m of decode(this.engine.messages())) {
        if (m.name === 'RETRY') this.retry = true;
        else if (PROMPTS.has(m.name)) prompt = m;
        else this.record(m);
      }
      if (status === STATUS.END || this.result) { this.decision = null; return; }
      if (status === STATUS.AWAITING) {
        if (prompt) this.decision = this.ask(prompt);
        else if (!this.retry) throw new EngineFault('Il motore aspetta senza chiedere nulla.');
        return;
      }
    }
    throw new EngineFault('Il motore non si ferma (probabile ciclo infinito in uno script).');
  }

  send(resp, chosen) {
    this.ensureValid();
    this.retry = false;
    this.responses.push([resp, chosen]);
    this.engine.respond(resp);
    this.run();
    if (this.retry) { this.responses.pop(); throw new ChoiceError('Il motore ha rifiutato questa scelta (selezione non valida).'); }
  }

  // Answers trivial decisions until a real one. Until the scene's starting phase is reached, open chain
  // windows are passed and the turn player moves on (to the Battle Phase or the End Phase if needed).
  autoplay() {
    const target = START_PHASES[this.scene.phase || 'm1'] || 0x04;
    for (let i = 0; i < MAX_AUTO && this.decision; i++) {
      const d = this.decision;
      const atk = this.scene.attack || {};
      const reached = target === 0x20 ? this.step.startsWith('ds') : this.phase >= target;
      if (!this.started && (this.turn > 1 || reached)) this.started = true;
      if (!this.started) {
        if (d.kind === 'chain' && !d.forced) { this.send(d.options[d.options.length - 1].response, false); continue; }
        if (target === 0x20 && d.kind === 'battle') { // the scene's attack: attacker zone, then target zone
          const o = d.options.find((x) => x.action === 'attack' && x.loc?.seq === atk.zone);
          if (o) { this.send(o.response, false); continue; }
        }
        if (target === 0x20 && d.kind === 'cards' && this.step === 'select_target') {
          const i = d.options.findIndex((x) => x.loc?.seq === atk.target);
          if (i >= 0) { this.send(this.multi(d, [i]), false); continue; }
        }
        if (d.kind === 'idle' || d.kind === 'battle') {
          const want = target === 0x200 ? 'Termina il turno' : 'Vai alla Battle Phase';
          const o = d.options.find((x) => x.label === want);
          if (o) { this.send(o.response, false); continue; }
        }
      }
      if (d.auto) this.send(d.auto, false);
      else break;
    }
    this.started = true;
  }

  // ---- answering from the app: {index} | {indices} | {cancel} | {code}
  choose(answer) {
    const d = this.decision;
    if (!d) throw new ChoiceError('Il duello è finito.');
    let resp;
    if (answer.cancel) {
      if (!d.cancel) throw new ChoiceError('Qui non si può annullare.');
      resp = d.cancel;
    } else if (d.kind === 'announce_card') {
      resp = i32(answer.code);
    } else if (d.pick && answer.indices) {
      const [lo, hi] = d.pick;
      if (answer.indices.length < lo || answer.indices.length > hi) throw new ChoiceError(`Scegli ${lo === hi ? lo : `da ${lo} a ${hi}`} opzioni.`);
      resp = this.multi(d, answer.indices);
    } else {
      const o = d.options[answer.index];
      if (!o || !o.response) throw new ChoiceError('Opzione non valida.');
      resp = o.response;
    }
    this.answers.push(this.sigOf(resp, answer));
    this.send(resp, true);
    this.autoplay();
  }

  // What a choice meant (option text, card, zone), so "what if" duels can replay it by meaning, not by index.
  sigOf(resp, answer = null) {
    const d = this.decision, item = (o) => ({ label: o.label, code: o.code || 0, loc: o.loc ? `${o.loc.con}:${o.loc.loc}:${o.loc.seq}` : '' });
    if (!d || d.kind === 'announce_card' || answer?.cancel || sameBytes(resp, d.cancel)) return { raw: resp };
    if (d.pick && answer?.indices) return { kind: d.kind, items: answer.indices.map((i) => item(d.options[i])) };
    const o = d.options.find((x) => x.response && sameBytes(x.response, resp));
    return o ? { kind: d.kind, items: [item(o)] } : { raw: resp };
  }
  replayMeaning(answers) {
    for (const a of answers) {
      const d = this.decision;
      if (!d) throw new ChoiceError('replay');
      if (a.raw) { this.send(a.raw, true); this.autoplay(); continue; }
      const used = new Set();
      const idx = a.items.map((it) => {
        const i = d.options.findIndex((o, j) => !used.has(j) && o.label === it.label && (o.code || 0) === it.code &&
          (o.loc ? `${o.loc.con}:${o.loc.loc}:${o.loc.seq}` : '') === it.loc);
        if (i < 0) throw new ChoiceError('replay');
        used.add(i); return i;
      });
      if (d.kind !== a.kind) throw new ChoiceError('replay');
      this.choose(d.pick ? { indices: idx } : { index: idx[0] });
    }
  }

  multi(d, picks) {
    const values = picks.map((i) => d.options[i].value);
    if (['cards', 'tribute', 'sum'].includes(d.kind)) return concat([i32(0), u32s([values.length]), u32s(values)]);
    if (['place', 'disfield'].includes(d.kind)) return new Uint8Array(values.flat());
    if (d.kind === 'counter') {
      const b = new Uint8Array(d.options.length * 2), v = new DataView(b.buffer);
      const counts = new Array(d.options.length).fill(0); picks.forEach((i) => counts[i]++);
      counts.forEach((c, i) => v.setInt16(i * 2, c, true));
      return b;
    }
    if (d.kind === 'sort') { const order = new Array(d.options.length).fill(0); picks.forEach((i, pos) => { order[i] = pos; }); return new Uint8Array(order); }
    if (d.kind === 'race') { const b = new Uint8Array(8); new DataView(b.buffer).setBigUint64(0, BigInt(values.reduce((a, x) => a + x, 0)), true); return b; }
    if (d.kind === 'attribute') return u32s([values.reduce((a, x) => a + x, 0)]);
    throw new ChoiceError('Scelta multipla non valida.');
  }

  // ---- text helpers
  name(code) { return code ? this.db.name(code) : 'una carta coperta'; }
  uiLoc(loc) { return loc ? { ...loc, con: this.ui(loc.con) } : loc; }
  where(loc) {
    const p = this.who(loc.con), s = loc.seq;
    if (loc.loc & L.OVERLAY) return `${p}, materiale Xyz`;
    if (loc.loc === L.MZONE) return `${p}, Zona Mostri ${s + 1}`;
    if (loc.loc === L.SZONE) return s < 5 ? `${p}, Zona Magie/Trappole ${s + 1}` : s === 5 ? `${p}, Zona Terreno` : `${p}, Zona Pendulum`;
    const names = { [L.HAND]: 'mano', [L.DECK]: 'Deck', [L.GRAVE]: 'Cimitero', [L.REMOVED]: 'banditi', [L.EXTRA]: 'Extra Deck' };
    return `${p}, ${names[loc.loc] || 'altrove'}`;
  }
  label(code, loc) { return `${this.name(code)} (${this.where(loc)})`; }
  codeAt(loc) {
    if (!loc.loc || loc.loc & L.OVERLAY) return 0;
    const info = parseCard(this.engine.query(loc.con, loc.loc, loc.seq, Q.CODE));
    return info?.code || 0;
  }
  at(loc) { return this.label(this.codeAt(loc), loc); }
  effectText(desc, code = 0) {
    const t = desc ? this.db.desc(desc) : '';
    if (!t || t.startsWith('#')) return '';
    return t.replace('[%ls]', this.name(code)).replace('%ls', this.name(code));
  }
  effect(desc, code) { const t = this.effectText(desc, code); return t && t.toLowerCase() !== 'activate' ? t : ''; }

  // ---- decisions
  ask(m) {
    const d = m.data, p = d.player;
    this.decisionHint = this.selectHint[p] || 0;
    const hint = this.effectText(this.selectHint[p] || 0); delete this.selectHint[p];
    const who = this.who(p);
    const opt = (label, response, extra = {}) => ({ label, response, ...extra });
    const cardOpt = (label, response, code, loc, extra = {}) => opt(label, response, { code, loc: this.uiLoc(loc), ...extra });
    const D = (kind, title, options, more = {}) => ({ kind, player: this.ui(p), title, options, pick: null, auto: null, cancel: null, hint, ...more });
    switch (m.name) {
      case 'SELECT_IDLECMD': {
        const o = d.activate.map((c, i) => cardOpt(`Attiva ${this.name(c.code)}`, idle(5, i), c.code, c.loc, { action: 'activate', desc: c.desc, sub: this.effect(c.desc, c.code) }));
        for (const [k, key, verb, action] of [[0, 'summon', 'Evocazione Normale di', 'summon'], [1, 'spsummon', 'Evocazione Speciale di', 'spsummon'],
          [3, 'mset', 'Posiziona coperto', 'mset'], [4, 'sset', 'Setta', 'sset'], [2, 'repos', 'Cambia posizione di', 'repos']])
          d[key].forEach((c, i) => o.push(cardOpt(`${verb} ${this.name(c.code)}`, idle(k, i), c.code, c.loc, { action })));
        if (d.to_bp) o.push(opt('Vai alla Battle Phase', idle(6), { action: 'phase' }));
        if (d.to_ep) o.push(opt('Termina il turno', idle(7), { action: 'phase' }));
        return D('idle', `${who}, ${PHASES[this.phase] || 'Main Phase'}: cosa fai?`, o);
      }
      case 'SELECT_BATTLECMD': {
        const o = d.activate.map((c, i) => cardOpt(`Attiva ${this.name(c.code)}`, idle(0, i), c.code, c.loc, { action: 'activate', desc: c.desc, sub: this.effect(c.desc, c.code) }));
        d.attack.forEach((c, i) => o.push(cardOpt(`Attacca con ${this.name(c.code)}`, idle(1, i), c.code, c.loc, { action: 'attack', sub: c.direct ? 'può attaccare direttamente' : '' })));
        if (d.to_m2) o.push(opt('Vai alla Main Phase 2', idle(2), { action: 'phase' }));
        if (d.to_ep) o.push(opt('Termina il turno', idle(3), { action: 'phase' }));
        return D('battle', `${who}, Battle Phase: cosa fai?`, o);
      }
      case 'SELECT_CHAIN': {
        const timing = d.hint | d.hint_opponent;
        if (timing & TIMING.DAMAGE_CAL && !['ds_after', 'ds_effects', 'ds_end'].includes(this.step)) this.step = 'ds_calc';
        else if (timing & TIMING.DAMAGE_STEP && this.step === 'ds_start') this.step = 'ds_before';
        else if (timing & TIMING.ATTACK) this.step = 'declare';
        else if (timing & TIMING.BATTLE_PHASE && this.step === 'declare') this.step = 'before_ds';
        const o = d.chains.map((c, i) => cardOpt(`Attiva ${this.name(c.code)}`, i32(i), c.code, c.loc, { action: 'activate', desc: c.desc, sub: this.effect(c.desc, c.code) }));
        let title, auto = null;
        if (d.forced) {
          title = `${who} deve attivare un effetto obbligatorio: quale va prima in catena?`;
          if (o.length === 1) auto = i32(0);
        } else {
          o.push(opt(this.chain.length ? 'Passa (non rispondere)' : 'Passa', i32(-1), { action: 'pass' }));
          if (this.chain.length) {
            const top = this.chain[this.chain.length - 1];
            title = `${who} può rispondere alla catena ${this.chain.length} (${this.name(top.code)})`;
          } else title = `${who} può attivare un effetto`;
          if (!d.chains.length && !(this.opts.stopEmptyChain && this.chain.length)) auto = i32(-1);
        }
        return D('chain', title, o, { auto, chainWindow: true, empty: !d.chains.length, forced: !!d.forced });
      }
      case 'SELECT_EFFECTYN': {
        const t = this.effectText(d.desc, d.code);
        return D('yesno', `${who}: usare l'effetto di ${this.label(d.code, d.loc)}?${t && !/activate/i.test(t) ? ` (${t})` : ''}`,
          [opt('Sì', i32(1)), opt('No', i32(0))], { code: d.code, loc: this.uiLoc(d.loc), desc: d.desc });
      }
      case 'SELECT_YESNO':
        return D('yesno', `${who}: ${this.effectText(d.desc) || 'sì o no?'}`, [opt('Sì', i32(1)), opt('No', i32(0))]);
      case 'SELECT_OPTION': {
        const o = d.options.map((x, i) => opt(this.effectText(x) || `Opzione ${i + 1}`, i32(i)));
        return D('option', `${who}: ${hint || 'scegli un\'opzione'}`, o, { auto: o.length === 1 ? i32(0) : null });
      }
      case 'SELECT_CARD': {
        if (this.decisionHint === 549) this.step = 'select_target';
        const o = d.cards.map((c, i) => cardOpt(this.name(c.code), null, c.code, c.loc, { value: i, sub: this.where(c.loc) }));
        const dec = D('cards', `${who}: ${hint || 'scegli le carte'}`, o, { pick: [d.min, d.max], cancel: d.cancelable ? i32(-1) : null });
        if (!d.cancelable && d.min === d.max && d.max === o.length) dec.auto = this.multi(dec, o.map((_, i) => i));
        return dec;
      }
      case 'SELECT_TRIBUTE': {
        const o = d.cards.map((c, i) => cardOpt(this.name(c.code), null, c.code, c.loc, { value: i, sub: this.where(c.loc) + (c.release > 1 ? ` (vale ${c.release} tributi)` : '') }));
        const need = d.min === d.max ? `${d.min}` : `${d.min}-${d.max}`;
        return D('tribute', `${who}: scegli i mostri da offrire come tributo (${need})`, o, { pick: [1, o.length], cancel: d.cancelable ? i32(-1) : null });
      }
      case 'SELECT_SUM': {
        const prm = (v) => { const lo = v & 0xffff, hi = v >>> 16; return hi && hi !== lo ? `${lo} o ${hi}` : `${lo}`; };
        const o = d.cards.map((c, i) => cardOpt(this.name(c.code), null, c.code, c.loc, { value: i, sub: `${this.where(c.loc)} · valore ${prm(c.param)}` }));
        return D('sum', `${who}: ${hint || 'scegli le carte'}: la somma deve essere ${d.at_least ? 'almeno' : 'esattamente'} ${d.sum}`, o, { pick: [1, o.length] });
      }
      case 'SELECT_UNSELECT_CARD': {
        const o = d.select.map((c, i) => cardOpt(`Scegli ${this.name(c.code)}`, concat([i32(1), i32(i)]), c.code, c.loc, { sub: this.where(c.loc) }));
        d.unselect.forEach((c, i) => o.push(cardOpt(`Togli ${this.name(c.code)}`, concat([i32(1), i32(d.select.length + i)]), c.code, c.loc, { sub: this.where(c.loc) })));
        let cancel = null;
        if (d.finishable) { o.push(opt('Fatto', i32(-1))); cancel = i32(-1); } else if (d.cancelable) o.push(opt('Annulla', i32(-1)));
        return D('unselect', `${who}: ${hint || 'scegli le carte'} (una alla volta, ${d.min}-${d.max})`, o, { cancel });
      }
      case 'SELECT_PLACE': case 'SELECT_DISFIELD': {
        const zones = [];
        for (const side of [p, 1 - p]) {
          const base = side === p ? 0 : 16;
          for (const [loc, first, n] of [[L.MZONE, 0, 5], [L.SZONE, 8, 5]])
            for (let s = 0; s < n; s++) if (!((d.blocked >>> (base + first + s)) & 1)) zones.push([side, loc, s]);
        }
        const o = zones.map((z) => opt(this.where({ con: z[0], loc: z[1], seq: z[2] }), null, { value: z, loc: this.uiLoc({ con: z[0], loc: z[1], seq: z[2] }) }));
        const kind = m.name === 'SELECT_PLACE' ? 'place' : 'disfield';
        const dec = D(kind, `${who}: ${hint || (kind === 'place' ? 'scegli una zona' : 'scegli le zone da rendere inutilizzabili')}`, o, { pick: [d.count, d.count] });
        if (d.count === o.length) dec.auto = this.multi(dec, o.map((_, i) => i));
        return dec;
      }
      case 'SELECT_POSITION': {
        const o = [1, 2, 4, 8].filter((b) => d.positions & b).map((b) => opt(POSNAME[b].replace(/^in /, '').replace(/^./, (x) => x.toUpperCase()), i32(b)));
        return D('position', `${who}: in che posizione va ${this.name(d.code)}?`, o, { auto: o.length === 1 ? o[0].response : null, code: d.code });
      }
      case 'SELECT_COUNTER': {
        const counter = this.db.strings.counter[d.counter] || 'segnalino';
        const o = d.cards.map((c, i) => cardOpt(this.name(c.code), null, c.code, c.loc, { value: i, sub: `${this.where(c.loc)}, ${c.counters}` }));
        return D('counter', `${who}: rimuovi ${d.count} ${counter}`, o, { pick: [d.count, d.count] });
      }
      case 'SORT_CHAIN': case 'SORT_CARD': {
        const o = d.cards.map((c, i) => cardOpt(this.name(c.code), null, c.code, c.loc, { value: i }));
        const what = m.name === 'SORT_CHAIN' ? 'metti in ordine questi effetti in catena (il primo è l\'anello più basso)' : 'metti in ordine queste carte (la prima va in cima)';
        const dec = D('sort', `${who}: ${what}`, o, { pick: [o.length, o.length] });
        if (o.length < 2) dec.auto = new Uint8Array([0xff]);
        return dec;
      }
      case 'ANNOUNCE_RACE': {
        const o = []; for (let i = 0; i < 32; i++) if (Math.floor(d.available / 2 ** i) % 2) o.push(opt(this.db.strings.system[1020 + i] || `Tipo ${i}`, null, { value: 2 ** i }));
        return D('race', `${who}: dichiara ${d.count} Tipo/i di mostro`, o, { pick: [d.count, d.count] });
      }
      case 'ANNOUNCE_ATTRIB': {
        const o = []; for (let i = 0; i < 8; i++) if ((d.available >>> i) & 1) o.push(opt(this.db.strings.system[1010 + i] || `Attributo ${i}`, null, { value: 1 << i }));
        return D('attribute', `${who}: dichiara ${d.count} Attributo/i`, o, { pick: [d.count, d.count] });
      }
      case 'ANNOUNCE_CARD': return D('announce_card', `${who}: dichiara il nome di una carta`, []);
      case 'ANNOUNCE_NUMBER': {
        const o = d.options.map((n, i) => opt(String(n), i32(i)));
        return D('number', `${who}: ${hint || 'dichiara un numero'}`, o, { auto: o.length === 1 ? i32(0) : null });
      }
      case 'ROCK_PAPER_SCISSORS':
        return D('rps', `${who}: carta, forbice, sasso`, [opt('Sasso', i32(1)), opt('Carta', i32(2)), opt('Forbice', i32(3))]);
    }
    throw new EngineFault(`Richiesta del motore non gestita: ${m.name}`);
  }

  // ---- log
  say(text, extra = {}) { this.log.push({ text, ...extra }); }
  record(m) {
    const d = m.data;
    if (m.name === 'MOVE' && d.reason & R.RELEASE && d.reason & R.SUMMON) this.tributed = true;
    switch (m.name) {
      case 'NEW_TURN': this.turn++; this.turnPlayer = d.player; this.say(`Turno di ${this.who(d.player)}`, { kind: 'turn' }); break;
      case 'NEW_PHASE': this.phase = d.phase; this.step = d.phase === 0x08 ? 'start' : ''; if (d.phase !== 0x08) this.battle = null; this.say(`${this.who(this.turnPlayer)} entra in ${PHASES[d.phase] || 'una nuova fase'}`, { kind: 'phase' }); break;
      case 'HINT': this.hint(d); break;
      case 'MOVE': this.move(d); break;
      case 'SUMMONING': {
        const kind = this.tributed ? 'Evocazione tramite Tributo' : 'Evocazione Normale';
        this.tributed = false;
        this.say(`${this.who(d.loc.con)} fa l'${kind} di ${this.name(d.code)}`, { kind: 'summon', code: d.code, player: this.ui(d.loc.con) });
        break;
      }
      case 'SPSUMMONING': this.say(`${this.name(d.code)} viene Evocato Specialmente ${POSNAME[d.loc.pos] || ''} (${this.where(d.loc)})`, { kind: 'summon', code: d.code, player: this.ui(d.loc.con) }); break;
      case 'FLIPSUMMONING': this.say(`${this.who(d.loc.con)} fa l'Evocazione di Scoperta di ${this.name(d.code)}`, { kind: 'summon', code: d.code, player: this.ui(d.loc.con) }); break;
      case 'SUMMONED': case 'SPSUMMONED': case 'FLIPSUMMONED': this.say('L\'evocazione riesce', { kind: 'ok' }); break;
      case 'SET': this.tributed = false; this.say(`${this.who(d.loc.con)} setta ${this.label(d.code, d.loc)}`, { kind: 'set', code: d.code }); break;
      case 'POS_CHANGE': if (d.loc.loc === L.SZONE) break; this.say(`${this.label(d.code, d.loc)} passa ${POSNAME[d.to] || 'in un\'altra posizione'}`, { kind: 'pos' }); break;
      case 'SWAP': this.say(`${this.name(d.code)} e ${this.name(d.code2)} si scambiano il controllo`, { kind: 'control' }); break;
      case 'CHAINING': {
        const link = { code: d.code, player: this.ui(d.player), desc: d.desc, chain: d.chain, type: this.db.get(d.code)?.type || 0,
          from: this.uiLoc({ con: d.player, loc: d.from_location, seq: d.from_sequence }), loc: this.uiLoc(d.loc), status: '' };
        this.chain.push(link);
        const eff = this.effect(d.desc, d.code);
        this.say(`${this.who(d.player)} attiva ${this.name(d.code)}${eff ? `: "${eff}"` : ''}`, { kind: 'chain', chain: d.chain, code: d.code, player: link.player });
        break;
      }
      case 'CHAIN_SOLVING': this.say(`Si risolve l'anello ${d.chain} (${this.linkName(d.chain)})`, { kind: 'resolve', chain: d.chain }); break;
      case 'CHAIN_NEGATED': this.mark(d.chain, 'attivazione annullata'); this.say(`Anello ${d.chain} (${this.linkName(d.chain)}): l'attivazione è annullata`, { kind: 'negate', chain: d.chain }); break;
      case 'CHAIN_DISABLED': this.mark(d.chain, 'effetto annullato'); this.say(`Anello ${d.chain} (${this.linkName(d.chain)}): l'effetto è annullato`, { kind: 'negate', chain: d.chain }); break;
      case 'CHAIN_END': this.lastChain = this.chain; this.chain = []; this.say('La catena è risolta', { kind: 'chainend' }); break;
      case 'BECOME_TARGET': this.say('Bersagli: ' + d.cards.map((l) => this.at(l)).join(', '), { kind: 'target' }); break;
      case 'CARD_SELECTED': this.say('Scelte: ' + d.cards.map((l) => this.at(l)).join(', '), { kind: 'select' }); break;
      case 'RANDOM_SELECTED': this.say('Scelte a caso: ' + d.cards.map((l) => this.at(l)).join(', '), { kind: 'select' }); break;
      case 'DRAW': this.say(`${this.who(d.player)} pesca ${d.cards.map((c) => this.name(c.code)).join(', ')}`, { kind: 'draw' }); break;
      case 'DAMAGE': case 'PAY_LPCOST': {
        this.lp[d.player] -= d.amount;
        const t = m.name === 'DAMAGE' ? `subisce ${d.amount} danni` : `paga ${d.amount} LP`;
        this.say(`${this.who(d.player)} ${t} (LP ${this.lp[d.player]})`, { kind: 'lp', player: this.ui(d.player) });
        break;
      }
      case 'RECOVER': this.lp[d.player] += d.amount; this.say(`${this.who(d.player)} guadagna ${d.amount} LP (LP ${this.lp[d.player]})`, { kind: 'lp', player: this.ui(d.player) }); break;
      case 'LPUPDATE': this.lp[d.player] = d.amount; this.say(`Gli LP di ${this.who(d.player)} diventano ${d.amount}`, { kind: 'lp', player: this.ui(d.player) }); break;
      case 'EQUIP': this.say(`${this.at(d.card)} viene equipaggiata a ${this.at(d.target)}`, { kind: 'equip' }); break;
      case 'CARD_TARGET': this.say(`${this.at(d.card)} ora ha come bersaglio ${this.at(d.target)}`, { kind: 'target' }); break;
      case 'CANCEL_TARGET': this.say(`${this.at(d.card)} non ha più come bersaglio ${this.at(d.target)}`, { kind: 'target' }); break;
      case 'ADD_COUNTER': case 'REMOVE_COUNTER': {
        const c = this.db.strings.counter[d.counter] || 'segnalino';
        this.say(`${d.count} ${c} ${m.name === 'ADD_COUNTER' ? 'messi su' : 'tolti da'} ${this.at(d.loc)}`, { kind: 'counter' });
        break;
      }
      case 'DAMAGE_STEP_START': this.step = 'ds_start'; this.say('Inizia il Damage Step', { kind: 'phase' }); break;
      case 'DAMAGE_STEP_END': this.step = 'battle_step'; this.say('Finisce il Damage Step', { kind: 'phase' }); break;
      case 'ATTACK': this.step = 'declare';
        this.battle = { a: { code: this.codeAt(d.attacker), loc: this.uiLoc(d.attacker) }, t: d.target.loc ? { code: this.codeAt(d.target), loc: this.uiLoc(d.target) } : null, calc: null };
        this.say(`${this.at(d.attacker)} attacca ${d.target.loc ? this.at(d.target) : 'direttamente'}`, { kind: 'attack' }); break;
      case 'BATTLE': this.step = 'ds_after';
        if (this.battle) this.battle.calc = { a: d.atk, t: d.target.loc ? d.target_atk : null, td: d.target.loc ? d.target_def : null, tpos: d.target.pos };
        this.say(`Calcolo dei danni: ${this.at(d.attacker)} ATK ${d.atk}${d.target.loc ? ` contro ${this.at(d.target)} ATK ${d.target_atk} / DEF ${d.target_def}` : ''}`, { kind: 'battle' }); break;
      case 'ATTACK_DISABLED': this.battle = null; this.say('L\'attacco è annullato', { kind: 'attack' }); break;
      case 'MISSED_EFFECT': this.say(`${this.label(d.code, d.loc)}: il suo effetto perde il tempismo`, { kind: 'miss', code: d.code }); break;
      case 'TOSS_COIN': this.say(`Lancio di moneta per ${this.who(d.player)}: ${d.results.map((r) => (r ? 'Testa' : 'Croce')).join(', ')}`, { kind: 'random' }); break;
      case 'TOSS_DICE': this.say(`Lancio di dado per ${this.who(d.player)}: ${d.results.join(', ')}`, { kind: 'random' }); break;
      case 'CONFIRM_CARDS': this.say(`Mostrate a ${this.who(d.player)}: ${d.cards.map((c) => this.name(c.code)).join(', ')}`, { kind: 'reveal' }); break;
      case 'CONFIRM_DECKTOP': case 'CONFIRM_EXTRATOP': this.say(`Rivelate dalla cima del Deck: ${d.cards.map((c) => this.name(c.code)).join(', ')}`, { kind: 'reveal' }); break;
      case 'WIN': this.result = d.player > 1 ? 'Pareggio.' : `${this.who(d.player)} vince.`; this.say(this.result, { kind: 'win' }); break;
    }
  }
  mark(n, status) { if (this.chain[n - 1]) this.chain[n - 1].status = status; }
  linkName(n) { return n > 0 && n <= this.chain.length ? this.name(this.chain[n - 1].code) : '?'; }
  hint(d) {
    const { type, player, value } = d;
    if (type === HINT.SELECTMSG) this.selectHint[player] = value;
    else if (type === HINT.EVENT) { this.eventHint = this.effectText(value); if (value === 43 && this.step === 'ds_after') this.step = 'ds_effects'; }
    else if (type === HINT.OPSELECTED && value) this.say(`Scelto: ${this.effectText(value) || value}`, { kind: 'info' });
    else if (type === HINT.MESSAGE) { const t = this.effectText(value); if (t) this.say(t, { kind: 'info' }); }
    else if (type === HINT.CODE) this.say(`${this.who(player)} dichiara ${this.name(value)}`, { kind: 'info' });
    else if (type === HINT.NUMBER) this.say(`${this.who(player)} dichiara ${value}`, { kind: 'info' });
  }
  move(d) {
    const { from: src, to: dst, reason } = d, name = this.name(d.code);
    if ((this.step === 'ds_after' || this.step === 'ds_effects') && reason & R.BATTLE) this.step = 'ds_end';
    if ((dst.loc === L.MZONE || dst.loc === L.SZONE) && (reason & (R.SUMMON | R.SPSUMMON) || !reason)) return;
    if (!dst.loc) { this.say(`${name} (${this.where(src)}) esce dal duello`, { kind: 'move' }); return; }
    if (dst.loc & L.OVERLAY) { this.say(`${name} diventa materiale Xyz`, { kind: 'move' }); return; }
    if (reason & R.DRAW) return;
    const how = [];
    if (reason & R.DESTROY) how.push(reason & R.BATTLE ? 'distrutta in battaglia' : reason & R.EFFECT ? 'distrutta da un effetto' : 'distrutta');
    if (reason & R.RELEASE) how.push('offerta come tributo');
    if (reason & R.DISCARD) how.push('scartata');
    if (reason & R.MATERIAL) how.push('usata come materiale');
    if (reason & R.COST) how.push('come costo');
    else if (reason & R.EFFECT && !(reason & R.DESTROY)) how.push('da un effetto');
    if (reason & R.RULE) how.push('per regola');
    const fd = dst.loc === L.REMOVED && dst.pos & POS.FACEDOWN ? ' (coperta)' : '';
    this.say(`${name}: ${this.where(src)} → ${this.where(dst)}${fd}${how.length ? ' — ' + how.join(', ') : ''}`, { kind: 'move', code: d.code });
  }

  // ---- board for the app (indexed by app player)
  board() {
    const out = [null, null];
    for (let e = 0; e < 2; e++) {
      const z = {};
      for (const [k, loc] of [['m', L.MZONE], ['s', L.SZONE], ['hand', L.HAND], ['grave', L.GRAVE], ['banished', L.REMOVED], ['extra', L.EXTRA], ['deck', L.DECK]])
        z[k] = parseLocation(this.engine.queryLocation(e, loc, BOARD_QUERY));
      const pick = (list) => list.filter(Boolean);
      out[this.ui(e)] = {
        lp: this.lp[e],
        monsters: z.m.slice(0, 5), st: z.s.slice(0, 5), field: z.s[5] || null,
        hand: pick(z.hand), grave: pick(z.grave), banished: pick(z.banished), extra: pick(z.extra),
        deck: pick(z.deck).length,
      };
    }
    for (const side of out) for (const list of [side.monsters, side.st, [side.field]]) for (const c of list) if (c?.equip) c.equip = this.uiLoc(c.equip);
    return out;
  }

  state() {
    const d = this.decision;
    return {
      turn: this.turn, turnPlayer: this.ui(this.turnPlayer), phase: this.phase, phaseName: PHASES[this.phase] || '',
      step: this.phase === 0x08 ? this.step : '', stepName: this.phase === 0x08 && STEPS[this.step] ? STEPS[this.step].filter(Boolean).join(': ') : '',
      stepMain: this.phase === 0x08 ? STEPS[this.step]?.[0] || '' : '', stepSub: this.phase === 0x08 ? STEPS[this.step]?.[1] || '' : '', battle: this.phase === 0x08 ? this.battle : null,
      board: this.board(), chain: this.chain.map(({ code, player, chain, status, from, loc, type }) => ({ code, player, chain, status, from, loc, type })),
      lastChain: this.lastChain.map(({ code, player, chain, status, type }) => ({ code, player, chain, status, type })),
      log: this.log, result: this.result, choices: this.responses.filter(([, c]) => c).length,
      decision: d && { kind: d.kind, player: d.player, title: d.title, code: d.kind === 'yesno' ? d.code || 0 : 0, hint: d.hint, pick: d.pick, cancel: !!d.cancel, empty: !!d.empty, chainWindow: !!d.chainWindow,
        options: d.options.map((o) => ({ label: o.label, sub: o.sub || '', code: o.code || 0, loc: o.loc || null, action: o.action || '' })) },
    };
  }
}

// ---- query parsing
function readInfo(b, pos) {
  const info = {}, v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  while (pos + 6 <= b.length) {
    const size = v.getUint16(pos, true), flag = v.getUint32(pos + 2, true);
    const start = pos + 6, end = pos + 2 + size;
    pos = end;
    if (flag === Q.END) break;
    if (flag === Q.CODE) info.code = v.getUint32(start, true);
    else if (flag === Q.POSITION) info.pos = v.getUint32(start, true);
    else if (flag === Q.TYPE) info.type = v.getUint32(start, true);
    else if (flag === Q.LEVEL) info.level = v.getUint32(start, true);
    else if (flag === Q.ATTACK) info.atk = v.getInt32(start, true);
    else if (flag === Q.DEFENSE) info.def = v.getInt32(start, true);
    else if (flag === Q.BASE_ATTACK) info.baseAtk = v.getInt32(start, true);
    else if (flag === Q.BASE_DEFENSE) info.baseDef = v.getInt32(start, true);
    else if (flag === Q.STATUS) info.status = v.getUint32(start, true);
    else if (flag === Q.OWNER) info.owner = b[start];
    else if (flag === Q.OVERLAY_CARD) { const n = v.getUint32(start, true); info.materials = Array.from({ length: n }, (_, i) => v.getUint32(start + 4 + i * 4, true)); }
    else if (flag === Q.COUNTERS) { const n = v.getUint32(start, true); info.counters = Array.from({ length: n }, (_, i) => { const x = v.getUint32(start + 4 + i * 4, true); return [x & 0xffff, x >>> 16]; }); }
    else if (flag === Q.EQUIP_CARD && end - start >= 10 && b[start + 1]) info.equip = { con: b[start], loc: b[start + 1], seq: v.getUint32(start + 2, true) };
  }
  return [info, pos];
}
export function parseCard(b) { return b.length ? readInfo(b, 0)[0] : null; }
export function parseLocation(b) {
  const cards = [], v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let pos = 4;
  while (pos + 2 <= b.length) {
    if (v.getUint16(pos, true) === 0) { cards.push(null); pos += 2; continue; }
    const [info, p] = readInfo(b, pos); cards.push(info); pos = p;
  }
  return cards;
}
