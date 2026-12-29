// Card data, scripts and system strings for the app (built by build/build_data.py).
export function norm(s) {
  return (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

export class CardDB {
  constructor(cardsJson, scripts, strings) {
    const f = cardsJson.fields;
    this.cards = new Map();
    for (const [code, row] of Object.entries(cardsJson.cards)) {
      const c = { code: +code };
      f.forEach((k, i) => { c[k] = row[i]; });
      this.cards.set(+code, c);
    }
    this.scripts = scripts; this.strings = strings;
    // Searchable cards: no alternate artworks, no current versions replaced by an Edison pre-errata one, no tokens.
    const replaced = new Set([...this.cards.values()].filter((c) => c.preerrata).map((c) => c.base));
    this.index = [];
    for (const c of this.cards.values()) {
      const alt = c.alias && !c.preerrata && this.cards.get(c.alias)?.name_en === c.name_en;
      if (alt || replaced.has(c.code) || c.type & 0x4000) continue;
      this.index.push({ c, it: norm(c.name_it), en: norm(c.name_en) });
    }
  }
  get(code) { return this.cards.get(code); }
  fill(code) { return this.cards.get(code); }
  script(name) { return this.scripts[name] ?? null; }
  name(code, lang = 'it') { const c = this.cards.get(code); return c ? (lang === 'it' && c.name_it) || c.name_en : `carta #${code}`; }
  text(code, lang = 'it') { const c = this.cards.get(code); return c ? (lang === 'it' && c.text_it) || c.text_en : ''; }
  image(code) { const c = this.cards.get(code); return c ? (c.preerrata ? c.base : c.alias && this.cards.get(c.alias)?.name_en === c.name_en ? c.alias : c.code) : code; }
  desc(desc) {
    const code = Math.floor(desc / 1048576), index = desc % 1048576;
    if (code) { const c = this.cards.get(code); return c && c.strings[index] ? c.strings[index] : ''; }
    return this.strings.system[desc] || '';
  }
  // Search by Italian or English name: whole name, start, contained, all words.
  search(query, limit = 20, filter = null) {
    const q = norm(query);
    if (!q) return [];
    if (/^\d+$/.test(q)) { const c = this.cards.get(+q); return c ? [c] : []; }
    const words = q.split(' ');
    const scored = [];
    for (const e of this.index) {
      if (filter && !filter(e.c)) continue;
      let s = 99;
      for (const n of [e.it, e.en]) {
        if (!n) continue;
        if (n === q) s = Math.min(s, 0);
        else if (n.startsWith(q)) s = Math.min(s, 1);
        else if (n.includes(q)) s = Math.min(s, 2);
        else if (words.every((w) => n.split(' ').some((x) => x.startsWith(w)))) s = Math.min(s, 3);
      }
      if (s < 99) scored.push([s, (e.it || e.en).length, e.c]);
    }
    scored.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return scored.slice(0, limit).map((x) => x[2]);
  }
}
