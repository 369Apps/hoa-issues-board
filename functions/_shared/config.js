import rawConfig from "../../site.config.json";

const DEFAULT_FOOTER = "Neighbor-run page, not an official HOA site";

function flag(value, fallback) {
  if (value === undefined || value === null || String(value).trim() === "") return fallback;
  const v = String(value).trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(v)) return true;
  if (["0", "false", "no", "off"].includes(v)) return false;
  return fallback;
}

export function sanitizeStreets(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const key = String(item.key || "").trim().toLowerCase();
    const label = String(item.label || "").trim().slice(0, 60);
    if (!key || !label) continue;
    if (key === "other" || key.includes("|") || key.startsWith("other:")) continue;
    const names = Array.isArray(item.names)
      ? item.names.map((n) => String(n).trim().toLowerCase()).filter((n) => n && !n.includes("|"))
      : [];
    out.push({ key, label, names });
  }
  return out;
}

export function getConfig(env) {
  const file = rawConfig && typeof rawConfig === "object" ? rawConfig : {};
  let streets = sanitizeStreets(file.streets);
  if (env.STREETS_JSON) {
    try {
      const parsed = JSON.parse(env.STREETS_JSON);
      const next = sanitizeStreets(parsed);
      if (next.length) streets = next;
    } catch {
      // Keep the streets from the config file.
    }
  }
  const name = String(env.SITE_NAME || file.siteName || "Community issues").trim().slice(0, 80) || "Community issues";
  const footer = String(env.FOOTER_TEXT || file.footer || DEFAULT_FOOTER).trim().slice(0, 240) || DEFAULT_FOOTER;
  return {
    name,
    footer,
    requireEmail: flag(env.REQUIRE_EMAIL, !!file.requireEmail),
    requireHomeApproval: flag(env.REQUIRE_HOME_APPROVAL, !!file.requireHomeApproval),
    streets,
  };
}

export function publicSite(config) {
  return {
    name: config.name,
    footer: config.footer,
    requireEmail: config.requireEmail,
    requireHomeApproval: config.requireHomeApproval,
    streets: config.streets.map((s) => ({ key: s.key, label: s.label })),
  };
}
