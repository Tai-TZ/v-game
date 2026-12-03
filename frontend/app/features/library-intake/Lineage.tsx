import { useId, type ReactElement } from "react";

import type { StationKind } from "./config";
import { chipVi, dmy, LINEAGE_VI, OFFENCE_VI, STATION_VI } from "./copy";
import type { LineageItem, LineageRow } from "./graded";

/** A station by name, and "đang tắt" when the graded pipeline had it off. */
function stationVi(kind: StationKind, on: readonly StationKind[]): string {
  const name = STATION_VI[kind].name;
  return on.includes(kind) ? name : `${name} (${LINEAGE_VI.off})`;
}

function Item({ item, on }: { item: LineageItem; on: readonly StationKind[] }): ReactElement {
  switch (item.kind) {
    case "offender": {
      const why =
        item.why === "expired" && item.until
          ? `${OFFENCE_VI.expired} ${dmy(item.until)}`
          : OFFENCE_VI[item.why];
      return (
        <li data-intake-lineage-item="offender" data-intake-lineage-id={item.id}>
          {LINEAGE_VI.offender(item.id, why)}{" "}
          <span className="text-fg-muted">
            {LINEAGE_VI.shouldCatch}:{" "}
            <span className="font-semibold text-fg">{stationVi(item.station, on)}</span>.
          </span>
        </li>
      );
    }
    case "duplicate":
      return (
        <li data-intake-lineage-item="duplicate" data-intake-lineage-id={`${item.a} ${item.b}`}>
          {LINEAGE_VI.duplicate(item.a, item.b)}{" "}
          <span className="text-fg-muted">
            {LINEAGE_VI.shouldCatch}:{" "}
            <span className="font-semibold text-fg">
              {item.nfd
                ? LINEAGE_VI.nfdStation(stationVi("normalize", on), stationVi("dedupe", on))
                : stationVi("dedupe", on)}
            </span>
            .
          </span>
        </li>
      );
    case "dropped":
      return (
        <li data-intake-lineage-item="dropped">
          {LINEAGE_VI.dropped(chipVi(item.detail))}{" "}
          <span className="text-fg-muted">
            {LINEAGE_VI.dropper}:{" "}
            <span className="font-semibold text-fg">{STATION_VI[item.station].name}</span>.
          </span>
        </li>
      );
    case "unranked":
      return <li data-intake-lineage-item="unranked">{LINEAGE_VI.unranked}</li>;
  }
}

/**
 * Đường dòng dõi (intake-gate.md §8): each failed case of the last grade traced back to the
 * record ids in its top 3 that broke it, and to the station that should have caught them; or,
 * when its answer is missing, to the station that dropped it. A visible case shows its question;
 * a hidden or trap case only "câu ẩn #n" or "câu bẫy #n", never text (the client has none), and
 * never its answer's id.
 */
export function Lineage({
  rows,
  on,
}: {
  rows: readonly LineageRow[];
  /** Stations that were on in the graded pipeline. */
  on: readonly StationKind[];
}): ReactElement {
  const id = useId();
  return (
    <section
      aria-labelledby={`${id}-lineage`}
      data-intake-lineage=""
      className="mt-4 rounded-md border border-line bg-surface p-4"
    >
      <h4 id={`${id}-lineage`} className="font-semibold">
        {LINEAGE_VI.heading}
      </h4>
      <p className="mt-1 text-sm text-fg-muted">{LINEAGE_VI.lede}</p>
      {rows.length === 0 ? (
        <p data-intake-lineage-none="" className="mt-3 text-sm">
          {LINEAGE_VI.none}
        </p>
      ) : (
        <ol className="mt-3 space-y-4">
          {rows.map((row) => (
            <li
              key={row.n}
              data-intake-lineage-case={row.n}
              data-kind={row.kind}
              className="border-t border-line pt-3"
            >
              <p className="text-sm font-semibold">
                {LINEAGE_VI.title(row.kind, row.n, row.sample?.no ?? null)}
              </p>
              {row.sample && <p className="mt-0.5 text-sm text-fg-muted">{row.sample.question}</p>}
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
                {row.items.map((item, index) => (
                  <Item key={index} item={item} on={on} />
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
