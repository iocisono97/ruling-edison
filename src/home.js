// Opening page and options page.
import { html, useState } from './vendor/preact-htm.js';
import { I } from './ui.js';
import { options, setOptions, resetOptions, play, canVibrate, THEMES, VOLUMES } from './options.js';

// Our own drawing: a fan of cards, with the one in front carrying the app's tick.
const back = (angle, i) => html`<g style=${`--a:${angle}deg;--i:${i}`} class="fan">
  <rect x="112" y="24" width="96" height="140" rx="8" fill="#1E2350" stroke="#0B0E14" stroke-width="2"></rect>
  <rect x="119" y="31" width="82" height="126" rx="5" fill="none" stroke="#8C7A45" stroke-width="1.5"></rect>
  <path d="M160 66l24 28-24 28-24-28z" fill="#262C66" stroke="#C9A44A" stroke-width="2"></path>
  <circle cx="160" cy="94" r="7" fill="#C9A44A"></circle></g>`;
const Art = () => html`<svg class="art" viewBox="0 0 320 210" aria-hidden="true">
  ${back(-32, 0)}${back(32, 1)}${back(-16, 2)}${back(16, 3)}
  <g class="fan" style="--a:0deg;--i:4">
    <rect x="108" y="18" width="104" height="152" rx="9" fill="#1D8470" stroke="#0B0E14" stroke-width="2"></rect>
    <rect x="116" y="26" width="88" height="14" rx="3" fill="#0E1117"></rect><rect x="122" y="31" width="46" height="4" rx="2" fill="#C9D0DD"></rect>
    <rect x="116" y="46" width="88" height="76" rx="4" fill="#11141B"></rect>
    <path d="M136 85l17 17 32-37" fill="none" stroke="#F2B347" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"></path>
    <rect x="116" y="128" width="88" height="34" rx="4" fill="#D9E6DF"></rect>
    <path d="M123 137h74M123 145h74M123 153h46" stroke="#1D8470" stroke-width="3" stroke-linecap="round" opacity=".55"></path>
  </g></svg>`;

export function HomeScreen({ go, resume, ready, busy, version }) {
  return html`<main class="home">
    <div class="hero"><${Art} /><h1>Ruling Edison</h1>
      <p>Prepara una scena, giocala e scopri cosa dicono le regole del 2010.</p></div>
    <nav class="stack" aria-label="Menu principale">
      <button class="btn primary big" onClick=${() => go('scena')}>Inizia simulazione</button>
      ${resume && html`<button class="btn" disabled=${!ready || busy} onClick=${resume}>${ready ? 'Riprendi l\'ultima simulazione' : 'Preparo il motore…'}</button>`}
      <div class="grid3 tiles">
        <button class="btn" onClick=${() => go('salvate')}>${I.folder()}Scene salvate</button>
        <button class="btn" onClick=${() => go('calc')}>${I.calc()}Life Point</button>
        <button class="btn" onClick=${() => go('opzioni')}>${I.gear()}Opzioni</button>
      </div>
    </nav>
    <p class="foot">${version} · Progetto amatoriale, non affiliato a Konami</p>
  </main>`;
}

const Row = ({ label, sub, children, col }) => html`<div class=${`opt-row ${col ? 'col' : ''}`}><span class="l"><span>${label}</span>${sub && html`<span class="small muted">${sub}</span>`}</span>${children}</div>`;
const Switch = ({ label, on, set }) => html`<button class=${`switch ${on ? 'on' : ''}`} role="switch" aria-checked=${on} aria-label=${label} onClick=${() => set(!on)}><i></i></button>`;
const Pick = ({ label, items, value, set }) => html`<div class="seg gold" role="group" aria-label=${label}>${items.map(([k, t]) => html`<button class=${k === value ? 'on' : ''} aria-pressed=${k === value} onClick=${() => set(k)}>${t}</button>`)}</div>`;

export function OptionsScreen({ back }) {
  const [o, setO] = useState(options());
  const set = (patch) => setO(setOptions(patch));
  const toggle = (k, label, sub) => html`<${Row} label=${label} sub=${sub}><${Switch} label=${label} on=${o[k]} set=${(v) => set({ [k]: v })} /></${Row}>`;
  return html`
    <header class="top"><button class="icon" aria-label="Indietro" onClick=${back}>${I.back()}</button>
      <div class="grow"><span class="t1">Opzioni</span><span class="t2">Si salvano da sole su questo dispositivo</span></div></header>
    <main class="pad stack" style="gap:18px;padding-bottom:28px">
      <section class="opts"><h2>Suono</h2>
        ${toggle('sound', 'Suoni', 'Evocazioni, catene, danni e tasti')}
        ${o.sound && html`<${Row} label="Volume" col><${Pick} label="Volume" items=${VOLUMES} value=${o.volume} set=${(v) => { set({ volume: v }); play('chain'); }} /></${Row}>`}
        ${canVibrate && toggle('vibration', 'Vibrazione', 'Un tocco leggero quando scegli')}
      </section>
      <section class="opts"><h2>Grafica</h2>
        <${Row} label="Sfondo" col><div class="themes" role="group" aria-label="Sfondo">${THEMES.map(([k, t]) => html`<button data-theme=${k} class=${o.theme === k ? 'on' : ''} aria-pressed=${o.theme === k} onClick=${() => set({ theme: k })}><i></i>${t}</button>`)}</div></${Row}>
        ${toggle('animations', 'Animazioni', 'Carte usabili che pulsano, finestre che scorrono')}
        ${toggle('bigText', 'Testo grande', 'Nel dettaglio delle carte, nelle scelte e nelle spiegazioni')}
      </section>
      <section class="opts"><h2>Generali</h2>
        <${Row} label="Lingua del testo delle carte" sub="Quella che vedi per prima aprendo una carta" col><${Pick} label="Lingua del testo delle carte" items=${[['it', 'Italiano'], ['en', 'Inglese']]} value=${o.cardLang} set=${(v) => set({ cardLang: v })} /></${Row}>
        ${toggle('home', 'Pagina iniziale all\'apertura', 'Se la spegni, l\'app si apre su "Prepara la scena"')}
      </section>
      <button class="btn ghost" onClick=${() => setO(resetOptions())}>Ripristina le opzioni iniziali</button>
    </main>`;
}
