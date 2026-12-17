export async function req(base, method, path, { body, ip, token, cookie, origin } = {}) {
  const headers = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (ip) headers["cf-connecting-ip"] = ip;
  if (token !== undefined) headers.authorization = "Bearer " + token;
  if (cookie) headers.cookie = cookie;
  if (origin) headers.origin = origin;
  const res = await fetch(base + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : {}; } catch { data = text; }
  const setCookie = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  return { status: res.status, data, text, setCookie };
}

export function sessionCookie(setCookie) {
  for (const line of setCookie || []) {
    const match = /hoa_session=([^;]+)/.exec(line);
    if (match && match[1]) return "hoa_session=" + match[1];
  }
  return "";
}

export async function text(base, path) {
  const res = await fetch(base + path);
  return { status: res.status, text: await res.text() };
}
