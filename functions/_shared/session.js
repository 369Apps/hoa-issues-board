import { sha256 } from "./crypto.js";
import { labelFromKey } from "./home.js";

const COOKIE = "hoa_session";
export const SESSION_SECONDS = 60 * 60 * 24 * 30;

export function sessionCookie(token, request, maxAge) {
  const secure = new URL(request.url).protocol === "https:";
  const parts = [
    `${COOKIE}=${token}`,
    "HttpOnly",
    "Path=/",
    "SameSite=Lax",
    `Max-Age=${maxAge}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function readSessionToken(request) {
  const header = request.headers.get("cookie") || "";
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    if (part.slice(0, idx).trim() === COOKIE) return part.slice(idx + 1).trim();
  }
  return "";
}

export async function getSession(context) {
  const { request, env } = context;
  if (!env.DB) return null;
  const token = readSessionToken(request);
  if (!token || token.length < 32) return null;
  const tokenHash = await sha256(token);
  const now = Math.floor(Date.now() / 1000);
  const row = await env.DB.prepare(
    `SELECT s.email_hash, m.home_key, h.house_number, h.street, h.is_other, h.review_status
     FROM sessions s
     LEFT JOIN member_emails m ON m.email_hash = s.email_hash
     LEFT JOIN homes h ON h.home_key = m.home_key
     WHERE s.token_hash = ? AND s.expires_at > ?`
  ).bind(tokenHash, now).first();
  return row || null;
}

export async function deleteSession(context) {
  const token = readSessionToken(context.request);
  if (!token || !context.env.DB) return;
  const tokenHash = await sha256(token);
  await context.env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
}

export function sessionView(session, config) {
  if (!session) {
    return { signed_in: false, has_home: false, home_label: "", home_pending: false, home_rejected: false };
  }
  const has = !!session.home_key;
  return {
    signed_in: true,
    has_home: has,
    home_label: has ? labelFromKey(session.home_key, config.streets) : "",
    home_pending: has && session.review_status === "pending",
    home_rejected: has && session.review_status === "rejected",
  };
}
