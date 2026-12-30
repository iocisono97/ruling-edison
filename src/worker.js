// Runs the rules engine off the main thread. Messages: {id, type, ...} -> {id, ok, result | error}.
import createModule from './core/ocgcore.mjs';
import { EngineHost } from './core/engine.js';
import { CardDB } from './core/db.js';
import { Duel, ChoiceError } from './core/duel.js';
import { SceneError } from './core/scenario.js';
import { explain } from './core/explain.js';
import { whyCan } from './core/why.js';

let host, db, duel = null, scene = null;
const b64 = (u8) => { let s = ''; for (const x of u8) s += String.fromCharCode(x); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0));

async function init() {
  const get = (f) => fetch(new URL(`../data/${f}`, import.meta.url)).then((r) => { if (!r.ok) throw new Error(`${f}: ${r.status}`); return r.json(); });
  const wasmUrl = new URL('./core/ocgcore.wasm', import.meta.url);
  const [cards, scripts, strings, wasm] = await Promise.all([get('cards.json'), get('scripts.json'), get('strings.json'),
    fetch(wasmUrl).then((r) => r.arrayBuffer())]);
  db = new CardDB(cards, scripts, strings);
  const M = await createModule({ wasmBinary: wasm });
  host = new EngineHost(M, db);
  return { cards: db.cards.size };
}

function snapshot() {
  const st = duel.state();
  st.responses = duel.responses.map(([r, c]) => [b64(r), c]);
  return st;
}

function start(sc, responses = []) {
  if (duel) duel.close();
  duel = null; scene = sc;
  duel = new Duel(host, db, sc, responses.map(([r, c]) => [unb64(r), c]));
  return snapshot();
}

const handlers = {
  init,
  start: ({ scene: sc, responses }) => start(sc, responses),
  choose: ({ answer }) => { duel.choose(answer); return snapshot(); },
  undo: ({ count = 1 }) => {
    const chosen = duel.responses.map(([, c], i) => (c ? i : -1)).filter((i) => i >= 0);
    if (!chosen.length) return snapshot();
    const keep = duel.responses.slice(0, chosen[Math.max(0, chosen.length - count)]).map(([r, c]) => [b64(r), c]);
    return start(scene, keep);
  },
  // The scene changed during a simulation (a card removed): rebuild it and replay the same choices by meaning;
  // if they no longer fit, start again from the scene's beginning.
  restage: ({ scene: sc }) => {
    const old = duel ? duel.answers : [];
    if (duel) duel.close();
    duel = null; scene = sc;
    try {
      duel = new Duel(host, db, sc, []);
      duel.replayMeaning(old);
      return { state: snapshot(), kept: true };
    } catch (e) {
      if (e instanceof SceneError) throw e;
      if (duel) duel.close();
      duel = new Duel(host, db, sc, []);
      return { state: snapshot(), kept: false };
    }
  },
  // One short sentence on why an offered option is possible; index null: the effect of a yes/no question.
  whyCan: ({ index }) => whyCan(duel, db, index, () => new Duel(host, db, scene, duel.responses)),
  explain: ({ ref, info }) => explain(duel, db, ref, info, (alt) => new Duel(host, db, alt, [])),
};

self.onmessage = async (ev) => {
  const { id, type, ...args } = ev.data;
  try {
    const result = await handlers[type](args);
    self.postMessage({ id, ok: true, result });
  } catch (e) {
    const kind = e instanceof ChoiceError ? 'choice' : e instanceof SceneError ? 'scene' : 'engine';
    self.postMessage({ id, ok: false, error: e.message || String(e), kind });
  }
};
