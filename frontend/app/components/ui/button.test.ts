import { describe, expect, it } from "vitest";

import { buttonClass, type ButtonVariant } from "./button";
import { CHIP } from "./chip";

describe("buttonClass", () => {
  it("lets the control grow for a label that wraps, instead of clipping it", () => {
    // h-11 would clip a wrapped label to one line of glyphs inside a fixed box; min-h-11 grows
    // the row instead. Caught on the history strip's duplicate button at a cramped column width.
    expect(buttonClass("primary")).toContain("min-h-11");
    expect(buttonClass("primary")).not.toMatch(/(?<!min-)h-11\b/);
  });

  it("still renders one line tall for a label that fits, so nothing else moves", () => {
    // min-h-11 sets a floor, not a fixed size: a one-line label is unaffected.
    expect(buttonClass("inline")).toContain("min-h-11");
  });
});

const VARIANTS: ButtonVariant[] = ["primary", "secondary", "on-ink", "quiet", "inline"];
const classes = (value: string) => value.split(/\s+/);

describe("shape language", () => {
  it("draws primary and secondary with a chunky bottom edge", () => {
    expect(classes(buttonClass("primary"))).toEqual(
      expect.arrayContaining([
        "border-2",
        "border-b-4",
        "border-brand-strong",
        "bg-brand",
        "rounded-md",
      ]),
    );
    expect(classes(buttonClass("secondary"))).toEqual(
      expect.arrayContaining(["border-2", "border-b-4", "border-edge", "bg-surface"]),
    );
  });

  it("sinks on press, but not for reduced motion or a disabled button", () => {
    for (const variant of ["primary", "secondary"] as const) {
      expect(classes(buttonClass(variant))).toEqual(
        expect.arrayContaining([
          "active:translate-y-0.5",
          "motion-reduce:active:translate-y-0",
          "disabled:active:translate-y-0",
          "aria-disabled:active:translate-y-0",
        ]),
      );
    }
  });

  it("sinks fast, while the colours keep their 150 ms", () => {
    expect(classes(buttonClass("primary"))).toEqual(
      expect.arrayContaining(["duration-150", "active:duration-75"]),
    );
  });

  it("never shifts the layout on press, and casts no shadow", () => {
    for (const variant of VARIANTS) {
      expect(buttonClass(variant)).not.toMatch(/active:border|shadow/);
    }
  });

  it("leaves the text buttons without an edge", () => {
    expect(buttonClass("quiet")).not.toContain("border-b-4");
    expect(buttonClass("inline")).not.toContain("border-b-4");
  });

  it("outlines a chip in the edge colour", () => {
    expect(classes(CHIP)).toEqual(
      expect.arrayContaining(["border-2", "border-edge", "rounded-md"]),
    );
  });
});
