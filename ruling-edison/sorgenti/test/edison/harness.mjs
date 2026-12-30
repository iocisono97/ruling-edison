// Plays a scene from a short script and records every option the engine offers, for the Edison test cases.
// Players are 1 and 2 as in the table of cases. Card names are the English ones; the Edison version is used when there is one.
import { load } from '../node_env.mjs';
import { Duel } from '../../../src/core/duel.js';
import { emptyScene } from '../../../src/core/scenario.js';

const { host, db } = await load();
export function code(name) {
  const r = db.search(name, 1)[0];
  if (!r || db.get(r.code).name_en !== name) throw new Error(`Carta non trovata: ${name}`);
  return r.code;
}
const nameOf = (c) => db.get(c)?.name_en || '';

// {p1, p2, turn: 1|2, phase, attack: [zone, target]}; monsters: 'Name' or ['Name', 'set'|'def']; st: 'Name' (set) or ['Name', 'up', equipZone]
function buildScene({ p1 = {}, p2 = {}, turn = 1, phase = 'm1', attack }) {
  const s = emptyScene(); s.turn = turn - 1; s.phase = phase;
  if (attack) s.attack = { zone: attack[0], target: attack[1] };
  [p1, p2].forEach((p, i) => {
    const o = s.players[i], arr = (x) => (Array.isArray(x) ? x : [x]);
    if (p.lp) o.lp = p.lp;
    for (const k of ['hand', 'deck', 'extra', 'grave']) o[k] = (p[k] || []).map(code);
    o.monsters = (p.monsters || []).map((m, zone) => ({ code: code(arr(m)[0]), zone, pos: arr(m)[1] || 'atk' }));
    o.st = (p.st || []).map((c, zone) => { const [n, up, eq] = arr(c); return { code: code(n), zone, faceup: up === 'up', ...(eq !== undefined ? { equip: { zone: eq } } : {}) }; });
    if (p.field) o.field = { code: code(p.field) };
  });
  return s;
}

// A step is [player, action, card, {pick, opt, at, chain, to, sub}]. Actions: activate, trigger (also optional triggers asked with yes/no),
// summon, spsummon, mset, sset, repos, attack, phase (card = start of the label).
// pick: names to choose in the selections that follow; opt: index in an effect menu; at: Damage Step moment(s) where the step may happen.
// chain: number of open chain links the step needs (0 = starts a new chain); to: card at the top of the chain, the one to answer; sub: which effect, by its text.
// Until a step is possible, players pass and decline optional triggers. With nothing left to do, the run stops at the next open choice.
export function run(sceneDef, steps = [], { order = [], effectYes = true, max = 300 } = {}) {
  const d = new Duel(host, db, buildScene(sceneDef));
  const offers = [], queue = steps.map((s) => ({ p: s[0], act: s[1], card: s[2], ...(s[3] || {}) }));
  let cur = {}, picks = [], stopped = '';
  const allowed = (s) => (!s.at || [].concat(s.at).includes(d.step)) && (s.chain === undefined || s.chain === d.chain.length)
    && (!s.to || nameOf(d.chain.at(-1)?.code) === s.to);
  const seen = (q, card, action, yesno = false) => offers.push({ p: q.player + 1, card, action, yesno, chain: d.chain.length, step: d.step,
    phase: d.phase, turn: d.turn, log: d.log.length, done: steps.length - queue.length });
  const take = (s) => { queue.shift(); cur = s; picks = [...(s.pick || [])]; };
  const last = (q) => q.options.length - 1;
  try {
    for (let k = 0; ; k++) {
      if (k >= max) throw new Error('La scena non finisce');
      const q = d.decision; if (!q) { stopped = d.result || 'fine'; break; }
      const s = queue[0], mine = s && s.p === q.player + 1 && allowed(s);
      if (['idle', 'battle', 'chain'].includes(q.kind)) {
        for (const o of q.options) if (o.code) seen(q, nameOf(o.code), o.action);
        let i = -1;
        if (mine) i = q.options.findIndex((o) => (s.act === 'phase' ? o.action === 'phase' && o.label.startsWith(s.card)
          : o.code === code(s.card) && (o.action === s.act || (s.act === 'trigger' && o.action === 'activate')) && (!s.sub || s.sub.test(o.sub))));
        if (i >= 0) { take(s); d.choose({ index: i }); continue; }
        if (q.kind === 'chain') {
          if (q.forced) { i = q.options.findIndex((o) => nameOf(o.code) === order[0]); if (i >= 0) order = order.slice(1); d.choose({ index: Math.max(0, i) }); } else d.choose({ index: last(q) });
          continue;
        }
        stopped = q.title; break;
      }
      if (q.kind === 'yesno') {
        if (q.code) { // "use the effect of X?"
          seen(q, nameOf(q.code), 'activate', true);
          if (mine && s.act === 'trigger' && q.code === code(s.card)) { take(s); d.choose({ index: 0 }); } else d.choose({ index: 1 });
        } else d.choose({ index: effectYes ? 0 : 1 });
        continue;
      }
      if (q.kind === 'option') { if (cur.opt === undefined) throw new Error('Serve opt: ' + q.options.map((o) => o.label).join(' / ')); d.choose({ index: cur.opt }); continue; }
      if (['cards', 'tribute', 'place', 'disfield', 'sum'].includes(q.kind)) {
        const idx = [];
        for (const n of [...picks]) { const i = q.options.findIndex((o, j) => o.code && nameOf(o.code) === n && !idx.includes(j)); if (i >= 0 && idx.length < q.pick[1]) { idx.push(i); picks.splice(picks.indexOf(n), 1); } }
        for (let i = 0; i < q.options.length && idx.length < q.pick[0]; i++) if (!idx.includes(i)) idx.push(i);
        d.choose({ indices: idx }); continue;
      }
      if (q.kind === 'unselect') {
        let i = q.options.findIndex((o) => /^Scegli/.test(o.label) && picks.includes(nameOf(o.code)));
        if (i >= 0) picks.splice(picks.indexOf(nameOf(q.options[i].code)), 1);
        else { i = q.options.findIndex((o) => o.label === 'Fatto'); if (i < 0) i = 0; }
        d.choose({ index: i }); continue;
      }
      if (q.kind === 'sort') { d.choose({ indices: q.options.map((_, i) => i) }); continue; }
      if (q.kind === 'position') { d.choose({ index: 0 }); continue; }
      throw new Error(`Scelta non prevista: ${q.kind} ${q.title}`);
    }
    const names = (l) => l.filter(Boolean).map((c) => nameOf(c.code));
    const board = d.board().map((b) => ({ lp: b.lp, monsters: names(b.monsters), st: names(b.st), field: b.field ? nameOf(b.field.code) : null, hand: names(b.hand),
      grave: names(b.grave), banished: names(b.banished), deck: b.deck, atk: Object.fromEntries(b.monsters.filter(Boolean).map((m) => [nameOf(m.code), m.atk])) }));
    const chains = []; let c = null;
    for (const l of d.log) { if (l.kind === 'chain') { if (l.chain === 1) chains.push(c = []); c.push(nameOf(l.code)); } }
    const log = d.log.map((l) => ({ text: l.text, kind: l.kind, card: l.code ? nameOf(l.code) : '' }));
    const text = () => log.map((l) => '   · ' + l.text).join('\n');
    if (queue.length) throw Object.assign(new Error(`Mossa non possibile: ${queue[0].p} ${queue[0].act} ${queue[0].card} (fermo a: ${stopped})`), { trace: text() });
    return { p1: board[0], p2: board[1], chains, log, offers, text, step: d.step,
      offered: (p, card, f = () => true) => offers.filter((o) => o.p === p && o.card === card && o.action === 'activate' && f(o)),
      can: (p, card, action) => offers.some((o) => o.p === p && o.card === card && o.action === action),
      missed: (card) => log.some((l) => l.kind === 'miss' && l.card === card) };
  } finally { d.close(); }
}
