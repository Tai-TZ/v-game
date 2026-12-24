import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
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

/**
 * jsdom lays out no lines, so whether a text may break is read from the nearest class that says so
 * (white-space is inherited). Where the lines really break is e2e/glossary.spec.ts's.
 */
function wraps(node: Node | null | undefined): boolean {
  const from = node instanceof Element ? node : node?.parentElement;
  const setter = from?.closest(".whitespace-nowrap, .whitespace-normal");
  return !setter?.classList.contains("whitespace-nowrap");
}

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

  it("closes one card per Esc: the one with the focus, else the one opened last", () => {
    render(
      <MemoryRouter {...at()}>
        <Term id="rag">truy xuất</Term> <Term id="token">token</Term>
      </MemoryRouter>,
    );
    open("rag");
    open("token");
    expect(card("rag")).not.toBeNull();
    expect(card("token")).not.toBeNull();

    // Focus in the older card: that one closes, the other stays.
    screen.getAllByRole("link", { name: "Mở từ điển" })[0]?.focus();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    expect(card("rag")).toBeNull();
    expect(card("token")).not.toBeNull();
    expect(document.activeElement).toBe(document.querySelector('[data-term="rag"]'));

    // Focus nowhere in particular: the card opened last.
    open("rag");
    (document.activeElement as HTMLElement | null)?.blur();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(card("rag")).toBeNull();
    expect(card("token")).not.toBeNull();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(card("token")).toBeNull();
  });

  it("answers an Esc it uses by preventing the default, and ignores one already answered", () => {
    const answered = (event: KeyboardEvent) => event.preventDefault();
    // Registered first, so it sees the key before any card does (a dialog's own Esc).
    document.addEventListener("keydown", answered);
    try {
      render(
        <MemoryRouter {...at()}>
          <Term id="rag">truy xuất</Term>
        </MemoryRouter>,
      );
      open("rag");
      fireEvent.keyDown(document.body, { key: "Escape" });
      expect(card("rag")).not.toBeNull();
    } finally {
      document.removeEventListener("keydown", answered);
    }
    const used = new KeyboardEvent("keydown", { key: "Escape", cancelable: true, bubbles: true });
    act(() => {
      document.body.dispatchEvent(used);
    });
    expect(used.defaultPrevented).toBe(true);
    expect(card("rag")).toBeNull();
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

describe("the punctuation after a Term", () => {
  const tally = () => {
    render(
      <MemoryRouter {...at()}>
        <p>
          5{" "}
          <Term id="cau-an" after=",">
            câu ẩn
          </Term>{" "}
          và 2 câu bẫy
        </p>
      </MemoryRouter>,
    );
    return screen.getByRole("button", { name: "câu ẩn" });
  };

  it("stays on the line of the word, whose own words may still wrap", () => {
    const word = tally();
    const comma = word.nextSibling;
    // Beside the button, not in it: the button's name is the word alone.
    expect(comma?.textContent).toBe(",");
    expect(wraps(comma)).toBe(false);
    expect(wraps(word)).toBe(true);
    // The sentence is the same text, in the same order.
    expect(document.querySelector("p")?.textContent).toBe("5 câu ẩn, và 2 câu bẫy");
  });

  it("leaves the card that opens under it to wrap as ever", () => {
    tally();
    open("cau-an");
    expect(card("cau-an")).not.toBeNull();
    expect(wraps(card("cau-an"))).toBe(true);
    // After the comma: a card between the word and its comma would part them for good.
    expect(document.querySelector("p")?.textContent).toMatch(/^5 câu ẩn,Câu ẩn/);
  });

  it("is kept when the id is no word of the glossary", () => {
    render(
      <p>
        <Term id="khong-co-id" after=".">
          chữ thường
        </Term>
      </p>,
    );
    expect(document.querySelector("p")?.textContent).toBe("chữ thường.");
  });

  it("is taken by TermText from the text that follows, all of it and nothing else", () => {
    const text = "Trợ lý (đã đếm token), rồi trích dẫn: đúng RAG/top_k";
    render(
      <MemoryRouter {...at()}>
        <p>
          <TermText text={text} ids={["agent", "token", "trich-dan", "rag", "top-k"]} />
        </p>
      </MemoryRouter>,
    );
    expect(document.querySelector("p")?.textContent).toBe(text);
    const held = [...document.querySelectorAll<HTMLElement>("[data-term]")].map((word) => {
      const next = word.nextSibling;
      return [word.textContent, next && !wraps(next) ? next.textContent : null];
    });
    expect(held).toEqual([
      // A space comes next: the line may break there, as it may in any sentence.
      ["Trợ lý", null],
      ["token", "),"],
      ["trích dẫn", ":"],
      ["RAG", "/"],
      // The end of the text.
      ["top_k", null],
    ]);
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

  it("gives a chip's word a 24 px target taken out of the chip's padding", () => {
    render(
      <MemoryRouter {...at()}>
        <ul>
          <li>{termChip("Chia chunk", null)}</li>
        </ul>
        <p>
          <TermText text="Trợ lý tra token." ids={["token"]} />
        </p>
      </MemoryRouter>,
    );
    const chipWord = screen.getByRole("button", { name: "Chia chunk" });
    // jsdom draws nothing, so the sizes are read from the classes that set them.
    expect(chipWord.className).toContain("min-h-6");
    expect(chipWord.className).toContain("-my-1");
    // A word inside a sentence is not a target of its own: it keeps the line.
    expect(screen.getByRole("button", { name: "token" }).className).not.toContain("min-h-6");
  });
});

describe("a Term inside a 'Vì sao' reason", () => {
  const menus = Object.entries(WHY_MENU).flatMap(([level, byWhy]) =>
    Object.entries(byWhy).map(([why, own]) => ({ name: `${level}/${why}`, menu: own.options })),
  );

  it("marks no word before a reason is picked, so no dotted underline points at the answer", () => {
    expect(menus.length).toBeGreaterThan(0);
    let marked = 0;
    for (const { name, menu: options } of menus) {
      for (const turn of [0, 1, 2, 3]) {
        const { unmount } = render(
          <MemoryRouter {...at()}>
            <WhyMenu
              c={null}
              menu={{ options }}
              turn={turn}
              onAnswer={() => undefined}
              onSkip={() => undefined}
            />
          </MemoryRouter>,
        );
        expect(document.querySelectorAll("[data-term]").length, `${name} turn ${turn}`).toBe(0);
        const [first] = screen.getAllByRole("radio");
        if (!first) throw new Error(`${name} has no reason.`);
        fireEvent.click(first);
        marked += document.querySelectorAll("[data-term]").length;
        unmount();
      }
    }
    // After the pick the words are marked, as they were: at least one menu has some.
    expect(marked).toBeGreaterThan(0);
  });

  it("opens its card, once a reason is picked, without joining the radio's name", () => {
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
    fireEvent.click(screen.getByRole("radio", { name: "Model quá yếu" }));
    expect(picked).toEqual([1]);
    const radio = screen.getByRole("radio", { name: "top_k quá thấp" });
    open("top-k");
    expect(card("top-k")).not.toBeNull();
    // A card inside the label would have become part of this name and taken the press as a pick.
    expect(screen.getByRole("radio", { name: "top_k quá thấp" })).toBe(radio);
    fireEvent.click(screen.getByText("Số đoạn lấy về cho mỗi câu hỏi", { exact: false }));
    expect(picked).toEqual([1]);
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
    // The reason's words are marked once one is picked.
    fireEvent.click(screen.getByRole("radio", { name: "Model quá yếu" }));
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
