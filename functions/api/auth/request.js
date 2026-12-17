import { hashCode, hashEmail, randomCode } from "../../_shared/crypto.js";
import { codeTtlSeconds, createSender, signInText } from "../../_shared/email.js";
import { getConfig } from "../../_shared/config.js";
import { cleanText, clientIp, dbReady, json, readBody, rejectCrossSite, saltReady } from "../../_shared/http.js";
import { rateLimit } from "../../_shared/rate.js";

const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

function normalizeEmail(value) {
  const email = cleanText(value, 120).toLowerCase();
  if (!EMAIL_RE.test(email)) return "";
  return email;
}

// POST /api/auth/request { email }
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

  const limited = await rateLimit(env, clientIp(request), "auth_request");
  if (limited) return limited;

  const body = await readBody(request);
  if (body.error) return body.error;
  const email = normalizeEmail(body.data.email);
  if (!email) return json({ error: "Please enter a valid email address." }, 400);

  const emailHash = await hashEmail(env.IP_SALT, email);
  const emailLimited = await rateLimit(env, email, "auth_email");
  if (emailLimited) return emailLimited;

  const ttl = codeTtlSeconds(env);
  const code = randomCode();
  const codeHash = await hashCode(env.IP_SALT, emailHash, code);
  const expiresAt = Math.floor(Date.now() / 1000) + ttl;

  await env.DB.prepare("UPDATE email_codes SET used = 1 WHERE email_hash = ? AND used = 0").bind(emailHash).run();
  await env.DB.prepare("DELETE FROM email_codes WHERE expires_at < ?").bind(expiresAt - 86400).run();
  const row = await env.DB.prepare(
    "INSERT INTO email_codes (email_hash, code_hash, expires_at) VALUES (?, ?, ?) RETURNING id"
  ).bind(emailHash, codeHash, expiresAt).first();

  const sender = createSender(env);
  const sent = await sender.send({
    to: email,
    subject: `${config.name} sign-in code`,
    text: signInText(config.name, code, ttl),
    code,
  });
  if (!sent.ok) {
    if (row?.id) await env.DB.prepare("DELETE FROM email_codes WHERE id = ?").bind(row.id).run();
    return json({ error: sent.error || "Could not send the email. Please try again." }, 502);
  }

  const minutes = Math.max(1, Math.round(ttl / 60));
  const payload = {
    ok: true,
    message: `If that email can receive mail, a 6-digit code is on its way. It expires in ${minutes} minutes.`,
  };
  // Test helper. Only when the console sender is selected and DEV_EXPOSE_CODES=1.
  if (String(env.DEV_EXPOSE_CODES || "") === "1" && sender.kind === "console") payload.dev_code = code;
  return json(payload);
}
