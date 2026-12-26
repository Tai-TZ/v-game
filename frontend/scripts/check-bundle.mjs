// Enforces the bundle budgets of the build brief §5 from the Vite manifest (never by
// guessing chunk names):
//   - the /play route adds at most 300 kB of gzipped JS on top of the app shell
//     (three + react-three-fiber + scene code included);
//   - no chunk the landing page loads contains three.js;
//   - the workbench route (/play/:zoneId/:levelId) adds at most 120 kB of gzipped JS on top of
//     the app shell and none of its chunks contains three.js (workbench-v0.1 §10);
//   - each micro lesson's page is a lazy chunk the micro route alone loads (plan v0.7 4.5), and
//     none of its chunks is the workbench's;
//   - Trạm vận hành's simulation page (app/features/ops/, a lazy chunk of the level route) adds
//     at most 60 kB of gzipped JS on top of the shell and the workbench (each level's lazy page
//     on its own: Giờ cao điểm and Phòng điều khiển), and holds d3; no /play
//     chunk and no workbench chunk holds d3, and no ops chunk holds three.js (ops spec §4
//     decisions 1 and 2);
//   - the Library's Cổng nạp liệu (app/features/library-intake/, library-intake design §3.11) is
//     a simulation page under the same rule: its lazy entry, cosine table included, adds at most
//     60 kB, and the table is in that entry's chunks alone, never in /play or the workbench;
//   - the market's Lịch sử phình to (app/features/history-compaction/), Đóng thùng context
//     (app/features/context-packing/) and Ghi ray (app/features/model-routing/) are simulation
//     pages under the same 60 kB rule;
//   - the simulations' words (app/features/ops/levels.ts) are a lazy chunk of their own, so no
//     workbench level loads them;
//   - the campus scene keeps the R3F catalogue diet: its chunks hold the scene's own catalogue
//     and no /play chunk holds a class only the full three.js catalogue brings.
// Writes build/bundle-report.json (read by the e2e suite) and removes the manifest from the
// deployable output.
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const PLAY_BUDGET_BYTES = 300_000;
const WORKBENCH_BUDGET_BYTES = 120_000;
const OPS_BUDGET_BYTES = 60_000;
// The lazy pages of the simulation levels: each one is its own entry with its own budget, under
// app/features/ops/ (Trạm vận hành), app/features/library-intake/ (Cổng nạp liệu),
// app/features/history-compaction/ (Lịch sử phình to), app/features/context-packing/ (Đóng
// thùng context) or app/features/model-routing/ (Ghi ray).
const SIM_DIRS = [
  "app/features/ops/",
  "app/features/library-intake/",
  "app/features/history-compaction/",
  "app/features/context-packing/",
  "app/features/model-routing/",
];
const OPS_ENTRIES = [
  "app/features/ops/levels.ts",
  "app/features/ops/OpsLevelPage.tsx",
  "app/features/ops/control/ControlRoomPage.tsx",
  "app/features/library-intake/IntakePage.tsx",
  "app/features/history-compaction/HistoryPage.tsx",
  "app/features/context-packing/PackingPage.tsx",
  "app/features/model-routing/RoutingPage.tsx",
];
// Cổng nạp liệu's precomputed cosines: the intake page's own data.
const INTAKE_ENTRY = "app/features/library-intake/IntakePage.tsx";
const INTAKE_TABLE = "app/features/library-intake/data/cosines.json";
// Strings only three.js itself prints; used to prove where three ended up.
const THREE_SIGNATURE = "THREE.WebGLRenderer";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const clientDir = path.join(root, "build", "client");
const manifestPath = path.join(clientDir, ".vite", "manifest.json");
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));

const keysWhere = (test) => Object.keys(manifest).filter(test);

/**
 * Files reachable from `keys` through static imports (and dynamic ones when asked). `stop`
 * names dynamic entries not to descend into: a lazy page with its own budget.
 */
function closure(keys, { dynamic = false, stop = () => false } = {}) {
  const seen = new Set();
  const files = new Set();
  const visit = (key) => {
    if (seen.has(key) || !manifest[key]) return;
    seen.add(key);
    const chunk = manifest[key];
    files.add(chunk.file);
    for (const next of chunk.imports ?? []) visit(next);
    if (dynamic) {
      for (const next of chunk.dynamicImports ?? []) if (!stop(next)) visit(next);
    }
  };
  keys.forEach(visit);
  return files;
}

const shell = closure(
  keysWhere((key) => manifest[key].isEntry && /entry\.client|app\/root\.tsx/.test(key)),
);
const home = new Set([
  ...shell,
  ...closure(keysWhere((key) => key.startsWith("app/routes/home.tsx"))),
]);
const play = closure(
  keysWhere((key) => key.startsWith("app/routes/play.tsx")),
  { dynamic: true },
);
const playOnly = [...play].filter((file) => !shell.has(file)).sort();

// The level route lazily loads a simulation level's page (ops or intake). Those pages and d3
// have their own budget below, so the workbench's closure stops at them rather than counting them.
const isOpsEntry = (key) =>
  SIM_DIRS.some((dir) => key.startsWith(dir)) && manifest[key]?.isDynamicEntry;
const workbench = closure(
  keysWhere((key) => key.startsWith("app/routes/play-level.tsx")),
  { dynamic: true, stop: isOpsEntry },
);
const workbenchOnly = [...workbench].filter((file) => !shell.has(file)).sort();
const opsKeys = keysWhere(isOpsEntry);
const ops = closure(opsKeys, { dynamic: true });
const opsOnly = [...ops].filter((file) => !shell.has(file) && !workbench.has(file)).sort();

const gzipBytes = async (file) => gzipSync(await readFile(path.join(clientDir, file))).length;
const sizes = await Promise.all(playOnly.map(async (file) => [file, await gzipBytes(file)]));
const playGzip = sizes.reduce((sum, [, bytes]) => sum + bytes, 0);
const workbenchSizes = await Promise.all(
  workbenchOnly.map(async (file) => [file, await gzipBytes(file)]),
);
const workbenchGzip = workbenchSizes.reduce((sum, [, bytes]) => sum + bytes, 0);
const opsSizes = await Promise.all(opsOnly.map(async (file) => [file, await gzipBytes(file)]));
const opsGzip = opsSizes.reduce((sum, [, bytes]) => sum + bytes, 0);

const assets = (await readdir(path.join(clientDir, "assets"))).filter((name) =>
  name.endsWith(".js"),
);
const threeChunks = [];
for (const name of assets) {
  const source = await readFile(path.join(clientDir, "assets", name), "utf8");
  if (source.includes(THREE_SIGNATURE)) threeChunks.push(`assets/${name}`);
}

const problems = [];
if (threeChunks.length === 0)
  problems.push("three.js not found in any chunk; update THREE_SIGNATURE.");
for (const file of threeChunks) {
  if (home.has(file)) problems.push(`Landing page loads three.js chunk ${file}.`);
}
if (playGzip > PLAY_BUDGET_BYTES) {
  problems.push(`/play adds ${playGzip} B gzip, over the ${PLAY_BUDGET_BYTES} B budget.`);
}
if (workbenchOnly.length === 0) problems.push("Workbench route chunk not found in the manifest.");
for (const file of threeChunks) {
  if (workbench.has(file)) problems.push(`Workbench route loads three.js chunk ${file}.`);
}
if (workbenchGzip > WORKBENCH_BUDGET_BYTES) {
  problems.push(
    `Workbench adds ${workbenchGzip} B gzip, over the ${WORKBENCH_BUDGET_BYTES} B budget.`,
  );
}

// Micro lessons (plan v0.7 4.5): each lesson's page and content is a lazy chunk of the micro
// route alone. The zone page and the brief read the registry's metadata, so neither reaches a
// lesson chunk, not even lazily, and no lesson's page loads another lesson's.
const lessonKeys = keysWhere(
  (key) => key.startsWith("app/features/micro/") && manifest[key].isDynamicEntry,
);
const lessonFiles = new Set(lessonKeys.map((key) => manifest[key].file));
const zonePage = closure(
  keysWhere((key) => key.startsWith("app/routes/play-zone.tsx")),
  { dynamic: true },
);
const microRoute = closure(
  keysWhere((key) => key.startsWith("app/routes/play-micro.tsx")),
  { dynamic: true },
);
// A lesson is a page's worth of JS: one import of the bench (a chip's class names, once) pulled
// ~43 kB gzip of workbench chunks into two of them. vite.config.ts writes each chunk's modules.
const chunkModules = JSON.parse(
  await readFile(path.join(clientDir, ".vite", "chunk-modules.json"), "utf8"),
);
const benchModules = (file) =>
  (chunkModules[file] ?? []).filter((id) => id.startsWith("app/features/workbench/"));
if (![...workbench].some((file) => benchModules(file).length > 0)) {
  problems.push("No workbench module found in the chunk module map; update check-bundle.mjs.");
}
if (lessonKeys.length === 0) problems.push("No micro lesson page chunk found in the manifest.");
for (const key of lessonKeys) {
  const file = manifest[key].file;
  if (zonePage.has(file)) problems.push(`Zone page reaches micro lesson chunk ${file}.`);
  if (workbench.has(file)) problems.push(`Workbench route reaches micro lesson chunk ${file}.`);
  if (!microRoute.has(file)) problems.push(`Micro lesson route does not load ${file}.`);
  for (const other of closure([key])) {
    if (other !== file && lessonFiles.has(other)) {
      problems.push(`Micro lesson chunk ${file} loads another lesson's, ${other}.`);
    }
  }
  for (const other of closure([key])) {
    const bench = benchModules(other);
    if (bench.length > 0) {
      problems.push(`Micro lesson chunk ${file} loads workbench code in ${other}: ${bench[0]}.`);
    }
  }
}

// d3 (ops spec §4 decision 2): only in the ops page's chunks, never in /play or the workbench;
// and three.js never in an ops chunk. Read from the module map, not guessed from chunk names.
const modulesOf = (file) => chunkModules[file] ?? [];
const D3_MODULE = "node_modules/d3-";
const THREE_MODULE = "node_modules/three/";
if (opsKeys.length === 0) problems.push("Ops simulation page chunk not found in the manifest.");
if (opsOnly.length === 0)
  problems.push("Ops page adds no chunk of its own; check-bundle is stale.");
// Each level's page is its own lazy entry (Giờ cao điểm, Phòng điều khiển), and the budget is per
// entry: what that page loads on top of the shell and the workbench, shared ops chunks and d3
// included. Both levels must be there, so a renamed or dropped entry cannot slip past unchecked.
for (const entry of OPS_ENTRIES) {
  if (!opsKeys.includes(entry)) {
    problems.push(`Simulation page entry ${entry} not found in the manifest.`);
  }
}
const opsEntrySizes = {};
for (const key of opsKeys) {
  const own = [...closure([key], { dynamic: true })].filter(
    (file) => !shell.has(file) && !workbench.has(file),
  );
  const bytes = (await Promise.all(own.map(gzipBytes))).reduce((sum, size) => sum + size, 0);
  opsEntrySizes[key] = bytes;
  if (bytes > OPS_BUDGET_BYTES) {
    problems.push(
      `Simulation page ${key} adds ${bytes} B gzip, over the ${OPS_BUDGET_BYTES} B budget.`,
    );
  }
}
// The intake page carries its cosine table (the hidden answers with it): only its own chunks.
const intakeFiles = manifest[INTAKE_ENTRY] ? closure([INTAKE_ENTRY], { dynamic: true }) : new Set();
if (![...intakeFiles].some((file) => modulesOf(file).includes(INTAKE_TABLE))) {
  problems.push(`${INTAKE_TABLE} not found in the intake page's chunks; update check-bundle.mjs.`);
}
for (const [where, files] of [
  ["/play", play],
  ["Workbench", workbench],
]) {
  for (const file of files) {
    if (modulesOf(file).includes(INTAKE_TABLE)) {
      problems.push(`${where} chunk ${file} holds ${INTAKE_TABLE}.`);
    }
  }
}
if (![...ops].some((file) => modulesOf(file).some((id) => id.startsWith(D3_MODULE)))) {
  problems.push("d3 not found in any ops chunk; update D3_MODULE in check-bundle.mjs.");
}
for (const [where, files] of [
  ["/play", play],
  ["Workbench", workbench],
]) {
  for (const file of files) {
    const d3 = modulesOf(file).find((id) => id.startsWith(D3_MODULE));
    if (d3) problems.push(`${where} chunk ${file} holds d3: ${d3}.`);
  }
}
if (!Object.values(chunkModules).some((ids) => ids.some((id) => id.startsWith(THREE_MODULE)))) {
  problems.push("three.js not found in the chunk module map; update THREE_MODULE.");
}
for (const file of ops) {
  const three = modulesOf(file).find((id) => id.startsWith(THREE_MODULE));
  if (three || threeChunks.includes(file)) {
    problems.push(`Ops chunk ${file} holds three.js${three ? `: ${three}` : ""}.`);
  }
}

// R3F's full three.js catalogue (vite.config.ts r3fCatalogue): the /play budget alone cannot
// catch its return, since the pre-diet 299,660 B still fits under 300 kB. three.js arrives as
// one module (node_modules/three/build/three.core.js), so its classes are not module ids: the
// scene's closure must hold the redirect's own module, and no /play chunk may hold a string
// only the full catalogue brings (ObjectLoader is never used by the scene).
const SCENE_ENTRY = "app/features/campus/scene/CampusScene.tsx";
const CATALOGUE_MODULE = "app/features/campus/scene/catalogue.ts";
const FULL_CATALOGUE_SENTINEL = "THREE.ObjectLoader";
if (!manifest[SCENE_ENTRY]) {
  problems.push(`Campus scene chunk ${SCENE_ENTRY} not found in the manifest; update SCENE_ENTRY.`);
} else {
  const scene = closure([SCENE_ENTRY]);
  const sceneModules = [...scene].flatMap(modulesOf);
  if (!sceneModules.some((id) => id.startsWith(THREE_MODULE))) {
    problems.push("three.js not found in the campus scene's chunks; update SCENE_ENTRY.");
  }
  if (!sceneModules.includes(CATALOGUE_MODULE)) {
    problems.push(`Campus scene does not hold ${CATALOGUE_MODULE}: R3F's catalogue is back.`);
  }
}
for (const file of play) {
  const source = await readFile(path.join(clientDir, file), "utf8");
  if (source.includes(FULL_CATALOGUE_SENTINEL)) {
    problems.push(`/play chunk ${file} holds ${FULL_CATALOGUE_SENTINEL}: R3F's catalogue is back.`);
  }
}

const sceneChunks = [...closure(keysWhere((key) => manifest[key].isDynamicEntry))].filter(
  (file) => !home.has(file),
);
await writeFile(
  path.join(root, "build", "bundle-report.json"),
  `${JSON.stringify(
    {
      playGzipBytes: playGzip,
      playBudgetBytes: PLAY_BUDGET_BYTES,
      playChunks: Object.fromEntries(sizes),
      workbenchGzipBytes: workbenchGzip,
      workbenchBudgetBytes: WORKBENCH_BUDGET_BYTES,
      workbenchChunks: Object.fromEntries(workbenchSizes),
      opsGzipBytes: opsGzip,
      opsBudgetBytes: OPS_BUDGET_BYTES,
      opsChunks: Object.fromEntries(opsSizes),
      opsEntryGzipBytes: opsEntrySizes,
      threeChunks,
      sceneChunks,
    },
    null,
    2,
  )}\n`,
);
await rm(path.join(clientDir, ".vite"), { recursive: true, force: true });

console.warn(
  `Bundle: /play adds ${(playGzip / 1000).toFixed(1)} kB gzip (budget ${PLAY_BUDGET_BYTES / 1000} kB); workbench adds ${(workbenchGzip / 1000).toFixed(1)} kB (budget ${WORKBENCH_BUDGET_BYTES / 1000} kB); simulation pages add ${(opsGzip / 1000).toFixed(1)} kB in all, ${Object.entries(
    opsEntrySizes,
  )
    .map(([key, bytes]) => `${path.basename(key, ".tsx")} ${(bytes / 1000).toFixed(1)} kB`)
    .join(
      ", ",
    )} (budget ${OPS_BUDGET_BYTES / 1000} kB each); three.js in ${threeChunks.join(", ")}.`,
);
if (problems.length > 0) {
  for (const problem of problems) console.error(problem);
  process.exit(1);
}
