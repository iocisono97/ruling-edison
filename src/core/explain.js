// "Perché?": why a card can or can't be activated right now. The engine decides what is legal;
// these are the plain rules behind the most common reasons, checked in order, with an honest fallback.
import { T } from './scenario.js';
import { LOCATION as L } from './engine.js';
import { STATUS_SET_TURN } from './duel.js';

const SPELL_SPEED_1 = T.SPELL; // Normal/Continuous/Equip/Field/Ritual Spells (not Quick-Play)
export function speedOf(type) {
  if (type & T.TRAP) return type & T.COUNTER ? 3 : 2;
  if (type & T.SPELL) return type & T.QUICKPLAY ? 2 : 1;
  return 0; // monster effects: depends on the effect
}
function kindName(type) {
  if (type & T.TRAP) return type & T.COUNTER ? 'Contro-Trappola' : type & T.CONTINUOUS ? 'Trappola Continua' : 'Trappola Normale';
  if (type & T.SPELL) {
    if (type & T.QUICKPLAY) return 'Magia Rapida';
    if (type & T.CONTINUOUS) return 'Magia Continua';
    if (type & T.EQUIP) return 'Magia Equipaggiamento';
    if (type & T.FIELD) return 'Magia Terreno';
    if (type & T.RITUAL) return 'Magia Rituale';
    return 'Magia Normale';
  }
  return 'Mostro';
}

// ref: {player (app), loc (engine LOCATION), seq}; info: the board entry (pos, status) when on the field
export function explain(duel, db, ref, info) {
  const st = duel.state(), d = duel.decision, code = info?.code || ref.code;
  const c = db.get(code), name = db.name(code);
  const type = c?.type || 0;
  const same = (o) => o.loc && o.code === code && o.loc.con === ref.player && o.loc.loc === ref.loc && o.loc.seq === ref.seq;
  const can = !!d && d.options.some((o) => same(o) && o.action === 'activate');
  const out = { code, name, can, title: '', reasons: [], alt: [] };
  if (d) out.alt = d.options.filter((o) => o.action === 'activate' && o.loc?.con === ref.player && !same(o)).map((o) => o.label);
  const add = (text, rule = '') => out.reasons.push({ text, rule });
  if (can) { out.title = `Puoi attivare ${name} adesso`; add('Il motore la propone tra le azioni possibili in questo momento.'); return out; }
  out.title = `Perché non puoi attivare ${name}?`;
  if (!d) { add('Il duello è finito.'); return out; }
  const chain = duel.chain, top = chain[chain.length - 1];
  const speed = speedOf(type), myTurn = st.turnPlayer === ref.player;
  const onField = ref.loc === L.SZONE || ref.loc === L.MZONE;
  const setThisTurn = info && (info.status & STATUS_SET_TURN);

  if (d.player !== ref.player) {
    add(`In questo momento la scelta spetta a G${d.player + 1}. G${ref.player + 1} potrà agire quando avrà la priorità.`, 'Priorità');
  }
  if (type & T.TRAP && ref.loc === L.HAND) {
    add('Le Trappole non si attivano dalla mano: prima vanno settate, poi si possono attivare dal turno successivo.', 'Regolamento base');
  }
  if (setThisTurn && (type & T.TRAP || type & T.QUICKPLAY)) {
    add(`${name} è stata settata in questo turno: Trappole e Magie Rapide settate non si possono attivare nello stesso turno.`, 'Regolamento base');
  }
  if (type & T.QUICKPLAY && ref.loc === L.HAND && !myTurn) {
    add('Le Magie Rapide dalla mano si attivano solo nel tuo turno. Nel turno avversario si possono attivare solo se erano già settate.', 'Regolamento base');
  }
  if (top && speed) {
    const topSpeed = speedOf(top.type), topName = db.name(top.code);
    if (topSpeed === 3 && speed < 3) {
      add(`${topName} è una Contro-Trappola (velocità 3). In risposta a una Contro-Trappola si possono attivare solo altre Contro-Trappole. ${name} è una ${kindName(type)} (velocità ${speed}).`, 'Velocità degli effetti');
    } else if (speed === 1) {
      add(`${name} è una ${kindName(type)} (velocità 1): non si può attivare in risposta a nulla, solo nella tua Main Phase a catena vuota.`, 'Velocità degli effetti');
    }
  } else if (speed === 1 && type & SPELL_SPEED_1) {
    if (!myTurn) add(`${name} è una ${kindName(type)}: si attiva solo nel tuo turno.`, 'Velocità degli effetti');
    else if (!(st.phase === 0x04 || st.phase === 0x100)) add(`${name} è una ${kindName(type)}: si attiva solo nella tua Main Phase, a catena vuota.`, 'Velocità degli effetti');
  }
  if (st.phase === 0x20 || st.phase === 0x40) {
    add('Durante il Damage Step si possono attivare solo Contro-Trappole e carte che modificano direttamente ATK o DEF, o che dicono espressamente di poterlo fare.', 'Damage Step');
  }
  if (!onField && ref.loc !== L.HAND && !(type & T.MONSTER)) {
    add('Da questa zona la carta non si può attivare, a meno che il suo testo non lo dica.', 'Regolamento base');
  }
  if (!out.reasons.length || (out.reasons.length === 1 && out.reasons[0].rule === 'Priorità')) {
    add('Le condizioni scritte sulla carta non sono soddisfatte adesso: momento giusto, bersagli validi o costi da pagare. Il motore applica il testo della carta qui sotto e non la propone.', 'Testo della carta');
  }
  return out;
}
