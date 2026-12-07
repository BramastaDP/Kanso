import { cookies } from "next/headers";
import {
  AUTH_COOKIE_NAME,
  isAuthEnabled,
  verifySessionToken,
} from "@/lib/auth";

/**
 * Defense-in-depth session guard for Next.js Server Actions.
 * Returns null if authenticated (or if KANSO_PASSCODE is not enabled),
 * or an error string if the request lacks a valid signed session cookie.
 */
export async function requireServerAuth(): Promise<string | null> {
  if (!isAuthEnabled()) {
    return null;
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  const valid = await verifySessionToken(token);

  return valid ? null : "Authentication required. Please unlock Kanso again.";
}
