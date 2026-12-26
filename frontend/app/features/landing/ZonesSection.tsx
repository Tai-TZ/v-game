import { Link } from "react-router";

import type { Level, Zone } from "~/features/zones/schema";
import { IncidentBadge, ZoneStatusText } from "~/features/zones/ui";

import { SectionHeading } from "./SectionHeading";

/** A level can be played only when its zone is open too. */
const playable = (zone: Zone, level: Level) => zone.status === "open" && level.status === "open";

/** Every number here is counted from the content, so opening a level or a zone keeps it true. */
export function ZonesSection({ zones }: { zones: readonly Zone[] }) {
  const levels = zones.flatMap((zone) => zone.levels.map((level) => playable(zone, level)));
  const open = levels.filter(Boolean).length;
  const coming = levels.length - open;

  return (
    <section id="khu-hoc" className="scroll-mt-20 bg-subtle py-16 sm:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        {/* No-break spaces: on a phone the heading wraps at its comma, not after a number. */}
        <SectionHeading title={`${zones.length}\u00a0khu học, ${open}\u00a0màn đang mở`}>
          Mỗi màn đang mở bắt đầu từ một chỗ hỏng, chấm tối đa 3 sao và có gợi ý mở dần từng nấc.
          {coming > 0 && ` ${coming}\u00a0màn ghi “Sắp\u00a0mở” thì chưa chơi được.`}
        </SectionHeading>

        <ul className="mt-10 space-y-4">
          {zones.map((zone) => (
            <li
              key={zone.id}
              className="grid gap-6 vg-card p-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
            >
              <div className="space-y-2">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <h3 className="text-lg font-semibold">{zone.name}</h3>
                  <ZoneStatusText status={zone.status} className="text-sm" />
                </div>
                <p className="text-fg-muted">{zone.summary}</p>
              </div>
              <ol>
                {zone.levels.map((level) => (
                  <li key={level.id} className="flex min-h-11 items-center gap-3">
                    <span className="w-5 shrink-0 text-right font-semibold text-fg-muted tabular-nums">
                      {level.order}
                    </span>
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      {playable(zone, level) ? (
                        <Link
                          to={`/play/${zone.id}/${level.id}`}
                          prefetch="intent"
                          className="inline-flex min-h-11 items-center font-semibold text-brand underline-offset-4 hover:underline"
                        >
                          {level.title}
                        </Link>
                      ) : (
                        <span className="font-semibold">{level.title}</span>
                      )}
                      {level.kind === "incident" && <IncidentBadge />}
                      {!playable(zone, level) && (
                        <ZoneStatusText status="coming_soon" className="text-sm" />
                      )}
                    </span>
                  </li>
                ))}
              </ol>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
