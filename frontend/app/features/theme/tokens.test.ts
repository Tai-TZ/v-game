import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Packs are found on disk, so no brand theme id is spelled out in app/ (CI greps for it).
const root = join(process.cwd(), "public/themes");
const packs = readdirSync(root, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

/** What the app is made of. Its tests are left out: they may name a thing to say it is gone. */
const app = join(process.cwd(), "app");
const sources = readdirSync(app, { recursive: true, encoding: "utf8" })
  .filter((file) => /\.(tsx?|css)$/.test(file) && !/\.test\.tsx?$/.test(file))
  .map((file) => ({ file, text: readFileSync(join(app, file), "utf8") }));

/** Every match of `pattern` in the app, with the file it is in. */
const uses = (pattern: RegExp) =>
  sources.flatMap(({ file, text }) =>
    Array.from(text.matchAll(pattern), (m) => `${file}: ${m[0]}`),
  );

function tokens(pack: string): Map<string, string> {
  const css = readFileSync(join(root, pack, "theme.css"), "utf8");
  return new Map(
    Array.from(css.matchAll(/(--vg-[a-z-]+):\s*([^;]+);/g), (m) => [
      String(m[1]),
      String(m[2]).trim(),
    ]),
  );
}

/** WCAG 2.x relative luminance of #rrggbb. */
function luminance(hex: string): number {
  const channel = (at: number) => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function ratio(a: string, b: string): number {
  const [la, lb] = [luminance(a), luminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const HEX = /^#[0-9a-f]{6}$/i;

/** [foreground, background, minimum]: 4.5 for text, 3 for the edges of UI components. */
const PAIRS: [string, string, number][] = [];
function pairs(fgs: string[], bgs: string[], min: number) {
  for (const fg of fgs) for (const bg of bgs) PAIRS.push([fg, bg, min]);
}
pairs(["text", "text-muted"], ["canvas", "surface", "subtle"], 4.5);
pairs(["on-brand"], ["brand", "brand-strong"], 4.5);
pairs(["on-ink-muted"], ["ink", "ink-soft"], 4.5);
pairs(["brand", "accent"], ["canvas", "surface"], 4.5);
pairs(["text"], ["highlight"], 4.5);
pairs(["edge", "border-strong"], ["canvas", "surface"], 3);
for (const status of ["success", "warning", "danger"]) {
  pairs([status], ["canvas", `${status}-tint`], 4.5);
}

describe("theme tokens", () => {
  it("finds the town pack and at least one other", () => {
    expect(packs).toContain("town");
    expect(packs.length).toBeGreaterThan(1);
  });

  it("declares the same tokens in every pack", () => {
    const town = [...tokens("town").keys()].sort();
    for (const pack of packs) expect([...tokens(pack).keys()].sort(), pack).toEqual(town);
  });

  it.each(packs)("meets WCAG AA contrast in %s", (pack) => {
    const values = tokens(pack);
    const failures: string[] = [];
    for (const [fg, bg, min] of PAIRS) {
      const a = values.get(`--vg-${fg}`);
      const b = values.get(`--vg-${bg}`);
      if (a === undefined || b === undefined) {
        failures.push(`${fg} on ${bg}: token missing`);
        continue;
      }
      // A value that cannot be read must not pass unchecked.
      if (!HEX.test(a) || !HEX.test(b)) {
        failures.push(`${fg} ${a} on ${bg} ${b}: not #rrggbb`);
        continue;
      }
      const got = ratio(a, b);
      if (got < min) failures.push(`${fg} ${a} on ${bg} ${b}: ${got.toFixed(2)} < ${min}`);
    }
    expect(failures).toEqual([]);
  });
});

describe("display font", () => {
  const css = readFileSync(join(root, "town", "theme.css"), "utf8");
  const faces = (css.match(/@font-face\s*\{[^}]*\}/g) ?? []).filter((face) =>
    face.includes('font-family: "Bricolage Grotesque"'),
  );

  it("ships the 800 weight in three swapping subsets", () => {
    expect(faces).toHaveLength(3);
    for (const face of faces) {
      expect(face).toContain("font-weight: 800;");
      expect(face).toContain("font-display: swap;");
    }
    expect(faces.filter((face) => face.includes("U+1EA0-1EF9"))).toHaveLength(1);
  });

  it("points every font url at a file in the pack", () => {
    const urls = Array.from(css.matchAll(/url\("(fonts\/[^"]+)"\)/g), (m) => String(m[1]));
    expect(urls.length).toBeGreaterThan(0);
    expect(urls.filter((url) => !existsSync(join(root, "town", url)))).toEqual([]);
  });

  it("leads the town display stack", () => {
    expect(tokens("town").get("--vg-font-display")).toMatch(/^"Bricolage Grotesque"/);
  });
});

describe("font weights", () => {
  const faces = Array.from(
    readFileSync(join(root, "town", "theme.css"), "utf8").matchAll(/@font-face\s*\{[^}]*\}/g),
    (m) => m[0],
  );

  it("are the type scale's 400, 600 and 700 wherever the app names one (art §8.1)", () => {
    expect(sources.length).toBeGreaterThan(100);
    expect(uses(/\bfont-(?:(?:thin|extralight|light|medium|extrabold|black)\b|\[\d+\])/g)).toEqual(
      [],
    );
  });

  it("are the ones the town pack has a text face for", () => {
    const text = faces.filter((face) => face.includes('font-family: "Be Vietnam Pro"'));
    const weights = text.map((face) => /font-weight: (\d+);/.exec(face)?.[1]);
    expect([...new Set(weights)]).toEqual(["400", "600", "700"]);
    expect(weights).toHaveLength(9); // three subsets each
  });

  it.each(packs)("come in files that %s's stylesheet names, with none left over", (pack) => {
    const css = readFileSync(join(root, pack, "theme.css"), "utf8");
    const files = readdirSync(join(root, pack, "fonts")).filter((name) => name.endsWith(".woff2"));
    expect(files.length).toBeGreaterThan(0);
    expect(files.filter((name) => !css.includes(`url("fonts/${name}")`))).toEqual([]);
  });
});

// A page's text is on screen before its font (font-display: swap), in a font the reader's machine
// has: as wide as the real one, or the lines break elsewhere and the page jumps when it arrives.
// How wide it really is, only a browser can say: e2e/type.spec.ts.
describe("the text font's stand-in", () => {
  it.each(packs)("follows it in %s, for each weight of the type scale", (pack) => {
    const css = readFileSync(join(root, pack, "theme.css"), "utf8");
    const [, standIn = "none"] = (tokens(pack).get("--vg-font") ?? "").split(", ");
    const faces = (css.match(/@font-face\s*\{[^}]*\}/g) ?? []).filter((face) =>
      face.includes(`font-family: ${standIn};`),
    );
    expect(faces.map((face) => /font-weight: (\d+);/.exec(face)?.[1])).toEqual([
      "400",
      "600",
      "700",
    ]);
    for (const face of faces) {
      expect(face).toMatch(/src:\s*local\(/);
      expect(face).not.toContain("url(");
      expect(face).toMatch(/size-adjust: 1\d\d(\.\d+)?%;/);
      expect(face).toMatch(/ascent-override: [\d.]+%;\s*descent-override: [\d.]+%;/);
      expect(face).toContain("line-gap-override: 0%;");
    }
  });
});

// "ch" is the width of the font's "0", which no stand-in matches: a column measured in it changes
// its width as the font arrives, and every paragraph in it breaks its lines again.
describe("the reading column", () => {
  it("is 44em wide, and nothing in the app is measured in ch", () => {
    const css = readFileSync(join(app, "app.css"), "utf8");
    expect(/--max-width-prose: ([^;]+);/.exec(css)?.[1]).toBe("44em");
    expect(uses(/\b\d+(?:\.\d+)?ch\b/g)).toEqual([]);
  });
});

describe("font preloads", () => {
  it.each(packs)("preloads only files that %s ships", (pack) => {
    const manifest = JSON.parse(readFileSync(join(root, pack, "manifest.json"), "utf8")) as {
      fonts: { preload?: string[] };
    };
    const preload = manifest.fonts.preload ?? [];
    expect(preload.filter((path) => !existsSync(join(root, pack, path)))).toEqual([]);
  });
});

describe("display leading", () => {
  const css = readFileSync(join(process.cwd(), "app/app.css"), "utf8");

  // Vietnamese stacks diacritics: less leading than this lets two lines of a title touch.
  it.each([
    ["--text-display-lg--line-height", 1.12],
    ["--text-display--line-height", 1.18],
  ])("keeps %s at %s or more", (name, min) => {
    const line = css.split("\n").find((l) => l.trim().startsWith(`${name}:`));
    expect(Number(line?.split(":")[1]?.replace(";", ""))).toBeGreaterThanOrEqual(min);
  });

  // Tailwind's text-4xl ships line-height 1.11 and overrides the h1 base of 1.2. One utility styles
  // every page title, so its leading is pinned here, and the next test keeps the pages on it.
  it("opens up the sm leading of the page title", () => {
    const names = /@utility vg-page-title \{\s*@apply ([^;]+);/.exec(css)?.[1]?.split(" ") ?? [];
    expect(names).toContain("sm:text-4xl");
    expect(names).toContain("sm:leading-tight");
  });

  it("styles every page title with that utility", () => {
    const titles = sources.flatMap(({ file, text }) =>
      Array.from(text.matchAll(/<h1 className="([^"]*)"/g), (m) => ({
        file,
        names: String(m[1]).split(" "),
      })),
    );
    const others = titles.filter(({ names }) => !names.includes("vg-page-title"));
    expect(titles.length).toBeGreaterThan(others.length);
    expect(others.map(({ file }) => file).sort()).toEqual([
      "components/ui/LoadError.tsx", // a message inside a card
      "features/landing/Hero.tsx", // the landing page's own display scale
      "routes/play.tsx", // read out only: the campus fills the screen
    ]);
  });
});

// The badge's edge ring all but vanishes on the night sky (about 1:1), so night rings it in the
// surface colour (art §5.10). jsdom applies no stylesheet, so the rule and its hook are pinned.
describe("night badge ring", () => {
  it("rings the badge in the surface colour, in a layer that beats its border utility", () => {
    const css = readFileSync(join(process.cwd(), "app/app.css"), "utf8");
    const at = css.indexOf(
      '[data-sky="night"] [data-badge] {\n    border-color: var(--color-surface);',
    );
    expect(at).toBeGreaterThan(-1);
    // In the base layer the border-edge utility would override it.
    const layer = css.slice(css.lastIndexOf("\n@layer ", at)).trimStart();
    expect(layer.startsWith("@layer utilities")).toBe(true);

    const labels = readFileSync(
      join(process.cwd(), "app/features/campus/scene/WorldLabels.tsx"),
      "utf8",
    );
    expect(labels).toContain("data-badge={who}");
  });
});
