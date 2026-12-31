// Opening page, options, shared link and offline use, in a phone-sized browser.
// Needs Playwright and the app served on port 8765: node sorgenti/test/home.mjs [screenshot folder]
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const URL0 = 'http://127.0.0.1:8765/', shots = process.argv[2];
const b = await chromium.launch();
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const ctx = await b.newContext(phone);
await ctx.addInitScript(() => {
  self.__osc = 0; const P = AudioContext.prototype, f = P.createOscillator; P.createOscillator = function () { self.__osc++; return f.call(this); };
});
const errors = [];
const open = async (url = URL0, c = ctx) => {
  const p = await c.newPage();
  p.on('pageerror', (e) => errors.push(String(e)));
  p.on('console', (m) => { if (m.type() === 'error' && !/ERR_|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await p.goto(url); return p;
};
const shot = (p, n) => shots && p.waitForTimeout(700).then(() => p.screenshot({ path: `${shots}/${n}.png` }));
const btn = (p, name, exact = true) => p.getByRole('button', { name, exact });
const noOverflow = async (p, where) => assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `overflow: ${where}`);
const add = async (p, name, dest) => { await p.getByLabel('Cerca una carta').fill(name); await p.locator('.res').first().click(); await btn(p, dest).click(); };

// 1. opening page -> scene -> simulation
let p = await open();
await btn(p, 'Inizia simulazione').waitFor();
assert.equal(await p.getByText('Riprendi').count(), 0);
await shot(p, 'home'); await noOverflow(p, 'home');
await btn(p, 'Inizia simulazione').click();
await p.getByRole('heading', { name: 'Prepara la scena' }).waitFor();
await add(p, 'Vorse Raider', 'Mano'); await add(p, 'Dust Tornado', 'Settata (coperta)');
await shot(p, 'scena'); await noOverflow(p, 'scena');
await btn(p, 'Avvia la simulazione').click();
await p.getByText('cosa fai?').waitFor();
let n = await p.evaluate(() => self.__osc);
await btn(p, 'Evocazione Normale di Predatore Vorse', false).first().click();
await p.locator('.panel .btn.opt').nth(2).click();
await btn(p, 'Conferma').click(); await p.waitForTimeout(600);
assert.ok(await p.evaluate(() => self.__osc) > n + 3, 'summoning plays more than the taps');
await shot(p, 'campo');

// 2. the opening page offers to resume, and "back" returns where you came from
await p.reload();
await btn(p, 'Riprendi l\'ultima simulazione').waitFor(); await shot(p, 'home-riprendi');
for (const s of ['Scene salvate', 'Life Point', 'Opzioni']) { await btn(p, s).click(); await btn(p, 'Indietro').click(); await btn(p, 'Inizia simulazione').waitFor(); }
await btn(p, 'Riprendi l\'ultima simulazione').click();
await btn(p, 'Calcolatore Life Point').waitFor(); await btn(p, 'Calcolatore Life Point').click(); await btn(p, 'Indietro').click();
await p.locator('.mat').waitFor();

// 3. options take effect and are remembered
await btn(p, 'Torna alla scena').click(); await btn(p, 'Pagina iniziale').click(); await btn(p, 'Opzioni').click();
await shot(p, 'opzioni'); await noOverflow(p, 'opzioni');
if (shots) { await p.waitForTimeout(200); await p.screenshot({ path: `${shots}/opzioni-intera.png`, fullPage: true }); }
const sw = (name) => p.getByRole('switch', { name });
await sw('Suoni').click();
n = await p.evaluate(() => self.__osc);
await btn(p, 'Foresta').click(); await sw('Animazioni').click(); await sw('Testo grande').click(); await btn(p, 'Inglese').click();
assert.equal(await p.evaluate(() => self.__osc), n, 'silent with sounds off');
await p.reload();
assert.deepEqual(await p.evaluate(() => ({ ...document.documentElement.dataset })), { theme: 'foresta', anim: 'off', text: 'big' });
await btn(p, 'Riprendi l\'ultima simulazione').click(); await p.locator('.mat').waitFor();
await p.locator('.zone .card').filter({ hasText: 'Vorse' }).first().click();
await p.getByRole('heading', { name: 'Vorse Raider' }).waitFor(); await shot(p, 'dettaglio-foresta'); await noOverflow(p, 'dettaglio');
await btn(p, 'Chiudi').click(); await shot(p, 'campo-foresta');
await btn(p, 'Torna alla scena').click(); await btn(p, 'Pagina iniziale').click(); await btn(p, 'Opzioni').click();
await sw('Pagina iniziale all\'apertura').click(); await p.reload();
await p.getByRole('heading', { name: 'Prepara la scena' }).waitFor();
await btn(p, 'Pagina iniziale').click(); await btn(p, 'Opzioni').click(); await btn(p, 'Ripristina le opzioni iniziali').click();
assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'notte');

// 4. a shared link skips the opening page
const code = await p.evaluate(async () => (await import('/src/ui.js')).encodeScene(JSON.parse(localStorage['edison.scene'])));
const fresh = await b.newContext(phone), q = await open(`${URL0}#s=${code}`, fresh);
await q.getByText('Scena ricevuta').waitFor(); assert.equal(await q.locator('.minibox').count(), 2);

// 5. offline
await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(1500);
await ctx.setOffline(true); await p.reload();
await btn(p, 'Inizia simulazione').click(); await btn(p, 'Avvia la simulazione').click();
await p.getByText('cosa fai?').waitFor();
await ctx.setOffline(false);

// 6. narrow phone and computer
const small = await open(URL0, await b.newContext({ ...phone, viewport: { width: 320, height: 568 } }));
await btn(small, 'Inizia simulazione').waitFor(); await noOverflow(small, 'home 320'); await shot(small, 'home-320');
await btn(small, 'Opzioni').click(); await noOverflow(small, 'opzioni 320'); await shot(small, 'opzioni-320');
await btn(small, 'Indietro').click(); await btn(small, 'Inizia simulazione').click(); await noOverflow(small, 'scena 320');
const pc = await open(URL0, await b.newContext({ viewport: { width: 1280, height: 860 } }));
await btn(pc, 'Inizia simulazione').waitFor(); await shot(pc, 'home-pc');

// 7. while scrolling, the cards pass under the buttons at the bottom ("Avvia la simulazione") and under the top bar
const covered = async (view, name) => {
  const c = await b.newContext(view), p = await open(URL0, c);
  await c.route('https://images.ygoprodeck.com/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="59" height="86"><rect width="59" height="86" fill="#c63"/></svg>' }));
  await btn(p, 'Inizia simulazione').click();
  for (const d of ['Mano', 'Cimitero', 'Banditi']) await add(p, 'Vorse Raider', d);
  await p.getByLabel('Cancella').click({ timeout: 1000 }).catch(() => {});
  await p.waitForFunction(() => [...document.querySelectorAll('.minibox img')].filter((i) => i.naturalWidth).length === 3);
  const found = await p.evaluate(async () => {
    const out = new Set(), max = document.documentElement.scrollHeight - innerHeight;
    let met = 0;
    for (let y = 0; y <= max; y += 8) {
      scrollTo(0, y); await new Promise(requestAnimationFrame);
      for (const bar of document.querySelectorAll('footer, .top')) {
        const r = bar.getBoundingClientRect();
        for (const el of document.querySelectorAll('.minibox .card, .minibox .rm')) {
          const k = el.getBoundingClientRect(), x = k.left + k.width / 2, t = Math.max(k.top, r.top), e = Math.min(k.bottom, r.bottom, innerHeight);
          if (e - t < 2) continue;
          met++;
          if (!bar.contains(document.elementFromPoint(x, (t + e) / 2))) out.add(`${el.className} / ${bar.className}`);
        }
      }
    }
    return { met, out: [...out] };
  });
  await p.evaluate(() => { scrollTo(0, 0); const r = [...document.querySelectorAll('.minibox')][1].getBoundingClientRect(), f = document.querySelector('footer .btn').getBoundingClientRect(); scrollTo(0, r.top - f.top + 10); });
  await shot(p, `scorrimento-${name}`);
  assert.ok(found.met > 0, `${name}: no card ever reached the bars`);
  assert.deepEqual(found.out, [], `${name}: cards over the bars`);
};
await covered(phone, 'telefono'); await covered({ ...phone, viewport: { width: 320, height: 568 } }, '320'); await covered({ viewport: { width: 1280, height: 600 } }, 'pc');
assert.deepEqual(errors, []);
console.log('Pagina iniziale e opzioni: tutto a posto');
await b.close();
