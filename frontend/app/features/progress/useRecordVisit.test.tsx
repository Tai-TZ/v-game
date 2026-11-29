import { cleanup, render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it } from "vitest";

import { useRecordVisit } from "./useRecordVisit";
import { readVisit } from "./visit";

function Level({ zone, level }: { zone: string | null; level: string | null }) {
  useRecordVisit(zone, level);
  return null;
}

function show(entry: string, zone: string | null, level: string | null) {
  const router = createMemoryRouter([{ path: "*", element: <Level zone={zone} level={level} /> }], {
    initialEntries: [entry],
  });
  render(<RouterProvider router={router} />);
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("useRecordVisit", () => {
  it("remembers a level that opened", () => {
    show("/play/library/chunk-tuning", "library", "chunk-tuning");
    expect(readVisit()).toMatchObject({ zone: "library", level: "chunk-tuning" });
  });

  it("remembers nothing while the page has no playable level", () => {
    show("/play/library/chunk-tuning", null, null);
    expect(readVisit()).toBeNull();
  });

  it("writes nothing on the projector", () => {
    show("/play/library/chunk-tuning?chieu=1", "library", "chunk-tuning");
    expect(readVisit()).toBeNull();
  });
});
