import { Component, type ReactNode } from "react";

import { PageFrame } from "~/components/PageFrame";
import { buttonClass } from "~/components/ui/button";
import { BACK_TO_LEVELS } from "~/features/workbench/copy";
import type { SimulationLevel } from "~/features/workbench/api";

/**
 * A simulation level's page while its lazy chunk (OpsLevelPage) loads: the Suspense fallback of
 * the level route. It names the level and says it is opening, in words that fit every zone (an ops
 * station or the Library's intake room); never the workbench. The
 * frame is the page's own width (6xl), so nothing jumps when the page replaces it. `failed`:
 * the chunk could not load (offline, a stale hash after a deploy) or the page threw.
 */
export function OpsLevelPlaceholder({
  level,
  failed = false,
}: {
  level: SimulationLevel;
  failed?: boolean;
}) {
  return (
    <PageFrame back={`/play/${level.zoneId}`} backLabel={BACK_TO_LEVELS} width="6xl">
      <div data-ops-placeholder={failed ? "failed" : ""} className="max-w-prose">
        <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl sm:leading-tight">
          {level.title}
        </h1>
        <p className="mt-3 text-lg text-fg-muted">{level.brief}</p>
        {failed ? (
          <div role="alert" className="mt-8">
            <p className="text-base font-semibold text-fg">
              Màn chưa mở được: phần mô phỏng chưa tải xong.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className={buttonClass("primary", "mt-4")}
            >
              Tải lại trang
            </button>
          </div>
        ) : (
          <p role="status" className="mt-8 text-base font-semibold text-fg">
            Đang mở màn…
          </p>
        )}
      </div>
    </PageFrame>
  );
}

/**
 * Keeps the level's name on screen when the level cannot open (final review M6), as
 * NightBoundary does for W1's night: the placeholder stays, with a way to try again.
 */
export class OpsBoundary extends Component<
  { level: SimulationLevel; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(error: unknown) {
    console.error("Simulation level failed to open", error);
  }

  override render() {
    return this.state.failed ? (
      <OpsLevelPlaceholder level={this.props.level} failed />
    ) : (
      this.props.children
    );
  }
}
