import { getConfig } from "../../_shared/config.js";
import { clientIp, dbReady, json, readBody, rejectCrossSite, saltReady } from "../../_shared/http.js";
import { ensureHome, labelFromKey, normalizeHome } from "../../_shared/home.js";
import { rateLimit } from "../../_shared/rate.js";
import { getSession } from "../../_shared/session.js";

// POST /api/auth/home { house, street, other? }
// First sign-in links one home. A rejected home can be entered again.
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
  const limited = await rateLimit(env, clientIp(request), "auth_home");
  if (limited) return limited;

  const session = await getSession(context);
  if (!session) return json({ error: "Please sign in first." }, 401);

  const body = await readBody(request);
  if (body.error) return body.error;

  if (session.home_key && session.review_status !== "rejected") {
    return json({
      ok: true,
      locked: true,
      home_label: labelFromKey(session.home_key, config.streets),
      home_pending: session.review_status === "pending",
      home_rejected: false,
    });
  }

  const home = normalizeHome(body.data.house, body.data.street, body.data.other, config.streets);
  if (home.error) return json({ error: home.error }, 400);
  const saved = await ensureHome(env.DB, home, config.requireHomeApproval);
  if (!saved) return json({ error: "Could not save that home." }, 500);
  if (saved.review_status === "rejected") {
    return json({ error: "This address could not be confirmed. Please check it or ask an admin." }, 403);
  }

  await env.DB.prepare(
    `INSERT INTO member_emails (email_hash, home_key) VALUES (?, ?)
     ON CONFLICT(email_hash) DO UPDATE SET home_key = excluded.home_key`
  ).bind(session.email_hash, saved.home_key).run();

  return json({
    ok: true,
    home_label: labelFromKey(saved.home_key, config.streets),
    home_pending: saved.review_status !== "ok",
    home_rejected: false,
  });
}
