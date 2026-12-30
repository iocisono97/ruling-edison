// Loads the engine and card data in Node for tests (paths relative to the app folder).
import fs from 'fs';
import createModule from '../../src/core/ocgcore.mjs';
import { EngineHost } from '../../src/core/engine.js';
import { CardDB } from '../../src/core/db.js';
const A = new URL('../../', import.meta.url);
const json = (f) => JSON.parse(fs.readFileSync(new URL('data/' + f, A)));
export async function load() {
  const M = await createModule({ wasmBinary: fs.readFileSync(new URL('src/core/ocgcore.wasm', A)) });
  const db = new CardDB(json('cards.json'), json('scripts.json'), json('strings.json'));
  return { host: new EngineHost(M, db), db };
}
