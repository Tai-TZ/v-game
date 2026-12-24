// Names each simulation's and warm-up's lazy chunk in the HTML the build wrote for its page; the
// why and the how: scripts/page-chunks.mjs. Runs before check-bundle.mjs, which removes the manifest.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { builtPages } from "./built-pages.mjs";
import { LAZY_TABLES, lazyPages, withPreloads } from "./page-chunks.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const clientDir = path.join(root, "build", "client");
const manifest = JSON.parse(await readFile(path.join(clientDir, ".vite", "manifest.json"), "utf8"));
const pages = await builtPages(clientDir);

let done = 0;
for (const table of LAZY_TABLES) {
  const modules = lazyPages(table, await readFile(path.join(root, table), "utf8"));
  for (const [id, module] of Object.entries(modules)) {
    const page = pages.find(([address]) => address.endsWith(`/${id}`));
    if (!page) throw new Error(`${table} opens "${id}", a page the build did not write.`);
    const file = path.join(clientDir, page[1]);
    await writeFile(file, withPreloads(await readFile(file, "utf8"), manifest, module));
    done += 1;
  }
}

console.warn(`Preload: the lazy chunk of ${done} pages is named in their HTML.`);
