// Writes build/security-headers.json, read by scripts/build-vercel.mjs (the deploy) and
// scripts/serve-build.mjs (local preview, e2e). What is in it: scripts/security-headers.mjs.
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { securityHeaders } from "./security-headers.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const clientDir = path.join(root, "build", "client");

const files = await readdir(clientDir, { recursive: true });
const pages = {};
for (const file of files.filter((name) => path.basename(name) === "index.html").sort()) {
  const pathname = `/${path.dirname(file).split(path.sep).join("/")}`;
  pages[pathname === "/." ? "/" : pathname] = await readFile(path.join(clientDir, file), "utf8");
}
const fallback = await readFile(path.join(clientDir, "__spa-fallback.html"), "utf8");

const security = securityHeaders({ pages, fallback, env: process.env });
await writeFile(
  path.join(root, "build", "security-headers.json"),
  `${JSON.stringify(security, null, 2)}\n`,
);

console.warn(`CSP: one list of script hashes for each of ${Object.keys(pages).length} pages.`);
