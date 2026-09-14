#!/usr/bin/env node
/**
 * Derives the sync token that /api/estado checks, from the document password.
 *
 *   node scripts/sync-token.mjs            # prints the token
 *   node scripts/sync-token.mjs --dev-vars # also writes .dev.vars for local dev
 *
 * The browser computes exactly this value on every unlock and sends it as a
 * Bearer header; the Worker compares it against the SYNC_KEY secret. So the
 * secret is not a second password to remember, it is a function of the one that
 * already opens the document. Change the document password and this changes
 * with it, which means SYNC_KEY has to be set again or the devices stop
 * recognising each other.
 *
 * What this token can and cannot do, because the distinction is the whole
 * design: it authorises WRITING to the sync endpoint. It does not decrypt
 * anything. The key that encrypts the progress is derived from the same
 * password under a DIFFERENT salt and never leaves the browser, so handing this
 * token to Cloudflare does not hand them the notes.
 *
 * To install it (never commit it, never put it in wrangler.jsonc):
 *
 *   npx wrangler secret put SYNC_KEY
 *
 * The salt and the iteration count MUST match scripts/templates/privado.html.
 * If they drift, every device reports "no autorizado" and nothing syncs.
 */

import { writeFile } from 'node:fs/promises';
import { webcrypto as crypto } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Both must match the template, verbatim. */
const SALT = 'stl.bitacora.sync.v1';
const ITERATIONS = 310_000;

async function askPassword() {
  if (process.env.PRIVADO_PASS) return process.env.PRIVADO_PASS;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const pass = await rl.question('Contraseña: ');
  rl.close();
  return pass;
}

async function deriveToken(password) {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: enc.encode(SALT), iterations: ITERATIONS, hash: 'SHA-256' },
    base,
    256
  );
  return Buffer.from(bits).toString('base64');
}

async function main() {
  const password = await askPassword();
  if (!password) {
    console.error('Contraseña vacía — cancelado.');
    process.exit(1);
  }

  const token = await deriveToken(password);

  if (process.argv.includes('--dev-vars')) {
    // .dev.vars* is ignored by .gitignore. Local `wrangler dev` reads it.
    await writeFile(path.join(ROOT, '.dev.vars'), `SYNC_KEY=${token}\n`);
    console.log('  → .dev.vars escrito (ignorado por git)');
  }

  console.log(`\nSYNC_KEY=${token}\n`);
  console.log('Instálalo en Cloudflare con:  npx wrangler secret put SYNC_KEY');
  console.log('No lo pegues en wrangler.jsonc ni en ningún archivo del repositorio.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
