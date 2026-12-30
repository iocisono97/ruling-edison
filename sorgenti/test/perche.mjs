// "Perché posso?": prints (or checks) the sentence for every activatable card met in the Edison cases.
// node sorgenti/test/perche.mjs [-v]
import assert from 'node:assert/strict';
import { load } from './node_env.mjs';
import { Duel } from '../../src/core/duel.js';
import { whyCan } from '../../src/core/why.js';
import { casi } from './edison/casi.mjs';

const { db } = await load();
const seen = new Map();
let asked = 0, inside = false;
const step = Duel.prototype.choose;
// Every time a case makes a choice, ask first about all the options on the table.
Duel.prototype.choose = function (answer) {
  if (!inside) {
    inside = true;
    try {
      const d = this.decision, before = JSON.stringify(this.state());
      const idx = d.kind === 'yesno' ? (d.code ? [null] : []) : d.options.map((o, i) => (['activate', 'spsummon'].includes(o.action) ? i : -1)).filter((i) => i >= 0);
      for (const i of idx) {
        const t = whyCan(this, db, i, () => new Duel(this.host, db, this.scene, this.responses));
        asked++;
        assert.ok(t && t.endsWith('.') && !/undefined|\bnull\b|NaN|, \.| e è /.test(t), `frase non valida: ${t}`);
        const code = i === null ? d.code : d.options[i].code;
        const key = t; if (!seen.has(key)) seen.set(key, `${db.get(code).name_en} [${d.kind} ${this.step || this.phase}]`);
      }
      assert.equal(JSON.stringify(this.state()), before, 'la domanda ha cambiato il duello');
    } finally { inside = false; }
  }
  return step.call(this, answer);
};
for (const [id, fn] of Object.entries(casi)) { try { fn(); } catch (e) { console.log('ERRORE', id, e.stack); process.exitCode = 1; } }
const generic = [...seen.keys()].filter((t) => /le condizioni scritte sulla carta sono soddisfatte|condizione scritta sulla carta/.test(t) && !/Evocare Specialmente/.test(t));
if (process.argv.includes('-v')) for (const [t, w] of seen) console.log(`${w}\n   ${t}`);
console.log(`${asked} domande, ${seen.size} frasi diverse, ${generic.length} generiche`);
