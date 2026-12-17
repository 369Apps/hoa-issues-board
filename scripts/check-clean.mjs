import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const skipDir = new Set(["node_modules", ".git", ".wrangler", "test-results", "playwright-report", "coverage", "dist"]);
const textExt = new Set([".js", ".mjs", ".cjs", ".json", ".jsonc", ".md", ".sql", ".yml", ".yaml", ".css", ".html", ".txt", ".example"]);
const extraNames = new Set(["LICENSE", ".gitignore", "_headers", ".dev.vars.example"]);

// Built at runtime so this file does not contain the old neighborhood strings.
const terms = [
  ["Wood", "bury"],
  ["WB", "P"],
  ["Braden", "ton"],
  ["Caldor", "wood"],
  ["HM", "S"],
  ["Ra", "chel"],
  ["nobs", "ai"],
  ["Cumm", "ing"],
  ["For", "syth"],
].map((parts) => parts.join(""));

const dash = /\u2014|\u2013/;
const hits = [];

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (skipDir.has(entry.name)) continue;
    if (entry.name === "package-lock.json") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await walk(full);
      continue;
    }
    const ext = path.extname(entry.name);
    if (!textExt.has(ext) && !extraNames.has(entry.name)) continue;
    if (entry.name.endsWith(".png")) continue;
    const text = await readFile(full, "utf8");
    const lines = text.split(/\n/);
    const rel = path.relative(root, full);
    lines.forEach((line, i) => {
      const lower = line.toLowerCase();
      for (const term of terms) {
        if (lower.includes(term.toLowerCase())) hits.push(`${rel}:${i + 1}: found ${term}`);
      }
      if (dash.test(line)) hits.push(`${rel}:${i + 1}: found an em dash or en dash`);
    });
  }
}

await walk(root);
if (hits.length) {
  console.error(hits.join("\n"));
  console.error(`\n${hits.length} problem(s).`);
  process.exit(1);
}
console.log("Clean: no old neighborhood names and no em dashes in source.");
