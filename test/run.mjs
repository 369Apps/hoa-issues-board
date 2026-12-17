import { spawn } from "node:child_process";
import { createWriteStream, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import { runCore } from "./core.mjs";
import { runEmail } from "./email.mjs";
import { screenshots, uiAddress, uiEmail } from "./ui.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const wrangler = path.join(root, "node_modules", "wrangler", "bin", "wrangler.js");
const persist = path.join(root, ".wrangler", "state");
const devVarsPath = path.join(root, ".dev.vars");
const backupPath = devVarsPath + ".bak-test";
const base = "http://127.0.0.1:8788";
const token = randomBytes(24).toString("hex");
const salt = randomBytes(24).toString("hex");
const results = [];

function check(name, cond, detail) {
  const ok = Boolean(cond);
  results.push({ name, ok });
  const extra = !ok && detail !== undefined ? "  " + JSON.stringify(detail).slice(0, 500) : "";
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${extra}`);
}

function redact(text) {
  return String(text).split(token).join("[token]").split(salt).join("[salt]");
}

function devVars({ email, approval, expose }) {
  return [
    `ADMIN_TOKEN=${token}`,
    `IP_SALT=${salt}`,
    "EMAIL_SENDER=console",
    `DEV_EXPOSE_CODES=${expose ? "1" : "0"}`,
    `REQUIRE_EMAIL=${email ? "1" : "0"}`,
    `REQUIRE_HOME_APPROVAL=${approval ? "1" : "0"}`,
    "",
  ].join("\n");
}

async function resetDb() {
  await rm(persist, { recursive: true, force: true });
  await mkdir(path.dirname(persist), { recursive: true });
  const code = await new Promise((resolve) => {
    const child = spawn(process.execPath, [
      wrangler, "d1", "migrations", "apply", "hoa-issues",
      "--local", "--persist-to", persist, "-y",
    ], {
      cwd: root,
      stdio: "inherit",
      env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
    });
    child.on("exit", resolve);
  });
  if (code !== 0) throw new Error("migrations failed");
}

function startServer(logPath) {
  const out = createWriteStream(logPath);
  const child = spawn(process.execPath, [
    wrangler, "pages", "dev", "./public",
    "--ip", "127.0.0.1",
    "--port", "8788",
    "--persist-to", persist,
    "--show-interactive-dev-session=false",
  ], {
    cwd: root,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, WRANGLER_SEND_METRICS: "false", CI: "1" },
  });
  child.stdout.pipe(out);
  child.stderr.pipe(out);
  return child;
}

async function waitReady() {
  const started = Date.now();
  let last = "";
  while (Date.now() - started < 90000) {
    try {
      const res = await fetch(base + "/api/issues");
      last = String(res.status);
      if (res.status === 200) return;
      last += " " + (await res.text()).slice(0, 200);
    } catch (err) {
      last = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("server did not become ready: " + last);
}

async function stop(child) {
  if (!child || child.exitCode !== null) return;
  try { process.kill(-child.pid, "SIGTERM"); } catch { child.kill("SIGTERM"); }
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      try { process.kill(-child.pid, "SIGKILL"); } catch { /* already gone */ }
      resolve();
    }, 5000);
    child.on("exit", () => { clearTimeout(timer); resolve(); });
  });
}

async function phase(name, vars, logPath, fn) {
  writeFileSync(devVarsPath, devVars(vars));
  await resetDb();
  const child = startServer(logPath);
  try {
    await waitReady();
    await fn();
  } catch (err) {
    const message = err instanceof Error ? (err.stack || err.message) : String(err);
    check(name + " setup", false, message.split("\n").slice(0, 8).join(" | "));
    let tail = "";
    try { tail = readFileSync(logPath, "utf8").slice(-4000); } catch { /* no log */ }
    if (tail) console.error(redact(tail));
  } finally {
    await stop(child);
  }
}

let hadVars = false;
if (existsSync(devVarsPath)) {
  hadVars = true;
  renameSync(devVarsPath, backupPath);
}

try {
  await phase("core", { email: false, approval: false, expose: false }, "/tmp/hoa-board-core.log", async () => {
    await runCore(base, token, root, check);
    await screenshots(base, root);
    await uiAddress(base, token, check);
  });
  await phase("email", { email: true, approval: true, expose: true }, "/tmp/hoa-board-email.log", async () => {
    await runEmail(base, token, root, "/tmp/hoa-board-email.log", check);
    await uiEmail(base, check);
  });
} finally {
  rmSync(devVarsPath, { force: true });
  if (hadVars) renameSync(backupPath, devVarsPath);
}

const passed = results.filter((item) => item.ok).length;
const failed = results.length - passed;
console.log(`\nTests: ${passed} passed, ${failed} failed, ${results.length} total`);
if (failed) process.exit(1);
