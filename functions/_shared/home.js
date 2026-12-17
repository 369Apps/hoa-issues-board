const SUFFIX = {
  road: "rd", rd: "rd",
  drive: "dr", dr: "dr",
  court: "ct", ct: "ct",
  lane: "ln", ln: "ln",
  street: "st", st: "st",
  trail: "trl", trl: "trl",
  circle: "cir", cir: "cir",
  way: "way",
  place: "pl", pl: "pl",
  parkway: "pkwy", pkwy: "pkwy",
  boulevard: "blvd", blvd: "blvd",
  terrace: "ter", ter: "ter",
  avenue: "ave", ave: "ave",
};

const SUFFIX_VALUES = new Set(Object.values(SUFFIX));

export function titleCase(value) {
  return String(value || "")
    .split(" ")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

export function labelFromKey(homeKey, streets) {
  const raw = String(homeKey || "");
  const bar = raw.indexOf("|");
  if (bar < 0) return raw;
  const house = raw.slice(0, bar);
  const rest = raw.slice(bar + 1);
  if (rest.startsWith("other:")) return `${house} ${titleCase(rest.slice(6))} (other street)`;
  const known = (streets || []).find((s) => s.key === rest);
  return `${house} ${known ? known.label : titleCase(rest)}`;
}

// Turns a house number and a street into one stable home key.
export function normalizeHome(houseRaw, streetRaw, otherRaw, streets) {
  const list = streets || [];
  const house = String(houseRaw ?? "").trim();
  if (!/^\d{1,5}$/.test(house)) return { error: "Please enter your house number using numbers only." };
  const houseNum = String(parseInt(house, 10));
  if (houseNum === "0") return { error: "Please enter your house number." };

  const street = String(streetRaw ?? "").trim().toLowerCase();
  const known = list.find((s) => s.key === street || s.label.toLowerCase() === street);
  if (known) {
    return {
      home_key: `${houseNum}|${known.key}`,
      house_number: houseNum,
      street: known.key,
      is_other: 0,
      label: `${houseNum} ${known.label}`,
    };
  }
  if (street !== "other") return { error: "Please pick your street from the list." };

  let typed = String(otherRaw ?? "").toLowerCase().replace(/[.,#]/g, " ").replace(/\s+/g, " ").trim();
  typed = typed.replace(new RegExp("^" + houseNum + "\\s+"), "");
  if (typed.length < 3 || typed.length > 40 || !/[a-z]/.test(typed)) {
    return { error: "Please type your street name." };
  }
  const parts = typed.split(" ");
  if (parts.length > 1 && SUFFIX[parts[parts.length - 1]]) {
    parts[parts.length - 1] = SUFFIX[parts[parts.length - 1]];
  }
  typed = parts.join(" ");
  const base = parts.length > 1 && SUFFIX_VALUES.has(parts[parts.length - 1])
    ? parts.slice(0, -1).join(" ")
    : typed;
  const match = list.find((s) =>
    s.key === typed ||
    s.label.toLowerCase() === typed ||
    (s.names || []).includes(base)
  );
  if (match) {
    return {
      home_key: `${houseNum}|${match.key}`,
      house_number: houseNum,
      street: match.key,
      is_other: 0,
      label: `${houseNum} ${match.label}`,
    };
  }
  return {
    home_key: `${houseNum}|other:${typed}`,
    house_number: houseNum,
    street: typed,
    is_other: 1,
    label: `${houseNum} ${titleCase(typed)}`,
  };
}

export async function ensureHome(db, home, requireHomeApproval) {
  const initial = home.is_other || requireHomeApproval ? "pending" : "ok";
  await db.prepare(
    `INSERT INTO homes (home_key, house_number, street, is_other, review_status)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(home_key) DO NOTHING`
  ).bind(home.home_key, home.house_number, home.street, home.is_other ? 1 : 0, initial).run();
  return db.prepare("SELECT * FROM homes WHERE home_key = ?").bind(home.home_key).first();
}
