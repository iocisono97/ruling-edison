// "Perché posso?": one short sentence on why an offered card can be used right now.
// The effect behind the option is read from the engine itself, in a copy of the duel. If it can't be told
// apart with certainty, the sentence stays general: it never guesses a condition.
import { T } from './scenario.js';
import { LOCATION as L } from './engine.js';
import { STATUS_SET_TURN } from './duel.js';
import { speedOf, kindName } from './explain.js';
import { RULINGS } from './rulings.js';

const ET = { ACTIVATE: 0x10, FLIP: 0x20, IGNITION: 0x40, TRIGGER_O: 0x80, QUICK_O: 0x100, TRIGGER_F: 0x200, QUICK_F: 0x400, SINGLE: 0x1 };
const TRIGGER = ET.TRIGGER_O | ET.TRIGGER_F | ET.FLIP, QUICK = ET.QUICK_O | ET.QUICK_F;
const USABLE = ET.ACTIVATE | ET.IGNITION | TRIGGER | QUICK;
const CAT = { ATK: 0x200000, DEF: 0x400000, NEGATE: 0x10000000 };
const EV = { FREE: 1002, CHAINING: 1027, ATTACK: 1130, PHASE: 0x1000 };
// What just happened, by engine event: [said of any card, said of the card itself (single effects)]
const EVENTS = {
  1001: ['un mostro è stato scoperto', 'questo mostro è stato scoperto'],
  1011: ['una carta è stata bandita', 'questa carta è stata bandita'],
  1012: ['una carta è stata aggiunta alla mano', 'questa carta è stata aggiunta alla mano'],
  1014: ['una carta è stata mandata al Cimitero', 'questa carta è stata mandata al Cimitero'],
  1015: ['una carta ha lasciato il Terreno', 'questa carta ha lasciato il Terreno'],
  1016: ['un mostro ha cambiato posizione', 'questo mostro ha cambiato posizione'],
  1017: ['un mostro è stato offerto come Tributo', 'questa carta è stata offerta come Tributo'],
  1018: ['una carta è stata scartata', 'questa carta è stata scartata'],
  1029: ['una carta è stata distrutta', 'questa carta è stata distrutta'],
  1100: ['un mostro è stato Evocato Normalmente', 'questo mostro è stato Evocato Normalmente'],
  1101: ['un mostro è stato Evocato per Scoperta', 'questo mostro è stato Evocato per Scoperta'],
  1102: ['un mostro è stato Evocato Specialmente', 'questo mostro è stato Evocato Specialmente'],
  1103: ['un mostro sta per essere Evocato Normalmente'],
  1104: ['un mostro sta per essere Evocato per Scoperta'],
  1105: ['un mostro sta per essere Evocato Specialmente'],
  1108: [null, 'questa carta è stata usata come materiale'],
  1110: ['sono state pescate delle carte'],
  1111: ['un giocatore ha subito danni'],
  1130: ['è stato dichiarato un attacco', 'questo mostro ha dichiarato un attacco'],
  1131: ['un mostro è stato scelto come bersaglio di un attacco', 'questo mostro è stato scelto come bersaglio di un attacco'],
  1138: ['due mostri hanno combattuto', 'questo mostro ha combattuto'],
  1139: ['un mostro ne ha distrutto un altro in battaglia', 'questo mostro ne ha distrutto un altro in battaglia'],
  1140: ['un mostro è stato distrutto in battaglia', 'questo mostro è stato distrutto in battaglia'],
  1143: ['è stato inflitto danno da combattimento', 'questo mostro ha inflitto danno da combattimento'],
};
const SUMMONED = new Set([1100, 1101, 1102]), SUMMONING = new Set([1103, 1104, 1105]);
const PHASE = { 0x01: 'la Draw Phase', 0x02: 'la Standby Phase', 0x04: 'la Main Phase 1', 0x08: 'la Battle Phase', 0x80: 'la Battle Phase', 0x100: 'la Main Phase 2', 0x200: 'la End Phase' };
const DS = { ds_start: 'siete all\'inizio del Damage Step', ds_before: 'siete nel Damage Step, prima del calcolo dei danni', ds_calc: 'siete nel Damage Step, al calcolo dei danni',
  ds_after: 'siete nel Damage Step, dopo il calcolo dei danni', ds_effects: 'siete nel Damage Step, quando si risolvono gli effetti dopo la battaglia', ds_end: 'siete alla fine del Damage Step' };

// The card's own effects that can be the offered one, asked to the engine in a throwaway copy of the duel.
function candidates(duel, option, copyDuel) {
  const { loc, desc } = option;
  if (!loc || desc === undefined) return [];
  const e = (loc.con + duel.scene.turn) % 2, who = (duel.decision.player + duel.scene.turn) % 2; // app player -> engine player
  let copy = null;
  try {
    copy = copyDuel();
    const lines = copy.ask_lua(`local c=Duel.GetFieldCard(${e},${loc.loc},${loc.seq})
if c and (c:GetOriginalCode()==${option.code} or c:GetCode()==${option.code}) then for _,e in ipairs({c:GetOwnEffects()}) do if e:IsHasType(${USABLE}) then
local function yes(f,...) local ok,r=pcall(f,...) return ok and r and 1 or 0 end
Debug.Message(string.format("WHY %d %d %d %d %d %d %d",e:GetDescription(),e:GetType(),e:GetCode(),e:GetRange(),e:GetCategory(),yes(Duel.CheckEvent,e:GetCode()),yes(e.IsActivatable,e,${who}))) end end end`);
    const all = lines.filter((l) => l.startsWith('WHY ')).map((l) => { const [d, type, code, range, cat, now, ok] = l.slice(4).trim().split(' ').map(Number); return { desc: d, type, code, range, cat, now, ok }; });
    // Yes/no questions can carry a system text instead of the effect's own: then any trigger effect of the card may be the one.
    return all.filter((x) => (duel.decision.kind === 'yesno' && desc < 1048576 ? x.type & TRIGGER : x.desc === desc));
  } catch { return []; } finally { if (copy) copy.close(); }
}

// Drops the effects that can't be the offered one: wrong place, or a summon that didn't happen just now.
function possible(duel, option, x) {
  if (!(x.type & TRIGGER)) return true;
  if (!(x.type & ET.SINGLE)) return !x.range || (x.range & (option.loc.loc | (option.loc.loc === L.SZONE && option.loc.seq === 5 ? L.FZONE : 0))) !== 0;
  if (!SUMMONED.has(x.code)) return true;
  if (option.loc.loc !== L.MZONE) return false;
  const from = duel.log.findLastIndex((l) => l.kind === 'phase' || l.kind === 'turn');
  return duel.log.slice(from + 1).some((l) => l.kind === 'summon' && l.code === option.code);
}

// Effects that share the option's text (e.g. one per kind of summon): keep those the engine says are live now.
function narrow(duel, option, list, kind) {
  const ofKind = list.filter((x) => possible(duel, option, x) && (kind === 'idle' || kind === 'battle' ? x.type & (ET.ACTIVATE | ET.IGNITION | QUICK) : true));
  const live = ofKind.filter((x) => x.ok && (x.code === EV.FREE || x.code === 0 || x.now));
  return live.length ? live : ofKind;
}

// The condition that just became true, or null when it is not known for certain.
function eventText(duel, db, effs) {
  const codes = [...new Set(effs.map((x) => x.code))], single = effs.every((x) => x.type & ET.SINGLE);
  if (codes.every((c) => SUMMONED.has(c)) && codes.length > 1) return single ? 'questo mostro è stato Evocato' : 'un mostro è stato Evocato';
  if (codes.every((c) => SUMMONING.has(c)) && codes.length > 1) return 'un mostro sta per essere Evocato';
  if (codes.length !== 1) return null;
  const [c] = codes;
  if (c === EV.PHASE + 0x80) return 'la Battle Phase sta per finire';
  if (c >= EV.PHASE && c < EV.PHASE * 2) return PHASE[c - EV.PHASE] ? `è ${PHASE[c - EV.PHASE]}` : null;
  if (c === EV.ATTACK && !single && duel.battle) return `${db.name(duel.battle.a.code)} ha dichiarato un attacco`;
  return EVENTS[c]?.[single ? 1 : 0] || null;
}

// option: the entry of duel.decision.options, or null for a yes/no question about an effect.
export function whyCan(duel, db, index, copyDuel) {
  const text = reason(duel, db, index, copyDuel), o = duel.decision?.options[index];
  const tip = text && o?.action === 'activate' && o.loc?.loc === L.MZONE && RULINGS[o.code]?.how?.(db, duel.board()[o.loc.con]);
  return tip ? `${text} ${tip}` : text;
}
function reason(duel, db, index, copyDuel) {
  const d = duel.decision, o = index === null ? { ...d, action: 'activate' } : d?.options[index];
  if (!d || !o?.code || !['activate', 'spsummon'].includes(o.action)) return null;
  const name = db.name(o.code), type = db.get(o.code)?.type || 0, G = `G${d.player + 1}`, myTurn = duel.ui(duel.turnPlayer) === d.player;
  const phase = PHASE[duel.phase], turnText = `è ${phase} di G${duel.ui(duel.turnPlayer) + 1}`;
  if (o.action === 'spsummon') return `${name} si può Evocare Specialmente qui perché ${turnText}, la catena è vuota e le condizioni scritte sulla carta sono soddisfatte.`;

  const effs = narrow(duel, o, candidates(duel, o, copyDuel), d.kind);
  const every = (mask) => effs.length > 0 && effs.every((x) => x.type & mask);
  const isCard = every(ET.ACTIVATE), quick = every(QUICK), trigger = every(TRIGGER), ignition = every(ET.IGNITION);
  const free = effs.length > 0 && effs.every((x) => x.code === EV.FREE || x.code === 0);
  const onChaining = effs.length > 0 && effs.every((x) => x.code === EV.CHAINING);
  const ds = duel.phase === 0x08 && duel.step.startsWith('ds') ? DS[duel.step] : '';
  const top = duel.chain[duel.chain.length - 1], topName = top && `${db.name(top.code)} (C${top.chain})`;
  const join = (a) => { const w = a.filter(Boolean); return `${name} si può attivare qui perché ${w.length > 1 ? `${w.slice(0, -1).join(', ')} ${/^[èe]/.test(w[w.length - 1]) ? 'ed' : 'e'} ${w[w.length - 1]}` : w[0]}.`; };

  if (!effs.length || !(isCard || quick || trigger || ignition)) {
    return join([ds || (top ? '' : turnText), 'le condizioni scritte sulla carta sono soddisfatte']);
  }
  const event = free || onChaining ? null : eventText(duel, db, effs);
  const negates = effs.every((x) => x.cat & CAT.NEGATE), changesAtk = effs.every((x) => x.cat & (CAT.ATK | CAT.DEF));

  if (ignition) {
    if (d.kind === 'idle') return join([turnText, 'la catena è vuota: è un effetto di velocità 1, da usare nella propria Main Phase']);
    return `${name} si può attivare qui perché in Edison chi ha il turno ha la priorità: ${G} può usare questo effetto di velocità 1 prima che l'avversario risponda.`;
  }
  if (trigger) {
    const must = effs.every((x) => x.type & ET.TRIGGER_F);
    return join([ds, event || 'la condizione scritta sulla carta si è appena verificata']).replace(/\.$/, must ? ': è un effetto obbligatorio.' : ': è un effetto che si innesca in quel momento.');
  }

  // Spell/Trap cards and Quick Effects
  const speed = isCard ? speedOf(type) : type & T.COUNTER ? 3 : 2;
  const what = isCard ? `è una ${kindName(type)} (velocità ${speed})` : type & T.MONSTER ? 'è un Effetto Rapido (velocità 2)' : `è un effetto di velocità ${speed}`;
  if (isCard && speed === 1) return join([turnText, `la catena è vuota: ${what}`]);
  const parts = [ds];
  if (event) parts.push(event);
  if (top) {
    if (onChaining) parts.push(negates ? `può annullare ${topName}` : `${topName} è stata appena attivata`);
    else if (!event) parts.push(`può rispondere ${/^a/i.test(topName) ? 'ad' : 'a'} ${topName}`);
  } else if (!ds && !event) parts.push(turnText);
  if (ds && changesAtk) parts.push('modifica ATK o DEF');
  // Set Traps and Quick-Play Spells: also say what makes them ready, when nothing else explains the moment.
  if (!ds && !event && !top && isCard) {
    const info = o.loc.loc === L.SZONE ? duel.board()[o.loc.con].st[o.loc.seq] : null;
    if (info && info.pos & 0xa && !(info.status & STATUS_SET_TURN)) parts.push('non è stata settata in questo turno');
    else if (o.loc.loc === L.HAND && type & T.QUICKPLAY && myTurn) parts.push('dalla mano si può usare nel proprio turno');
  }
  parts.push(what);
  return join(parts);
}
