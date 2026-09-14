/**
 * El sitio es estático salvo por una ruta: /api/estado, que guarda el progreso
 * de la bitácora para que las casillas y las notas sobrevivan al cambio de
 * equipo. Todo lo demás lo sirve el binding de assets sin pasar por aquí.
 *
 * Tres reglas de diseño, y ninguna es cosmética:
 *
 *   1. EL SERVIDOR NO PUEDE LEER NADA. Lo que se guarda en KV es un blob
 *      AES-256-GCM cifrado en el navegador con una llave derivada de la misma
 *      contraseña del documento. Este Worker mueve bytes opacos: no tiene la
 *      contraseña, no tiene la llave y no puede descifrar el contenido ni
 *      queriendo. Si mañana alguien se lleva el KV entero, se lleva ruido.
 *
 *   2. LA AUTORIZACIÓN NO ES LA LLAVE DE CIFRADO. El navegador deriva DOS
 *      valores distintos de la contraseña, con sales distintas: uno viaja como
 *      Bearer para probar quién llama, el otro nunca sale del navegador y es el
 *      que cifra. Que se filtre el token de sincronización da acceso a escribir
 *      ruido, no a leer las notas.
 *
 *   3. EL SECRETO VIVE EN CLOUDFLARE, NO EN EL REPOSITORIO. SYNC_KEY se pone
 *      con `wrangler secret put SYNC_KEY` y es el token derivado que el cliente
 *      envía. Nunca se commitea.
 *
 * KV es eventualmente consistente: una escritura puede tardar en verse desde
 * otra región. Por eso el cliente no confía en lo que lee, fusiona por marca de
 * tiempo campo por campo. Una lectura vieja no borra nada, solo se vuelve a
 * fusionar en la siguiente vuelta.
 */

const CLAVE = 'estado';

/** 512 KB es holgado para 171 casillas y sus notas, y corta un cuerpo absurdo
 *  antes de gastar una escritura de KV en él. */
const MAX_BYTES = 512 * 1024;

const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra },
  });

/**
 * Comparación de tiempo constante. Un `===` sobre el token se rinde en el
 * primer carácter distinto, y esa diferencia de tiempo es medible: se puede
 * adivinar el secreto carácter por carácter. Esto recorre siempre todo.
 */
function igualConstante(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}

function autorizado(request, env) {
  if (!env.SYNC_KEY) return false;
  const cabecera = request.headers.get('Authorization') || '';
  const m = /^Bearer\s+(.+)$/.exec(cabecera);
  return m ? igualConstante(m[1], env.SYNC_KEY) : false;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname !== '/api/estado') return env.ASSETS.fetch(request);

    if (!env.BITACORA) return json({ error: 'sincronización sin configurar' }, 503);
    if (!autorizado(request, env)) return json({ error: 'no autorizado' }, 401);

    if (request.method === 'GET') {
      const rec = await env.BITACORA.get(CLAVE, 'json');
      return json(rec || { rev: 0, ts: null, blob: null });
    }

    if (request.method === 'PUT') {
      const crudo = await request.text();
      if (crudo.length > MAX_BYTES) return json({ error: 'cuerpo demasiado grande' }, 413);

      let cuerpo;
      try {
        cuerpo = JSON.parse(crudo);
      } catch {
        return json({ error: 'json inválido' }, 400);
      }
      if (!cuerpo || typeof cuerpo.blob !== 'string' || !cuerpo.blob) {
        return json({ error: 'falta el blob cifrado' }, 400);
      }

      const rec = {
        rev: Number.isFinite(Number(cuerpo.rev)) ? Number(cuerpo.rev) : 0,
        ts: new Date().toISOString(),
        blob: cuerpo.blob,
      };
      await env.BITACORA.put(CLAVE, JSON.stringify(rec));
      return json(rec);
    }

    return json({ error: 'método no permitido' }, 405, { Allow: 'GET, PUT' });
  },
};
