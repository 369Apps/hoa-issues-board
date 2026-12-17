import { readFile } from "node:fs/promises";
import path from "node:path";
import { req, sessionCookie } from "./http.mjs";

async function waitForLog(file, needle) {
  const { readFile: read } = await import("node:fs/promises");
  for (let i = 0; i < 30; i++) {
    try {
      const text = await read(file, "utf8");
      if (text.includes(needle)) return text;
    } catch { /* log not open yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  try { return await read(file, "utf8"); } catch { return ""; }
}

export async function runEmail(base, token, root, logPath, check) {
  const file = JSON.parse(await readFile(path.join(root, "site.config.json"), "utf8"));
  check("email phase: config file is still off by default", file.requireEmail === false && file.requireHomeApproval === false);
  const config = await req(base, "GET", "/api/config");
  check("email phase: server flags are on", config.data.requireEmail === true && config.data.requireHomeApproval === true, config.data);

  const open = await req(base, "GET", "/api/issues");
  check("email phase: browsing works without a session", open.status === 200 && open.data.signed_in === false && open.data.issues.length === 5);

  const denied = await req(base, "POST", "/api/issues/vote", {
    body: { issue_id: 1, value: 1 },
    ip: "10.2.0.1",
  });
  check("email phase: a vote without sign-in is refused", denied.status === 401, denied.status);

  const email = "home.one@example.com";
  let res = await req(base, "POST", "/api/auth/request", { body: { email }, ip: "10.2.0.2" });
  check("email phase: code issued", res.status === 200 && /^\d{6}$/.test(res.data.dev_code || ""), res.data && res.data.message);
  const log = await waitForLog(logPath, "email_console");
  check("email phase: dev sender logged the code", log.includes("email_console") && log.includes(email) && log.includes(res.data.dev_code));

  const wrong = res.data.dev_code === "000000" ? "111111" : "000000";
  const bad = await req(base, "POST", "/api/auth/verify", { body: { email, code: wrong }, ip: "10.2.0.2" });
  check("email phase: wrong code is rejected", bad.status === 401 && bad.data.error.includes("not right") && sessionCookie(bad.setCookie) === "");

  const good = await req(base, "POST", "/api/auth/verify", { body: { email, code: res.data.dev_code }, ip: "10.2.0.2" });
  const cookie = sessionCookie(good.setCookie);
  check("email phase: right code starts a session", good.status === 200 && cookie.startsWith("hoa_session="), good.status);
  const me = await req(base, "GET", "/api/auth/me", { cookie });
  check("email phase: session works and has no home yet", me.status === 200 && me.data.signed_in === true && me.data.has_home === false, me.data);

  res = await req(base, "POST", "/api/issues/vote", { body: { issue_id: 1, value: 1 }, cookie, ip: "10.2.0.3" });
  check("email phase: vote before a home is refused", res.status === 400, res.status);

  res = await req(base, "POST", "/api/auth/home", {
    body: { house: "120", street: "maple st" },
    cookie,
    ip: "10.2.0.3",
  });
  check("email phase: first sign-in links a home that needs approval", res.status === 200 && res.data.home_pending === true, res.data);

  const before = (await req(base, "GET", "/api/issues")).data.issues.find((i) => i.id === 1).up;
  res = await req(base, "POST", "/api/issues/vote", { body: { issue_id: 1, value: 1 }, cookie, ip: "10.2.0.3" });
  const after = (await req(base, "GET", "/api/issues")).data.issues.find((i) => i.id === 1).up;
  check("email phase: pending home vote is stored but not counted", res.status === 200 && res.data.pending === true && after === before, res.data);

  await req(base, "POST", "/api/issues/admin", {
    body: { action: "approve_home", home_key: "120|maple st" },
    token,
    ip: "10.2.0.9",
  });
  const counted = (await req(base, "GET", "/api/issues", { cookie })).data.issues.find((i) => i.id === 1);
  check("email phase: after home approval the vote counts", counted.up === before + 1 && counted.my_vote === 1, counted);

  const second = "home.two@example.com";
  res = await req(base, "POST", "/api/auth/request", { body: { email: second }, ip: "10.2.1.1" });
  const secondCode = res.data.dev_code;
  const secondLogin = await req(base, "POST", "/api/auth/verify", { body: { email: second, code: secondCode }, ip: "10.2.1.1" });
  const cookie2 = sessionCookie(secondLogin.setCookie);
  res = await req(base, "POST", "/api/auth/home", { body: { house: "0120", street: "Maple Street" }, cookie: cookie2, ip: "10.2.1.1" });
  check("email phase: a second email can link the same home", res.status === 200 && res.data.home_label.includes("120"), res.data);
  res = await req(base, "POST", "/api/issues/vote", {
    body: { issue_id: 1, value: -1, house: "999", street: "oak ave" },
    cookie: cookie2,
    ip: "10.2.1.1",
  });
  check("email phase: the session home is used, not the body address", res.status === 200 && res.data.my_vote === -1, res.data);
  const admin = await req(base, "GET", "/api/issues/admin", { token, ip: "10.2.0.9" });
  const rows = admin.data.votes.filter((v) => v.issue_id === 1);
  check("email phase: two emails still make one vote", rows.length === 1 && rows[0].home_key === "120|maple st" && rows[0].value === -1, rows);
  const probed = await req(base, "GET", "/api/issues?house=120&street=maple%20st");
  check("email phase: guessing an address does not reveal that home's vote", probed.data.issues.find((i) => i.id === 1).my_vote === 0);

  res = await req(base, "POST", "/api/issues/suggest", {
    body: { title: "Example: More shade at the park", description: "From a signed-in home." },
    cookie,
    ip: "10.2.2.1",
  });
  check("email phase: signed-in suggestion is accepted", res.status === 200, res.data);
  const pub = JSON.stringify((await req(base, "GET", "/api/issues")).data);
  const adminText = JSON.stringify((await req(base, "GET", "/api/issues/admin", { token, ip: "10.2.0.9" })).data);
  check("email phase: the email is not in the public or admin JSON", !pub.includes(email) && !adminText.includes(email) && !pub.includes("home_key"));

  const expEmail = "expire.user@example.com";
  res = await req(base, "POST", "/api/auth/request", { body: { email: expEmail }, ip: "10.2.3.1" });
  const expCode = res.data.dev_code;
  const expired = await req(base, "POST", "/api/auth/dev/expire", { token, ip: "10.2.0.9" });
  check("email phase: dev hook can expire codes", expired.status === 200, expired.status);
  res = await req(base, "POST", "/api/auth/verify", { body: { email: expEmail, code: expCode }, ip: "10.2.3.1" });
  check("email phase: an expired code is rejected", res.status === 401 && res.data.error.includes("expired"), res.data);
  res = await req(base, "POST", "/api/auth/request", { body: { email: expEmail }, ip: "10.2.3.2" });
  const fresh = await req(base, "POST", "/api/auth/verify", { body: { email: expEmail, code: res.data.dev_code }, ip: "10.2.3.2" });
  check("email phase: a new code works after the old one expires", fresh.status === 200 && sessionCookie(fresh.setCookie) !== "");

  const lockEmail = "attempts.user@example.com";
  res = await req(base, "POST", "/api/auth/request", { body: { email: lockEmail }, ip: "10.2.4.1" });
  const lockCode = res.data.dev_code;
  let last = null;
  for (let i = 0; i < 5; i++) {
    const attempt = lockCode === "000000" ? "111111" : "000000";
    last = await req(base, "POST", "/api/auth/verify", { body: { email: lockEmail, code: attempt }, ip: "10.2.4.1" });
  }
  check("email phase: too many wrong codes lock the code", last.status === 401 && last.data.error.includes("Too many tries"), last.data);
  res = await req(base, "POST", "/api/auth/verify", { body: { email: lockEmail, code: lockCode }, ip: "10.2.4.1" });
  check("email phase: the right code fails after the lock", res.status === 401, res.data);
  res = await req(base, "POST", "/api/auth/request", { body: { email: lockEmail }, ip: "10.2.4.2" });
  const unlocked = await req(base, "POST", "/api/auth/verify", { body: { email: lockEmail, code: res.data.dev_code }, ip: "10.2.4.2" });
  check("email phase: a new code works after the lock", unlocked.status === 200, unlocked.status);

  const out = await req(base, "POST", "/api/auth/logout", { cookie, ip: "10.2.0.3" });
  const afterOut = await req(base, "GET", "/api/auth/me", { cookie });
  check("email phase: logout ends the session", out.status === 200 && afterOut.data.signed_in === false, afterOut.data);

  const burst = [];
  for (let i = 0; i < 11; i++) {
    const one = await req(base, "POST", "/api/auth/request", {
      body: { email: `rate${i}@example.com` },
      ip: "10.4.4.4",
    });
    burst.push(one.status);
  }
  check("email phase: code requests are rate limited per IP", burst[9] === 200 && burst[10] === 429, burst);

  const pages = await fetch(base + "/");
  const html = await pages.text();
  check("email phase: pages still have no em dashes", !html.includes("\u2014") && !html.includes("\u2013"));
}
