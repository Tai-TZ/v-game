import { useId, type ReactElement } from "react";

import type { Turn } from "./content";
import { BOX_VI } from "./copy";
import type { Play } from "./simulate";

/** What one request of the sample carried: its notes, the turns kept word for word, the losses. */
export function TurnBox({
  play,
  turns,
  turn,
  onTurn,
}: {
  play: Play;
  turns: readonly Turn[];
  turn: number;
  onTurn: (turn: number) => void;
}): ReactElement | null {
  const id = useId();
  const request = play.requests[turn - 1];
  const said = turns[turn - 1];
  if (!request || !said) return null;
  const { summary, compactedTo, cutTo, total } = request;
  return (
    <div data-hc-box={turn}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={`${id}-turn`} className="text-sm font-medium">
          {BOX_VI.turn}
        </label>
        <span aria-hidden="true" className="text-sm font-semibold tabular-nums">
          {turn}
        </span>
      </div>
      <input
        id={`${id}-turn`}
        type="range"
        data-hc-turn=""
        min={1}
        max={turns.length}
        value={turn}
        aria-valuetext={BOX_VI.turnText(turn)}
        onChange={(event) => onTurn(Number(event.target.value))}
        className="h-11 w-full cursor-pointer accent-brand"
      />
      <div className="mt-2 space-y-3 vg-card p-4 text-sm">
        <div>
          <h4 className="font-semibold">{BOX_VI.says}</h4>
          <blockquote className="mt-1">{said.user}</blockquote>
          {said.file && (
            <p className="mt-1 text-fg-muted">{BOX_VI.file(said.file.name, said.file.tokens)}</p>
          )}
        </div>
        <div>
          <h4 className="font-semibold">{BOX_VI.summary}</h4>
          {summary.length > 0 ? (
            <ul data-hc-notes="" className="mt-1 list-disc space-y-1 pl-5">
              {summary.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-fg-muted">{BOX_VI.noSummary}</p>
          )}
        </div>
        <div data-hc-kept="" className="space-y-1 tabular-nums">
          <p>{BOX_VI.kept(cutTo + 1, turn - 1)}</p>
          {compactedTo > 0 && summary.length === 0 && <p>{BOX_VI.dropped(compactedTo)}</p>}
          {cutTo > compactedTo && (
            <p className="font-semibold text-danger">{BOX_VI.cut(compactedTo + 1, cutTo)}</p>
          )}
          <p className="text-fg-muted">{BOX_VI.total(total)}</p>
        </div>
      </div>
    </div>
  );
}
