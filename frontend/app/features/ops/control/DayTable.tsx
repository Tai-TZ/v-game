import type { ReactElement } from "react";

import { decimal, integer, TABLE_VI, weekdayOf } from "./copy";
import type { DayRow } from "./stripGeometry";

type Column = Exclude<keyof DayRow, "day">;

/** control-room.md §6: lượt hỏi, P95, từ chối, 5xx, số chuỗi, đợt báo động. */
export const DAY_COLUMNS: readonly Column[] = [
  "requests",
  "p95_ms",
  "tu_choi",
  "loi_5xx",
  "so_chuoi",
  "episodes",
];

const HEADER: Record<Column, string> = {
  requests: TABLE_VI.luot_hoi,
  p95_ms: TABLE_VI.p95_ms,
  tu_choi: TABLE_VI.tu_choi,
  loi_5xx: TABLE_VI.loi_5xx,
  so_chuoi: TABLE_VI.so_chuoi,
  episodes: TABLE_VI.episodes,
};

const cell = (row: DayRow, column: Column): string =>
  column === "tu_choi" || column === "loi_5xx" ? decimal(row[column]) : integer(row[column]);

/**
 * The 14-day table: the page's main interface and the default at 375 px (spec §6, the
 * frontend-architecture rule: the table first, the drawing as the extra). Fixed layout, so the
 * seven columns share 343 px with no sideways scroll; long headers wrap instead. Each column
 * carries `data-cr-col` for hint 2 to mark (Task 4).
 */
export function DayTable({
  rows,
  mark = [],
}: {
  rows: readonly DayRow[];
  /** Hint 2 (§6): the columns to mark, with a tint and bold, never colour alone. */
  mark?: readonly Column[];
}): ReactElement {
  const hint = (column: Column) => (mark.includes(column) ? { "data-cr-hint": "" } : {});
  const tint = (column: Column) => (mark.includes(column) ? " bg-brand-tint font-bold" : "");
  return (
    <table
      data-cr-table=""
      className="w-full table-fixed border-collapse text-xs tabular-nums sm:text-sm"
    >
      <caption className="mb-2 text-left text-sm text-fg-muted">{TABLE_VI.caption}</caption>
      <thead>
        <tr className="border-b border-line-strong align-bottom">
          <th scope="col" className="py-2 pr-1 text-left font-semibold">
            {TABLE_VI.day}
          </th>
          {DAY_COLUMNS.map((column) => (
            <th
              key={column}
              scope="col"
              data-cr-col={column}
              {...hint(column)}
              className={`px-1 py-2 text-right font-semibold break-words hyphens-auto${tint(column)}`}
            >
              {HEADER[column]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.day} data-cr-day={row.day + 1} className="border-b border-line">
            <th scope="row" className="py-1.5 pr-1 text-left font-medium whitespace-nowrap">
              {row.day + 1} <span className="font-normal text-fg-muted">{weekdayOf(row.day)}</span>
            </th>
            {DAY_COLUMNS.map((column) => (
              <td
                key={column}
                data-cr-col={column}
                {...hint(column)}
                className={`px-1 py-1.5 text-right${tint(column)}`}
              >
                {cell(row, column)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
