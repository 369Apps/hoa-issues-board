import { getConfig } from "../../_shared/config.js";
import { dbReady, json } from "../../_shared/http.js";
import { getSession, sessionView } from "../../_shared/session.js";

export async function onRequestGet(context) {
  const config = getConfig(context.env);
  if (!config.requireEmail) {
    return json({ require_email: false, signed_in: false, has_home: false });
  }
  const bad = dbReady(context.env);
  if (bad) return bad;
  const session = await getSession(context);
  return json({ require_email: true, ...sessionView(session, config) });
}
