import { readFileSync } from "node:fs";
import path from "node:path";

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { createRoutesStub } from "react-router";
import * as v from "valibot";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { HubTopBar } from "~/features/campus/hud/HubTopBar";
import { GlossaryPage } from "~/features/glossary/GlossaryPage";
import { CheckRow, GradeBox, MicroOpening } from "~/features/micro/MicroFrame";
import { MICRO_LESSONS } from "~/features/micro/registry";
import { catalog } from "~/features/micro/test-render";
import { NotebookPage } from "~/features/progress/NotebookPage";
import { recordStars } from "~/features/progress/progress";
import { recordVisit } from "~/features/progress/visit";
import { ThemeProvider } from "~/features/theme/context";
import { ZoneContentSchema } from "~/features/zones/schema";

const { zones } = v.parse(
  ZoneContentSchema,
  JSON.parse(
    readFileSync(
      path.resolve(process.cwd(), "..", "backend", "src", "vgame", "content", "data", "zones.json"),
      "utf8",
    ),
  ),
);
const [lesson] = MICRO_LESSONS;
if (!lesson) throw new Error("no micro lesson");
const nothing = () => undefined;

beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.localStorage.clear();
});

/** `page` where links can prefetch: the framework's own context, over routes with a module each.
 * At an address no link leads to: a link to the page it is on has nothing to fetch. */
function show(page: ReactNode) {
  const Site = createRoutesStub([
    {
      path: "/here",
      Component: () => <ThemeProvider catalog={catalog}>{page}</ThemeProvider>,
    },
    { path: "*", Component: () => null },
  ]);
  render(<Site initialEntries={["/here"]} />);
}

/** The site's links on screen, and those that fetch nothing when a visitor means to open them. */
function links() {
  const all = screen
    .getAllByRole("link")
    .filter((link) => link.getAttribute("href")?.startsWith("/"));
  const cold = all.filter((link) => {
    fireEvent.focus(link);
    act(() => {
      vi.advanceTimersByTime(100); // React Router waits this long to be sure of it
    });
    const fetched = document.querySelector('link[rel="modulepreload"]') !== null;
    fireEvent.blur(link);
    expect(document.querySelector('link[rel="modulepreload"]')).toBeNull();
    return !fetched;
  });
  return { all: all.map((l) => l.textContent), cold: cold.map((l) => l.textContent) };
}

describe("a link fetches the page behind it as soon as a visitor means to open it", () => {
  it("in the notebook, back to the campus and on to each level and word", () => {
    recordStars("library", "grounded-citation", 2);
    show(<NotebookPage data={{ ok: true, zones }} onRetry={nothing} />);
    const { all, cold } = links();
    expect(all).toContain("Về khuôn viên");
    expect(all).toContain("Vào màn");
    expect(all.length).toBeGreaterThan(2); // the level's words, each into the glossary
    expect(cold).toEqual([]);
  });

  it("in a notebook with nothing in it yet", () => {
    show(<NotebookPage data={{ ok: true, zones }} onRetry={nothing} />);
    expect(links()).toEqual({ all: ["Về khuôn viên", "Vào khuôn viên"], cold: [] });
  });

  it("in the glossary, to the warm-ups", () => {
    show(<GlossaryPage />);
    const { all, cold } = links();
    expect(all.filter((text) => text.startsWith("Làm bài khởi động"))).not.toEqual([]);
    expect(cold).toEqual([]);
  });

  it("in a warm-up, to its level: from the frame, beside the check and under the grade", () => {
    show(
      <>
        <MicroOpening lesson={{ ...lesson, lead: "lead", terms: [], how: "Làm đi." }} />
        <CheckRow lesson={lesson} left={null} onCheck={nothing} onEarly={nothing} />
        <GradeBox lesson={lesson} right={3} total={5} onStartOver={nothing}>
          <p>grade</p>
        </GradeBox>
      </>,
    );
    const level = `màn ${lesson.levelTitle}`;
    expect(links()).toEqual({ all: [`Về ${level}`, `Vào ${level}`, `Vào ${level}`], cold: [] });
  });

  it("on the campus, home, to the level left open, the notebook and every open zone", () => {
    recordVisit("library", "chunk-tuning");
    show(
      <HubTopBar
        zones={{ ok: true, zones: zones.map((zone) => ({ ...zone, level_count: 3 })) }}
        onTalk={nothing}
        onRetry={nothing}
        night={null}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Các khu" }));
    const { all, cold } = links();
    expect(all).toEqual([
      "Về trang chủ",
      "Tiếp tục màn đang làm",
      "Mở sổ ôn",
      ...zones.filter((zone) => zone.status === "open").map((zone) => `Vào ${zone.name}`),
    ]);
    expect(cold).toEqual([]);
  });
});
