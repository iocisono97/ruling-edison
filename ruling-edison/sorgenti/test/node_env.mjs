// Loads the engine and card data in Node for tests.
import fs from 'fs';
import { createRequire } from 'module';
import { EngineHost } from '../src/core/engine.js';
import { CardDB } from '../src/core/db.js';
const require = createRequire(import.meta.url);
export async function load() {
  const createModule = require('/home/claude/wasm/node/ocgcore.js');
  const M = await createModule({ wasmBinary: fs.readFileSync('/home/claude/wasm/node/ocgcore.wasm') });
  const D = '/home/claude/app/data/';
  const db = new CardDB(JSON.parse(fs.readFileSync(D + 'cards.json')), JSON.parse(fs.readFileSync(D + 'scripts.json')), JSON.parse(fs.readFileSync(D + 'strings.json')));
  return { host: new EngineHost(M, db), db };
}
