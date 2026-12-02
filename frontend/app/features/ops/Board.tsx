import type { ReactElement } from "react";

import { BOARD_VI, minuteLabel } from "./copy";
import type { MinuteRow, SimResult } from "./simulate";

type Column = Exclude<keyof MinuteRow, "minute" | "calls">;

/** rush-hour.md §6: câu tới, trả lời trong 20 s, 429, lần thử lại, rơi sang model dự phòng. */
export const BOARD_COLUMNS: readonly Column[] = [
  "arrived",
  "answeredIn20",
  "r429",
  "retries",
  "fallbacks",
];

/**
 * The per-minute table: the board's main interface and the default at 375 px (§6, spec §4
 * decision 9). Fixed layout so the six columns share 343 px with no sideways scroll; the long
 * headers wrap instead. Each column carries `data-ops-col` for hint 2 (Task 5) to mark.
 */
export function Board({ result }: { result: SimResult }): ReactElement {
  const total = (column: Column) => result.perMinute.reduce((sum, row) => sum + row[column], 0);
  return (
    <table data-ops-board="" className="w-full table-fixed border-collapse text-sm tabular-nums">
      <caption className="mb-2 text-left text-sm text-fg-muted">{BOARD_VI.caption}</caption>
      <thead>
        <tr className="border-b border-line-strong align-bottom text-xs sm:text-sm">
          <th scope="col" className="py-2 pr-1 text-left font-semibold">
            {BOARD_VI.minute}
          </th>
          {BOARD_COLUMNS.map((column) => (
            <th
              key={column}
              scope="col"
              data-ops-col={column}
              className="px-1 py-2 text-right font-semibold"
            >
              {BOARD_VI[column]}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {result.perMinute.map((row) => (
          <tr key={row.minute} data-ops-minute={row.minute} className="border-b border-line">
            <th scope="row" className="py-1.5 pr-1 text-left font-medium">
              {minuteLabel(row.minute)}
            </th>
            {BOARD_COLUMNS.map((column) => (
              <td key={column} data-ops-col={column} className="px-1 py-1.5 text-right">
                {row[column]}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="font-semibold">
          <th scope="row" className="py-1.5 pr-1 text-left">
            {BOARD_VI.total}
          </th>
          {BOARD_COLUMNS.map((column) => (
            <td key={column} data-ops-col={column} className="px-1 py-1.5 text-right">
              {total(column)}
            </td>
          ))}
        </tr>
      </tfoot>
    </table>
  );
}
