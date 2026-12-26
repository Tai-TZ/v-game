import type { ReactElement, Ref } from "react";

import { buttonClass } from "~/components/ui/button";
import { NextLink, useNextStep } from "~/features/zones/next";

import { RECORDED_VI } from "./copy";
import type { PublicLevel } from "./schema";

/** One height in every state, so what the page learns late (stars, the next level) moves nothing. */
const ROW = "mt-4 flex min-h-17 flex-wrap items-center gap-x-4 gap-y-1 sm:min-h-11 chieu:hidden";

/** What a press finds: the recorded run to play (`ready`), or the result already on the page. */
export type FaultState = "ready" | "opening" | "failed" | "running" | "shown";

const NOTE_VI: Record<FaultState, string> = {
  ready: "Phát lại lượt đã ghi, 0 lời gọi AI.",
  opening: "Đang mở lượt đã ghi…",
  failed: RECORDED_VI.failed,
  running: "Ca đang chạy, kết quả sẽ hiện bên dưới.",
  shown: "Kết quả lượt vừa rồi ở bên dưới.",
};

/**
 * The one thing to press at the head of a level. A newcomer met a machine of eight blocks and no
 * way in but "Mở ca", two screens down and paid from 4 AI calls a day: this plays the recorded run
 * and lands on what went wrong. With a star it is the way on instead.
 */
export function FirstStep({
  level,
  stars,
  state,
  onFault,
}: {
  level: Pick<PublicLevel, "id" | "zone">;
  /** The best this browser has on the level. */
  stars: number;
  state: FaultState;
  onFault: () => void;
}): ReactElement {
  const next = useNextStep(level.zone, level.id, stars > 0);
  return (
    <div data-first-step={stars > 0 ? "next" : state} className="contents">
      {stars > 0 ? (
        next && <NextLink step={next} lead={stars === 3} />
      ) : (
        <button
          type="button"
          onClick={onFault}
          disabled={state === "running"}
          className={buttonClass("secondary")}
        >
          Xem máy đang sai ở đâu
        </button>
      )}
      <p className="text-sm text-fg-muted">
        {stars > 0 ? `Bạn đã ${stars === 3 ? "đủ" : "có"} ${stars} sao ở màn này.` : NOTE_VI[state]}
      </p>
    </div>
  );
}

/**
 * The row at the head of the page. The bench draws `FirstStep` into it through a portal: the HTML
 * the build writes knows neither the stars nor what has been run, so a still block holds the room.
 */
export function FirstStepPlace({
  hostRef,
  opening,
}: {
  hostRef: Ref<HTMLDivElement>;
  opening: boolean;
}): ReactElement {
  return (
    <div ref={hostRef} data-first-step-row="" className={ROW}>
      {opening && <div aria-hidden="true" className="h-11 w-56 rounded-md bg-subtle" />}
    </div>
  );
}
