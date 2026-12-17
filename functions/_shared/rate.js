import { json } from "./http.js";
import { sha256 } from "./crypto.js";

// Fixed windows. Vote and suggest limits match the original board.
const LIMITS = {
  vote: { max: 30, windowSec: 600 },
  suggest: { max: 5, windowSec: 3600 },
  admin: { max: 20, windowSec: 600 },
  auth_request: { max: 10, windowSec: 600 },
  auth_email: { max: 5, windowSec: 3600 },
  auth_verify: { max: 20, windowSec: 600 },
  auth_home: { max: 20, windowSec: 600 },
};

export async function rateLimit(env, rawKey, action) {
  const lim = LIMITS[action];
  if (!lim) return json({ error: "Not allowed." }, 400);
  const salt = String(env.IP_SALT || "");
  if (salt.length < 16) return json({ error: "The server is missing a long IP_SALT secret." }, 503);
  const keyHash = await sha256(`${salt}|${action}|${rawKey}`);
  const now = Math.floor(Date.now() / 1000);
  const bucket = Math.floor(now / lim.windowSec);
  await env.DB.prepare("DELETE FROM rate_limits WHERE action = ? AND bucket < ?").bind(action, bucket - 2).run();
  const row = await env.DB.prepare(
    `INSERT INTO rate_limits (key_hash, bucket, action, count) VALUES (?, ?, ?, 1)
     ON CONFLICT(key_hash, bucket, action) DO UPDATE SET count = count + 1
     RETURNING count`
  ).bind(keyHash, bucket, action).first();
  if (row && Number(row.count) > lim.max) {
    const retry = Math.max(1, (bucket + 1) * lim.windowSec - now);
    return json(
      { error: "Too many tries. Please wait a bit and try again." },
      429,
      { "retry-after": String(retry) }
    );
  }
  return null;
}
