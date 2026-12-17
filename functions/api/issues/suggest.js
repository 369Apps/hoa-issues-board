import { cleanText, clientIp, dbReady, json, readBody, rejectCrossSite, saltReady } from "../../_shared/http.js";
import { ensureHome } from "../../_shared/home.js";
import { rateLimit } from "../../_shared/rate.js";
import { resolveVoter } from "../../_shared/voter.js";

// POST /api/issues/suggest { title, description, house?, street?, other? }
// New suggestions stay hidden until an admin approves them.
export async function onRequestPost(context) {
  const { request, env } = context;
  const cross = rejectCrossSite(request);
  if (cross) return cross;
  const bad = dbReady(env);
  if (bad) return bad;
  const unsalted = saltReady(env);
  if (unsalted) return unsalted;
  const limited = await rateLimit(env, clientIp(request), "suggest");
  if (limited) return limited;

  const body = await readBody(request);
  if (body.error) return body.error;
  const title = cleanText(body.data.title, 80);
  const description = cleanText(body.data.description, 300);
  if (title.length < 4) return json({ error: "Please write a short title (at least 4 letters)." }, 400);

  const resolved = await resolveVoter(context, body.data, "suggest");
  if (resolved.error) return resolved.error;
  const { home, config } = resolved;
  const saved = await ensureHome(env.DB, home, config.requireHomeApproval);
  if (!saved) return json({ error: "Could not save that home." }, 500);
  if (saved.review_status === "rejected") {
    return json({ error: "This address could not be confirmed. Please check it." }, 403);
  }

  const dup = await env.DB.prepare(
    "SELECT id FROM issues WHERE lower(title) = lower(?) AND status != 'hidden'"
  ).bind(title).first();
  if (dup) return json({ error: "This issue may already be on the list. Please look again." }, 409);

  await env.DB.prepare(
    "INSERT INTO issues (title, description, status, suggested_by) VALUES (?, ?, 'pending', ?)"
  ).bind(title, description, home.home_key).run();
  return json({ ok: true, message: "Thank you. Your idea will show on the list after an admin approves it." });
}
