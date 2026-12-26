import type { ReactElement } from "react";

import { openRays, RAYS, type Ray, type RoutingConfig } from "./config";
import { RAILS_VI, rayName, STATE_VI } from "./copy";
import { Mark, MarkShape } from "./Mark";
import { stateOf, type State, type Trip } from "./simulate";

/** The drawing's own units, one to a pixel on a 375 px phone. */
const WIDTH = 343;
const HEIGHT = 208;
const HUB = { width: 72, height: 40, y: 104 };
/** Where the tracks leave the switch. */
const START = 88;

/**
 * Where a wagon stands: its track's line, and its place along it. Classes, because a page of the
 * site carries no inline style (CSP); spelled out, because that is how Tailwind finds them.
 */
const LINE: Readonly<Record<Ray, { y: number; at: string }>> = {
  phan_loai: { y: 45, at: "translate-y-[45px]" },
  tom_tat: { y: 97, at: "translate-y-[97px]" },
  tra_tinh: { y: 149, at: "translate-y-[149px]" },
  con_lai: { y: 201, at: "translate-y-[201px]" },
};
const PLACES = [
  "translate-x-[98px]",
  "translate-x-[119px]",
  "translate-x-[140px]",
  "translate-x-[161px]",
  "translate-x-[182px]",
  "translate-x-[203px]",
  "translate-x-[224px]",
  "translate-x-[245px]",
  "translate-x-[266px]",
  "translate-x-[287px]",
  "translate-x-[308px]",
  "translate-x-[329px]",
];

const STATES: readonly State[] = ["dung", "doan", "qua_suc", "qua_han"];
const BODY: Readonly<Record<State, string>> = {
  dung: "fill-success-tint stroke-success",
  doan: "fill-warning-tint stroke-warning",
  qua_suc: "fill-danger-tint stroke-danger",
  qua_han: "fill-surface stroke-ink",
};

/** One track: its line from the switch, its sleepers, and over it what runs there. */
function Track({ ray, config }: { ray: Ray; config: RoutingConfig }): ReactElement {
  const { router, rays } = config;
  const open = openRays(router).includes(ray);
  const { y } = LINE[ray];
  return (
    <g data-mr-track={ray} data-open={open} className={open ? "" : "opacity-30"}>
      <path
        d={`M${START} ${y}H${WIDTH}`}
        strokeWidth={6}
        strokeDasharray="2 5"
        className="stroke-line-strong"
      />
      <path
        d={`M${HUB.width} ${HUB.y}C${HUB.width + 12} ${HUB.y} ${START - 12} ${y} ${START} ${y}H${WIDTH}`}
        strokeWidth={2}
        className="fill-none stroke-ink"
      />
      {open && (
        <text x={START + 3} y={y - 34} className="fill-fg text-[12px] font-semibold sm:text-[10px]">
          {RAILS_VI.track(rayName(ray, router), rays[ray])}
        </text>
      )}
    </g>
  );
}

/**
 * The sample as wagons on four tracks, each with its task's number and a mark for what came of
 * it. A knob that switches differently slides the wagons across. For the eye only: the page's
 * status line and the tracks' own cards say the same in words.
 */
export function Rails({
  trips,
  config,
}: {
  trips: readonly Trip[];
  config: RoutingConfig;
}): ReactElement {
  const [who, sure] = RAILS_VI.hub(config);
  return (
    <div>
      <ul data-mr-legend="" className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted">
        {STATES.map((state) => (
          <li key={state} className="flex items-center gap-1.5">
            <Mark state={state} />
            {STATE_VI[state]}
          </li>
        ))}
      </ul>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        aria-hidden="true"
        data-mr-rails=""
        className="mt-3 w-full max-w-xl"
      >
        {RAYS.map((ray) => (
          <Track key={ray} ray={ray} config={config} />
        ))}
        <rect
          x={1}
          y={HUB.y - HUB.height / 2}
          width={HUB.width - 1}
          height={HUB.height}
          rx={6}
          strokeWidth={2}
          className="fill-brand-tint stroke-ink"
        />
        <text
          data-mr-hub=""
          textAnchor="middle"
          className="fill-fg text-[11px] font-semibold sm:text-[10px]"
        >
          <tspan x={HUB.width / 2} y={HUB.y + (sure ? -2 : 4)}>
            {who}
          </tspan>
          {sure && (
            <tspan x={HUB.width / 2} y={HUB.y + 12}>
              {sure}
            </tspan>
          )}
        </text>
        {trips.map((trip, i) => {
          const state = stateOf(trip);
          const place = trips.slice(0, i).filter((before) => before.ray === trip.ray).length;
          return (
            <g
              key={trip.task.id}
              data-mr-car={i + 1}
              data-ray={trip.ray}
              data-state={state}
              className={`transition-transform duration-500 ease-emph-out motion-reduce:transition-none ${LINE[trip.ray].at} ${PLACES[place] ?? ""}`}
            >
              <circle cx={-5} cy={-3.5} r={2.6} className="fill-ink" />
              <circle cx={5} cy={-3.5} r={2.6} className="fill-ink" />
              <rect
                x={-9}
                y={-19}
                width={18}
                height={14}
                rx={3}
                strokeWidth={1.5}
                className={BODY[state]}
              />
              <text y={-8} textAnchor="middle" className="fill-fg text-[11px] font-bold">
                {i + 1}
              </text>
              <g transform="translate(0 -25)">
                <MarkShape state={state} />
              </g>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
