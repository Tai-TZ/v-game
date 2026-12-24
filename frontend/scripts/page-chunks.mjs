// A simulation and a warm-up each draw themselves from a lazy chunk. On a page opened by its
// address the browser would first hear of that chunk once the app has taken the page over, a
// round trip after everything else; named in the page's HTML, it is on its way from the start.
import path from "node:path";

/** Where the app maps a page's id, the last part of its address, to the import that brings it. */
export const LAZY_TABLES = ["app/routes/play-level.tsx", "app/features/micro/pages.ts"];

const ROW = /"([\w-]+)":\s*\(\)\s*=>\s*import\(\s*"([^"]+)"\s*\)/g;

/** The pages of one of those files: id -> the module that draws it, as Vite's manifest names it. */
export function lazyPages(file, source) {
  const rows = [...source.matchAll(ROW)];
  const imports = source.split("import(").length - 1;
  // A row written some other way would leave its page out without a word.
  if (rows.length === 0 || rows.length !== imports) {
    throw new Error(
      `${file} has ${imports} lazy import(s) and ${rows.length} of the form "id": () => import("…"); update scripts/page-chunks.mjs.`,
    );
  }
  const moduleOf = (from) =>
    from.startsWith("~/") ? from.replace("~", "app") : path.posix.join(path.dirname(file), from);
  return Object.fromEntries(rows.map(([, id, from]) => [id, `${moduleOf(from)}.tsx`]));
}

/** `html` with the chunk of `module`, and every chunk that one stands on, named in its head. Low
 * priority: the app comes first, as nothing can use them before it runs. */
export function withPreloads(html, manifest, module) {
  if (!manifest[module]) throw new Error(`The build has no chunk for ${module}.`);
  const files = new Set();
  const visit = (key) => {
    const { file, imports = [] } = manifest[key];
    if (files.has(file)) return;
    files.add(file);
    imports.forEach(visit);
  };
  visit(module);
  const links = [...files]
    .filter((file) => !html.includes(`"/${file}"`))
    .map((file) => `<link rel="modulepreload" href="/${file}" fetchpriority="low"/>`);
  const end = html.indexOf("</head>");
  if (end === -1) throw new Error(`The page ${module} draws has no head to name its chunks in.`);
  return html.slice(0, end) + links.join("") + html.slice(end);
}
