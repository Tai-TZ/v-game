import type { ReactElement, Ref } from "react";

import { SIZES } from "./config";
import { CARDS_VI, decisionText, outcomeText, SIZE_VI, STATE_VI, TASK_VI } from "./copy";
import { Mark } from "./Mark";
import { compare, stateOf, type Call, type Option, type Trip } from "./simulate";

interface Step {
  name: string;
  text: string;
  /** Null when it asked no model. */
  call: Call | null;
}

/** What happened to a task, in order: switched, looked up, answered. */
function stepsOf(trip: Trip, sure: number): Step[] {
  const { task, setup, calls, switching, outcome } = trip;
  const looks = setup.tools ? task.looks : [];
  const answer = outcomeText(trip);
  return [
    {
      name: switching ? TASK_VI.switching(switching.size) : TASK_VI.switched,
      text: decisionText(trip, sure),
      call: switching,
    },
    ...looks.map(({ book, found }, i) => ({
      name: TASK_VI.looking(setup.size, book),
      text: TASK_VI.found(found),
      call: calls[i] ?? null,
    })),
    {
      name: TASK_VI.answering(setup.size),
      text: outcome === "dung" ? answer : `${STATE_VI[outcome]}. ${answer}`,
      call: calls[looks.length] ?? null,
    },
  ];
}

function Cell({ option }: { option: Option }): ReactElement {
  const { setup, cost, seconds, here } = option;
  return (
    <td
      data-mr-option={`${setup.size}${setup.tools ? "+" : ""}`}
      className={`p-2 align-top ${here ? "border-2 border-edge bg-brand-tint" : "border border-line"}`}
    >
      <span className="flex items-center gap-1.5 font-semibold">
        <Mark state={stateOf(option)} />
        {CARDS_VI.state(option)}
      </span>
      <span className="mt-1 block text-xs tabular-nums">
        {TASK_VI.xu(cost)}, {TASK_VI.seconds(seconds)}
      </span>
      {here && <span className="mt-1 block text-xs font-semibold">{TASK_VI.here}</span>}
    </td>
  );
}

/** The same task on every size, without and with the tools: the switch and its call stay. */
function SizeByTools({ trip }: { trip: Trip }): ReactElement {
  const options = compare(trip);
  return (
    <table className="mt-2 w-full table-fixed border-collapse text-sm">
      <thead>
        <tr className="text-left text-xs">
          <th scope="col" className="w-12 py-2 font-semibold">
            {TASK_VI.size}
          </th>
          {[TASK_VI.bare, TASK_VI.tools].map((name) => (
            <th key={name} scope="col" className="p-2 font-semibold">
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {SIZES.map((size) => (
          <tr key={size}>
            <th scope="row" className="text-left font-semibold">
              {SIZE_VI[size]}
            </th>
            {options
              .filter(({ setup }) => setup.size === size)
              .map((option) => (
                <Cell key={String(option.setup.tools)} option={option} />
              ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** One task laid open: what happened to it, what each call cost, and what other setups would do. */
export function OpenTask({
  trip,
  n,
  sure,
  headingRef,
}: {
  trip: Trip;
  /** The task's number in the sample. */
  n: number;
  /** The sureness the page asks of a model that switches. */
  sure: number;
  headingRef: Ref<HTMLHeadingElement>;
}): ReactElement {
  const { task, cost } = trip;
  return (
    <div data-mr-open={n}>
      <h2 ref={headingRef} tabIndex={-1} className="text-lg font-semibold">
        {TASK_VI.heading(n)}
      </h2>
      <blockquote className="mt-1 max-w-prose">{task.text}</blockquote>
      {task.attached > 0 && (
        <p className="mt-1 text-sm text-fg-muted">{TASK_VI.attached(task.attached)}</p>
      )}
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-2">
        <div>
          <h3 className="text-sm font-semibold">{TASK_VI.steps}</h3>
          <ol className="mt-2 divide-y divide-line border-y border-line text-sm">
            {stepsOf(trip, sure).map(({ name, text, call }) => (
              <li
                key={name}
                data-mr-step=""
                className="flex items-start justify-between gap-4 py-2"
              >
                <div className="min-w-0">
                  <p data-mr-step-name="" className="font-semibold">
                    {name}
                  </p>
                  <p className="mt-0.5">{text}</p>
                  {call && (
                    <p className="mt-0.5 text-xs text-fg-muted tabular-nums">
                      {TASK_VI.tokens(call)}
                    </p>
                  )}
                </div>
                <span data-mr-step-cost="" className="shrink-0 tabular-nums">
                  {call ? TASK_VI.xu(call.cost) : TASK_VI.free}
                </span>
              </li>
            ))}
          </ol>
          <div data-mr-total="" className="flex flex-wrap justify-between gap-x-4 py-2 text-sm">
            <span className="font-semibold">{TASK_VI.total}</span>
            <span className="font-semibold tabular-nums">{TASK_VI.xu(cost)}</span>
            <span className="basis-full tabular-nums">{TASK_VI.time(trip)}</span>
          </div>
        </div>
        <div>
          <h3 className="text-sm font-semibold">{TASK_VI.compare}</h3>
          <SizeByTools trip={trip} />
        </div>
      </div>
    </div>
  );
}
