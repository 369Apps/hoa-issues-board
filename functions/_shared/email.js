import { log, logError } from "./log.js";

export function codeTtlSeconds(env) {
  const n = parseInt(env.CODE_TTL_SECONDS, 10);
  if (Number.isInteger(n) && n >= 60 && n <= 3600) return n;
  return 600;
}

export function devHooksOn(env) {
  const expose = String(env.DEV_EXPOSE_CODES || "") === "1";
  const sender = String(env.EMAIL_SENDER || "").trim().toLowerCase();
  return expose && (sender === "console" || sender === "dev" || sender === "noop");
}

export function signInText(siteName, code, ttlSeconds) {
  const minutes = Math.max(1, Math.round(ttlSeconds / 60));
  return [
    `Your ${siteName} sign-in code is ${code}.`,
    `It expires in ${minutes} minutes.`,
    "If you did not ask for this, you can ignore this email.",
  ].join("\n");
}

export function createSender(env) {
  const mode = String(env.EMAIL_SENDER || "").trim().toLowerCase();
  if (mode === "noop") return noopSender();
  if (mode === "console" || mode === "dev") return consoleSender();
  if (mode === "resend" || (mode === "" && env.RESEND_API_KEY)) return resendSender(env);
  return consoleSender();
}

function consoleSender() {
  return {
    kind: "console",
    async send(message) {
      // Local sender. The code is printed here on purpose so you can sign in without email.
      log("email_console", { to: message.to, subject: message.subject, code: message.code });
      return { ok: true };
    },
  };
}

function noopSender() {
  return {
    kind: "noop",
    async send() {
      log("email_noop", { ok: true });
      return { ok: true };
    },
  };
}

function resendSender(env) {
  return {
    kind: "resend",
    async send(message) {
      if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
        logError("email_resend_not_configured");
        return { ok: false, error: "Email is not configured yet." };
      }
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), 10000);
      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          signal: ac.signal,
          headers: {
            authorization: `Bearer ${env.RESEND_API_KEY}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({
            from: env.EMAIL_FROM,
            to: [message.to],
            subject: message.subject,
            text: message.text,
          }),
        });
        if (!res.ok) {
          logError("email_resend_failed", { status: res.status });
          return { ok: false, error: "Could not send the email. Please try again." };
        }
        log("email_resend", { ok: true });
        return { ok: true };
      } catch (err) {
        logError("email_resend_failed", { name: err instanceof Error ? err.name : "error" });
        return { ok: false, error: "Could not send the email. Please try again." };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
