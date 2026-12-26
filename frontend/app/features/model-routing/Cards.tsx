import { useId, type ReactElement } from "react";

import { Choice, Toy } from "../ops/SimKnobs";
import { openRays, SIZES, type Ray, type RaySetup, type RoutingConfig } from "./config";
import { CARDS_VI, rayName, SIZE_VI } from "./copy";
import { STAR_RULES, totalsOf } from "./grade";
import { Mark } from "./Mark";
import { stateOf, type Trip } from "./simulate";

/** One card for each track a task can reach: its model, its tools, and the tasks on it. */
export function Cards({
  trips,
  config,
  open,
  onOpen,
  onChange,
}: {
  trips: readonly Trip[];
  config: RoutingConfig;
  /** Index of the task laid open below. */
  open: number;
  onOpen: (index: number) => void;
  onChange: (next: RoutingConfig) => void;
}): ReactElement {
  const id = useId();
  const { router, rays } = config;
  const shared = router === "khong";
  const set = (ray: Ray, setup: Partial<RaySetup>) =>
    onChange({ ...config, rays: { ...rays, [ray]: { ...rays[ray], ...setup } } });
  return (
    <div className={`mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 ${shared ? "" : "md:grid-cols-2"}`}>
      {openRays(router).map((ray) => {
        const here = trips.filter((trip) => trip.ray === ray);
        return (
          <div key={ray} data-mr-ray={ray} className="grid">
            <Toy legend={rayName(ray, router)}>
              <div
                role="radiogroup"
                aria-label={CARDS_VI.size}
                className="flex flex-wrap items-center gap-x-5"
              >
                <span
                  aria-hidden="true"
                  className="basis-full pt-2 text-sm text-fg-muted sm:basis-auto sm:pt-0"
                >
                  {CARDS_VI.size}
                </span>
                {SIZES.map((size) => (
                  <Choice
                    key={size}
                    type="radio"
                    name={`${id}-${ray}`}
                    data-mr-size={size}
                    label={SIZE_VI[size]}
                    checked={rays[ray].size === size}
                    onChange={() => set(ray, { size })}
                  />
                ))}
              </div>
              <Choice
                type="checkbox"
                role="switch"
                data-mr-tools=""
                label={CARDS_VI.tools}
                checked={rays[ray].tools}
                onChange={(tools) => set(ray, { tools })}
              />
              <p className="border-t border-line pt-2 text-sm font-semibold tabular-nums">
                {here.length === 0
                  ? CARDS_VI.empty
                  : CARDS_VI.totals(totalsOf(here, STAR_RULES.maxCost))}
              </p>
              <ol className={shared ? "md:grid md:grid-cols-2 md:gap-x-8" : ""}>
                {trips.map(
                  (trip, i) =>
                    trip.ray === ray && (
                      <li
                        key={trip.task.id}
                        data-mr-task={i + 1}
                        className="flex items-start justify-between gap-3 text-sm"
                      >
                        <button
                          type="button"
                          aria-pressed={i === open}
                          onClick={() => onOpen(i)}
                          className={`min-h-11 min-w-0 py-2.5 text-left underline underline-offset-4 ${
                            i === open ? "font-semibold" : ""
                          }`}
                        >
                          {i + 1}. {trip.task.text}
                        </button>
                        <span className="flex shrink-0 items-center gap-1.5 pt-3 text-xs font-semibold">
                          <Mark state={stateOf(trip)} />
                          {CARDS_VI.state(trip)}
                        </span>
                      </li>
                    ),
                )}
              </ol>
            </Toy>
          </div>
        );
      })}
    </div>
  );
}
