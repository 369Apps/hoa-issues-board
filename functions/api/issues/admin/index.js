import { requireAdmin } from "../../../_shared/admin.js";
import { getConfig, publicSite } from "../../../_shared/config.js";
import { cleanText, dbReady, json, readBody, rejectCrossSite } from "../../../_shared/http.js";
import { labelFromKey } from "../../../_shared/home.js";

export async function onRequestGet(context) {
  const { env } = context;
  const bad = dbReady(env);
  if (bad) return bad;
  const deny = await requireAdmin(context);
  if (deny) return deny;
  const config = getConfig(env);
  const db = env.DB;

  const issues = (await db.prepare(
    `SELECT i.id, i.title, i.description, i.status, i.is_example, i.source_note, i.suggested_by, i.created_at,
       COALESCE(SUM(CASE WHEN v.value = 1 AND h.review_status = 'ok' THEN 1 ELSE 0 END), 0) AS up,
       COALESCE(SUM(CASE WHEN v.value = -1 AND h.review_status = 'ok' THEN 1 ELSE 0 END), 0) AS down,
       COALESCE(SUM(CASE WHEN v.home_key IS NOT NULL AND h.review_status != 'ok' THEN 1 ELSE 0 END), 0) AS waiting,
       COUNT(DISTINCT CASE WHEN h.review_status = 'ok' THEN v.home_key END) AS homes
     FROM issues i
     LEFT JOIN votes v ON v.issue_id = i.id
     LEFT JOIN homes h ON h.home_key = v.home_key
     GROUP BY i.id
     ORDER BY CASE i.status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END, (up - down) DESC, i.id ASC`
  ).all()).results || [];

  const votes = (await db.prepare(
    `SELECT v.issue_id, v.home_key, v.value, v.updated_at, h.review_status, i.title
     FROM votes v
     JOIN homes h ON h.home_key = v.home_key
     JOIN issues i ON i.id = v.issue_id
     ORDER BY v.updated_at DESC, v.issue_id`
  ).all()).results || [];

  const homes = (await db.prepare(
    `SELECT h.home_key, h.house_number, h.street, h.is_other, h.review_status, h.first_seen,
       (SELECT COUNT(*) FROM votes v WHERE v.home_key = h.home_key) AS votes
     FROM homes h
     ORDER BY CASE h.review_status WHEN 'pending' THEN 0 WHEN 'rejected' THEN 1 ELSE 2 END, h.first_seen DESC`
  ).all()).results || [];

  const totals = await db.prepare(
    `SELECT COUNT(DISTINCT CASE WHEN h.review_status = 'ok' THEN v.home_key END) AS homes_voted,
            COUNT(CASE WHEN h.review_status = 'ok' THEN 1 END) AS votes_counted
     FROM votes v JOIN homes h ON h.home_key = v.home_key`
  ).first();

  return json({
    settings: publicSite(config),
    totals: {
      homes_voted: Number(totals?.homes_voted) || 0,
      votes_counted: Number(totals?.votes_counted) || 0,
    },
    issues: issues.map((issue) => ({
      ...issue,
      up: Number(issue.up) || 0,
      down: Number(issue.down) || 0,
      waiting: Number(issue.waiting) || 0,
      homes: Number(issue.homes) || 0,
      is_example: Number(issue.is_example) === 1,
      suggested_label: issue.suggested_by ? labelFromKey(issue.suggested_by, config.streets) : "",
    })),
    votes: votes.map((vote) => ({
      ...vote,
      value: Number(vote.value),
      home_label: labelFromKey(vote.home_key, config.streets),
    })),
    homes: homes.map((home) => ({
      ...home,
      is_other: Number(home.is_other) === 1,
      votes: Number(home.votes) || 0,
      label: labelFromKey(home.home_key, config.streets),
    })),
  });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const cross = rejectCrossSite(request);
  if (cross) return cross;
  const bad = dbReady(env);
  if (bad) return bad;
  const deny = await requireAdmin(context);
  if (deny) return deny;
  const body = await readBody(request);
  if (body.error) return body.error;
  const db = env.DB;
  const action = String(body.data.action || "");
  const id = parseInt(body.data.issue_id, 10);
  const key = String(body.data.home_key || "");

  if (["approve", "unhide", "hide"].includes(action)) {
    if (!Number.isInteger(id)) return json({ error: "That issue was not found." }, 400);
    const issue = await db.prepare("SELECT id FROM issues WHERE id = ?").bind(id).first();
    if (!issue) return json({ error: "That issue was not found." }, 404);
    const status = action === "hide" ? "hidden" : "approved";
    await db.prepare("UPDATE issues SET status = ?, updated_at = datetime('now') WHERE id = ?").bind(status, id).run();
    return json({ ok: true });
  }

  if (action === "add") {
    const title = cleanText(body.data.title, 80);
    const description = cleanText(body.data.description, 300);
    if (title.length < 4) return json({ error: "Please write a short title (at least 4 letters)." }, 400);
    await db.prepare(
      "INSERT INTO issues (title, description, status, source_note) VALUES (?, ?, 'approved', 'Added by admin')"
    ).bind(title, description).run();
    return json({ ok: true });
  }

  if (action === "approve_home" || action === "reject_home") {
    if (!key || key.length > 80) return json({ error: "That address was not found." }, 400);
    const home = await db.prepare("SELECT home_key FROM homes WHERE home_key = ?").bind(key).first();
    if (!home) return json({ error: "That address was not found." }, 404);
    if (action === "approve_home") {
      await db.prepare("UPDATE homes SET review_status = 'ok' WHERE home_key = ?").bind(key).run();
    } else {
      await db.prepare("UPDATE homes SET review_status = 'rejected' WHERE home_key = ?").bind(key).run();
      await db.prepare("DELETE FROM votes WHERE home_key = ?").bind(key).run();
    }
    return json({ ok: true });
  }

  if (action === "remove_vote") {
    if (!Number.isInteger(id) || !key) return json({ error: "That vote was not found." }, 400);
    await db.prepare("DELETE FROM votes WHERE issue_id = ? AND home_key = ?").bind(id, key).run();
    return json({ ok: true });
  }

  return json({ error: "Unknown action." }, 400);
}
