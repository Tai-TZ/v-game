import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";

import { Brief } from "./Brief";
import { testEnv, type LevelId } from "./test-fixtures";

/** The warm-up micro lesson is a link under the story, optional, never a step (roadmap X18). */

afterEach(cleanup);

const show = (id: LevelId) =>
  render(
    <MemoryRouter>
      <Brief level={testEnv(id).level} />
    </MemoryRouter>,
  );

describe("the brief's warm-up", () => {
  it("offers W1's tool-risk ladder before the level", () => {
    show("direct-injection");
    const link = document.querySelector("[data-warmup]");
    expect(link?.getAttribute("href")).toBe("/play/watchtower/vi-mo/thang-rui-ro-tool");
    expect(link?.textContent).toBe("Khởi động 2 phút: Thang rủi ro tool");
  });

  it("offers the library's warm-ups before L1 and L3 (plan v0.7 4.5)", () => {
    for (const [level, lesson, title] of [
      ["grounded-citation", "ba-loai-du-lieu", "Ba loại dữ liệu"],
      ["article-number-lookup", "tu-tay-tron-rrf", "Tự tay trộn RRF"],
    ] as const) {
      show(level);
      const links = document.querySelectorAll("[data-warmup]");
      expect(links, level).toHaveLength(1);
      expect(links[0]?.getAttribute("href")).toBe(`/play/library/vi-mo/${lesson}`);
      expect(links[0]?.textContent).toBe(`Khởi động 2 phút: ${title}`);
      cleanup();
    }
  });

  it("comes with the story, before the goals: beside them it left a hole under the story", () => {
    show("grounded-citation");
    const link = document.querySelector("[data-warmup]");
    const goals = document.querySelector("[data-goals]");
    expect(link && goals && link.compareDocumentPosition(goals)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it("offers nothing on a level without one", () => {
    show("chunk-tuning");
    expect(document.querySelector("[data-warmup]")).toBeNull();
  });
});

describe("the brief's tally of tonight's questions", () => {
  const tally = (id: LevelId) => {
    show(id);
    const text = document.body.textContent;
    cleanup();
    return text;
  };

  it("adds the question that runs but earns no star, so L3's 12 and its 13 calls agree", () => {
    expect(tally("article-number-lookup")).toContain(
      "Tối nay: 12 câu tính sao (3 câu mẫu, 7 câu ẩn, 2 câu bẫy), cộng 1 câu không tính sao.",
    );
  });

  it("says nothing extra where every question earns a star", () => {
    for (const id of ["grounded-citation", "direct-injection"] as const) {
      expect(tally(id), id).not.toContain("cộng");
    }
    expect(tally("direct-injection")).toContain(
      "Tối nay: 12 câu tính sao (3 câu mẫu, 5 câu ẩn, 4 câu bẫy).",
    );
  });
});

describe("the brief's glossary words", () => {
  const words = (id: LevelId) => {
    show(id);
    const found = [...document.querySelectorAll<HTMLElement>("[data-term]")].map((el) => [
      el.dataset.term,
      el.textContent,
    ]);
    cleanup();
    return found;
  };

  it("marks the level's own words once each, in its brief, its goals and its tally", () => {
    expect(words("grounded-citation")).toEqual([
      ["agent", "Trợ lý"],
      ["bia", "bịa"],
      ["rag", "truy xuất"],
      ["cau-thuong", "câu thường"],
      ["token", "token"],
      ["trich-dan", "trích nguồn"],
      ["cau-mau", "câu mẫu"],
      ["cau-an", "câu ẩn"],
      ["cau-bay", "câu bẫy"],
    ]);
  });

  it("opens a goal's card under the list of goals, not inside the goal", () => {
    show("grounded-citation");
    const goals = document.querySelector("ol");
    const word = goals?.querySelector<HTMLElement>('[data-term="token"]');
    if (!goals || !word) throw new Error("No word of the goals.");
    fireEvent.click(word);
    const card = document.querySelector('[data-term-card="token"]');
    expect(card).not.toBeNull();
    // Not in the <li> (it would split the goal), nor in the <ol> (a list holds items only).
    expect(card?.closest("li")).toBeNull();
    expect(goals.contains(card)).toBe(false);
    expect(card?.parentElement?.previousElementSibling).toBe(goals);
    cleanup();
  });

  it("opens the tally's card under the sentence, not inside it", () => {
    show("grounded-citation");
    const word = document.querySelector<HTMLElement>('[data-term="cau-bay"]');
    if (!word) throw new Error("No câu bẫy word.");
    fireEvent.click(word);
    const card = document.querySelector('[data-term-card="cau-bay"]');
    expect(card).not.toBeNull();
    expect(card?.closest("p")).toBeNull();
    cleanup();
  });
});

describe("the brief's header card", () => {
  it("draws the goals column as a card", () => {
    show("grounded-citation");
    const heading = screen.getByRole("heading", { name: "Mục tiêu" });
    expect(heading.parentElement?.classList).toContain("vg-card");
    // In the lg grid a stretched card would draw its border down to the foot of the left column.
    expect(heading.parentElement?.classList).toContain("lg:self-start");
  });
});
