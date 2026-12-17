import { secretsMatch } from "./crypto.js";
import { clientIp, json } from "./http.js";
import { log, logError } from "./log.js";
import { rateLimit } from "./rate.js";

export async function requireAdmin(context) {
  const { request, env } = context;
  const want = String(env.ADMIN_TOKEN || "");
  const got = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (want.length >= 16 && got && await secretsMatch(got, want)) return null;
  if (want.length < 16) logError("admin_token_missing");
  else log("admin_denied");
  if (String(env.IP_SALT || "").length >= 16 && env.DB) {
    const limited = await rateLimit(env, clientIp(request), "admin");
    if (limited) return limited;
  }
  return json({ error: "Not allowed." }, 401);
}
