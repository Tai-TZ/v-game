import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";

import { WHY_MENU } from "~/features/workbench/copy";
import { WhyMenu } from "~/features/workbench/GuessSlip";

import { Term, TermText, termChip, useCardHost } from "./Term";

afterEach(cleanup);

const menu = WHY_MENU["grounded-citation"]?.no_docs;
if (!menu) throw new Error("No 'Vì sao' menu for L1.");

const at = (path = "/play/library/grounded-citation") => ({ initialEntries: [path] });

function open(id: string) {
  const word = document.querySelector<HTMLButtonElement>(`[data-term="${id}"]`);
  if (!word) throw new Error(`No Term ${id} on the page.`);
  fireEvent.click(word);
  return word;
}
const card = (id: string) => document.querySelector<HTMLElement>(`[data-term-card="${id}"]`);

describe("Term", () => {
  it("is a button that says whether its card is open, and toggles it", () => {
    render(
      <MemoryRouter {...at()}>
        <p>
          Gắn bước <Term id="rag">truy xuất</Term> vào.
        </p>
      </MemoryRouter>,
    );
    const word = screen.getByRole("button", { name: "truy xuất" });
    expect(word.getAttribute("aria-expanded")).toBe("false");
    expect(word.hasAttribute("aria-controls")).toBe(false);
    expect(card("rag")).toBeNull();

    fireEvent.click(word);
    expect(word.getAttribute("aria-expanded")).toBe("true");
    const shown = card("rag");
    expect(shown).not.toBeNull();
    // The word controls its card by id.
    expect(word.getAttribute("aria-controls")).toBe(shown?.id);
    expect(shown?.textContent).toContain("Cho mô hình tra tài liệu thật");
    expect(shown?.textContent).toContain("Ví dụ:");

    fireEvent.click(word);
    expect(word.getAttribute("aria-expanded")).toBe("false");
    expect(card("rag")).toBeNull();
  });

  it("draws the term itself when it has no children, and plain children for an unknown id", () => {
    render(
      <MemoryRouter {...at()}>
        <Term id="vom-sao" />
        <Term id="khong-co-id">chữ thường</Term>
      </MemoryRouter>,
    );
    expect(screen.getByRole("button", { name: "Vòm Sao" })).toBeDefined();
    expect(screen.getByText("chữ thường").closest("button")).toBeNull();
  });

  it("closes on Esc and gives the focus back to the word when it was in the card", () => {
    render(
      <MemoryRouter {...at()}>
        <Term id="rag">truy xuất</Term>
      </MemoryRouter>,
    );
    const word = open("rag");
    const link = screen.getByRole("link", { name: "Mở từ điển" });
    link.focus();
    fireEvent.keyDown(link, { key: "Escape" });
    expect(card("rag")).toBeNull();
    expect(document.activeElement).toBe(word);
  });

  it("closes on Esc without taking the focus from a control the player moved on to", () => {
    render(
      <MemoryRouter {...at()}>
        <Term id="rag">truy xuất</Term>
        <button type="button">nút khác</button>
      </MemoryRouter>,
    );
    open("rag");
    const other = screen.getByRole("button", { name: "nút khác" });
    other.focus();
    fireEvent.keyDown(other, { key: "Escape" });
    expect(card("rag")).toBeNull();
    expect(document.activeElement).toBe(other);
  });

  it("closes on a press anywhere else, and stays open for a press inside it", () => {
    render(
      <MemoryRouter {...at()}>
        <p>
          <Term id="rag">truy xuất</Term>
        </p>
        <p>chỗ khác</p>
      </MemoryRouter>,
    );
    open("rag");
    fireEvent.pointerDown(screen.getByText("Cho mô hình tra tài liệu thật", { exact: false }));
    expect(card("rag")).not.toBeNull();
    fireEvent.pointerDown(screen.getByText("chỗ khác"));
    expect(card("rag")).toBeNull();
  });

  it("closes the first card when another word is pressed", () => {
    render(
      <MemoryRouter {...at()}>
        <Term id="rag">truy xuất</Term> <Term id="token">token</Term>
      </MemoryRouter>,
    );
    open("rag");
    const second = document.querySelector<HTMLElement>('[data-term="token"]');
    if (!second) throw new Error("No second word.");
    fireEvent.pointerDown(second);
    fireEvent.click(second);
    expect(card("rag")).toBeNull();
    expect(card("token")).not.toBeNull();
  });

  it("links to its anchor in the glossary, and to its warm-up unless it is on that lesson", () => {
    const { unmount } = render(
      <MemoryRouter {...at()}>
        <Term id="rag">truy xuất</Term>
      </MemoryRouter>,
    );
    open("rag");
    expect(screen.getByRole("link", { name: "Mở từ điển" }).getAttribute("href")).toBe(
      "/play/tu-dien#rag",
    );
    expect(screen.getByRole("link", { name: "Làm bài khởi động" }).getAttribute("href")).toBe(
      "/play/library/vi-mo/ba-loai-du-lieu",
    );
    unmount();
    render(
      <MemoryRouter {...at("/play/library/vi-mo/ba-loai-du-lieu")}>
        <Term id="rag">truy xuất</Term>
      </MemoryRouter>,
    );
    open("rag");
    expect(screen.queryByRole("link", { name: "Làm bài khởi động" })).toBeNull();
  });

  it("carries the projector mode into the links, and a term with no warm-up has none", () => {
    render(
      <MemoryRouter {...at("/play/library/grounded-citation?chieu=1")}>
        <Term id="rag">truy xuất</Term> <Term id="token">token</Term>
      </MemoryRouter>,
    );
    open("rag");
    expect(screen.getByRole("link", { name: "Mở từ điển" }).getAttribute("href")).toBe(
      "/play/tu-dien?chieu=1#rag",
    );
    open("token");
    const own = card("token");
    if (!own) throw new Error("No card.");
    expect(within(own).queryByRole("link", { name: "Làm bài khởi động" })).toBeNull();
    expect(within(own).getByRole("link", { name: "Mở từ điển" })).toBeDefined();
  });

  it("puts its card in the host it is given, outside the word's own element", () => {
    function Case() {
      const [host, setHost] = useCardHost();
      return (
        <>
          <h3>
            <Term id="vom-sao" host={host} />
          </h3>
          <div data-host="" ref={setHost} />
        </>
      );
    }
    render(
      <MemoryRouter {...at()}>
        <Case />
      </MemoryRouter>,
    );
    open("vom-sao");
    const shown = card("vom-sao");
    expect(shown?.parentElement?.hasAttribute("data-host")).toBe(true);
    // The heading stays the word, so a region named by it keeps its name.
    expect(screen.getByRole("heading").textContent).toBe("Vòm Sao");
  });
});

describe("TermText and termChip", () => {
  it("marks the explicit ids once and leaves the rest as text", () => {
    render(
      <MemoryRouter {...at()}>
        <p>
          <TermText text="Trợ lý tra token, rồi tra token nữa." ids={["agent", "token"]} />
        </p>
      </MemoryRouter>,
    );
    expect(document.querySelectorAll("[data-term]")).toHaveLength(2);
    expect(document.querySelector("p")?.textContent).toBe("Trợ lý tra token, rồi tra token nữa.");
  });

  it("turns a chip's text into a Term when the glossary has the word", () => {
    render(
      <MemoryRouter {...at()}>
        <ul>
          <li>{termChip("Chia chunk", null)}</li>
          <li>{termChip("Bộ nhớ ngắn hạn", null)}</li>
        </ul>
      </MemoryRouter>,
    );
    expect(screen.getByRole("button", { name: "Chia chunk" }).getAttribute("data-term")).toBe(
      "chunk",
    );
    expect(screen.getByText("Bộ nhớ ngắn hạn").closest("button")).toBeNull();
  });
});

describe("a Term inside a 'Vì sao' reason", () => {
  it("opens its card without picking the reason and without joining the radio's name", () => {
    const picked: number[] = [];
    render(
      <MemoryRouter {...at()}>
        <WhyMenu
          c={null}
          menu={menu}
          turn={0}
          onAnswer={(i) => picked.push(i)}
          onSkip={() => undefined}
        />
      </MemoryRouter>,
    );
    const radio = screen.getByRole("radio", { name: "top_k quá thấp" });
    open("top-k");
    expect(card("top-k")).not.toBeNull();
    // A card inside the label would have become part of this name and taken the press as a pick.
    expect(screen.getByRole("radio", { name: "top_k quá thấp" })).toBe(radio);
    fireEvent.click(screen.getByText("Số đoạn lấy về cho mỗi câu hỏi", { exact: false }));
    expect(picked).toEqual([]);
    expect((radio as HTMLInputElement).checked).toBe(false);
  });
});

describe("the card answers axe's structural rules", () => {
  const RULES = [
    "aria-allowed-attr",
    "aria-allowed-role",
    "aria-valid-attr-value",
    "aria-required-children",
    "aria-required-parent",
    "button-name",
    "link-name",
    "list",
    "listitem",
    "nested-interactive",
  ];

  it("in a sentence, in a chip and in a reason, closed and open", async () => {
    const { container } = render(
      <MemoryRouter {...at()}>
        <p>
          <TermText text="Gắn bước truy xuất để trợ lý trích đúng." ids={["rag", "agent"]} />
        </p>
        <ul>
          <li>{termChip("Chia chunk", null)}</li>
        </ul>
        <WhyMenu
          c={null}
          menu={menu}
          turn={0}
          onAnswer={() => undefined}
          onSkip={() => undefined}
        />
      </MemoryRouter>,
    );
    for (const stage of ["closed", "open"]) {
      if (stage === "open") for (const id of ["rag", "chunk", "top-k"]) open(id);
      const result = await axe.run(container, { runOnly: { type: "rule", values: RULES } });
      // Inapplicable everywhere would read as a pass; the card's role and links must be matched.
      expect(result.passes.length, stage).toBeGreaterThan(0);
      expect(
        result.violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(" ")}`),
        stage,
      ).toEqual([]);
    }
  });
});
