import { readFile } from "node:fs/promises";
import path from "node:path";
import { req, text } from "./http.mjs";

function issueById(list, id) {
  return list.issues.find((item) => item.id === id);
}

export async function runCore(base, token, root, check) {
  const file = JSON.parse(await readFile(path.join(root, "site.config.json"), "utf8"));
  check("config file: email sign-in is off", file.requireEmail === false);
  check("config file: home approval is off", file.requireHomeApproval === false);
  check("config file: footer is the default disclaimer", file.footer === "Neighbor-run page, not an official HOA site");

  const config = await req(base, "GET", "/api/config");
  check("config endpoint: example site name", config.status === 200 && config.data.name === "Example Community Issues");
  check("config endpoint: flags stay off", config.data.requireEmail === false && config.data.requireHomeApproval === false);
  const streetLabels = (config.data.streets || []).map((s) => s.label).join("|");
  check("config endpoint: sample streets", streetLabels.includes("Maple Street") && streetLabels.includes("Oak Avenue") && streetLabels.includes("Cedar Lane"));

  let list = (await req(base, "GET", "/api/issues")).data;
  check("seed: 5 example issues start at zero", list.issues.length === 5 && list.issues.every((item) => item.example && item.up === 0 && item.down === 0));
  const dumped = JSON.stringify(list);
  check("public list hides who voted", !dumped.includes("home_key") && !dumped.includes("suggested_by") && !dumped.includes("@"));

  const vote = (house, street, issue, value, ip = "10.1.0.1", other) => {
    const body = { house, street, issue_id: issue, value };
    if (other !== undefined) body.other = other;
    return req(base, "POST", "/api/issues/vote", { body, ip });
  };
  const admin = () => req(base, "GET", "/api/issues/admin", { token, ip: "10.1.0.2" });

  let res = await vote("12", "maple st", 1, 1);
  check("vote up works", res.status === 200 && res.data.up === 1 && res.data.my_vote === 1, res.data);
  await vote("12", "maple st", 1, 1);
  let rows = (await admin()).data.votes.filter((v) => v.issue_id === 1);
  check("the same home voting again does not add a second vote", rows.length === 1, rows);

  for (const [house, street] of [[" 12 ", "Maple Street"], ["012", "MAPLE ST"], ["12", "maple st "]]) {
    await vote(house, street, 1, 1);
    await vote(house, street, 1, -1);
  }
  rows = (await admin()).data.votes.filter((v) => v.issue_id === 1);
  check("address spacing, casing, and leading zeros are one home", rows.length === 1 && rows[0].value === -1, rows);
  list = (await req(base, "GET", "/api/issues?house=12&street=maple%20st")).data;
  const mine = issueById(list, 1);
  check("switching from up to down is stored as down", mine.down === 1 && mine.up === 0 && mine.my_vote === -1, mine);

  await vote("12", "other", 1, -1, "10.1.0.1", "Maple Road");
  rows = (await admin()).data.votes.filter((v) => v.issue_id === 1);
  check("other text that is really a listed street maps to that street", rows.length === 1, rows);

  for (const house of ["21", "22", "23"]) await vote(house, "maple st", 3, 1, "10.1.1." + house);
  await vote("31", "oak ave", 4, 1, "10.1.2.1");
  await vote("32", "oak ave", 4, 1, "10.1.2.2");
  await vote("33", "oak ave", 4, -1, "10.1.2.3");
  await vote("41", "cedar ln", 5, -1, "10.1.3.1");
  list = (await req(base, "GET", "/api/issues")).data;
  const nets = list.issues.map((item) => item.net);
  const sorted = [...nets].sort((a, b) => b - a);
  check("list is sorted by net votes", nets.join(",") === sorted.join(","), nets);
  check("top issue is the one with net 3", list.issues[0].id === 3 && list.issues[0].net === 3, list.issues[0]);
  check("the lowest net is last", list.issues[list.issues.length - 1].net === Math.min(...nets));

  res = await vote("15", "other", 3, 1, "10.1.4.1", "Willow Way");
  check("other street vote is saved but pending", res.status === 200 && res.data.pending === true, res.data);
  check("pending other vote is not counted yet", issueById((await req(base, "GET", "/api/issues")).data, 3).up === 3);
  let adminBody = (await admin()).data;
  check("distinct homes are counted", adminBody.totals.homes_voted === 8, adminBody.totals);
  const pending = adminBody.homes.filter((h) => h.review_status === "pending");
  check("admin sees the other address waiting", pending.length === 1 && pending[0].home_key.includes("willow way"), pending);
  await req(base, "POST", "/api/issues/admin", {
    body: { action: "approve_home", home_key: pending[0].home_key },
    token,
    ip: "10.1.0.2",
  });
  check("after approval the other vote counts", issueById((await req(base, "GET", "/api/issues")).data, 3).up === 4);
  adminBody = (await admin()).data;
  check("distinct homes include the approved address", adminBody.totals.homes_voted === 9, adminBody.totals);

  check("bad house number is rejected", (await vote("abc", "maple st", 3, 1, "10.1.5.1")).status === 400);
  check("a street that is not in the list is rejected", (await vote("12", "main st", 3, 1, "10.1.5.2")).status === 400);
  check("house number zero is rejected", (await vote("0", "maple st", 3, 1, "10.1.5.3")).status === 400);

  res = await req(base, "POST", "/api/issues/suggest", {
    body: { title: "Add a bike rack by the park", description: "Example suggestion.", house: "21", street: "maple st" },
    ip: "10.1.6.1",
  });
  check("suggest: accepted", res.status === 200, res.data);
  check("suggest: hidden until approved", !(await req(base, "GET", "/api/issues")).data.issues.some((i) => i.title === "Add a bike rack by the park"));
  adminBody = (await admin()).data;
  const suggested = adminBody.issues.filter((i) => i.title === "Add a bike rack by the park");
  check("suggest: admin sees it as pending", suggested.length === 1 && suggested[0].status === "pending");
  check("suggest: pending issue cannot be voted on", (await vote("22", "maple st", suggested[0].id, 1, "10.1.6.2")).status === 404);
  await req(base, "POST", "/api/issues/admin", { body: { action: "approve", issue_id: suggested[0].id }, token, ip: "10.1.0.2" });
  check("admin approve: suggestion is public", (await req(base, "GET", "/api/issues")).data.issues.some((i) => i.title === "Add a bike rack by the park"));
  await req(base, "POST", "/api/issues/admin", { body: { action: "hide", issue_id: suggested[0].id }, token, ip: "10.1.0.2" });
  check("admin hide: issue leaves the public list", !(await req(base, "GET", "/api/issues")).data.issues.some((i) => i.title === "Add a bike rack by the park"));
  await req(base, "POST", "/api/issues/admin", { body: { action: "unhide", issue_id: suggested[0].id }, token, ip: "10.1.0.2" });
  check("admin unhide: issue shows again", (await req(base, "GET", "/api/issues")).data.issues.some((i) => i.title === "Add a bike rack by the park"));
  await req(base, "POST", "/api/issues/admin", { body: { action: "hide", issue_id: suggested[0].id }, token, ip: "10.1.0.2" });

  res = await req(base, "POST", "/api/issues/suggest", {
    body: { title: "Example: Repaint the playground", description: "dup", house: "21", street: "maple st" },
    ip: "10.1.6.3",
  });
  check("suggest: duplicate title is rejected", res.status === 409, res.status);

  res = await req(base, "POST", "/api/issues/suggest", {
    body: { title: "Fix the loose mailbox", description: "", house: "7771", street: "maple st" },
    ip: "10.1.6.4",
  });
  check("suggest from a fresh home is accepted", res.status === 200, res.status);
  const pub = JSON.stringify((await req(base, "GET", "/api/issues")).data);
  check("suggester address is not on the public list", !pub.includes("7771"));
  adminBody = (await admin()).data;
  const fromHome = adminBody.issues.find((i) => i.title === "Fix the loose mailbox");
  check("admin can see which home suggested it", fromHome && fromHome.suggested_by === "7771|maple st", fromHome && fromHome.suggested_by);
  await req(base, "POST", "/api/issues/admin", { body: { action: "hide", issue_id: fromHome.id }, token, ip: "10.1.0.2" });

  check("admin GET denied without a token", (await req(base, "GET", "/api/issues/admin", { ip: "10.1.8.1" })).status === 401);
  check("admin GET denied with a wrong token", (await req(base, "GET", "/api/issues/admin", { token: "not-the-token", ip: "10.1.8.2" })).status === 401);
  check("admin POST denied without a token", (await req(base, "POST", "/api/issues/admin", { body: { action: "hide", issue_id: 1 }, ip: "10.1.8.3" })).status === 401);
  check("a denied admin call does not hide an issue", (await req(base, "GET", "/api/issues")).data.issues.some((i) => i.id === 1));
  res = await admin();
  check("admin GET allowed with the token", res.status === 200 && Array.isArray(res.data.issues));

  const homePage = await text(base, "/");
  const adminPage = await text(base, "/admin/");
  const boardJs = await text(base, "/board.js");
  const adminJs = await text(base, "/admin.js");
  check("home page loads", homePage.status === 200 && homePage.text.includes("Neighbor-run page, not an official HOA site"));
  check("admin page loads", adminPage.status === 200);
  const missing = await text(base, "/issues");
  check("old /issues path is not the board", missing.status === 404 && missing.text.includes("Page not found") && !missing.text.includes('id="list"'), missing.status);
  const pages = homePage.text + adminPage.text + boardJs.text + adminJs.text;
  check("admin token is not in the pages", !pages.includes(token));
  check("no em dashes in the pages", !pages.includes("\u2014") && !pages.includes("\u2013") && !pages.includes("&mdash;"));
  const apiText = JSON.stringify((await req(base, "GET", "/api/issues")).data) + JSON.stringify((await admin()).data);
  check("no em dashes in API text", !apiText.includes("\u2014") && !apiText.includes("\u2013"));

  const before = issueById((await req(base, "GET", "/api/issues")).data, 5).down;
  await req(base, "POST", "/api/issues/admin", {
    body: { action: "remove_vote", issue_id: 5, home_key: "41|cedar ln" },
    token,
    ip: "10.1.0.2",
  });
  check("admin can remove a bad vote", issueById((await req(base, "GET", "/api/issues")).data, 5).down === before - 1);

  res = await vote("12", "maple st", 1, 0, "10.1.0.9");
  check("a home can clear its vote", res.status === 200 && res.data.my_vote === 0 && res.data.down === 0, res.data);

  res = await req(base, "POST", "/api/issues/admin", {
    body: { action: "add", title: "Example: Extra bench", description: "Added in the test." },
    token,
    ip: "10.1.0.2",
  });
  check("admin can add an issue", res.status === 200);
  const added = (await req(base, "GET", "/api/issues")).data.issues.find((i) => i.title === "Example: Extra bench");
  check("an admin-added issue shows right away", !!added && added.example === false);
  if (added) await req(base, "POST", "/api/issues/admin", { body: { action: "hide", issue_id: added.id }, token, ip: "10.1.0.2" });

  res = await vote("19", "other", 2, 1, "10.1.9.1", "Birch Road");
  check("another other-street vote is pending", res.status === 200 && res.data.pending === true);
  adminBody = (await admin()).data;
  const birch = adminBody.homes.find((h) => String(h.home_key).includes("birch"));
  await req(base, "POST", "/api/issues/admin", { body: { action: "reject_home", home_key: birch.home_key }, token, ip: "10.1.0.2" });
  res = await vote("19", "other", 2, 1, "10.1.9.2", "Birch Road");
  check("a rejected address cannot vote", res.status === 403, res.status);

  res = await req(base, "POST", "/api/issues/vote", {
    body: { issue_id: 2, value: 1, house: "12", street: "maple st" },
    origin: "https://evil.example",
    ip: "10.1.9.3",
  });
  check("a vote from another site is refused", res.status === 403, res.status);

  check("email sign-in route is off", (await req(base, "POST", "/api/auth/request", { body: { email: "a@example.com" }, ip: "10.1.9.4" })).status === 404);
  check("dev expire route is off", (await req(base, "POST", "/api/auth/dev/expire", { token, ip: "10.1.9.5" })).status === 404);

  const codes = [];
  for (let k = 0; k < 31; k++) {
    const one = await vote("90", "maple st", 2, k % 2 === 0 ? 1 : -1, "10.9.9.9");
    codes.push(one.status);
  }
  check("rate limit: 31st vote from one IP gets 429", codes[29] === 200 && codes[30] === 429, codes);
  check("rate limit: a different IP is not blocked", (await vote("91", "maple st", 2, 1, "10.9.9.10")).status === 200);

  const suggestCodes = [];
  for (let k = 0; k < 6; k++) {
    const one = await req(base, "POST", "/api/issues/suggest", {
      body: { title: `Suggestion number ${k}`, description: "", house: "92", street: "maple st" },
      ip: "10.8.8.8",
    });
    suggestCodes.push(one.status);
  }
  check("rate limit: 6th suggestion from one IP gets 429", suggestCodes[4] === 200 && suggestCodes[5] === 429, suggestCodes);
  adminBody = (await admin()).data;
  for (const issue of adminBody.issues) {
    if (/^Suggestion number /.test(issue.title)) {
      await req(base, "POST", "/api/issues/admin", { body: { action: "hide", issue_id: issue.id }, token, ip: "10.1.0.2" });
    }
  }
}
