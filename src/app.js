import './version.js';
import { html, render, useState, useEffect, useMemo, useRef } from './vendor/preact-htm.js';
import { CardDB } from './core/db.js';
import { emptyScene, emptyPlayer } from './core/scenario.js';
import { engine, store, encodeScene, decodeScene, Card, TY, isExtraType, typeLine, stats, edisonTags, I } from './ui.js';
import { options, play, playLog } from './options.js';
import { HomeScreen, OptionsScreen } from './home.js';

const L = { DECK: 0x01, HAND: 0x02, MZONE: 0x04, SZONE: 0x08, GRAVE: 0x10, REMOVED: 0x20, EXTRA: 0x40 };
const PH = [[0x01, 'DP'], [0x02, 'SP'], [0x04, 'M1'], [0x08, 'BP'], ['ds', 'DS'], [0x100, 'M2'], [0x200, 'EP']];
const MULTI = new Set(['cards', 'tribute', 'sum', 'place', 'disfield', 'counter', 'sort', 'race', 'attribute']);
const key = (l) => l && `${l.con}:${l.loc}:${l.seq}`;
const codeOf = (x) => (typeof x === 'object' ? x.code : x);
// Where a card on the board comes from in the starting scene, as [list, index], or null.
function findInScene(scene, r) {
  if (!scene || !r || r.player === undefined) return null;
  const P = scene.players[r.player];
  if (r.loc === L.MZONE) { const i = P.monsters.findIndex((m) => m.zone === r.seq && m.code === r.code); return i >= 0 ? ['monsters', i] : null; }
  if (r.loc === L.SZONE && r.seq === 5) return P.field && P.field.code === r.code ? ['field', 0] : null;
  if (r.loc === L.SZONE) { const i = P.st.findIndex((x) => x.zone === r.seq && x.code === r.code); return i >= 0 ? ['st', i] : null; }
  const list = { [L.HAND]: 'hand', [L.GRAVE]: 'grave', [L.REMOVED]: 'banished', [L.EXTRA]: 'extra' }[r.loc];
  if (!list) return null;
  const i = P[list].findIndex((x) => codeOf(x) === r.code);
  return i >= 0 ? [list, i] : null;
}

// The installed app is often resumed, not reopened, and then it keeps running the old code.
// So at every return to the app we read the version on the site and offer to reload if it is newer.
const VERSION = self.EDISON_VERSION;
const verNum = (v) => +v.replace(/\D/g, '');
async function siteVersion() {
  const res = await fetch(new URL('version.js', import.meta.url), { cache: 'no-cache' });
  const m = res.ok && (await res.text()).match(/EDISON_VERSION = '(v\.\d+)'/);
  return m ? m[1] : null;
}
function useUpdate() {
  const [newer, setNewer] = useState(null);
  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      siteVersion().then((v) => { if (v && verNum(v) > verNum(VERSION)) setNewer(v); }).catch(() => { /* offline */ });
    };
    check();
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  }, []);
  return newer;
}

function useWide() {
  const q = useMemo(() => window.matchMedia('(min-width: 900px)'), []);
  const [wide, setWide] = useState(q.matches);
  useEffect(() => { const f = () => setWide(q.matches); q.addEventListener('change', f); return () => q.removeEventListener('change', f); }, []);
  return wide;
}

// =====================================================================================
function App() {
  const [db, setDb] = useState(null);
  const [engineReady, setEngineReady] = useState(false);
  const [fatal, setFatal] = useState('');
  const [screen, setScreen] = useState(() => (options().home && !location.hash.startsWith('#s=') ? 'home' : 'scena')); // a shared link opens its scene
  const [prev, setPrev] = useState('home');
  const [scene, setScene0] = useState(() => store.get('scene', emptyScene()));
  const [sim, setSim] = useState(null);
  const [session, setSession] = useState(() => store.get('session', null));
  const [sheet, setSheet] = useState(null);
  const [side, setSide] = useState(null);
  const [toast, setToast] = useState(null);
  const [busy, setBusy] = useState(false);
  const wide = useWide();
  const newer = useUpdate();

  const setScene = (s) => { setScene0(s); store.set('scene', s); };
  const say = (text, ok = false) => { setToast({ text, ok }); clearTimeout(say.t); say.t = setTimeout(() => setToast(null), 4200); };
  const go = (s) => { setPrev(screen); setScreen(s); setSheet(null); window.scrollTo(0, 0); };

  useEffect(() => {
    const base = new URL('../data/', import.meta.url);
    Promise.all([fetch(new URL('cards.json', base)).then((r) => r.json()), fetch(new URL('strings.json', base)).then((r) => r.json())])
      .then(([cards, strings]) => setDb(new CardDB(cards, {}, strings)))
      .catch((e) => setFatal('Non riesco a caricare le carte: ' + e.message));
    engine('init').then(() => setEngineReady(true)).catch((e) => setFatal('Il motore delle regole non parte: ' + e.message));
    const m = location.hash.match(/^#s=(.+)$/);
    if (m) decodeScene(m[1]).then((s) => { setScene({ ...emptyScene(), ...s }); history.replaceState(null, '', location.pathname); say('Scena ricevuta: controllala e avvia la simulazione.', true); })
      .catch(() => say('Il link della scena non è valido.'));
  }, []);

  const keep = (st, sc) => { setSim(st); const s = { scene: sc, responses: st.responses }; setSession(s); store.set('session', s); };
  const run = async (fn) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (e) { say(e.message); } finally { setBusy(false); }
  };
  const startSim = () => run(async () => { const st = await engine('start', { scene }); keep(st, scene); setSide(null); play('start'); go('campo'); });
  const resume = () => run(async () => {
    if (!sim) { const st = await engine('start', { scene: session.scene, responses: session.responses }); keep(st, session.scene); }
    go('campo');
  });
  const choose = (answer) => run(async () => { const seen = sim.log.length, st = await engine('choose', { answer }); playLog(st.log.slice(seen)); keep(st, session.scene); setSheet(null); });
  const undo = () => run(async () => { const st = await engine('undo', { count: 1 }); keep(st, session.scene); });
  const removeFromScene = (r) => run(async () => {
    const path = findInScene(session?.scene, r);
    if (!path) { say('Questa carta non era nella scena di partenza, quindi non posso toglierla.'); return; }
    const s2 = structuredClone(session.scene), P = s2.players[r.player];
    if (path[0] === 'field') P.field = null; else P[path[0]].splice(path[1], 1);
    const res = await engine('restage', { scene: s2 });
    setScene(s2); keep(res.state, s2); setSheet(null); setSide(null);
    say(res.kept ? `Ho tolto ${db.name(r.code)} e rigiocato le stesse scelte.` : `Ho tolto ${db.name(r.code)}. Le scelte fatte non erano più possibili: la simulazione riparte dall'inizio.`, true);
  });
  const openCard = (ref) => { if (wide) setSide(ref); else setSheet({ type: 'card', ref }); };
  const openWhy = (ref) => run(async () => { const data = await engine('explain', { ref, info: ref.info || null }); setSheet({ type: 'why', data, ref }); });
  const askWhyCan = (index) => engine('whyCan', { index });
  const share = (sc = scene) => run(async () => {
    const url = `${location.origin}${location.pathname}#s=${await encodeScene(sc)}`;
    if (navigator.share) { try { await navigator.share({ title: 'Scena Edison', url }); return; } catch { /* cancelled */ } }
    await navigator.clipboard.writeText(url); say('Link copiato: mandalo a chi vuoi.', true);
  });

  if (fatal) return html`<div class="app"><div class="loading"><p>${fatal}</p><button class="btn" onClick=${() => location.reload()}>Riprova</button></div></div>`;
  if (!db && screen !== 'home' && screen !== 'opzioni') return html`<div class="app"><div class="loading"><div class="spin"></div><p>Carico le carte…</p></div></div>`;

  const common = { db, say, go, openCard, openWhy, askWhyCan, busy };
  let body;
  if (screen === 'home') body = html`<${HomeScreen} ...${common} resume=${session ? resume : null} ready=${engineReady && !!db} version=${VERSION} />`;
  else if (screen === 'opzioni') body = html`<${OptionsScreen} back=${() => go(prev)} />`;
  else if (screen === 'scena') body = html`<${SceneScreen} ...${common} scene=${scene} setScene=${setScene} start=${startSim} resume=${session ? resume : null} ready=${engineReady} share=${share} />`;
  else if (screen === 'campo' && sim) body = html`<${FieldScreen} ...${common} sim=${sim} choose=${choose} undo=${undo} />`;
  else if (screen === 'log' && sim) body = html`<${LogScreen} ...${common} sim=${sim} back=${() => go('campo')} scene=${session?.scene} />`;
  else if (screen === 'calc') body = html`<${CalcScreen} back=${() => go(prev)} />`;
  else if (screen === 'salvate') body = html`<${SavedScreen} ...${common} back=${() => go(prev)} scene=${scene} setScene=${setScene} share=${share} />`;
  else body = html`<${SceneScreen} ...${common} scene=${scene} setScene=${setScene} start=${startSim} resume=${session ? resume : null} ready=${engineReady} share=${share} />`;

  const inSim = screen === 'campo' || screen === 'log';
  const remover = (r) => (inSim && findInScene(session?.scene, r) ? () => removeFromScene(r) : null);
  const showSide = wide && screen !== 'home' && screen !== 'opzioni';
  const panel = html`<${CardInfo} db=${db} r=${side} sim=${inSim ? sim : null} choose=${choose} openWhy=${openWhy} askWhyCan=${askWhyCan} onRemove=${remover(side)} />`;
  return html`
    <div class=${showSide ? 'wide' : ''}>
      <div class="shell">
        ${showSide && html`<aside class="side" aria-label="Carta selezionata">${side ? panel : html`<p class="empty">Tocca una carta per vederla qui in grande, con il testo e quello che puoi farci.</p>`}</aside>`}
        <div class="app">${newer && html`<div class="update" role="status"><span>C'è la versione ${newer}</span><button class="btn small" onClick=${() => location.reload()}>Aggiorna</button></div>`}${body}</div>
      </div>
      ${sheet && html`<div class="veil" onClick=${(e) => { if (e.target === e.currentTarget) setSheet(null); }}>
        <section class="sheet" role="dialog" aria-modal="true">
          <div class="grab" aria-hidden="true"></div>
          ${sheet.type === 'card' && html`<${CardInfo} db=${db} r=${sheet.ref} sim=${inSim ? sim : null} choose=${choose} openWhy=${openWhy} askWhyCan=${askWhyCan} onRemove=${remover(sheet.ref)} close=${() => setSheet(null)} />`}
          ${sheet.type === 'why' && html`<${WhyInfo} db=${db} data=${sheet.data} close=${() => setSheet(null)} />`}
          ${sheet.type === 'custom' && sheet.render(() => setSheet(null))}
        </section>
      </div>`}
      ${toast && html`<div class=${`toast ${toast.ok ? 'ok' : ''}`} role="status">${toast.text}</div>`}
    </div>`;
}

// =====================================================================================
// Scene editor
const ZONES = [
  ['hand', 'Mano'], ['monsters', 'Mostri'], ['st', 'Magie e Trappole'], ['field', 'Terreno'], ['grave', 'Cimitero'],
  ['banished', 'Banditi'], ['extra', 'Extra Deck'], ['deck', 'Deck'],
];
function placesFor(c) {
  const t = c.type, out = [];
  if (t & TY.MONSTER) {
    if (isExtraType(t)) out.push(['extra', 'Extra Deck']); else out.push(['hand', 'Mano']);
    out.push(['m:atk', 'Mostro in Attacco'], ['m:def', 'Mostro in Difesa']);
    if (!isExtraType(t)) out.push(['m:set', 'Mostro coperto']);
  } else {
    out.push(['hand', 'Mano']);
    if (t & TY.FIELD) out.push(['field:up', 'Zona Terreno, scoperta'], ['field:down', 'Zona Terreno, coperta']);
    else out.push(['st:down', 'Settata (coperta)'], ['st:up', 'Scoperta sul campo']);
  }
  out.push(['grave', 'Cimitero'], ['banished', 'Banditi']);
  if (!isExtraType(t)) out.push(['deck', 'Deck (in cima)']);
  return out;
}

function SceneScreen({ db, scene, setScene, start, resume, ready, share, go, openCard, say, busy }) {
  const [tab, setTab] = useState(0);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState(null); // card waiting for a destination
  const [edit, setEdit] = useState(null); // {list, index}
  const results = useMemo(() => (q.trim().length >= 2 ? db.search(q, 12) : []), [q]);
  const P = scene.players[tab];
  const upd = (fn) => { const s = structuredClone(scene); fn(s.players[tab], s); setScene(s); };
  const free = (list) => [0, 1, 2, 3, 4].find((z) => !list.some((x) => x.zone === z));

  const place = (dest) => {
    const code = picked.code;
    const [where, mode] = dest.split(':');
    let ok = true;
    upd((p) => {
      if (where === 'm') { const z = free(p.monsters); if (z === undefined) { ok = false; return; } p.monsters.push({ code, zone: z, pos: mode }); }
      else if (where === 'st') { const z = free(p.st); if (z === undefined) { ok = false; return; } p.st.push({ code, zone: z, faceup: mode === 'up' }); }
      else if (where === 'field') p.field = { code, faceup: mode === 'up' };
      else if (where === 'deck') p.deck.unshift(code);
      else p[where].push(code);
    });
    if (!ok) say('Le 5 zone sono già occupate.');
    setPicked(null); setQ('');
  };

  const items = (k) => {
    if (k === 'field') return P.field ? [{ code: P.field.code, down: !P.field.faceup, path: ['field'] }] : [];
    if (k === 'monsters') return [...P.monsters].sort((a, b) => a.zone - b.zone).map((m) => ({ code: m.code, down: m.pos === 'set', def: m.pos !== 'atk', path: ['monsters', P.monsters.indexOf(m)], z: m.zone }));
    if (k === 'st') return [...P.st].sort((a, b) => a.zone - b.zone).map((s) => ({ code: s.code, down: !s.faceup, path: ['st', P.st.indexOf(s)], z: s.zone }));
    return P[k].map((code, i) => ({ code: typeof code === 'object' ? code.code : code, path: [k, i] }));
  };

  return html`
    <header class="pad stack" style="padding-top:18px">
      <div class="row" style="justify-content:space-between">
        <div><h1 style="font-size:22px;white-space:nowrap">Prepara la scena</h1><span class="ver">Edison · ${VERSION}</span></div>
        <div class="row">
          <button class="icon box" aria-label="Pagina iniziale" onClick=${() => go('home')}>${I.home()}</button>
          <button class="icon box" aria-label="Scene salvate" onClick=${() => go('salvate')}>${I.folder()}</button>
          <button class="icon box" aria-label="Calcolatore Life Point" onClick=${() => go('calc')}>${I.calc()}</button>
        </div>
      </div>
      <div class=${`seg ${tab ? 'p2' : ''}`} role="tablist">
        ${[0, 1].map((p) => html`<button role="tab" aria-selected=${tab === p} class=${tab === p ? 'on' : ''} onClick=${() => setTab(p)}>Giocatore ${p + 1}${p === 0 ? ' (tu)' : ''}</button>`)}
      </div>
      <div class="grid3">
        <label class="f">Turno di
          <select class="inp" value=${scene.turn} onChange=${(e) => upd((_, s) => { s.turn = +e.target.value; })}>
            <option value="0">G1 (tu)</option><option value="1">G2</option>
          </select>
        </label>
        <label class="f">Fase
          <select class="inp" value=${scene.phase || 'm1'} onChange=${(e) => upd((_, s) => { s.phase = e.target.value; })}>
            <option value="dp">Draw</option><option value="sp">Standby</option><option value="m1">Main 1</option>
            <option value="bp">Battle</option><option value="ds">Damage Step</option><option value="ep">End</option>
          </select>
        </label>
        <label class="f">LP di G${tab + 1}
          <input class="inp" inputmode="numeric" value=${P.lp} onInput=${(e) => upd((p) => { p.lp = Math.max(1, parseInt(e.target.value.replace(/\D/g, '') || '0', 10)); })} />
        </label>
      </div>
      ${scene.phase === 'ds' && html`<${AttackPicker} db=${db} scene=${scene} upd=${upd} />`}
      <p class="small muted" style="margin:0">La simulazione parte dalla fase scelta. Se lì non c'è niente da decidere, va avanti fino alla prima scelta.</p>
    </header>

    <main class="pad stack" style="padding-top:0">
      <div class="search">
        ${I.search()}
        <input placeholder="Aggiungi una carta (italiano o inglese)" value=${q} onInput=${(e) => setQ(e.target.value)} aria-label="Cerca una carta" />
        ${q && html`<button class="icon" style="width:32px;height:32px" aria-label="Cancella" onClick=${() => setQ('')}>${I.close()}</button>`}
      </div>
      ${results.length > 0 && html`<div class="results">
        ${results.map((c) => html`<button class="res" onClick=${() => setPicked(c)}>
          <${Card} db=${db} code=${c.code} w=${36} h=${52} />
          <span class="i"><b>${db.name(c.code)}</b><span>${c.name_it && c.name_it !== c.name_en ? c.name_en + ' · ' : ''}${typeLine(db, c.code).split(' · ')[0]}</span></span>
          ${c.limit < 3 && html`<span class=${`tag ${c.limit === 0 ? 'bad' : 'warn'}`}>${['Proibita', 'Lim. 1', 'Semi 2'][c.limit]}</span>`}
        </button>`)}
      </div>`}
      ${q.trim().length >= 2 && !results.length && html`<p class="small muted" style="margin:0">Nessuna carta trovata. Prova con il nome in inglese o in italiano.</p>`}

      <section class="zones" aria-label=${`Carte di G${tab + 1}`}>
        ${ZONES.map(([k, label]) => {
          const list = items(k);
          return html`<div class="zl">
            <span class="k">${label}</span>
            <span class="v">
              ${list.map((it) => html`<div class="minibox">
                <button class="mini" onClick=${() => setEdit(it.path)}>
                  <${Card} db=${db} code=${it.code} w=${48} h=${70} down=${it.down} fs=${7} />
                  <span>${it.z !== undefined ? `${it.z + 1} · ` : ''}${db.name(it.code)}</span>
                </button>
                <button class="rm" aria-label=${`Togli ${db.name(it.code)}`} onClick=${() => { upd((p) => { if (it.path[0] === 'field') p.field = null; else p[it.path[0]].splice(it.path[1], 1); }); say(`Tolta ${db.name(it.code)}.`, true); }}>−</button>
              </div>`)}
              ${k === 'deck' && html`<span class="stepper small muted">
                <button aria-label="Meno carte generiche" onClick=${() => upd((p) => { p.filler = Math.max(0, (p.filler || 0) - 5); })}>−</button>
                ${P.filler || 0} carte generiche
                <button aria-label="Più carte generiche" onClick=${() => upd((p) => { p.filler = Math.min(40, (p.filler || 0) + 5); })}>+</button>
              </span>`}
              ${!list.length && k !== 'deck' && html`<span class="small muted" style="padding-top:4px">Vuoto</span>`}
            </span>
          </div>`;
        })}
      </section>

      <div class="note"><span style="flex:none;color:var(--acc)">${I.info()}</span>
        <span>Le carte con errata usano il testo del 2010. Le carte proibite in Edison restano utilizzabili, con un avviso.</span></div>
      <div class="grid2">
        <button class="btn" onClick=${() => share()}>${I.share()} Condividi</button>
        <button class="btn" onClick=${() => {
          const name = prompt('Nome della scena', scene.title || ''); if (name === null) return;
          const s = { ...scene, title: name }; setScene(s);
          const saved = store.get('saved', []); saved.unshift({ name: name || 'Scena senza nome', scene: s, at: Date.now() }); store.set('saved', saved.slice(0, 100));
          say('Scena salvata.', true);
        }}>Salva</button>
      </div>
    </main>
    <footer class="pad stack" style="position:sticky;bottom:0;z-index:4;background:linear-gradient(transparent,var(--bg) 18%);padding-top:18px">
      <button class="btn primary" disabled=${!ready || busy} onClick=${start}>${ready ? 'Avvia la simulazione' : 'Preparo il motore…'}</button>
      ${resume && html`<button class="btn ghost" disabled=${!ready || busy} onClick=${resume}>Riprendi l'ultima simulazione</button>`}
      <button class="btn ghost danger" onClick=${() => { if (confirm('Svuotare la scena?')) setScene(emptyScene()); }}>Svuota la scena</button>
    </footer>

    ${picked && html`<${Sheet} close=${() => setPicked(null)}>
      <div class="row" style="gap:12px;align-items:flex-start">
        <${Card} db=${db} code=${picked.code} w=${64} h=${93} />
        <div class="stack" style="gap:4px"><h2 style="font-size:18px">${db.name(picked.code)}</h2><span class="small muted">${typeLine(db, picked.code)}</span>
          <span class="small muted">Dove la metti, per G${tab + 1}?</span></div>
      </div>
      <div class="grid2">${placesFor(picked).map(([d, label]) => html`<button class="btn" onClick=${() => place(d)}>${label}</button>`)}</div>
    </${Sheet}>`}

    ${edit && html`<${EditSheet} db=${db} P=${P} path=${edit} upd=${upd} close=${() => setEdit(null)} openCard=${openCard} />`}
  `;
}

function EditSheet({ db, P, path, upd, close, openCard }) {
  const [k, i] = path;
  const entry = k === 'field' ? P.field : P[k][i];
  if (!entry) return null;
  const code = typeof entry === 'object' ? entry.code : entry;
  const remove = () => { upd((p) => { if (k === 'field') p.field = null; else p[k].splice(i, 1); }); close(); };
  const set = (fn) => upd((p) => fn(k === 'field' ? p.field : p[k][i], p));
  const list = k === 'monsters' ? P.monsters : k === 'st' ? P.st : null;
  return html`<${Sheet} close=${close}>
    <div class="row" style="gap:12px;align-items:flex-start">
      <${Card} db=${db} code=${code} w=${64} h=${93} />
      <div class="stack" style="gap:4px"><h2 style="font-size:18px">${db.name(code)}</h2><span class="small muted">${typeLine(db, code)}</span></div>
    </div>
    ${k === 'monsters' && html`<div class="seg">${[['atk', 'Attacco'], ['def', 'Difesa'], ['set', 'Coperto']].map(([v, l]) => html`<button class=${entry.pos === v ? 'on' : ''} onClick=${() => set((e) => { e.pos = v; })}>${l}</button>`)}</div>`}
    ${(k === 'st' || k === 'field') && html`<div class="seg">${[[false, 'Coperta'], [true, 'Scoperta']].map(([v, l]) => html`<button class=${!!entry.faceup === v ? 'on' : ''} onClick=${() => set((e) => { e.faceup = v; })}>${l}</button>`)}</div>`}
    ${list && html`<div><p class="small muted" style="margin:0 0 6px">Zona</p><div class="seg">${[0, 1, 2, 3, 4].map((z) => {
      const taken = list.some((x, j) => x.zone === z && x !== entry);
      return html`<button class=${entry.zone === z ? 'on' : ''} disabled=${taken} style=${taken ? 'opacity:.35' : ''} onClick=${() => set((e) => { e.zone = z; })}>${z + 1}</button>`;
    })}</div></div>`}
    ${k === 'st' && db.get(code)?.type & TY.EQUIP && entry.faceup && html`<${EquipPicker} db=${db} entry=${entry} set=${set} />`}
    <div class="grid2">
      <button class="btn" onClick=${() => { close(); openCard({ code }); }}>Leggi la carta</button>
      <button class="btn danger" onClick=${remove}>Rimuovi</button>
    </div>
  </${Sheet}>`;
}

function AttackPicker({ db, scene, upd }) {
  const me = scene.players[scene.turn], opp = scene.players[1 - scene.turn], a = scene.attack || {};
  const label = (m) => `${m.zone + 1} · ${db.name(m.code)}`;
  return html`<div class="grid2">
    <label class="f">Attacca (G${scene.turn + 1})
      <select class="inp" value=${a.zone ?? ''} onChange=${(e) => upd((_, s) => { s.attack = { ...(s.attack || {}), zone: e.target.value === '' ? undefined : +e.target.value }; })}>
        <option value="">Scegli…</option>${[...me.monsters].sort((x, y) => x.zone - y.zone).map((m) => html`<option value=${m.zone}>${label(m)}</option>`)}
      </select></label>
    <label class="f">Attaccato (G${2 - scene.turn})
      <select class="inp" value=${opp.monsters.length ? a.target ?? '' : 'direct'} onChange=${(e) => upd((_, s) => { s.attack = { ...(s.attack || {}), target: e.target.value === '' ? undefined : +e.target.value }; })}>
        ${opp.monsters.length ? html`<option value="">Scegli…</option>` : html`<option value="direct">Attacco diretto</option>`}
        ${[...opp.monsters].sort((x, y) => x.zone - y.zone).map((m) => html`<option value=${m.zone}>${label(m)}</option>`)}
      </select></label>
  </div>`;
}

function EquipPicker({ db, entry, set }) {
  // equips only to the same player's monsters here; enough for most rulings
  return html`<p class="small muted" style="margin:0">Equipaggiamento: per ora si collega a un tuo mostro, zona:
    <span class="seg" style="margin-top:6px">${[null, 0, 1, 2, 3, 4].map((z) => html`<button class=${(entry.equip?.zone ?? null) === z ? 'on' : ''}
      onClick=${() => set((e) => { e.equip = z === null ? undefined : { side: 0, zone: z }; })}>${z === null ? 'Nessuno' : z + 1}</button>`)}</span></p>`;
}

function Sheet({ close, children }) {
  return html`<div class="veil" onClick=${(e) => { if (e.target === e.currentTarget) close(); }}>
    <section class="sheet" role="dialog" aria-modal="true"><div class="grab" aria-hidden="true"></div>${children}
      <button class="btn ghost" onClick=${close}>Chiudi</button></section></div>`;
}

// =====================================================================================
// Field
function FieldScreen({ db, sim, choose, undo, go, openCard, openWhy, askWhyCan, busy }) {
  const d = sim.decision;
  const [sel, setSel] = useState([]);
  useEffect(() => setSel([]), [sim]);
  const hl = useMemo(() => {
    const m = new Map();
    if (d) d.options.forEach((o, i) => { if (o.loc) { const k = key(o.loc); m.set(k, [...(m.get(k) || []), i]); } });
    return m;
  }, [sim]);
  const chainAt = useMemo(() => {
    const m = new Map();
    sim.chain.forEach((c) => { if (c.loc) m.set(key(c.loc), c); });
    return m;
  }, [sim]);
  const multi = d && MULTI.has(d.kind);
  const B = sim.board;
  const inDS = (sim.step || '').startsWith('ds');
  const phaseOn = (bits) => (bits === 'ds' ? inDS : bits === 0x08 ? sim.phase === 0x08 && !inDS : (sim.phase & bits) !== 0);

  const tapZone = (player, loc, seq, info) => {
    const k = key({ con: player, loc, seq });
    if (multi && hl.has(k)) { const idx = hl.get(k)[0]; setSel((s) => (s.includes(idx) && d.kind !== 'counter' ? s.filter((x) => x !== idx) : [...s, idx])); return; }
    if (info) openCard({ code: info.code, player, loc, seq, info });
  };
  const zone = (player, loc, seq, info, opts = {}) => {
    const k = key({ con: player, loc, seq }), mine = hl.get(k), link = chainAt.get(k);
    const picked = multi && mine && sel.includes(mine[0]);
    const showWhy = !!(info && d && (d.kind === 'chain' || d.kind === 'idle' || d.kind === 'battle') && d.player === player && loc === L.SZONE && !mine && (info.pos & 0xa));
    const delta = info && info.atk !== undefined && info.baseAtk !== undefined && opts.monster && !(info.pos & 0xa) ? info.atk - info.baseAtk : 0;
    return html`<div class=${`zone tap ${mine && multi && !info ? 'hlz' : ''}`} onClick=${() => tapZone(player, loc, seq, info)}>
      ${info ? html`<${Card} db=${db} code=${info.code} down=${!!(info.pos & 0xa)} def=${opts.monster && !!(info.pos & 0xc)} cls=${(mine || picked) ? 'hl' : ''} />` : html`<span class="lab">${opts.label || ''}</span>`}
      ${link && html`<span class=${`cl ${link.status ? 'neg' : ''}`}>C${link.chain}</span>`}
      ${info && opts.monster && !(info.pos & 0xa) && html`<span class=${`stat ${delta > 0 ? 'up' : delta < 0 ? 'down' : ''}`}>${info.atk}/${info.def}</span>`}
      ${showWhy && html`<button class="why" aria-label=${`Perché ${db.name(info.code)} non è attivabile?`} onClick=${(e) => { e.stopPropagation(); openWhy({ code: info.code, player, loc, seq, info }); }}>?</button>`}
    </div>`;
  };
  const pile = (player, loc, list, label) => {
    const top = list[list.length - 1], k = `${player}:${loc}`;
    const any = d && d.options.some((o) => o.loc && o.loc.con === player && o.loc.loc === loc);
    return html`<div class=${`zone tap ${any ? 'hlz' : ''}`} onClick=${() => openPile(player, loc, list, label)}>
      ${top ? html`<${Card} db=${db} code=${top.code} />` : html`<span class="lab">${label}</span>`}
      ${list.length > 0 && html`<span class="cnt">${list.length}</span>`}
    </div>`;
  };
  const [pileView, setPile] = useState(null);
  const openPile = (player, loc, list, label) => setPile({ player, loc, list, label });
  const deckZone = (n) => html`<div class="zone">${n ? html`<${Card} back=${true} />` : html`<span class="lab">Deck</span>`}${n > 0 && html`<span class="cnt">${n}</span>`}</div>`;
  const extraZone = (player) => { const n = B[player].extra.length, any = d && d.options.some((o) => o.loc && o.loc.con === player && o.loc.loc === L.EXTRA);
    return html`<div class=${`zone tap ${any ? 'hlz' : ''}`} onClick=${() => openPile(player, L.EXTRA, B[player].extra, 'Extra Deck')}>${n ? html`<${Card} back=${true} />` : html`<span class="lab">Extra</span>`}${n > 0 && html`<span class="cnt">${n}</span>`}</div>`; };
  const fieldZone = (player, info) => zone(player, L.SZONE, 5, info, { label: 'Terreno' });
  const handRow = (player, cls) => html`<div class=${`hand ${cls}`} aria-label=${`Mano di G${player + 1}`}>
    ${B[player].hand.map((c, i) => { const mine = hl.has(key({ con: player, loc: L.HAND, seq: i })); return html`<button onClick=${() => tapZone(player, L.HAND, i, c)} aria-label=${db.name(c.code)}>
      <${Card} db=${db} code=${c.code} cls=${mine ? 'hl' : ''} fs=${cls === 'me' ? 8 : 6} /></button>`; })}
    ${!B[player].hand.length && html`<span class="small muted" style="align-self:center">Mano vuota</span>`}
  </div>`;
  const pbar = (player) => {
    const p = B[player], start = 8000;
    return html`<div class="player">
      <span class=${`ava g${player + 1}`}>G${player + 1}</span>
      <div class="stack" style="gap:3px"><span class="lp">${p.lp}</span><span class="bar"><i style=${`width:${Math.min(100, (p.lp / start) * 100)}%;background:${player ? 'var(--p2)' : 'var(--p1)'}`}></i></span></div>
      <span style="flex:1"></span>
      <button class="btn ghost small" style="min-height:34px;padding:0 8px;font-size:12px" onClick=${() => openPile(player, L.REMOVED, p.banished, 'Banditi')}>Banditi ${p.banished.length}</button>
    </div>`;
  };
  const rev = (a) => [...a.keys()].reverse();

  return html`
    <header class="top">
      <button class="icon" aria-label="Torna alla scena" onClick=${() => go('scena')}>${I.back()}</button>
      <div class="grow"><span class="t1">${sim.stepMain || sim.phaseName}${sim.stepSub ? html`<span style="font-weight:500;color:var(--acc)">: ${sim.stepSub}</span>` : ''}</span><span class="t2">Turno di G${sim.turnPlayer + 1} · Edison · ${VERSION}</span></div>
      <button class="icon box" aria-label="Calcolatore Life Point" onClick=${() => go('calc')}>${I.calc()}</button>
      <button class="icon box" aria-label="Cosa è successo" onClick=${() => go('log')}>${I.history()}</button>
      <button class="icon box" aria-label="Annulla l'ultima scelta" disabled=${!sim.choices || busy} onClick=${undo}>${I.undo()}</button>
    </header>
    ${pbar(1)}
    ${handRow(1, 'opp')}
    <section class="mat" aria-label="Campo">
      <div class="zrow">${deckZone(B[1].deck)}${rev(B[1].st).map((z) => zone(1, L.SZONE, z, B[1].st[z]))}${extraZone(1)}</div>
      <div class="zrow">${pile(1, L.GRAVE, B[1].grave, 'Cimitero')}${rev(B[1].monsters).map((z) => zone(1, L.MZONE, z, B[1].monsters[z], { monster: true }))}${fieldZone(1, B[1].field)}</div>
      <div class="phases">${PH.map(([bits, l]) => html`<span class=${phaseOn(bits) ? 'on' : ''}>${l}</span>`)}</div>
      <div class="zrow">${fieldZone(0, B[0].field)}${B[0].monsters.map((m, z) => zone(0, L.MZONE, z, m, { monster: true }))}${pile(0, L.GRAVE, B[0].grave, 'Cimitero')}</div>
      <div class="zrow">${extraZone(0)}${B[0].st.map((c, z) => zone(0, L.SZONE, z, c))}${deckZone(B[0].deck)}</div>
    </section>
    ${pbar(0)}
    ${handRow(0, 'me')}
    <${DecisionPanel} db=${db} sim=${sim} choose=${choose} sel=${sel} setSel=${setSel} busy=${busy} go=${go} askWhyCan=${askWhyCan} />
    ${pileView && html`<${Sheet} close=${() => setPile(null)}>
      <h2 style="font-size:18px">${pileView.label} di G${pileView.player + 1}</h2>
      ${!pileView.list.length && html`<p class="muted">Vuoto.</p>`}
      <div class="row" style="flex-wrap:wrap;gap:8px">${pileView.list.map((c, i) => {
        const mine = hl.has(key({ con: pileView.player, loc: pileView.loc, seq: i }));
        return html`<button class="mini" onClick=${() => { setPile(null); tapZone(pileView.player, pileView.loc, i, c); }}><${Card} db=${db} code=${c.code} cls=${mine ? 'hl' : ''} w=${56} h=${82} /><span>${db.name(c.code)}</span></button>`;
      })}</div>
    </${Sheet}>`}
  `;
}

// An option with a "?" beside it: one tap opens a short sentence on why the card can be used now.
const canAsk = (o) => o.code > 0 && (o.action === 'activate' || o.action === 'spsummon');
function useWhyCan(sim, ask) {
  const [why, setWhy] = useState(null); // {index, text}
  const last = useRef(null);
  last.current = sim;
  useEffect(() => setWhy(null), [sim]);
  const toggle = async (index) => {
    if (why && why.index === index) { setWhy(null); return; }
    let text = null;
    try { text = await ask(index); } catch { /* the sentence below covers it */ }
    if (last.current === sim) setWhy({ index, text: text || 'Il motore la propone tra le azioni possibili in questo momento.' });
  };
  return [why, toggle];
}
function WhyOption({ index, label, why, toggle, children }) {
  const open = !!why && why.index === index;
  return html`<div class="ask"><div class="askrow">${children}
    <button class="btn askb" aria-expanded=${open} aria-label=${`Perché posso? ${label}`} onClick=${() => toggle(index)}>?</button></div>
    ${open && html`<p class="askt" role="status">${why.text}</p>`}</div>`;
}

function DecisionPanel({ db, sim, choose, sel, setSel, busy, go, askWhyCan }) {
  const d = sim.decision;
  const [q, setQ] = useState('');
  const [why, toggleWhy] = useWhyCan(sim, askWhyCan);
  if (!d) return html`<section class="panel"><h2 style="font-size:17px">Duello finito</h2><p class="muted" style="margin:0">${sim.result}</p>
    <button class="btn primary" onClick=${() => go('scena')}>Torna alla scena</button></section>`;
  const who = html`<span class=${`who ava g${d.player + 1}`} style="width:26px;height:26px;line-height:26px">G${d.player + 1}</span>`;
  const chain = sim.chain.length > 0 && html`<div class="chainlist">${sim.chain.map((c) => html`<span><b>C${c.chain}</b> ${db.name(c.code)} · G${c.player + 1}${c.status ? ` · ${c.status}` : ''}</span>`)}</div>`;
  const B = sim.board, bt = sim.battle;
  const cur = (x) => x && (x.loc.loc === 0x04 ? B[x.loc.con].monsters[x.loc.seq] : null);
  const fighter = (x, calcAtk) => { const c = cur(x); const atk = c && c.code === x.code ? c.atk : calcAtk; return html`<b>${db.name(x.code)}</b>${atk !== undefined && atk !== null ? html` <span class="muted">ATK ${atk}</span>` : ''}`; };
  const battle = bt && html`<div class="battle" aria-label="Battaglia in corso"><span class="small muted">${bt.calc ? 'Calcolo dei danni fatto' : 'Battaglia'}</span>
    <span>${fighter(bt.a, bt.calc?.a)} → ${bt.t ? fighter(bt.t, bt.calc?.t) : html`<b>attacco diretto</b>`}</span></div>`;
  const head = html`${battle}${chain}<div class="dtitle">${who}<div class="stack" style="gap:2px"><h2>${d.title}</h2>
    ${d.kind === 'chain' && d.empty && html`<span class="small muted">Nessuna carta attivabile adesso. Tocca il "?" su una carta per sapere perché.</span>`}</div></div>`;
  if (d.kind === 'announce_card') {
    const res = q.trim().length >= 2 ? db.search(q, 8) : [];
    return html`<section class="panel">${head}
      <div class="search">${I.search()}<input placeholder="Nome della carta da dichiarare" value=${q} onInput=${(e) => setQ(e.target.value)} /></div>
      <div class="results">${res.map((c) => html`<button class="res" onClick=${() => choose({ code: c.code })}><${Card} db=${db} code=${c.code} w=${36} h=${52} /><span class="i"><b>${db.name(c.code)}</b><span>${c.name_en}</span></span></button>`)}</div>
    </section>`;
  }
  if (MULTI.has(d.kind)) {
    const [lo, hi] = d.pick;
    const count = (i) => sel.filter((x) => x === i).length;
    const toggle = (i) => setSel((s) => (d.kind === 'counter' ? [...s, i] : s.includes(i) ? s.filter((x) => x !== i) : [...s, i]));
    const ok = sel.length >= lo && sel.length <= hi;
    return html`<section class="panel">${head}
      <span class="small muted">${d.kind === 'sort' ? 'Toccale nell\'ordine che vuoi.' : `Scegline ${lo === hi ? lo : `da ${lo} a ${hi}`}. Puoi toccarle anche sul campo.`}</span>
      <div class="stack" style="gap:6px">${d.options.map((o, i) => html`<button class=${`btn opt ${count(i) ? 'sel' : ''}`} onClick=${() => toggle(i)}>
        <span class="l"><span>${o.label}</span>${o.sub && html`<span class="s">${o.sub}</span>`}</span>
        <span class="small">${d.kind === 'sort' && sel.includes(i) ? sel.indexOf(i) + 1 : d.kind === 'counter' && count(i) ? `×${count(i)}` : count(i) ? I.check() : ''}</span></button>`)}</div>
      <div class="grid2">
        <button class="btn" onClick=${() => setSel([])}>Azzera</button>
        <button class="btn primary" disabled=${!ok || busy} onClick=${() => choose({ indices: sel })}>Conferma</button>
      </div>
      ${d.cancel && html`<button class="btn ghost" onClick=${() => choose({ cancel: true })}>Annulla</button>`}
    </section>`;
  }
  const option = (o, i) => html`<button class=${`btn opt ${o.action === 'activate' ? 'primary' : ''} ${o.action === 'pass' || o.action === 'phase' ? 'ghost' : ''}`} disabled=${busy} onClick=${() => choose({ index: i })}>
      <span class="l"><span>${o.label}</span>${o.sub && html`<span class="s">${o.sub}</span>`}</span></button>`;
  // "Use the effect of X?": the "?" goes beside the Yes button
  const asks = (o, i) => (d.kind === 'yesno' && d.code ? i === 0 : canAsk(o));
  return html`<section class="panel">${head}
    <div class="stack" style="gap:8px">${d.options.map((o, i) => (asks(o, i) ? html`<${WhyOption} index=${d.kind === 'yesno' ? null : i} label=${d.kind === 'yesno' ? d.title : o.label} why=${why} toggle=${toggleWhy}>${option(o, i)}</${WhyOption}>` : option(o, i)))}</div>
    ${d.cancel && html`<button class="btn ghost" onClick=${() => choose({ cancel: true })}>Annulla</button>`}
  </section>`;
}

// =====================================================================================
// Card detail (sheet on phones, side panel on wide screens)
function CardInfo({ db, r, sim, choose, openWhy, askWhyCan, close, onRemove }) {
  const [why, toggleWhy] = useWhyCan(sim, askWhyCan);
  const [lang, setLang] = useState(options().cardLang);
  useEffect(() => setLang(options().cardLang), [r?.code]);
  if (!r) return null;
  const code = r.code, c = db.get(code);
  const hasIt = !!(c?.name_it && (c.text_it || !c.preerrata));
  const d = sim?.decision;
  const acts = d && r.loc ? d.options.map((o, i) => [o, i]).filter(([o]) => o.loc && o.code === code && o.loc.con === r.player && o.loc.loc === r.loc && o.loc.seq === r.seq) : [];
  const info = r.info;
  const text = lang === 'it' && c?.text_it ? c.text_it : c?.text_en || '';
  return html`<div class="stack" style="gap:14px">
    <div class="row" style="gap:14px;align-items:flex-start">
      <${Card} db=${db} code=${code} w=${150} h=${218} big=${true} fs=${10} />
      <div class="stack" style="flex:1;min-width:0;gap:8px">
        <div class="row" style="justify-content:space-between;align-items:flex-start">
          <h1 style="font-size:19px;line-height:1.2">${db.name(code, lang)}</h1>
          ${close && html`<button class="icon" style="width:36px;height:36px" aria-label="Chiudi" onClick=${close}>${I.close()}</button>`}
        </div>
        <div class="lang" role="group" aria-label="Lingua della carta">
          <button class=${lang === 'it' ? 'on' : ''} disabled=${!hasIt} onClick=${() => setLang('it')}>IT</button>
          <button class=${lang === 'en' ? 'on' : ''} onClick=${() => setLang('en')}>EN</button>
        </div>
        <span class="small muted">${typeLine(db, code)}</span>
        ${c && (c.type & TY.MONSTER) ? html`<span class="small">${info && info.atk !== undefined && !(info.pos & 0xa) ? `ATK ${info.atk} / DEF ${info.def}${info.atk !== info.baseAtk || info.def !== info.baseDef ? ` (originali ${info.baseAtk}/${info.baseDef})` : ''}` : stats(db, code)}</span>` : ''}
        <div class="row" style="flex-wrap:wrap;gap:6px">${edisonTags(db, code).map(([k, t]) => html`<span class=${`tag ${k}`}>${t}</span>`)}</div>
      </div>
    </div>
    <div class="box"><h3>Testo${c?.preerrata ? ' del 2010' : ''}${lang === 'it' && !c?.text_it ? ' (solo in inglese)' : ''}</h3><p class="txt">${text}</p></div>
    ${sim && r.loc && html`<div class="stack" style="gap:8px">
      ${acts.length > 0 && html`<h3 class="small muted" style="font:600 12px Inter">Adesso puoi</h3>`}
      ${acts.map(([o, i]) => { const b = html`<button class="btn opt primary" onClick=${() => choose({ index: i })}><span class="l"><span>${o.label}</span>${o.sub && html`<span class="s">${o.sub}</span>`}</span></button>`;
        return canAsk(o) ? html`<${WhyOption} index=${i} label=${o.label} why=${why} toggle=${toggleWhy}>${b}</${WhyOption}>` : b; })}
      ${!acts.some(([o]) => o.action === 'activate' || o.action === 'spsummon') && d && !(c && (c.type & TY.MONSTER) && (c.type & TY.NORMAL)) && html`<button class="btn opt" onClick=${() => openWhy(r)}><span>${c && (c.type & TY.MONSTER) ? 'Perché non posso usarla?' : 'Perché non posso attivarla?'}</span><span style="color:var(--acc)">›</span></button>`}
    ${onRemove && html`<button class="btn ghost danger" onClick=${onRemove}>Togli dalla scena</button>`}
    </div>`}
  </div>`;
}

function WhyInfo({ db, data, close }) {
  return html`<div class="stack" style="gap:14px">
    <div class="row" style="gap:12px">
      <${Card} db=${db} code=${data.code} w=${56} h=${82} down=${!data.can} />
      <h1 style="font-size:20px;line-height:1.25">${data.title}</h1>
    </div>
    ${data.reasons.map((r) => html`<div class="box">
      ${r.code ? html`<div class="row" style="gap:10px;align-items:flex-start"><${Card} db=${db} code=${r.code} w=${44} h=${64} /><p class="txt">${r.text}</p></div>` : html`<p class="txt">${r.text}</p>`}
      ${r.cardText && html`<p class="small muted" style="margin:0;line-height:1.5;white-space:pre-line">${r.cardText}</p>`}
      ${r.rule && html`<span><span class="tag blue">${r.rule}</span></span>`}</div>`)}
    ${data.alt.length > 0 && html`<div class="stack" style="gap:6px"><h3 class="small muted" style="font:600 12px Inter">Cosa puoi fare invece</h3>
      ${data.alt.map((a) => html`<div class="btn opt" style="cursor:default">${a}</div>`)}</div>`}
    <p class="small muted" style="margin:0">Il motore applica il testo della carta e le regole Edison: le spiegazioni coprono i casi più comuni.</p>
    <button class="btn" onClick=${close}>Torna al campo</button>
  </div>`;
}

// =====================================================================================
function LogScreen({ db, sim, back, scene }) {
  const notes = useMemo(() => {
    const codes = new Set();
    for (const p of scene?.players || []) for (const k of ['hand', 'deck', 'extra', 'grave', 'banished']) p[k].forEach((x) => codes.add(typeof x === 'object' ? x.code : x));
    for (const p of scene?.players || []) { p.monsters.forEach((m) => codes.add(m.code)); p.st.forEach((s) => codes.add(s.code)); if (p.field) codes.add(p.field.code); }
    return [...codes].map((c) => db.get(c)).filter((c) => c && (c.preerrata || c.limit < 3 || c.pool === 'not_legal'));
  }, [scene]);
  return html`
    <header class="top"><button class="icon" aria-label="Torna al campo" onClick=${back}>${I.back()}</button>
      <div class="grow"><span class="t1">Cosa è successo</span><span class="t2">Ogni passaggio, in ordine</span></div></header>
    <main class="pad stack">
      <div class="log">${sim.log.map((l) => html`<div class=${`li k-${l.kind || 'x'}`}><span class="d"></span><span>${l.text}</span></div>`)}</div>
      ${notes.length > 0 && html`<div class="note" style="flex-direction:column"><b>Note Edison su queste carte</b>
        ${notes.map((c) => html`<span>${db.name(c.code)}: ${[c.preerrata && 'usa il testo del 2010 (prima dell\'errata)', c.limit < 3 && ['proibita', 'limitata', 'semi-limitata'][c.limit] + ' nella lista di marzo 2010', c.pool === 'not_legal' && 'uscita dopo aprile 2010, non legale in Edison'].filter(Boolean).join('; ')}.</span>`)}
      </div>`}
      <button class="btn" onClick=${back}>Torna al campo</button>
    </main>`;
}

// =====================================================================================
function CalcScreen({ back }) {
  const [s, set0] = useState(() => store.get('calc', { lp: [8000, 8000], sel: 0, input: '', sign: -1, log: [], undo: [], names: ['Giocatore 1', 'Giocatore 2'] }));
  const set = (patch) => { const n = { ...s, ...patch }; set0(n); store.set('calc', n); };
  const push = (lp, entry) => set({ lp, log: [entry, ...s.log].slice(0, 30), undo: [...s.undo, { lp: s.lp, log: s.log }].slice(-30), input: '' });
  const apply = () => {
    const n = parseInt(s.input, 10); if (!n) return;
    const before = s.lp[s.sel], after = Math.max(0, before + s.sign * n), lp = [...s.lp]; lp[s.sel] = after;
    push(lp, { who: s.names[s.sel], delta: (s.sign < 0 ? '−' : '+') + n, res: `${before} → ${after}`, up: s.sign > 0 });
  };
  const half = () => { const before = s.lp[s.sel], after = Math.ceil(before / 2), lp = [...s.lp]; lp[s.sel] = after; push(lp, { who: s.names[s.sel], delta: 'metà', res: `${before} → ${after}` }); };
  const key = (k) => { if (k === '⌫') set({ input: s.input.slice(0, -1) }); else { const v = (s.input + k).replace(/^0+/, ''); if (v.length <= 5) set({ input: v }); } };
  const roll = (what) => {
    const r = what === 'dado' ? 1 + Math.floor(Math.random() * 6) : Math.random() < 0.5 ? 'Testa' : 'Croce';
    set({ log: [{ who: what === 'dado' ? 'Dado' : 'Moneta', delta: String(r), res: '', info: true }, ...s.log].slice(0, 30) });
  };
  return html`
    <header class="top"><button class="icon" aria-label="Indietro" onClick=${back}>${I.back()}</button>
      <div class="grow"><span class="t1">Calcolatore LP</span><span class="t2">Resta salvato anche se esci</span></div>
      <button class="btn" style="min-height:36px;padding:0 12px;font-size:13px" onClick=${() => { if (confirm('Nuovo duello: LP a 8000 per entrambi?')) push([8000, 8000], { who: 'Nuovo duello', delta: '', res: '8000 · 8000', info: true }); }}>Nuovo duello</button>
    </header>
    <main class="pad stack">
      <div class="grid2">${[0, 1].map((i) => html`<button class=${`pl ${s.sel === i ? 'on' : ''}`} aria-pressed=${s.sel === i} onClick=${() => set({ sel: i })}>
        <span class="small" style="color:var(--tx2)">${s.names[i]}</span><b>${s.lp[i]}</b>
        <span class="bar" style="width:100%"><i style=${`width:${Math.min(100, s.lp[i] / 80)}%;background:${i ? 'var(--p2)' : 'var(--p1)'}`}></i></span></button>`)}</div>
      <div class="row" style="height:64px;background:var(--bg2);border:1px solid var(--line);border-radius:14px;padding:0 8px">
        <button class="btn" style=${`min-height:46px;width:96px;border:0;color:#11141B;font-weight:700;background:${s.sign < 0 ? 'var(--p2)' : 'var(--ok)'}`} onClick=${() => set({ sign: -s.sign })}>${s.sign < 0 ? '− Togli' : '+ Aggiungi'}</button>
        <span style=${`flex:1;text-align:right;font:700 32px/1 "Space Grotesk",sans-serif;padding-right:6px;color:${s.input ? 'var(--tx)' : '#6B7488'}`}>${s.sign < 0 ? '−' : '+'}${s.input || '0'}</span>
      </div>
      <div class="grid3">${['500', '1000'].map((v) => html`<button class="btn" style="min-height:40px" onClick=${() => set({ input: v })}>${v}</button>`)}<button class="btn" style="min-height:40px" onClick=${half}>Dimezza</button></div>
      <div class="grid3">${['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', '⌫'].map((k) => html`<button class="key" aria-label=${k === '⌫' ? 'Cancella una cifra' : k} onClick=${() => key(k)}>${k}</button>`)}</div>
      <div class="grid3">
        <button class="btn" onClick=${() => { const u = s.undo[s.undo.length - 1]; if (u) set({ lp: u.lp, log: u.log, undo: s.undo.slice(0, -1), input: '' }); }}>Annulla</button>
        <button class="btn primary" style="grid-column:span 2" onClick=${apply}>Applica a ${s.names[s.sel]}</button>
      </div>
      <div class="grid2"><button class="btn" onClick=${() => roll('dado')}>Tira un dado</button><button class="btn" onClick=${() => roll('moneta')}>Lancia una moneta</button></div>
      <section class="box" aria-label="Ultime modifiche" style="background:var(--s1)"><h3>Ultime modifiche</h3>
        ${!s.log.length && html`<span class="small muted">Ancora nessuna.</span>`}
        ${s.log.slice(0, 8).map((l) => html`<div class="row" style="justify-content:space-between;font-size:13.5px">
          <span style="color:var(--tx2)">${l.who} <b style=${`color:${l.info ? 'var(--acc)' : l.up ? 'var(--ok)' : 'var(--p2)'};font-weight:600`}>${l.delta}</b></span><span class="muted">${l.res}</span></div>`)}
      </section>
    </main>`;
}

// =====================================================================================
function SavedScreen({ setScene, share, go, say, back }) {
  const [list, setList] = useState(() => store.get('saved', []));
  const del = (i) => { const l = list.filter((_, j) => j !== i); setList(l); store.set('saved', l); };
  const count = (sc) => sc.players.reduce((a, p) => a + p.hand.length + p.monsters.length + p.st.length + p.grave.length + p.banished.length + p.extra.length + p.deck.length + (p.field ? 1 : 0), 0);
  return html`
    <header class="top"><button class="icon" aria-label="Indietro" onClick=${back}>${I.back()}</button>
      <div class="grow"><span class="t1">Scene salvate</span><span class="t2">Sul tuo telefono</span></div></header>
    <main class="pad stack">
      ${!list.length && html`<p class="muted">Nessuna scena salvata. Dalla preparazione della scena premi "Salva".</p>`}
      ${list.map((x, i) => html`<div class="box" style="background:var(--s1)">
        <div class="row" style="justify-content:space-between"><b>${x.name}</b><span class="small muted">${new Date(x.at).toLocaleDateString('it-IT')}</span></div>
        <span class="small muted">${count(x.scene)} carte · turno di G${x.scene.turn + 1}</span>
        <div class="grid3" style="margin-top:6px">
          <button class="btn" onClick=${() => { setScene(x.scene); go('scena'); say('Scena aperta.', true); }}>Apri</button>
          <button class="btn" onClick=${() => share(x.scene)}>Condividi</button>
          <button class="btn danger" onClick=${() => { if (confirm(`Eliminare "${x.name}"?`)) del(i); }}>Elimina</button>
        </div>
      </div>`)}
    </main>`;
}

render(html`<${App} />`, document.getElementById('root'));
