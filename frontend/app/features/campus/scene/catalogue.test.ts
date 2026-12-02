import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import * as THREE from "three";
import { describe, expect, it } from "vitest";

import * as catalogue from "./catalogue";

const SCENE_DIR = path.resolve(process.cwd(), "app", "features", "campus", "scene");

/** Lower-case JSX tags in the scene's components whose class three.js exports (<mesh> → Mesh). */
function threeElements(): Map<string, string> {
  const found = new Map<string, string>();
  // Recursive: a component moved into a subfolder still counts.
  for (const name of readdirSync(SCENE_DIR, { recursive: true, encoding: "utf8" })) {
    if (!name.endsWith(".tsx") || name.endsWith(".test.tsx")) continue;
    const source = readFileSync(path.join(SCENE_DIR, name), "utf8");
    for (const [, tag = ""] of source.matchAll(/<([a-z][A-Za-z0-9]*)[\s/>]/g)) {
      const className = tag.charAt(0).toUpperCase() + tag.slice(1);
      if (className in THREE) found.set(className, name);
    }
  }
  return found;
}

describe("R3F element catalogue (vite.config.ts r3fCatalogue)", () => {
  it("finds the scene's elements", () => {
    // Guards the scan itself: a regex that matched nothing would pass the next test vacuously.
    expect([...threeElements().keys()]).toEqual(expect.arrayContaining(["Mesh", "Group"]));
  });

  it("holds every three.js class the scene names as a JSX element", () => {
    // The production build registers only these: an element missing here renders nowhere and
    // R3F throws "is not part of the THREE namespace".
    for (const [className, file] of threeElements()) {
      expect(catalogue, `<${className}> in ${file}`).toHaveProperty(className);
    }
  });

  it("exports the three.js classes themselves", () => {
    for (const [name, value] of Object.entries(catalogue)) {
      expect(value, name).toBe(THREE[name as keyof typeof THREE]);
    }
  });
});
