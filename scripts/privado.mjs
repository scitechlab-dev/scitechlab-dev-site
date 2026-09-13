#!/usr/bin/env node
/**
 * Encrypts a private document so it can ride on a public static site.
 *
 *   node scripts/privado.mjs            # encrypts every privado/*.html
 *   node scripts/privado.mjs bitacora   # just that one
 *
 * The repository is PUBLIC. Two rules follow from that and neither is
 * negotiable:
 *
 *   1. The plaintext never gets committed. privado/ is ignored wholesale by
 *      .gitignore except for the *.enc.json this script writes.
 *   2. The password never gets committed either. It comes from the
 *      PRIVADO_PASS environment variable, or is typed at the prompt. It is
 *      not stored anywhere, not even in a dotfile.
 *
 * The output is what the build embeds into the page: AES-256-GCM ciphertext
 * with a PBKDF2-SHA256 key. GCM authenticates, so a wrong password fails as a
 * decryption error rather than as garbage HTML — that is what the page's
 * "contraseña incorrecta" message is actually reading.
 *
 * Re-run it after every edit to the plaintext; the build does NOT encrypt, it
 * only copies what is already sealed. `npm run privado` is the shortcut.
 */

import { readFile, writeFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { webcrypto as crypto } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC_DIR = path.join(ROOT, 'privado');

/**
 * 310 000 is the OWASP floor for PBKDF2-SHA256. It costs about a third of a
 * second in the browser, once, behind a password prompt — nobody notices it,
 * and it is the only thing standing between the ciphertext and an offline
 * dictionary attack by anyone who downloads the page.
 */
const ITERATIONS = 310_000;

const b64 = (buf) => Buffer.from(buf).toString('base64');

async function askPassword() {
  if (process.env.PRIVADO_PASS) return process.env.PRIVADO_PASS;
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const pass = await rl.question('Contraseña: ');
  rl.close();
  return pass;
}

async function seal(plaintext, password) {
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));

  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, [
    'deriveKey',
  ]);
  const key = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plaintext));

  return {
    v: 1,
    kdf: 'PBKDF2-SHA256',
    iter: ITERATIONS,
    salt: b64(salt),
    iv: b64(iv),
    ct: b64(ct),
  };
}

async function main() {
  if (!existsSync(SRC_DIR)) {
    console.error(`No hay directorio privado/ en ${SRC_DIR} — nada que cifrar.`);
    process.exit(1);
  }

  const only = process.argv.slice(2).map((a) => a.replace(/\.html$/, ''));
  const files = (await readdir(SRC_DIR))
    .filter((f) => f.endsWith('.html'))
    .filter((f) => !only.length || only.includes(f.replace(/\.html$/, '')))
    .sort();

  if (!files.length) {
    console.error('No hay archivos .html que cifrar en privado/.');
    process.exit(1);
  }

  const password = await askPassword();
  if (!password) {
    console.error('Contraseña vacía — cancelado.');
    process.exit(1);
  }

  for (const file of files) {
    const plaintext = await readFile(path.join(SRC_DIR, file), 'utf8');
    const payload = await seal(plaintext, password);
    const out = path.join(SRC_DIR, `${file.replace(/\.html$/, '')}.enc.json`);
    await writeFile(out, JSON.stringify(payload) + '\n');
    const kb = (payload.ct.length / 1024).toFixed(0);
    console.log(`  → privado/${path.basename(out)}  (${kb} KB cifrados)`);
  }

  console.log('\nListo. Falta `npm run build` y commit del .enc.json.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
