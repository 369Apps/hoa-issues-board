export function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...extra,
    },
  });
}

export function cleanText(value, max) {
  return String(value ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

export function clientIp(request) {
  const cf = request.headers.get("cf-connecting-ip");
  if (cf && cf.trim()) return cf.trim().slice(0, 80);
  const fwd = request.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim().slice(0, 80) || "local";
  return "local";
}

export function rejectCrossSite(request) {
  if (request.method === "GET" || request.method === "HEAD") return null;
  const origin = request.headers.get("origin");
  if (!origin) return null;
  let host = "";
  try {
    host = new URL(origin).host;
  } catch {
    return json({ error: "Not allowed." }, 403);
  }
  if (host !== new URL(request.url).host) return json({ error: "Not allowed." }, 403);
  return null;
}

async function readLimited(request, max) {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      try { await reader.cancel(); } catch { /* already closed */ }
      return null;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export async function readBody(request) {
  const buf = await readLimited(request, 20000);
  if (buf === null) return { error: json({ error: "That request is too large." }, 413) };
  if (!buf.length) return { data: {} };
  try {
    const parsed = JSON.parse(new TextDecoder().decode(buf));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { data: {} };
    return { data: parsed };
  } catch {
    return { data: {} };
  }
}

export function dbReady(env) {
  if (env.DB) return null;
  return json({ error: "The issues list is not set up yet." }, 503);
}

export function saltReady(env) {
  if (String(env.IP_SALT || "").length >= 16) return null;
  return json({ error: "The server is missing a long IP_SALT secret." }, 503);
}
