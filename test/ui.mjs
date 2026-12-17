import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright";
import { req } from "./http.mjs";

async function shot(browser, base, viewport, mobile, file) {
  const context = await browser.newContext({
    viewport,
    isMobile: mobile,
    hasTouch: mobile,
    colorScheme: "light",
  });
  const page = await context.newPage();
  await page.goto(base + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".issue");
  await page.waitForFunction(() => (document.querySelector("#siteName")?.textContent || "").includes("Example"));
  await mkdir(path.dirname(file), { recursive: true });
  await page.screenshot({ path: file, fullPage: true, animations: "disabled" });
  await context.close();
}

export async function screenshots(base, root) {
  const browser = await chromium.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  try {
    await shot(browser, base, { width: 390, height: 844 }, true, path.join(root, "docs", "phone.png"));
    await shot(browser, base, { width: 1280, height: 900 }, false, path.join(root, "docs", "desktop.png"));
  } finally {
    await browser.close();
  }
}

async function runViewport(browser, base, token, opts, check) {
  const { label, viewport, mobile, house, suggestTitle, other } = opts;
  const context = await browser.newContext({
    viewport,
    isMobile: mobile,
    hasTouch: mobile,
    colorScheme: "light",
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  await page.goto(base + "/", { waitUntil: "domcontentloaded" });
  await page.waitForSelector(".issue");
  const count = await page.locator(".issue").count();
  check(`UI ${label}: list renders`, count >= 5, count);

  await page.locator(".issue").first().locator(".vote.up").click();
  check(`UI ${label}: voting before saving a home asks for the home`, await page.locator("#homeErr").isVisible());

  await page.fill("#house", house);
  await page.selectOption("#street", "cedar ln");
  await page.click("#saveHome");
  await page.waitForSelector("#homeSaved:not(.hidden)");
  check(`UI ${label}: home saved and shown`, (await page.innerText("#homeText")).includes(house) && (await page.innerText("#homeText")).includes("Cedar"));

  const first = page.locator(".issue").first();
  const fid = await first.getAttribute("data-id");
  const upBefore = Number(await first.locator(".vote.up .n").innerText());
  await first.locator(".vote.up").click();
  await page.waitForSelector(`.issue[data-id="${fid}"] .vote.up.on`);
  const upAfter = Number(await page.locator(`.issue[data-id="${fid}"] .vote.up .n`).innerText());
  check(`UI ${label}: up vote counted and highlighted`, upAfter === upBefore + 1, [upBefore, upAfter]);

  await page.locator(`.issue[data-id="${fid}"] .vote.down`).click();
  await page.waitForSelector(`.issue[data-id="${fid}"] .vote.down.on`);
  const card = page.locator(`.issue[data-id="${fid}"]`);
  check(
    `UI ${label}: switching to down moves the vote`,
    Number(await card.locator(".vote.up .n").innerText()) === upBefore && await card.locator(".vote.up.on").count() === 0
  );

  await page.reload();
  await page.waitForSelector("#homeSaved:not(.hidden)");
  check(`UI ${label}: address remembered after reload`, (await page.innerText("#homeText")).includes(house));
  check(`UI ${label}: my vote remembered after reload`, await page.locator(`.issue[data-id="${fid}"] .vote.down.on`).count() === 1);

  const netEls = await page.locator(".issue .net").all();
  const nets = [];
  for (const el of netEls) {
    const raw = (await el.innerText()).replace(/net/gi, "").replace("+", "").trim();
    nets.push(Number(raw));
  }
  const sorted = [...nets].sort((a, b) => b - a);
  check(`UI ${label}: cards shown in net vote order`, nets.join(",") === sorted.join(","), nets);

  const box = await page.locator(".issue .vote").first().boundingBox();
  check(`UI ${label}: vote buttons are big tap targets`, box && box.height >= 44, box);

  await page.click("#showSuggest");
  await page.fill("#sTitle", suggestTitle);
  await page.fill("#sDesc", "Example suggestion from the test.");
  await page.click("#suggestForm button[type=submit]");
  await page.waitForSelector("#sMsg.ok");
  check(`UI ${label}: suggestion says it waits for approval`, (await page.innerText("#sMsg")).includes("after an admin approves"));
  await page.reload();
  await page.waitForSelector(".issue");
  check(`UI ${label}: suggestion is not public yet`, !(await page.innerText("#list")).includes(suggestTitle));

  await page.goto(base + "/admin/");
  await page.fill("#token", "wrong-token");
  await page.click("#loginBtn");
  await page.waitForSelector("#loginErr:not(.hidden)");
  check(`UI ${label}: admin page refuses a wrong token`, await page.locator("#panel").isHidden());
  await page.fill("#token", token);
  await page.click("#loginBtn");
  await page.waitForSelector("#panel:not(.hidden)");
  const pend = page.locator("#issues .card", { hasText: suggestTitle });
  check(`UI ${label}: admin sees the new suggestion`, await pend.count() === 1);
  const approved = page.waitForResponse((r) => r.url().includes("/api/issues/admin") && r.request().method() === "POST");
  await pend.locator("button[data-a=approve]").click();
  await approved;
  await page.goto(base + "/");
  await page.waitForSelector(".issue");
  check(`UI ${label}: approved suggestion is public`, (await page.innerText("#list")).includes(suggestTitle));
  check(`UI ${label}: no page errors`, errors.length === 0, errors);

  if (other) {
    await page.evaluate(() => localStorage.removeItem("hoaIssuesHome"));
    await page.reload();
    await page.waitForSelector("#homeForm:not(.hidden)");
    await page.fill("#house", "88");
    await page.selectOption("#street", "other");
    await page.fill("#other", "Aspen Court");
    await page.click("#saveHome");
    await page.waitForSelector("#pendingNote:not(.hidden)");
    check("UI phone: other street shows the review note", (await page.innerText("#pendingNote")).includes("being checked"));
  }

  const bodyText = await page.innerText("body");
  check(`UI ${label}: no em dash on the page`, !bodyText.includes("\u2014") && !bodyText.includes("\u2013"));
  await context.close();
}

export async function uiAddress(base, token, check) {
  const browser = await chromium.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  try {
    await runViewport(browser, base, token, {
      label: "phone",
      viewport: { width: 390, height: 844 },
      mobile: true,
      house: "48",
      suggestTitle: "Example: Check the playground equipment",
      other: true,
    }, check);
    await runViewport(browser, base, token, {
      label: "desktop",
      viewport: { width: 1280, height: 900 },
      mobile: false,
      house: "49",
      suggestTitle: "Example: Add a shaded bench",
      other: false,
    }, check);

    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    const nasty = "<img src=x onerror=alert(1)>";
    const added = await req(base, "POST", "/api/issues/admin", {
      body: { action: "add", title: nasty, description: "safe text" },
      token,
      ip: "10.7.7.7",
    });
    check("UI: admin can add an issue", added.status === 200, added.status);
    await page.goto(base + "/");
    await page.waitForSelector(".issue");
    const title = page.locator(".issue h3", { hasText: nasty });
    check("UI: a title with markup is shown as text", await title.count() === 1);
    check("UI: that title did not create an image", await page.locator(".issue img").count() === 0);
    await context.close();
  } finally {
    await browser.close();
  }
}

export async function uiEmail(base, check) {
  const browser = await chromium.launch({ args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (err) => errors.push(String(err)));
    await page.goto(base + "/");
    await page.waitForSelector(".issue");
    check("UI email: list is visible before sign-in", await page.locator(".issue").count() >= 5);
    check("UI email: sign-in card is shown", await page.locator("#authCard").isVisible());
    check("UI email: home form stays hidden until sign-in", await page.locator("#homeCard").isHidden());

    await page.locator(".issue").first().locator(".vote.up").click();
    check("UI email: voting asks you to sign in", (await page.innerText("#signInNote")).includes("sign in"));

    const email = "ui.person@example.com";
    await page.fill("#email", email);
    const waitCode = page.waitForResponse((r) => r.url().includes("/api/auth/request") && r.request().method() === "POST");
    await page.click("#sendCode");
    const response = await waitCode;
    const body = await response.json();
    const code = body.dev_code;
    check("UI email: dev sender returned a code", typeof code === "string" && /^\d{6}$/.test(code), body);
    check("UI email: the page does not show the code", !(await page.innerText("#authCard")).includes(code));

    const wrong = code === "000000" ? "111111" : "000000";
    await page.fill("#code", wrong);
    await page.click("#verifyCode");
    await page.waitForFunction(() => (document.querySelector("#signInNote")?.textContent || "").includes("not right"));
    check("UI email: a wrong code is rejected", (await page.innerText("#signInNote")).includes("not right"));

    await page.fill("#code", code);
    await page.click("#verifyCode");
    await page.waitForSelector("#sessionBar:not(.hidden)");
    await page.waitForSelector("#homeForm:not(.hidden)");
    check("UI email: signed in and asked for a home", await page.locator("#sessionBar").isVisible());

    await page.fill("#house", "64");
    await page.selectOption("#street", "cedar ln");
    await page.click("#saveHome");
    await page.waitForSelector("#homeSaved:not(.hidden)");
    await page.waitForSelector("#pendingNote:not(.hidden)");
    check("UI email: new home waits for approval", (await page.innerText("#pendingNote")).includes("being checked"));

    const first = page.locator(".issue").first();
    const upBefore = Number(await first.locator(".vote.up .n").innerText());
    await first.locator(".vote.up").click();
    await page.waitForSelector(".issue .vote.up.on");
    const upAfter = Number(await page.locator(".issue").first().locator(".vote.up .n").innerText());
    check("UI email: a pending home vote is not added to the public count", upAfter === upBefore, [upBefore, upAfter]);

    await page.reload();
    await page.waitForSelector("#sessionBar:not(.hidden)");
    check("UI email: session is still there after reload", (await page.innerText("#homeText")).includes("64"));

    await page.click("#signOut");
    await page.waitForSelector("#authCard:not(.hidden)");
    check("UI email: sign out returns to the sign-in card", await page.locator("#sessionBar").isHidden());
    check("UI email: no page errors", errors.length === 0, errors);
    const bodyText = await page.innerText("body");
    check("UI email: no em dash on the page", !bodyText.includes("\u2014") && !bodyText.includes("\u2013"));
    await context.close();
  } finally {
    await browser.close();
  }
}
