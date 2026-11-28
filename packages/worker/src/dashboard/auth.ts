// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Dashboard auth (§6.5): DASHBOARD_TOKEN is sent once as ?token=, then kept in
 * an HttpOnly cookie. The cookie holds a SHA-256 of the token, not the token.
 * The API also accepts `Authorization: Bearer <token>` for scripts.
 */
import type { Env } from "../env";

export const COOKIE = "twinpage_session";
const enc = new TextEncoder();

export async function sha256Hex(s: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", enc.encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The cookie is derived from the token *hash*, so hosted tenants never need the plain token stored. */
export const sessionFromHash = (tokenHash: string) => sha256Hex(`twinpage-session:${tokenHash}`);
export const sessionValue = async (token: string) => sessionFromHash(await sha256Hex(token));

/** sha256 hex of the configured token, from DASHBOARD_TOKEN (self-host) or DASHBOARD_TOKEN_HASH (hosted). */
export async function configuredHash(env: Env): Promise<string | undefined> {
  if (env.DASHBOARD_TOKEN) return sha256Hex(env.DASHBOARD_TOKEN);
  return env.DASHBOARD_TOKEN_HASH || undefined;
}

/** Does `candidate` match the configured token? Constant-time on equal-length hashes. */
export async function tokenMatches(candidate: string, env: Env): Promise<boolean> {
  const want = await configuredHash(env);
  if (!want) return false;
  const got = await sha256Hex(candidate);
  let diff = got.length ^ want.length;
  for (let i = 0; i < Math.min(got.length, want.length); i++) diff |= got.charCodeAt(i) ^ want.charCodeAt(i);
  return diff === 0;
}

/** Constant-time string compare (both sides hashed to equal length first). */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([sha256Hex(a), sha256Hex(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return diff === 0;
}

function readCookie(req: Request, name: string): string | undefined {
  const raw = req.headers.get("cookie") ?? "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return undefined;
}

export type AuthState = "disabled" | "ok" | "anonymous" | "bad-token";

export async function authState(req: Request, env: Env): Promise<AuthState> {
  // the hosted app (app.twinpage.dev) has already signed the account in and checked it owns this site
  if (env.DASHBOARD_PREAUTH === "app") return "ok";
  const hash = await configuredHash(env);
  if (!hash) return "disabled";
  const bearer = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (bearer) return (await tokenMatches(bearer, env)) ? "ok" : "bad-token";
  const cookie = readCookie(req, COOKIE);
  if (cookie && (await safeEqual(cookie, await sessionFromHash(hash)))) return "ok";
  return "anonymous";
}

export async function sessionCookie(env: Env, secure: boolean): Promise<string> {
  const v = await sessionFromHash((await configuredHash(env))!);
  return `${COOKIE}=${v}; Path=/_twinpage; HttpOnly; SameSite=Strict; Max-Age=${30 * 86400}${secure ? "; Secure" : ""}`;
}


/** Signed read-only report link: /_twinpage/share/<expiry>/<sig>. Changing the dashboard token revokes every link. */
export async function shareSig(env: Env, exp: number): Promise<string | null> {
  const hash = await configuredHash(env);
  if (!hash) return null;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(hash), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`share:${exp}:${env.SITE ?? ""}`)));
  return btoa(String.fromCharCode(...mac.slice(0, 18))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export async function shareValid(env: Env, exp: number, sig: string, now = Date.now()): Promise<boolean> {
  if (!Number.isFinite(exp) || exp < now) return false;
  const want = await shareSig(env, exp);
  return !!want && want.length === sig.length && (await safeEqual(want, sig));
}
