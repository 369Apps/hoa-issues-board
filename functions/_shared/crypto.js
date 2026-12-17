export async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(text)));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Hash both sides first so the compare does not leak the length of a secret.
export async function secretsMatch(provided, expected) {
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(String(provided))),
    crypto.subtle.digest("SHA-256", enc.encode(String(expected))),
  ]);
  const aa = new Uint8Array(a);
  const bb = new Uint8Array(b);
  try {
    if (typeof crypto.subtle.timingSafeEqual === "function") {
      return crypto.subtle.timingSafeEqual(aa, bb);
    }
  } catch {
    // Fall through to a fixed-length XOR compare.
  }
  let diff = 0;
  for (let i = 0; i < aa.length; i++) diff |= aa[i] ^ bb[i];
  return diff === 0;
}

export function randomToken() {
  const buf = new Uint8Array(32);
  crypto.getRandomValues(buf);
  return [...buf].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// 6 digits, rejection-sampled so the modulo does not bias the code.
export function randomCode() {
  const span = 1000000;
  const max = 4294967296;
  const cutoff = max - (max % span);
  const buf = new Uint32Array(1);
  let n = cutoff;
  while (n >= cutoff) {
    crypto.getRandomValues(buf);
    n = buf[0];
  }
  return String(n % span).padStart(6, "0");
}

export async function hashEmail(salt, email) {
  return sha256(`${salt}|email|${email}`);
}

export async function hashCode(salt, emailHashValue, code) {
  return sha256(`${salt}|code|${emailHashValue}|${code}`);
}
