import { getConfig, publicSite } from "../../_shared/config.js";
import { dbReady, json } from "../../_shared/http.js";
import { normalizeHome } from "../../_shared/home.js";
import { listPublicIssues, votesForHome } from "../../_shared/issues.js";
import { getSession, sessionView } from "../../_shared/session.js";

// GET /api/issues[?house=&street=&other=]
// The public list never includes who voted. my_vote is only for the requester.
export async function onRequestGet(context) {
  const { request, env } = context;
  const bad = dbReady(env);
  if (bad) return bad;
  const config = getConfig(env);
  const db = env.DB;
  let view = { signed_in: false, has_home: false, home_label: "", home_pending: false, home_rejected: false };
  let homeKey = null;

  if (config.requireEmail) {
    const session = await getSession(context);
    view = sessionView(session, config);
    if (session && session.home_key && session.review_status !== "rejected") homeKey = session.home_key;
  } else {
    const url = new URL(request.url);
    if (url.searchParams.get("house")) {
      const home = normalizeHome(
        url.searchParams.get("house"),
        url.searchParams.get("street"),
        url.searchParams.get("other"),
        config.streets
      );
      if (!home.error) {
        homeKey = home.home_key;
        const row = await db.prepare("SELECT review_status FROM homes WHERE home_key = ?").bind(home.home_key).first();
        view.home_pending = row ? row.review_status !== "ok" : !!home.is_other;
        view.home_label = home.label;
      }
    }
  }

  const issues = await listPublicIssues(db);
  const mine = homeKey ? await votesForHome(db, homeKey) : {};
  return json({
    site: publicSite(config),
    ...view,
    issues: issues.map((issue) => ({ ...issue, my_vote: mine[issue.id] ?? 0 })),
  });
}
