import { clientIp, dbReady, json, readBody, rejectCrossSite, saltReady } from "../../_shared/http.js";
import { ensureHome } from "../../_shared/home.js";
import { countedVotes } from "../../_shared/issues.js";
import { rateLimit } from "../../_shared/rate.js";
import { resolveVoter } from "../../_shared/voter.js";

// POST /api/issues/vote { issue_id, value, house?, street?, other? }
// value 1 is up, -1 is down, 0 clears. One row per home. The same choice again stays put.
export async function onRequestPost(context) {
  const { request, env } = context;
  const cross = rejectCrossSite(request);
  if (cross) return cross;
  const bad = dbReady(env);
  if (bad) return bad;
  const unsalted = saltReady(env);
  if (unsalted) return unsalted;
  const limited = await rateLimit(env, clientIp(request), "vote");
  if (limited) return limited;

  const body = await readBody(request);
  if (body.error) return body.error;
  const id = parseInt(body.data.issue_id, 10);
  const value = Number(body.data.value);
  if (!Number.isInteger(id) || ![1, -1, 0].includes(value)) return json({ error: "Bad vote." }, 400);

  const resolved = await resolveVoter(context, body.data, "vote");
  if (resolved.error) return resolved.error;
  const { home, config } = resolved;

  const issue = await env.DB.prepare("SELECT id, status FROM issues WHERE id = ?").bind(id).first();
  if (!issue || issue.status !== "approved") return json({ error: "That issue is not open for votes." }, 404);

  const saved = await ensureHome(env.DB, home, config.requireHomeApproval);
  if (!saved) return json({ error: "Could not save that home." }, 500);
  if (saved.review_status === "rejected") {
    return json({ error: "This address could not be confirmed. Please check it." }, 403);
  }

  const current = await env.DB.prepare(
    "SELECT value FROM votes WHERE issue_id = ? AND home_key = ?"
  ).bind(id, home.home_key).first();
  let my = value;
  if (value === 0) {
    await env.DB.prepare("DELETE FROM votes WHERE issue_id = ? AND home_key = ?").bind(id, home.home_key).run();
    my = 0;
  } else if (!current || Number(current.value) !== value) {
    await env.DB.prepare(
      `INSERT INTO votes (issue_id, home_key, value) VALUES (?, ?, ?)
       ON CONFLICT(issue_id, home_key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
    ).bind(id, home.home_key, value).run();
  }

  const counts = await countedVotes(env.DB, id);
  return json({
    ok: true,
    issue_id: id,
    my_vote: my,
    up: counts.up,
    down: counts.down,
    net: counts.net,
    pending: saved.review_status !== "ok",
  });
}
