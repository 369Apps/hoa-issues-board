import { json } from "./http.js";
import { getConfig } from "./config.js";
import { normalizeHome } from "./home.js";
import { getSession } from "./session.js";

// Email mode uses the signed-in home only. Address mode uses the submitted address.
export async function resolveVoter(context, body, purpose) {
  const config = getConfig(context.env);
  if (config.requireEmail) {
    const session = await getSession(context);
    if (!session) {
      const error = purpose === "suggest"
        ? "Please sign in to suggest an issue."
        : "Please sign in to vote.";
      return { error: json({ error }, 401), config };
    }
    if (!session.home_key || session.review_status === "rejected") {
      const error = session.review_status === "rejected"
        ? "This address could not be confirmed. Please check it or ask an admin."
        : "Please add your home address first.";
      const status = session.review_status === "rejected" ? 403 : 400;
      return { error: json({ error }, status), config };
    }
    return {
      config,
      home: {
        home_key: session.home_key,
        house_number: session.house_number,
        street: session.street,
        is_other: Number(session.is_other) ? 1 : 0,
      },
    };
  }
  const home = normalizeHome(body.house, body.street, body.other, config.streets);
  if (home.error) return { error: json({ error: home.error }, 400), config };
  return { config, home };
}
