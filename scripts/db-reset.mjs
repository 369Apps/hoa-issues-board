import { rm } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const persist = path.join(root, ".wrangler", "state");

await rm(persist, { recursive: true, force: true });

const child = spawn(
  "npx",
  ["wrangler", "d1", "migrations", "apply", "hoa-issues", "--local", "--persist-to", persist, "-y"],
  { cwd: root, stdio: "inherit", env: { ...process.env, WRANGLER_SEND_METRICS: "false" } }
);
const code = await new Promise((resolve) => child.on("exit", resolve));
if (code !== 0) process.exit(code ?? 1);
console.log("Local database is ready with the example issues.");
