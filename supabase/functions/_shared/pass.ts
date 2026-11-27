/**
 * Contenido del QR de entrada: el id del usuario + firma HMAC.
 *
 *   EVT1.<user_id>.<firma>
 *
 * La firma impide que alguien fabrique un QR con el id de otra persona
 * (los ids no son secretos). Solo el servidor conoce PASS_QR_SECRET.
 * Si se filtra, se cambia el secreto y todos los QR se regeneran solos.
 *
 * Usa WebCrypto: funciona igual en Deno (Edge Functions) y Node 18+ (tests).
 */

export const PASS_PREFIX = "EVT1";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SIG_BYTES = 16; // 128 bits: suficiente y deja el QR pequeño

async function hmac(secret: string, message: string): Promise<Uint8Array> {
  if (!secret || secret.length < 32) {
    throw new Error("PASS_QR_SECRET debe tener al menos 32 caracteres");
  }
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return new Uint8Array(sig).slice(0, SIG_BYTES);
}

function base64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function signPass(userId: string, secret: string): Promise<string> {
  const id = userId.toLowerCase();
  if (!UUID_RE.test(id)) throw new Error("userId inválido");
  const sig = base64url(await hmac(secret, `${PASS_PREFIX}.${id}`));
  return `${PASS_PREFIX}.${id}.${sig}`;
}

/** Devuelve el userId si el QR es auténtico, o null. */
export async function verifyPass(payload: string, secret: string): Promise<string | null> {
  const parts = payload.trim().split(".");
  if (parts.length !== 3 || parts[0] !== PASS_PREFIX) return null;
  const id = parts[1].toLowerCase();
  if (!UUID_RE.test(id)) return null;
  const expected = base64url(await hmac(secret, `${PASS_PREFIX}.${id}`));
  return timingSafeEqual(expected, parts[2]) ? id : null;
}
