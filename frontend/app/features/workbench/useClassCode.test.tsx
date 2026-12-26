import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { starterBench } from "./bench";
import { writeJson } from "./store";
import { RUN, testEnv } from "./test-fixtures";
import { CLASS_KEY, loadCode, normalCode, useClassCode } from "./useClassCode";
import { WorkbenchPage } from "./WorkbenchPage";

const CODE = "k7pm4xqt";
const MISSING = "Cần mã lớp để chạy AI. Nhập mã giảng viên đưa cho lớp.";
const WRONG = "Mã lớp chưa khớp. Xem lại từng ký tự, hoặc hỏi giảng viên mã đang dùng.";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  window.localStorage.clear();
});

describe("the code as it is sent", () => {
  it.each(["k7pm-4xqt", "K7PM 4XQT", "  k7pm4xqt\n", "k7pm–4xqt", "k7pm—4xqt", "k7pm\u200b4xqt"])(
    "drops what a phone or a paste adds: %j",
    (typed) => expect(normalCode(typed)).toBe(CODE),
  );

  it("reads back only what could be sent", () => {
    expect(loadCode()).toBeNull();
    writeJson(CLASS_KEY, CODE);
    expect(loadCode()).toBe(CODE);
    for (const broken of ["", "lớp", "k7pm 4xqt", 12345678, { code: 1 }]) {
      writeJson(CLASS_KEY, broken);
      expect(loadCode()).toBeNull();
    }
  });
});

describe("what goes with a run", () => {
  it("is only what was asked for: a draft left in a field now gone stays here", () => {
    const { result, rerender } = renderHook(useClassCode, { initialProps: true });
    // Half typed with a Vietnamese keyboard on: no header could carry it.
    act(() => result.current.field?.onType("lớp"));
    expect(result.current.code).toBe("lớp");
    rerender(false);
    expect(result.current.field).toBeNull();
    expect(result.current.ready()).toBe(true);
    expect(result.current.code).toBe("");
  });

  it("is what another tab was just told: nobody types it twice, and none sends the old one", () => {
    const { result } = renderHook(useClassCode, { initialProps: true });
    act(() => result.current.field?.onType("half"));
    // What a browser does in every other tab of the site when one of them writes.
    const elsewhere = (code: string | null) => {
      writeJson(CLASS_KEY, code);
      act(() => {
        window.dispatchEvent(new StorageEvent("storage", { key: CLASS_KEY }));
      });
    };
    elsewhere("lastterm");
    expect(result.current.field).toBeNull();
    expect(result.current.code).toBe("lastterm");
    elsewhere(CODE);
    expect(result.current.code).toBe(CODE);

    // Refused after all: an empty field, not what was half typed before the other tab had it.
    act(() => result.current.refuse(WRONG));
    expect(result.current.field?.draft).toBe("");
    expect(result.current.field?.error).toContain("không còn đúng");
  });

  it("stops listening to the other tabs once its page is left", () => {
    const [on, off] = [
      vi.spyOn(window, "addEventListener"),
      vi.spyOn(window, "removeEventListener"),
    ];
    const heard = (calls: unknown[][]) => calls.filter(([type]) => type === "storage");
    renderHook(useClassCode, { initialProps: true }).unmount();
    expect(heard(on.mock.calls)).toHaveLength(1);
    expect(heard(off.mock.calls)).toEqual(heard(on.mock.calls));
  });

  it("outlives another tab's writes where this browser has no room to keep it", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    const { result } = renderHook(useClassCode, { initialProps: true });
    act(() => result.current.field?.onType(CODE));
    act(() => result.current.accepted());
    expect(loadCode()).toBeNull();
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "vg.progress.v1" }));
    });
    expect(result.current.field).toBeNull();
    expect(result.current.code).toBe(CODE);
  });
});

describe("the class code beside Mở ca (daily-shift §3.4)", () => {
  const env = testEnv("grounded-citation");

  interface Post {
    code: string | null;
    key: string | null;
    scope: string | null;
  }
  /** The API as it answers for a class whose code is `api.code`; null when none is set. */
  let api: { code: string | null; quota: Record<string, unknown> | "asleep"; asleep: boolean };
  let posts: Post[];
  /** What the API was asked for, so a test can wait for /api/quota to have been read. */
  let quotaRead: number;
  let streams: { readyState: number; onerror: (() => void) | null }[];

  const quota = (left: number, more: Record<string, unknown> = {}) => ({
    remaining: left,
    resets_at: "2026-11-02T00:00:00+00:00",
    learner_daily: left,
    ...more,
  });

  function answer(init: RequestInit, url: string): Response {
    const headers = new Headers(init.headers);
    const code = headers.get("Class-Code");
    posts.push({
      code,
      key: headers.get("Idempotency-Key"),
      scope: new URL(url, "http://localhost").searchParams.get("scope"),
    });
    // Render's own page while the API sleeps: 429, and not a word of JSON.
    if (api.asleep) return new Response("<html></html>", { status: 429 });
    if (api.code !== null && code !== api.code) {
      return Response.json(
        code === null
          ? { detail: MISSING, code: "class_code_missing" }
          : { detail: WRONG, code: "class_code_wrong" },
        { status: 403 },
      );
    }
    return Response.json({ run_id: RUN, created: true, issues: [] }, { status: 202 });
  }

  beforeEach(() => {
    posts = [];
    quotaRead = 0;
    streams = [];
    api = { code: CODE, quota: quota(500, { class_code_required: true }), asleep: false };
    Element.prototype.scrollIntoView = vi.fn();
    // The run starts and stays running: what it does next is not this file's subject.
    vi.stubGlobal(
      "EventSource",
      class {
        static CLOSED = 2;
        readyState = 2;
        onerror: (() => void) | null = null;
        constructor() {
          streams.push(this);
        }
        addEventListener = () => undefined;
        close = () => undefined;
      },
    );
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        if (url.endsWith("/api/quota")) {
          quotaRead += 1;
          return Promise.resolve(
            api.quota === "asleep"
              ? new Response("<html></html>", { status: 429 })
              : Response.json(api.quota),
          );
        }
        if (url.includes("/api/runs?") && init) return Promise.resolve(answer(init, url));
        return Promise.resolve(new Response("", { status: 503 }));
      }),
    );
  });

  /** The level's page, once /api/quota has been read. */
  async function open(entry = "/play/library/grounded-citation") {
    const starter = starterBench(env);
    if (!starter) throw new Error("L1 starter is not drawable");
    const page = render(
      <MemoryRouter initialEntries={[entry]}>
        <WorkbenchPage env={env} starter={starter} back="/play/library" />
      </MemoryRouter>,
    );
    await waitFor(() => expect(quotaRead).toBeGreaterThan(0));
    await act(async () => {
      await Promise.resolve();
    });
    return page;
  }
  const field = () => screen.queryByLabelText<HTMLInputElement>("Mã lớp");
  const need = () => {
    const found = field();
    if (!found) throw new Error("no class code field");
    return found;
  };
  /** The page moves the focus in an effect of its own, a moment after the field is drawn. */
  const focused = () => waitFor(() => expect(document.activeElement).toBe(need()));
  const type = (text: string) => fireEvent.change(need(), { target: { value: text } });
  const press = (name = "Mở ca") => fireEvent.click(screen.getByRole("button", { name }));
  /** What the field says under itself, as a screen reader ties it to the field. */
  const note = () =>
    document.getElementById(need().getAttribute("aria-describedby") ?? "")?.textContent ?? "";
  const running = () => screen.findByRole("heading", { name: "Đang chạy ca" });
  /** Holds every answer back until the returned function is called. */
  const hold = () => {
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    const real = globalThis.fetch;
    const asked = vi.fn(async (url: string, init?: RequestInit) => {
      await held;
      return real(url, init);
    });
    vi.stubGlobal("fetch", asked);
    return { asked, release };
  };

  it("asks for nothing when the server needs no code, and sends none", async () => {
    api = { ...api, code: null, quota: quota(500, { class_code_required: false }) };
    await open();
    expect(field()).toBeNull();
    press();
    await running();
    expect(posts.map((p) => p.code)).toEqual([null]);
  });

  it("asks for nothing beside an API from before the code existed", async () => {
    api = { ...api, code: null, quota: quota(500) };
    await open();
    expect(screen.getByText(/^Còn 500 lời gọi hôm nay/)).toBeDefined();
    expect(field()).toBeNull();
  });

  it("asks before the run, not after it is refused: an empty press sends nothing", async () => {
    await open();
    expect(note()).toMatch(/^Lấy mã từ giảng viên/);
    expect(need().getAttribute("aria-invalid")).toBe("false");
    press();
    expect(note()).toBe("Nhập mã lớp để mở ca.");
    expect(need().getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("alert").textContent).toBe("Nhập mã lớp để mở ca.");
    await focused();
    expect(posts).toEqual([]);
  });

  it("starts the run with the code as the server reads it, and never asks again", async () => {
    const first = await open();
    type("K7PM-4xqt");
    press();
    await running();
    expect(posts.map((p) => p.code)).toEqual([CODE]);
    expect(field()).toBeNull();
    first.unmount();

    await open();
    expect(field()).toBeNull();
    press();
    await running();
    expect(posts.map((p) => p.code)).toEqual([CODE, CODE]);
  });

  it("keeps what was typed when it is wrong, says the server's words, and forgets nothing right", async () => {
    await open();
    type("k7pm4xqz");
    press();
    await waitFor(() => expect(note()).toBe(WRONG));
    expect(need().value).toBe("k7pm4xqz");
    await focused();
    // The refusal has one place: the field, not a second box above the button.
    expect(document.getElementById("wb-request-error")).toBeNull();
    expect(loadCode()).toBeNull();
    // Looking away corrects nothing, so it stays said.
    fireEvent.blur(need());
    expect(note()).toBe(WRONG);

    // The first corrective keystroke clears it; the right code then goes through.
    type(CODE);
    expect(need().getAttribute("aria-invalid")).toBe("false");
    expect(screen.queryByRole("alert")).toBeNull();
    press();
    await running();
    expect(loadCode()).toBe(CODE);
  });

  it("says a Vietnamese keyboard changed the letters, on leaving the field, not while typing", async () => {
    await open();
    type("k7pmớ");
    expect(need().getAttribute("aria-invalid")).toBe("false");
    fireEvent.blur(need());
    const words = "Mã lớp chỉ có chữ không dấu và số. Tắt bộ gõ tiếng Việt rồi nhập lại.";
    expect(note()).toBe(words);
    press();
    expect(note()).toBe(words);
    expect(posts).toEqual([]);
  });

  it("does not scold someone who only walks past the empty field", async () => {
    await open();
    fireEvent.focus(need());
    fireEvent.blur(need());
    expect(need().getAttribute("aria-invalid")).toBe("false");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("asks again once the remembered code is no longer the class's", async () => {
    writeJson(CLASS_KEY, "lastterm");
    await open();
    expect(field()).toBeNull();
    press();
    await waitFor(() => expect(field()).not.toBeNull());
    expect(note()).toBe("Mã lớp đã nhớ trên trình duyệt này không còn đúng. Nhập mã mới của lớp.");
    expect(need().value).toBe("");
    await focused();
    expect(loadCode()).toBeNull();
    type(CODE);
    press();
    await running();
    expect(posts.map((p) => p.code)).toEqual(["lastterm", CODE]);
  });

  it("starts from an empty field when the code changes under an open page", async () => {
    api = { ...api, asleep: false };
    await open();
    type(CODE);
    press();
    await running();
    // The run's stream is lost, and by now the class has another code.
    api.code = "newterm2";
    act(() => streams.at(-1)?.onerror?.());
    press("Chạy lại");
    await waitFor(() => expect(field()).not.toBeNull());
    expect(need().value).toBe("");
    expect(note()).toContain("không còn đúng");
  });

  it("asks when the server only says so by refusing: /api/quota could not be read", async () => {
    api = { ...api, quota: "asleep" };
    await open();
    expect(field()).toBeNull();
    press();
    await waitFor(() => expect(field()).not.toBeNull());
    expect(note()).toBe(MISSING);
    await focused();
  });

  it("works for this page when the browser stores nothing", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    await open();
    type("wrong-one");
    press();
    await waitFor(() => expect(note()).toBe(WRONG));
    type(CODE);
    press();
    await running();
    expect(field()).toBeNull();
  });

  it("never shows it to a room: dots on the projector, letters on a learner's screen", async () => {
    const learner = await open();
    expect(need().type).toBe("text");
    learner.unmount();
    await open("/play/library/grounded-citation?chieu=1");
    expect(need().type).toBe("password");
  });

  it("does not ask beside the free recorded run, which needs no code", async () => {
    api = { ...api, quota: quota(0, { class_code_required: true }) };
    await open();
    expect(screen.getByRole("button", { name: "Xem lượt đã ghi" })).toBeDefined();
    expect(field()).toBeNull();
  });

  it("holds the code still while it is on its way", async () => {
    await open();
    type(CODE);
    const { release } = hold();
    press();
    expect(need().readOnly).toBe(true);
    // The button is off by now; Enter in the field must not send a second run either.
    fireEvent.submit(need());
    release();
    await running();
    expect(posts).toHaveLength(1);
  });

  it("keeps a code the server took, though the learner had left the page by then", async () => {
    const page = await open();
    type(CODE);
    const { asked, release } = hold();
    press();
    await waitFor(() => expect(asked.mock.lastCall?.[0]).toContain("/api/runs?"));
    page.unmount();
    expect(loadCode()).toBeNull();
    release();
    await waitFor(() => expect(loadCode()).toBe(CODE));
  });

  it("checks what is typed before Thử lại as before Mở ca", async () => {
    api = { ...api, asleep: true };
    await open();
    type(CODE);
    press();
    await screen.findByText("Máy chủ đang thức dậy");
    // No header can carry it: sent, it would read as a broken network.
    type("lớp-ai");
    press("Thử lại");
    expect(note()).toMatch(/^Mã lớp chỉ có chữ không dấu và số/);
    await focused();
    expect(posts).toHaveLength(1);

    api.asleep = false;
    type(CODE);
    press("Thử lại");
    await running();
    expect(posts.map((p) => p.code)).toEqual([CODE, CODE]);
  });

  it("retries the samples as the samples: Thử lại never turns 3 calls into a whole shift", async () => {
    // Production's own numbers: 4 calls a learner, so Mở ca is "Thử 3 câu mẫu" there, and the
    // free API is often asleep for the first press of the day.
    api = { ...api, code: null, quota: quota(4), asleep: true };
    await open();
    press("Thử 3 câu mẫu");
    await screen.findByText("Máy chủ đang thức dậy");
    api.asleep = false;
    press("Thử lại");
    await running();
    expect(posts.map((p) => p.scope)).toEqual(["mau", "mau"]);
    expect(posts[1]?.key).toBe(posts[0]?.key);
  });
});
