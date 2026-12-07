export const AUTH_COOKIE_NAME = "kanso_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

export function isAuthEnabled(): boolean {
  return Boolean(process.env.KANSO_PASSCODE?.trim());
}

function getSigningSecret(): string {
  return (
    process.env.KANSO_AUTH_SECRET?.trim() ||
    process.env.KANSO_PASSCODE?.trim() ||
    "kanso-local-secret"
  );
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function timingSafeEqualString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function signPayload(payload: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(payload)
  );
  return toHex(signature);
}

export function verifyPasscode(candidate: string, expectedOverride?: string): boolean {
  const expected = expectedOverride ?? process.env.KANSO_PASSCODE?.trim() ?? "";
  if (!expected) return true;
  return timingSafeEqualString(candidate, expected);
}

export async function createSessionToken(
  options?: { secret?: string; nowMs?: number; ttlSeconds?: number }
): Promise<string> {
  const secret = options?.secret ?? getSigningSecret();
  const nowSec = Math.floor((options?.nowMs ?? Date.now()) / 1000);
  const exp = nowSec + (options?.ttlSeconds ?? SESSION_TTL_SECONDS);
  const payload = `v1.${exp}`;
  const sig = await signPayload(payload, secret);
  return `${payload}.${sig}`;
}

export async function verifySessionToken(
  token: string | undefined | null,
  options?: { secret?: string; nowMs?: number }
): Promise<boolean> {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;

  const [version, expStr, providedSig] = parts;
  if (version !== "v1") return false;

  const exp = Number(expStr);
  const nowSec = Math.floor((options?.nowMs ?? Date.now()) / 1000);
  if (!Number.isFinite(exp) || exp <= nowSec) return false;

  const secret = options?.secret ?? getSigningSecret();
  const expectedSig = await signPayload(`${version}.${expStr}`, secret);
  return timingSafeEqualString(providedSig, expectedSig);
}
