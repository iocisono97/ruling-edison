// "Perché?": why a card can or can't be activated right now. The engine decides what is legal;
// these are the plain rules behind the most common reasons, checked in order, with an honest fallback.
import { T } from './scenario.js';
import { LOCATION as L } from './engine.js';
import { STATUS_SET_TURN } from './duel.js';
import { RULINGS } from './rulings.js';
import { diagnose } from './diagnose.js';

const SPELL_SPEED_1 = T.SPELL; // Normal/Continuous/Equip/Field/Ritual Spells (not Quick-Play)
export function speedOf(type) {
  if (type & T.TRAP) return type & T.COUNTER ? 3 : 2;
  if (type & T.SPELL) return type & T.QUICKPLAY ? 2 : 1;
  return 0; // monster effects: depends on the effect
}
export function kindName(type) {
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

const USE = new Set(['activate', 'spsummon', 'summon', 'mset', 'sset']);
const usable = (d, code, ref) => !!d && d.options.some((o) => o.loc && USE.has(o.action) && o.code === code && o.loc.con === ref.player && o.loc.loc === ref.loc && o.loc.seq === ref.seq);
const activates = (d, code, ref) => !!d && d.options.some((o) => o.loc && (o.action === 'activate' || o.action === 'spsummon') && o.code === code && o.loc.con === ref.player && o.loc.loc === ref.loc && o.loc.seq === ref.seq);

// Which face-up cards of the scene stop this card: the duel is rebuilt without each of them, with the same
// choices, and the engine is asked again. Only cards that make a difference are returned.
export function blockers(duel, db, ref, code, makeDuel) {
  const out = [];
  const scene = duel.scene, already = usable(duel.decision, code, ref); // e.g. a Gemini monster that can be Normal Summoned again
  for (let p = 0; p < 2; p++) {
    const ps = scene.players[p];
    const cands = [
      ...ps.monsters.map((m, i) => (m.pos !== 'set' ? ['monsters', i, m.code] : null)),
      ...ps.st.map((st, i) => (st.faceup ? ['st', i, st.code] : null)),
      ps.field && ps.field.faceup !== false ? ['field', 0, ps.field.code] : null,
    ].filter(Boolean);
    for (const [k, i, c] of cands) {
      if (c === code && p === ref.player) continue;
      const alt = structuredClone(scene);
      if (k === 'field') alt.players[p].field = null; else alt.players[p][k].splice(i, 1);
      let d2 = null;
      try {
        d2 = makeDuel(alt);
        d2.replayMeaning(duel.answers);
        const st = d2.decision;
        const opts = st ? d2.state().decision : null;
        if (opts && (activates(opts, code, ref) || (ref.loc !== 0x02 && !already && usable(opts, code, ref)))) out.push({ code: c, player: p });
      } catch { /* this "what if" can't be played the same way: no conclusion */ }
      finally { if (d2) d2.close(); }
    }
  }
  return out;
}

// ref: {player (app), loc (engine LOCATION), seq}; info: the board entry (pos, status) when on the field
export function explain(duel, db, ref, info, makeDuel = null) {
  const st = duel.state(), d = duel.decision, code = info?.code || ref.code;
  const c = db.get(code), name = db.name(code);
  const type = c?.type || 0;
  const same = (o) => o.loc && o.code === code && o.loc.con === ref.player && o.loc.loc === ref.loc && o.loc.seq === ref.seq;
  const can = !!d && d.options.some((o) => same(o) && (o.action === 'activate' || o.action === 'spsummon'));
  const verb = type & T.MONSTER ? 'usare' : 'attivare';
  const out = { code, name, can, title: '', reasons: [], alt: [] };
  if (d) out.alt = d.options.filter((o) => (o.action === 'activate' || o.action === 'spsummon') && o.loc?.con === ref.player && !same(o)).map((o) => o.label);
  const add = (text, rule = '') => out.reasons.push({ text, rule });
  if (can) { out.title = `Puoi ${verb} ${name} adesso`; add('Il motore la propone tra le azioni possibili in questo momento.'); return out; }
  out.title = `Perché non puoi ${verb} ${name}?`;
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
  const step = st.step || '';
  const N = (en) => { const r = db.search(en, 1)[0]; return r ? db.name(r.code) : en; };
  const st2NegatesInDS = (type & (T.SPELL | T.TRAP)) && !(type & T.COUNTER) && speed === 2;
  if (step.startsWith('ds')) {
    if (step === 'ds_start' || step === 'ds_before') {
      add(`Siete nel Damage Step, ${step === 'ds_start' ? 'all\'inizio' : 'prima del calcolo dei danni'}. In Edison qui si possono attivare solo: Contro-Trappole, Magie e Trappole a velocità 2 che modificano direttamente ATK o DEF (es. ${N('Shrink')}, ${N('Forbidden Chalice')}), effetti che si attivano proprio in questo momento ed effetti di mostri che annullano un'attivazione (es. ${N('Herald of Orange Light')}).`, 'Damage Step');
    } else if (step === 'ds_calc') {
      add(`Siete al calcolo dei danni: si forma una sola catena. In Edison qui si possono attivare solo effetti di mostri che modificano ATK o DEF (es. ${N('Injection Fairy Lily')}, ${N('Honest')}, ${N('Blackwing - Kalut the Moon Shadow')}), Contro-Trappole, carte che dicono di attivarsi durante il calcolo dei danni (es. ${N('Kuriboh')}) ed effetti di mostri che annullano un'attivazione. Le Magie e Trappole che modificano ATK o DEF, come ${N('Shrink')}, qui non si possono più attivare.`, 'Damage Step');
    } else {
      const now = step === 'ds_after' ? `effetti che si innescano per il danno da combattimento (es. ${N('Gorz the Emissary of Darkness')}, ${N('Don Zaloog')})`
        : step === 'ds_effects' ? `effetti Scoperta (es. ${N('Ryko, Lightsworn Hunter')}), effetti che si innescano dopo aver combattuto (es. ${N('D.D. Warrior Lady')})`
          : `effetti che si innescano per i mostri distrutti in battaglia (es. ${N('Mystic Tomato')}) o alla fine del Damage Step`;
      add(`Il calcolo dei danni è già avvenuto. In Edison gli effetti si attivano in tre momenti separati, ognuno con la sua catena: prima quelli da danno da combattimento, poi gli effetti Scoperta, infine quelli dei mostri distrutti in battaglia. Adesso si attivano solo Contro-Trappole, ${now} ed effetti di mostri che annullano un'attivazione.`, 'Damage Step');
    }
    if (st2NegatesInDS && /annull|negat/i.test(c?.text_it + ' ' + c?.text_en)) {
      add(`In Edison le Magie e Trappole a velocità 2 che annullano un'attivazione (es. ${N('My Body as a Shield')}) non si possono usare in nessun momento del Damage Step.`, 'Damage Step');
    }
  } else if (ref.loc === L.HAND && type & T.MONSTER && /during the damage step[^]*from your hand/i.test(c?.text_en || '') && !/except during the damage step/i.test(c.text_en)) {
    add(`L'effetto di ${name} dalla mano si attiva solo durante il Damage Step, e adesso non ci siete.${/EFFECT_FLAG_DAMAGE_CAL/.test(db.script(`c${code}.lua`) || '') ? ' Una volta dentro, il giocatore sceglie il momento: dall\'inizio del Damage Step fino al calcolo dei danni compreso.' : ''}`, 'Damage Step');
  } else if (step === 'before_ds' && type & T.TRAP) {
    add(`L'attacco è già stato dichiarato e ci sono state risposte: le carte che si attivano "quando un mostro dichiara un attacco" (es. ${N('Mirror Force')}) potevano essere usate solo in risposta alla dichiarazione.`, 'Battle Step');
  }
  if (!onField && ref.loc !== L.HAND && !(type & T.MONSTER)) {
    add('Da questa zona la carta non si può attivare, a meno che il suo testo non lo dica.', 'Regolamento base');
  }
  // The card's own ruling, when it has one, says it all: without it, look for a card that stops this one.
  const own = ref.loc === (RULINGS[code]?.loc === 'hand' ? L.HAND : L.MZONE) && myTurn && (st.phase === 0x04 || st.phase === 0x100) && !(info?.pos & 0xa) ? RULINGS[code]?.why(db, duel.board()[ref.player]) || [] : [];
  own.forEach((r) => add(r.text, r.rule));
  // Nothing said yet: ask the engine which requirement of the card is missing. When another card may be behind it, look for that card first.
  const missing = makeDuel && d.player === ref.player && !out.reasons.length ? diagnose(duel, db, ref, code) : [];
  const sure = missing.length > 0 && !missing.some((r) => r.soft);
  if (makeDuel && d.player === ref.player && !own.length && !sure) {
    for (const b of blockers(duel, db, ref, code, makeDuel)) {
      out.reasons.unshift({ text: `Lo impedisce ${db.name(b.code)} (G${b.player + 1}): senza questa carta sul campo, il motore ti lascerebbe ${verb} ${name}.`,
        rule: 'Effetto di un\'altra carta', code: b.code, cardText: db.text(b.code) });
    }
  }
  if (!out.reasons.length) missing.forEach((r) => add(r.text, r.rule));
  if (!out.reasons.length || (out.reasons.length === 1 && out.reasons[0].rule === 'Priorità')) {
    add('Le condizioni scritte sulla carta non sono soddisfatte adesso: momento giusto, bersagli validi o costi da pagare. Il motore applica il testo della carta qui sotto e non la propone.', 'Testo della carta');
  }
  return out;
}
