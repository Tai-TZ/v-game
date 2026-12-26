import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { PageFrame } from "~/components/PageFrame";
import { RestoreScroll } from "~/components/RestoreScroll";
import { buttonClass } from "~/components/ui/button";
import { CheckIcon, CrossIcon } from "~/components/ui/icons";
import { TermText } from "~/features/glossary/Term";
import { useProjector } from "~/features/projector/projector";
import { ProjectorLink } from "~/features/projector/ProjectorLink";
import { ZONE_BAR } from "~/features/zones/ui";
import { focusOn } from "~/lib/focus";

import { readMicro, saveMicro } from "./lastResult";
import { levelHref, type MicroIntro, type MicroLesson } from "./registry";

type Opening = MicroLesson & MicroIntro;

/** The frame, whose way back is the level, and a head that says it costs no AI call and no star. */
function OpeningFrame({ lesson, children }: { lesson: Opening; children: ReactNode }) {
  return (
    <PageFrame back={levelHref(lesson)} backLabel={`Về màn ${lesson.levelTitle}`}>
      <div aria-hidden="true" className={`h-[5px] w-12 ${ZONE_BAR[lesson.zone]}`} />
      <p className="mt-4 text-sm font-semibold text-fg-muted">
        Khởi động 2 phút · {lesson.zoneName}
      </p>
      <h1 className="mt-1 vg-page-title">{lesson.title}</h1>
      <p className="mt-3 max-w-prose text-lg text-fg-muted">
        <TermText text={lesson.lead} ids={lesson.terms} />
      </p>
      <p className="mt-2 max-w-prose text-sm text-fg-muted">
        Bài này không tốn lượt gọi AI và không tính sao. {lesson.how}
      </p>
      {children}
    </PageFrame>
  );
}

/**
 * What every micro lesson page shares (roadmap X18: an optional card, never in the way of the
 * level): the frame and head above; the check; and the graded box with the way on. Each lesson's
 * own cards go in between.
 */
export function MicroFrame({ lesson, children }: { lesson: Opening; children: ReactNode }) {
  // Read once, as the page opens: what the last visit left, not the grade of this one.
  const [stored] = useState(() => readMicro(lesson.id));
  // Not on the projector: what this browser kept is the teacher's own, and the wall is the room's.
  const last = useProjector().on ? null : stored;
  return (
    <OpeningFrame lesson={lesson}>
      {last && (
        <p data-last-result="" className="mt-2 text-sm font-semibold tabular-nums">
          Lần trước: {last.score}/{last.total}
        </p>
      )}
      {children}
      <RestoreScroll />
    </OpeningFrame>
  );
}

/**
 * What the build writes into a lesson's HTML: its head, and still blocks (no shimmer, art §9.4)
 * until the lesson's own chunk is here. A screen tall at least, so the footer is not seen moving
 * when the lesson arrives.
 */
export function MicroOpening({ lesson }: { lesson: Opening }) {
  return (
    <OpeningFrame lesson={lesson}>
      <div aria-hidden="true" className="mt-8 min-h-dvh space-y-4">
        {[0, 1, 2].map((row) => (
          <div key={row} className="h-28 rounded-md bg-subtle" />
        ))}
      </div>
      <p role="status" className="sr-only">
        Đang tải bài
      </p>
    </OpeningFrame>
  );
}

/**
 * Before the grade. A half-done answer is not graded, but the check is never locked: a locked
 * one said how many were left and not which, on a page several phone screens long. Pressed early,
 * it goes to the first thing left (`goTo` in useLessonControls).
 */
export function CheckRow({
  lesson,
  left,
  onCheck,
  onEarly,
}: {
  lesson: MicroLesson;
  /** What is still missing, or null once the answer is complete. */
  left: string | null;
  onCheck: () => void;
  onEarly: () => void;
}) {
  const leftId = useId();
  return (
    <div className="mt-8 flex flex-wrap items-center gap-3">
      <button
        type="button"
        aria-describedby={left === null ? undefined : leftId}
        onClick={left === null ? onCheck : onEarly}
        className={buttonClass("primary")}
      >
        Kiểm tra
      </button>
      {left !== null && (
        <span id={leftId} className="text-sm text-fg-muted">
          {left}
        </span>
      )}
      <ProjectorLink to={levelHref(lesson)} prefetch="intent" className={buttonClass("trailing")}>
        Vào màn {lesson.levelTitle}
      </ProjectorLink>
    </div>
  );
}

/** Said where an answer is missing, once an early "Kiểm tra" has asked for it. */
export function MissingLine({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} data-missing="" className="mt-3 text-sm text-danger">
      {children}
    </p>
  );
}

/**
 * The graded box. It takes focus as it appears, so the keyboard and a screen reader land on the
 * score rather than on a check button that is gone.
 */
export function GradeBox({
  lesson,
  right,
  total,
  onStartOver,
  children,
}: {
  lesson: MicroLesson;
  right: number;
  total: number;
  onStartOver: () => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    focusOn(box.current);
  }, []);
  // Whatever the player checked last is what the next visit and the zone page show. Not on the
  // projector: that check is the room's answer, and would become the teacher's own result.
  const projector = useProjector().on;
  useEffect(() => {
    if (!projector) saveMicro(lesson.id, right, total);
  }, [projector, lesson.id, right, total]);
  return (
    <div ref={box} tabIndex={-1} data-grade="" data-right={right} className="mt-8 vg-card p-4">
      {children}
      <div className="mt-4 flex flex-wrap gap-2">
        <ProjectorLink to={levelHref(lesson)} prefetch="intent" className={buttonClass("primary")}>
          Vào màn {lesson.levelTitle}
        </ProjectorLink>
        <button type="button" onClick={onStartOver} className={buttonClass("secondary")}>
          Làm lại
        </button>
      </div>
    </div>
  );
}

/** One line under a graded item: right or not, then why. */
export function VerdictLine({ right, children }: { right: boolean; children: ReactNode }) {
  return (
    <p data-why="" className="mt-3 flex gap-2 text-sm">
      {right ? (
        <CheckIcon className="mt-0.5 size-4 shrink-0 text-success" />
      ) : (
        <CrossIcon className="mt-0.5 size-4 shrink-0 text-danger" />
      )}
      <span>{children}</span>
    </p>
  );
}

/**
 * The lesson's controls, and the two times focus is put on one of them. The returned ref goes on
 * the element that holds them.
 *
 * "Làm lại" unmounts the graded box that held focus: `startOver`, called after resetting, hands it
 * to the first control instead of <body>, so the keyboard starts over where the lesson does.
 * "Kiểm tra" pressed early: `goTo` moves to the first control still to use, and `asked` turns on,
 * from when the page marks what is missing (MissingLine).
 */
export function useLessonControls<T extends HTMLElement>() {
  const controls = useRef<T>(null);
  const [round, setRound] = useState(0);
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (round > 0) controls.current?.querySelector<HTMLElement>("input, button")?.focus();
  }, [round]);
  return {
    controls,
    asked,
    goTo: (selector: string) => {
      setAsked(true);
      controls.current?.querySelector<HTMLElement>(selector)?.focus();
    },
    startOver: () => {
      setAsked(false);
      setRound((n) => n + 1);
    },
  };
}
