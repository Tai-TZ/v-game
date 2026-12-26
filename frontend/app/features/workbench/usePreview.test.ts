import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { readText, testEnv } from "./test-fixtures";
import { usePreview, useStaticViz } from "./usePreview";

afterEach(cleanup);

describe("useStaticViz (N22)", () => {
  const body = JSON.parse(readText("public", "viz", "chunk-tuning.json")) as unknown;
  const l2 = testEnv("chunk-tuning");

  function serve(status: number, payload: unknown = body) {
    const urls: string[] = [];
    vi.stubGlobal("fetch", (url: string) => {
      urls.push(url);
      return Promise.resolve(new Response(JSON.stringify(payload), { status }));
    });
    return urls;
  }

  afterEach(() => vi.unstubAllGlobals());

  // The free preview, so it loads without being asked: by the time the player drags the blade
  // the strip has to already be able to redraw.
  it("loads the level's static data off the static file, unprompted", async () => {
    const urls = serve(200);
    const { result } = renderHook(() => useStaticViz(l2.level));
    await act(() => Promise.resolve());
    expect(urls).toEqual(["/viz/chunk-tuning.json"]);
    expect(result.current?.ranks["theo_dieu-512-10"]).toBeDefined();
  });

  it("leaves the level playable when the data is missing", async () => {
    serve(404, null);
    const { result } = renderHook(() => useStaticViz(l2.level));
    await act(() => Promise.resolve());
    expect(result.current).toBeNull();
  });

  it("refuses another level's data rather than drawing it", async () => {
    serve(200, JSON.parse(readText("public", "viz", "grounded-citation.json")));
    const { result } = renderHook(() => useStaticViz(l2.level));
    await act(() => Promise.resolve());
    expect(result.current).toBeNull();
  });

  // A file missing one of its four parts would be handed on and then throw on first access,
  // because `data.strips[variant]` reads a property of undefined.
  it("refuses a file that is missing one of its parts", async () => {
    const rest = Object.fromEntries(
      Object.entries(body as Record<string, unknown>).filter(([key]) => key !== "strips"),
    );
    serve(200, rest);
    const { result } = renderHook(() => useStaticViz(l2.level));
    await act(() => Promise.resolve());
    expect(result.current).toBeNull();
  });

  it("refuses data recorded before this version of the level", async () => {
    serve(200);
    const { result } = renderHook(() => useStaticViz({ ...l2.level, version: 2 }));
    await act(() => Promise.resolve());
    expect(result.current).toBeNull();
  });
});

describe("usePreview", () => {
  /** One retrieved item in the shape the route really sends, so the parser is exercised too. */
  const item = (chunkId: string) => ({
    chunk_id: chunkId,
    rank: 1,
    score: 0.88,
    doc_id: "quy-che",
    dieu: 12,
    khoan: [1],
    hieu_luc: true,
  });

  /** Answers every preview POST with a chunk id naming the body it was asked about. */
  function serveByBody(fail = false) {
    return vi.fn((_url: string, init?: RequestInit) => {
      if (fail) return Promise.resolve(new Response("", { status: 503 }));
      // previewRetrieval always sends the graph as a JSON string, never a Blob or a stream.
      const body = typeof init?.body === "string" ? init.body : "";
      const payload = {
        case: "lib-l1-v01",
        nodes: { vs: { kind: "retrieved", items: [item(`chunk-for-${body}`)] } },
      };
      return Promise.resolve(
        new Response(JSON.stringify(payload), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });
  }

  const pulled = (nodes: ReturnType<typeof usePreview>) => nodes?.vs?.items[0]?.chunk_id;

  it("draws no dome for a bench whose preview has not come back yet", async () => {
    vi.useFakeTimers();
    const fetchMock = serveByBody();
    vi.stubGlobal("fetch", fetchMock);
    const { result, rerender } = renderHook(
      ({ body }: { body: string }) => usePreview("grounded-citation", "lib-l1-v01", body, true),
      { initialProps: { body: "top_k=3" } },
    );

    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(pulled(result.current)).toBe("chunk-for-top_k=3");

    // The player drags the knob: a different variant, so different chunks and different scores.
    rerender({ body: "top_k=9" });
    // Before: the dome went on drawing the 3-pull and printing its cosines beside a slot that
    // already read 9 -- a quarter of a second on a warm API, 33 s on a cold Render free one.
    expect(result.current).toBeNull();

    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(pulled(result.current)).toBe("chunk-for-top_k=9");
    vi.useRealTimers();
  });

  it("hides a failed preview, and has the old bench's picture ready if the knob goes back", async () => {
    vi.useFakeTimers();
    const good = serveByBody();
    vi.stubGlobal("fetch", good);
    const { result, rerender } = renderHook(
      ({ body }: { body: string }) => usePreview("grounded-citation", "lib-l1-v01", body, true),
      { initialProps: { body: "a" } },
    );
    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(pulled(result.current)).toBe("chunk-for-a");

    const bad = serveByBody(true);
    vi.stubGlobal("fetch", bad);
    rerender({ body: "b" });
    await act(() => vi.advanceTimersByTimeAsync(400));
    // A failed preview is no preview -- and never the previous bench's, which is what the key
    // is for; nothing here needs clearing.
    expect(result.current).toBeNull();

    // Undo the knob: the picture for this exact bench is the one already measured.
    vi.stubGlobal("fetch", serveByBody(true));
    rerender({ body: "a" });
    expect(pulled(result.current)).toBe("chunk-for-a");
    vi.useRealTimers();
  });

  it("asks for nothing while the run on screen still matches the bench", async () => {
    vi.useFakeTimers();
    const fetchMock = serveByBody();
    vi.stubGlobal("fetch", fetchMock);
    renderHook(() => usePreview("grounded-citation", "lib-l1-v01", "top_k=3", false));
    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(fetchMock).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});

describe("usePreview stops work the bench no longer needs", () => {
  it("aborts a request already in flight when the knob moves again", async () => {
    vi.useFakeTimers();
    const signals: AbortSignal[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init?: RequestInit) => {
        if (init?.signal) signals.push(init.signal);
        return new Promise<Response>(() => {
          /* never settles: the instance is still working on it */
        });
      }),
    );
    const { rerender, unmount } = renderHook(
      ({ body }: { body: string }) => usePreview("grounded-citation", "lib-l1-v01", body, true),
      { initialProps: { body: "top_k=3" } },
    );
    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(signals).toHaveLength(1);
    expect(signals[0]?.aborted).toBe(false);

    rerender({ body: "top_k=9" });
    // The answer to the old question is already unusable; the 0,1-CPU instance should not
    // finish computing it.
    expect(signals[0]?.aborted).toBe(true);

    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(signals).toHaveLength(2);
    unmount();
    expect(signals[1]?.aborted).toBe(true);
    vi.useRealTimers();
  });
});
