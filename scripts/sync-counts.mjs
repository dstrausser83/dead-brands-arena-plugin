#!/usr/bin/env node
// #15119 [L1+3] Sync game/tool counts in Dead Brands docs, skills and plugin manifests from live endpoints.
// Games: https://mcp.deadbrands.co/r/season.json (live[] length; /arena/kpis.json carries no roster count).
// Tools: https://mcp.deadbrands.co/tools/groups.json (tool_count).
// Usage: node scripts/sync-counts.mjs [--check] [--root DIR]
//   --check  exit 1 if any count is stale, write nothing.
// Only digits (and the tool-count "checked" date) change; nothing is deleted. No secrets used.
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const check = args.includes("--check");
const rootArg = args.indexOf("--root");
const root = path.resolve(rootArg >= 0 ? args[rootArg + 1] : process.cwd());

async function getJson(url) {
  const r = await fetch(url, { headers: { accept: "application/json", "user-agent": "db-sync-counts/1" } });
  if (!r.ok) throw new Error(url + " -> HTTP " + r.status);
  return r.json();
}

const season = await getJson("https://mcp.deadbrands.co/r/season.json");
const games = Array.isArray(season.live) ? season.live.length : 0;
const groups = await getJson("https://mcp.deadbrands.co/tools/groups.json");
const tools = Number(groups.tool_count) || 0;
if (games < 10 || games > 500 || tools < 100 || tools > 5000) {
  console.error(`refusing to write implausible counts: games=${games} tools=${tools}`);
  process.exit(2);
}
const checked = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/New_York" });

const SKIP = new Set([".git", "node_modules"]);
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(md|txt|json|html)$/.test(e.name)) out.push(p);
  }
  return out;
}

// Each rule only touches count phrases, never other numbers.
const rules = [
  { re: /\b\d+ (arena )?games\b/g, fn: (m, a) => `${games} ${a || ""}games` },
  { re: /\b\d+\+ (arena )?games\b/g, fn: (m, a) => `${games} ${a || ""}games` },
  { re: /\bGames:(\s+)\d+, (and all |all )\d+ (are )?playable/g, fn: (m, sp, all, are) => `Games:${sp}${games}, ${all}${games} ${are || ""}playable` },
  { re: /\bLive server: \d+ tools \(checked [^)]*\)/g, fn: (m) => m.includes(`Live server: ${tools} tools`) ? m : `Live server: ${tools} tools (checked ${checked})` },
];

let stale = 0, changed = 0;
for (const f of walk(root)) {
  const src = fs.readFileSync(f, "utf8");
  let out = src;
  for (const r of rules) out = out.replace(r.re, r.fn);
  if (out !== src) {
    stale++;
    const rel = path.relative(root, f);
    const before = src.split("\n"), after = out.split("\n");
    for (let i = 0; i < before.length; i++) if (before[i] !== after[i]) console.log(`${check ? "STALE" : "UPDATE"} ${rel}:${i + 1}`);
    if (!check) { fs.writeFileSync(f, out); changed++; }
  }
}
console.log(`live games=${games} tools=${tools}; ${check ? "stale files=" + stale : "updated files=" + changed}`);
process.exit(check && stale ? 1 : 0);
