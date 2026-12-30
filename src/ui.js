// Shared UI pieces: worker RPC, storage, share links, card visuals, icons.
import { html, useState } from './vendor/preact-htm.js';

// ---- worker RPC
let worker, seq = 0;
const waiting = new Map();
export function engine(type, args = {}) {
  if (!worker) {
    worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (ev) => {
      const { id, ok, result, error, kind } = ev.data, w = waiting.get(id);
      waiting.delete(id);
      if (!w) return;
      if (ok) w.resolve(result); else { const e = new Error(error); e.kind = kind; w.reject(e); }
    };
    worker.onerror = (ev) => { for (const w of waiting.values()) w.reject(new Error(ev.message || 'Errore nel motore')); waiting.clear(); };
  }
  return new Promise((resolve, reject) => { const id = ++seq; waiting.set(id, { resolve, reject }); worker.postMessage({ id, type, ...args }); });
}

// ---- storage
export const store = {
  get(key, fallback) { try { const v = localStorage.getItem('edison.' + key); return v ? JSON.parse(v) : fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem('edison.' + key, JSON.stringify(value)); } catch { /* storage full or blocked */ } },
};

// ---- share links: #s=<base64url of deflated JSON>
const b64u = (u8) => { let s = ''; for (const x of u8) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function pipe(bytes, stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); }
export async function encodeScene(scene) {
  const json = new TextEncoder().encode(JSON.stringify(scene));
  if (typeof CompressionStream === 'function') return 'z' + b64u(await pipe(json, new CompressionStream('deflate-raw')));
  return 'j' + b64u(json);
}
export async function decodeScene(code) {
  const body = unb64u(code.slice(1));
  const json = code[0] === 'z' ? await pipe(body, new DecompressionStream('deflate-raw')) : body;
  return JSON.parse(new TextDecoder().decode(json));
}

// ---- card visuals
export const TY = { MONSTER: 0x1, SPELL: 0x2, TRAP: 0x4, NORMAL: 0x10, EFFECT: 0x20, FUSION: 0x40, RITUAL: 0x80, SPIRIT: 0x200, UNION: 0x400,
  GEMINI: 0x800, TUNER: 0x1000, SYNCHRO: 0x2000, TOKEN: 0x4000, QUICKPLAY: 0x10000, CONTINUOUS: 0x20000, EQUIP: 0x40000, FIELD: 0x80000,
  COUNTER: 0x100000, FLIP: 0x200000, TOON: 0x400000, XYZ: 0x800000, SPSUMMON: 0x2000000 };
export const isExtraType = (t) => (t & TY.MONSTER) && (t & (TY.FUSION | TY.SYNCHRO | TY.XYZ));
export function frame(t) {
  if (t & TY.SPELL) return 'var(--f-spell)';
  if (t & TY.TRAP) return 'var(--f-trap)';
  if (t & TY.TOKEN) return 'var(--f-token)';
  if (t & TY.FUSION) return 'var(--f-fusion)';
  if (t & TY.SYNCHRO) return 'var(--f-synchro)';
  if (t & TY.RITUAL) return 'var(--f-ritual)';
  if (t & TY.EFFECT) return 'var(--f-effect)';
  return 'var(--f-normal)';
}
const IMG = 'https://images.ygoprodeck.com/images/';
export function imgUrl(db, code, big = false) { return `${IMG}${big ? 'cards' : 'cards_small'}/${db.image(code)}.jpg`; }

export function Card({ db, code, w, h, big = false, down = false, def = false, cls = '', back = false, fs = 7.5 }) {
  const [failed, setFailed] = useState(false);
  const style = `${w ? `width:${w}px;` : ''}${h ? `height:${h}px;` : ''}`;
  if (back || !code) return html`<div class=${`card back ${def ? 'def' : ''} ${cls}`} style=${style}></div>`;
  const c = db.get(code);
  return html`<div class=${`card ${down ? 'down' : ''} ${def ? 'def' : ''} ${cls}`} style=${`${style}--fr:${frame(c?.type || 0)}`}>
    <div class="fb" style=${`font-size:${fs}px`}><span class="n">${db.name(code)}</span><span class="a"></span></div>
    ${!failed && html`<img src=${imgUrl(db, code, big)} alt="" loading="lazy" decoding="async" onError=${() => setFailed(true)} />`}
    ${down && html`<span class="eye" title="Coperta"><svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#C9D0DD" stroke-width="2.4" aria-hidden="true"><path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z"></path><path d="M4 4l16 16"></path></svg></span>`}
  </div>`;
}

export function typeLine(db, code) {
  const c = db.get(code); if (!c) return '';
  const t = c.type;
  if (t & TY.SPELL) return t & TY.QUICKPLAY ? 'Magia Rapida' : t & TY.CONTINUOUS ? 'Magia Continua' : t & TY.EQUIP ? 'Magia Equipaggiamento' : t & TY.FIELD ? 'Magia Terreno' : t & TY.RITUAL ? 'Magia Rituale' : 'Magia Normale';
  if (t & TY.TRAP) return t & TY.COUNTER ? 'Contro-Trappola' : t & TY.CONTINUOUS ? 'Trappola Continua' : 'Trappola Normale';
  const kinds = [[TY.FUSION, 'Fusione'], [TY.SYNCHRO, 'Synchro'], [TY.RITUAL, 'Rituale'], [TY.SPIRIT, 'Spirito'], [TY.UNION, 'Unione'], [TY.GEMINI, 'Gemello'],
    [TY.TOON, 'Toon'], [TY.TUNER, 'Tuner'], [TY.FLIP, 'Scoperta'], [TY.EFFECT, 'Effetto'], [TY.NORMAL, 'Normale']].filter(([b]) => t & b).map(([, n]) => n);
  const attr = ['TERRA', 'ACQUA', 'FUOCO', 'VENTO', 'LUCE', 'OSCURITÀ', 'DIVINO'].filter((_, i) => c.attribute & (1 << i)).join('/');
  return `Mostro ${kinds.join('/')} · Livello ${c.level}${attr ? ' · ' + attr : ''}`;
}
export function stats(db, code) {
  const c = db.get(code);
  if (!c || !(c.type & TY.MONSTER)) return '';
  return `ATK ${c.atk < 0 ? '?' : c.atk} / DEF ${c.def < 0 ? '?' : c.def}`;
}
export function edisonTags(db, code) {
  const c = db.get(code); if (!c) return [];
  const tags = [];
  const lim = ['Proibita in Edison', 'Limitata: 1 copia', 'Semi-limitata: 2 copie'][c.limit];
  if (lim) tags.push([c.limit === 0 ? 'bad' : 'warn', lim]);
  else if (c.pool !== 'token') tags.push(['ok', '3 copie in Edison']);
  if (c.pool === 'uncertain') tags.push(['warn', 'Data di uscita incerta']);
  if (c.pool === 'not_legal') tags.push(['bad', 'Uscita dopo aprile 2010']);
  if (c.preerrata) tags.push(['blue', 'Testo Edison (prima dell\'errata)']);
  return tags;
}

// ---- icons
const svg = (d, size = 20) => html`<svg width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const I = {
  back: () => svg(html`<path d="M15 5l-7 7 7 7"></path>`),
  undo: () => svg(html`<path d="M9 14L4 9l5-5"></path><path d="M4 9h10a6 6 0 010 12h-3"></path>`),
  calc: () => svg(html`<rect x="5" y="3" width="14" height="18" rx="2"></rect><path d="M8 7h8"></path><path d="M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01"></path>`),
  history: () => svg(html`<path d="M3 12a9 9 0 103-6.7L3 8"></path><path d="M3 3v5h5"></path><path d="M12 7v5l3 2"></path>`),
  search: () => svg(html`<circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.5-3.5"></path>`, 18),
  share: () => svg(html`<circle cx="18" cy="5" r="3"></circle><circle cx="6" cy="12" r="3"></circle><circle cx="18" cy="19" r="3"></circle><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"></path>`),
  folder: () => svg(html`<path d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z"></path>`),
  home: () => svg(html`<path d="M4 11l8-7 8 7"></path><path d="M6 9.5V20h12V9.5"></path>`),
  gear: () => svg(html`<path d="M4 7h9M19 7h1M4 17h1M11 17h9"></path><circle cx="16" cy="7" r="3"></circle><circle cx="8" cy="17" r="3"></circle>`),
  close: () => svg(html`<path d="M6 6l12 12M18 6L6 18"></path>`),
  info: () => svg(html`<circle cx="12" cy="12" r="9"></circle><path d="M12 8v5M12 16.5v.5"></path>`, 18),
  check: () => svg(html`<path d="M5 12l5 5 9-10"></path>`, 14),
};
