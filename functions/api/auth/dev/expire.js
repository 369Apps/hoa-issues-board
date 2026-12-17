import { requireAdmin } from "../../../_shared/admin.js";
import { devHooksOn } from "../../../_shared/email.js";
import { dbReady, json, rejectCrossSite } from "../../../_shared/http.js";

// Test-only. Marks unused codes as expired. 404 unless the dev sender hooks are on.
export async function onRequestPost(context) {
  if (!devHooksOn(context.env)) return json({ error: "Not found." }, 404);
  const cross = rejectCrossSite(context.request);
  if (cross) return cross;
  const bad = dbReady(context.env);
  if (bad) return bad;
  const deny = await requireAdmin(context);
  if (deny) return deny;
  await context.env.DB.prepare("UPDATE email_codes SET expires_at = 1 WHERE used = 0").run();
  return json({ ok: true });
}
