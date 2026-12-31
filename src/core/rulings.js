// Rulings of single cards, for the "?" explanations. Only the words are here: what is legal is decided by the engine.
// why: reasons why the card on the field can't be used, true in its controller's Main Phase; how: a tip shown when it can be used.
import { T } from './scenario.js';

// Lumina: a target must be in the Graveyard before the discard, but it is chosen after it.
// https://yugipedia.com/wiki/Card_Rulings:Lumina,_Lightsworn_Summoner (UDE rulings), https://ygorganization.com/learnrulingspart11
const LIGHTSWORN = 0x38;
const lightsworn = (db, cards) => [...new Set(cards.map((c) => c.code))].map((code) => db.get(code)).filter((c) => c && c.type & T.MONSTER && c.setcodes.includes(LIGHTSWORN));
const list = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} e ${a[a.length - 1]}` : a[0]);
const lumina = {
  why(db, me) {
    const out = [], grave = lightsworn(db, me.grave), name = (c) => db.name(c.code);
    if (!grave.some((c) => c.level <= 4)) {
      const high = grave.map((c) => `${name(c)} (Livello ${c.level})`);
      out.push({ rule: 'Bersaglio nel Cimitero', text: `Nel tuo Cimitero non c'è un bersaglio valido, cioè un mostro "Fedele della Luce" di Livello 4 o inferiore.${high.length ? ` ${list(high)} non ${high.length > 1 ? 'vanno' : 'va'} bene perché il Livello è troppo alto.` : ''} Il bersaglio deve esserci già prima di attivare l'effetto: non basta averne uno in mano da scartare come costo.` });
    }
    if (!me.hand.length) out.push({ rule: 'Costo', text: 'Per attivare l\'effetto devi scartare 1 carta, e la tua mano è vuota.' });
    if (me.monsters.every(Boolean)) out.push({ rule: 'Zone Mostro', text: 'Le tue Zone Mostro sono tutte occupate: non c\'è posto per il mostro da Evocare.' });
    return out;
  },
  how(db, me) {
    const c = lightsworn(db, me.hand).find((x) => x.level <= 4);
    return c ? `Il bersaglio si sceglie dopo aver scartato: puoi anche scartare ${db.name(c.code)} ed Evocare proprio quella carta.` : '';
  },
};

// Monsters Special Summoned from the hand with a fixed count in the Graveyard, as printed on the card.
// Dark Armed Dragon: https://www.edisonformat.com/rulings/individual-rulings-d-e
const fromHand = (count, need, exact, what) => ({
  loc: 'hand',
  why(db, me) {
    const out = [], n = count(db, me.grave);
    if (exact ? n !== need : n < need) out.push({ rule: 'Evocazione Speciale', text: `Per Evocarlo Specialmente dalla mano servono ${exact ? 'esattamente' : 'almeno'} ${need} ${what} nel tuo Cimitero, e adesso ${n === 1 ? 'ce n\'è 1' : n ? `ce ne sono ${n}` : 'non ce ne sono'}.${exact && n > need ? ' Anche averne di più lo impedisce.' : ''}` });
    if (me.monsters.every(Boolean)) out.push({ rule: 'Zone Mostro', text: 'Le tue Zone Mostro sono tutte occupate: non c\'è posto per Evocarlo.' });
    return out;
  },
});
const having = (key, bit) => (db, cards) => cards.filter((c) => db.get(c.code)?.type & T.MONSTER && db.get(c.code)[key] & bit).length;

export const RULINGS = {
  95503687: lumina,
  65192027: fromHand(having('attribute', 0x20), 3, true, 'mostri OSCURITÀ'),
  59509952: fromHand(having('race', 0x4), 4, true, 'mostri di Tipo Fata'),
  57774843: fromHand((db, cards) => lightsworn(db, cards).length, 4, false, 'mostri "Fedele della Luce" con nomi diversi'),
};
