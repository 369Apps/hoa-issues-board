import { getConfig } from "../../_shared/config.js";
import { json, rejectCrossSite } from "../../_shared/http.js";
import { deleteSession, sessionCookie } from "../../_shared/session.js";

export async function onRequestPost(context) {
  const cross = rejectCrossSite(context.request);
  if (cross) return cross;
  if (!getConfig(context.env).requireEmail) return json({ error: "Email sign-in is turned off." }, 404);
  await deleteSession(context);
  return json({ ok: true }, 200, { "set-cookie": sessionCookie("", context.request, 0) });
}
