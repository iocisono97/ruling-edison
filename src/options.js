// The user's options (sound, graphics, reading): saved on the phone, applied to <html>, and the sounds themselves.
// Every sound is generated here with Web Audio: there are no audio files.
import { store } from './ui.js';

export const THEMES = [['notte', 'Notte', '#11141B'], ['foresta', 'Foresta', '#0F1814'], ['ametista', 'Ametista', '#17121F'], ['nero', 'Nero', '#000000']];
export const VOLUMES = [['basso', 'Basso', 0.35], ['medio', 'Medio', 0.7], ['alto', 'Alto', 1.2]];
export const canVibrate = typeof navigator.vibrate === 'function' && matchMedia('(pointer: coarse)').matches;

const defaults = () => ({ sound: true, volume: 'medio', vibration: true, theme: 'notte',
  animations: !matchMedia('(prefers-reduced-motion: reduce)').matches, bigText: false, cardLang: 'it', home: true });
let current = { ...defaults(), ...store.get('options', {}) };
export const options = () => current;

function apply() {
  const root = document.documentElement, theme = THEMES.find(([k]) => k === current.theme) || THEMES[0];
  root.dataset.theme = theme[0];
  root.dataset.anim = current.animations ? 'on' : 'off';
  root.dataset.text = current.bigText ? 'big' : 'normal';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', theme[2]);
}
export function setOptions(patch) { current = { ...current, ...patch }; store.set('options', current); apply(); return current; }
export function resetOptions() { current = defaults(); store.set('options', {}); apply(); return current; }
apply();

// ---- sound
let ctx = null, noise = null;
// Browsers allow audio only after a tap, so the context is created and resumed inside one.
function wake() {
  if (!current.sound) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  try {
    // "ambient": on iPhone respect the silent switch and don't stop the music the user is listening to
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
    if (!ctx) ctx = new AC();
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  } catch { ctx = null; }
}
function tone(t, { f, to = f, d = 0.15, g = 0.2, type = 'sine' }) {
  const o = ctx.createOscillator(), a = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + d);
  a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(g * level(), t + 0.008); a.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(a).connect(ctx.destination); o.start(t); o.stop(t + d + 0.02);
}
function swish(t, { from = 900, to = 3200, d = 0.14, g = 0.12 }) {
  if (!noise) { noise = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate); const b = noise.getChannelData(0); for (let i = 0; i < b.length; i++) b[i] = Math.random() * 2 - 1; }
  const s = ctx.createBufferSource(), q = ctx.createBiquadFilter(), a = ctx.createGain();
  s.buffer = noise; q.type = 'bandpass'; q.Q.value = 1.2; q.frequency.setValueAtTime(from, t); q.frequency.exponentialRampToValueAtTime(to, t + d);
  a.gain.setValueAtTime(g * level(), t); a.gain.exponentialRampToValueAtTime(0.0001, t + d);
  s.connect(q).connect(a).connect(ctx.destination); s.start(t); s.stop(t + d);
}
const level = () => (VOLUMES.find(([k]) => k === current.volume) || VOLUMES[1])[2];
const SOUNDS = {
  tap: (t) => tone(t, { f: 520, to: 380, d: 0.05, g: 0.07, type: 'triangle' }),
  card: (t) => swish(t, {}),
  start: (t) => { swish(t, { from: 400, to: 4000, d: 0.3 }); tone(t + 0.12, { f: 330, d: 0.3, g: 0.12, type: 'triangle' }); tone(t + 0.22, { f: 495, d: 0.4, g: 0.12, type: 'triangle' }); },
  summon: (t) => { swish(t, { d: 0.18 }); tone(t + 0.05, { f: 220, to: 440, d: 0.28, g: 0.18, type: 'triangle' }); },
  chain: (t) => { tone(t, { f: 880, d: 0.35, g: 0.13 }); tone(t + 0.06, { f: 1320, d: 0.35, g: 0.08 }); },
  negate: (t) => tone(t, { f: 360, to: 110, d: 0.32, g: 0.16, type: 'square' }),
  damage: (t) => { tone(t, { f: 170, to: 48, d: 0.28, g: 0.4 }); swish(t, { from: 700, to: 200, d: 0.12, g: 0.16 }); },
  heal: (t) => [523, 659, 784].forEach((f, i) => tone(t + i * 0.07, { f, d: 0.2, g: 0.12 })),
  win: (t) => [392, 523, 659, 784].forEach((f, i) => tone(t + i * 0.11, { f, d: 0.35, g: 0.16, type: 'triangle' })),
};
const BUZZ = { tap: 8, summon: 20, chain: 15, negate: [20, 40, 20], damage: 40, win: [30, 50, 60] };
export function play(...names) {
  if (current.vibration && canVibrate) { const b = names.map((n) => BUZZ[n]).filter(Boolean).pop(); if (b) navigator.vibrate(b); }
  if (!current.sound || !ctx) return;
  names.forEach((n, i) => SOUNDS[n](ctx.currentTime + 0.01 + i * 0.22));
}
// What just happened, from the new lines of the log: at most three sounds, the last ones.
const KIND = { summon: 'summon', chain: 'chain', negate: 'negate', attack: 'card', draw: 'card', set: 'card', win: 'win' };
export function playLog(lines) {
  const names = lines.map((l) => (l.kind === 'lp' ? (/guadagna/.test(l.text) ? 'heal' : 'damage') : KIND[l.kind])).filter(Boolean);
  play(...names.filter((n, i) => n !== names[i - 1]).slice(-3));
}
document.addEventListener('click', (e) => { wake(); if (e.target.closest?.('button')) play('tap'); }, true);
