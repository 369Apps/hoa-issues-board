import { hashCode, hashEmail, randomToken, secretsMatch, sha256 } from "../../_shared/crypto.js";
import { getConfig } from "../../_shared/config.js";
import { cleanText, clientIp, dbReady, json, readBody, rejectCrossSite, saltReady } from "../../_shared/http.js";
import { rateLimit } from "../../_shared/rate.js";
import { SESSION_SECONDS, sessionCookie } from "../../_shared/session.js";

const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;
const MAX_ATTEMPTS = 5;

// POST /api/auth/verify { email, code }
export async function onRequestPost(context) {
  const { request, env } = context;
  const cross = rejectCrossSite(request);
  if (cross) return cross;
  const config = getConfig(env);
  if (!config.requireEmail) return json({ error: "Email sign-in is turned off." }, 404);
  const bad = dbReady(env);
  if (bad) return bad;
  const unsalted = saltReady(env);
  if (unsalted) return unsalted;

  const limited = await rateLimit(env, clientIp(request), "auth_verify");
  if (limited) return limited;

  const body = await readBody(request);
  if (body.error) return body.error;
  const email = cleanText(body.data.email, 120).toLowerCase();
  const code = String(body.data.code ?? "").replace(/\s+/g, "");
  if (!EMAIL_RE.test(email) || !/^\d{6}$/.test(code)) {
    return json({ error: "That code is not right." }, 401);
  }

  const emailHash = await hashEmail(env.IP_SALT, email);
  const codeHash = await hashCode(env.IP_SALT, emailHash, code);
  const row = await env.DB.prepare(
    `SELECT id, code_hash, expires_at, attempts FROM email_codes
     WHERE email_hash = ? AND used = 0 ORDER BY id DESC LIMIT 1`
  ).bind(emailHash).first();

  if (!row) {
    await secretsMatch(codeHash, await sha256("no-code"));
    return json({ error: "That code is not right." }, 401);
  }
  if (Number(row.attempts) >= MAX_ATTEMPTS) {
    return json({ error: "Too many tries for that code. Please request a new one." }, 401);
  }
  const now = Math.floor(Date.now() / 1000);
  if (Number(row.expires_at) < now) {
    return json({ error: "That code has expired. Please request a new one." }, 401);
  }
  const match = await secretsMatch(codeHash, row.code_hash);
  if (!match) {
    const next = Number(row.attempts) + 1;
    await env.DB.prepare("UPDATE email_codes SET attempts = ? WHERE id = ?").bind(next, row.id).run();
    if (next >= MAX_ATTEMPTS) {
      return json({ error: "Too many tries for that code. Please request a new one." }, 401);
    }
    return json({ error: "That code is not right." }, 401);
  }

  await env.DB.prepare("UPDATE email_codes SET used = 1 WHERE id = ?").bind(row.id).run();
  const token = randomToken();
  const tokenHash = await sha256(token);
  const expires = now + SESSION_SECONDS;
  await env.DB.prepare(
    "INSERT INTO sessions (token_hash, email_hash, expires_at) VALUES (?, ?, ?)"
  ).bind(tokenHash, emailHash, expires).run();

  const linked = await env.DB.prepare(
    "SELECT home_key FROM member_emails WHERE email_hash = ?"
  ).bind(emailHash).first();

  return json(
    { ok: true, has_home: !!(linked && linked.home_key) },
    200,
    { "set-cookie": sessionCookie(token, request, SESSION_SECONDS) }
  );
}
