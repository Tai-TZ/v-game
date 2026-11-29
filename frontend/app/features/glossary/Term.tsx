import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router";

import { findMicro, microHref } from "~/features/micro/registry";
import { ProjectorLink } from "~/features/projector/ProjectorLink";

import { splitTerms, termForConcept, type Part } from "./match";
import { glossaryHref, termById, type GlossaryTerm } from "./terms";

/**
 * A place of its own for the cards of the Terms around it: a heading or a label must not hold a
 * card's text (it would become part of their name), so those hand the card to an element beside
 * them. The setter goes on that element as its `ref`; the element itself goes to the Terms as `host`.
 */
export function useCardHost(): [HTMLElement | null, (element: HTMLElement | null) => void] {
  return useState<HTMLElement | null>(null);
}

const LINK =
  "inline-flex min-h-11 items-center font-semibold text-brand underline underline-offset-4";

/**
 * The card itself. Drawn only while open, so a page that never opens one needs no router (the
 * links are the router's).
 */
function TermCard({
  term,
  id,
  ref,
}: {
  term: GlossaryTerm;
  id: string;
  ref: RefObject<HTMLSpanElement | null>;
}) {
  const { pathname } = useLocation();
  const lesson = term.lesson ? findMicro(term.lesson.zone, term.lesson.id) : null;
  return (
    <span
      ref={ref}
      id={id}
      role="group"
      aria-label={`Giải nghĩa: ${term.term}`}
      data-term-card={term.id}
      // Under 24 px nothing is legible from the back of a room: text-sm is 24.5 px there.
      className="mt-2 block max-w-full rounded-md border border-line bg-surface p-3 text-left text-sm font-normal text-fg sm:max-w-sm chieu:text-base chieu:sm:max-w-xl"
    >
      <span className="block font-semibold">{term.term}</span>
      {term.aka.length > 0 && (
        <span className="block text-fg-muted">Còn gọi là: {term.aka.join(", ")}</span>
      )}
      <span className="mt-2 block">{term.short}</span>
      <span className="mt-2 block text-fg-muted">Ví dụ: {term.example}</span>
      <span className="mt-1 flex flex-wrap gap-x-4">
        {lesson && pathname !== microHref(lesson) && (
          <ProjectorLink to={microHref(lesson)} className={LINK}>
            Làm bài khởi động
          </ProjectorLink>
        )}
        <ProjectorLink to={glossaryHref(term.id)} className={LINK}>
          Mở từ điển
        </ProjectorLink>
      </span>
    </span>
  );
}

/**
 * A word of the game with its meaning one tap away: the word as a button with a dotted
 * underline, and under it a small card (what it is, an everyday example, the warm-up that
 * teaches it, the whole glossary). A disclosure: the button says whether it is open, Esc closes
 * it and hands focus back, and so does a press anywhere else (no focus move there).
 */
export function Term({
  id,
  children,
  host = null,
}: {
  id: string;
  children?: ReactNode;
  /** Where the card goes instead of right after the word (see `useCardHost`). */
  host?: HTMLElement | null | undefined;
}) {
  const term = termById(id);
  const [open, setOpen] = useState(false);
  const cardId = useId();
  const root = useRef<HTMLSpanElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const inside = (node: Node | null) =>
      node !== null &&
      (Boolean(root.current?.contains(node)) || Boolean(card.current?.contains(node)));
    const away = (event: PointerEvent) => {
      if (!inside(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      // Focus goes back only if it was in the card (or lost with it): never steal it from
      // another control the player moved on to.
      if (inside(document.activeElement) || document.activeElement === document.body) {
        button.current?.focus();
      }
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  if (!term) return <>{children}</>;
  const shown = open ? <TermCard term={term} id={cardId} ref={card} /> : null;

  return (
    <span ref={root}>
      <button
        ref={button}
        type="button"
        data-term={term.id}
        aria-expanded={open}
        aria-controls={open ? cardId : undefined}
        onClick={() => setOpen(!open)}
        className="cursor-pointer rounded-sm underline decoration-dotted decoration-2 underline-offset-4 hover:bg-brand-tint aria-expanded:bg-brand-tint"
      >
        {children ?? term.term}
      </button>
      {host && shown ? createPortal(shown, host) : shown}
    </span>
  );
}

/** A text with its marked words as Terms (see `splitTerms`). */
export function TermParts({
  parts,
  host,
}: {
  parts: readonly Part[];
  host?: HTMLElement | null | undefined;
}) {
  return (
    <>
      {parts.map((part, at) =>
        typeof part === "string" ? (
          part
        ) : (
          <Term key={at} id={part.id} host={host}>
            {part.text}
          </Term>
        ),
      )}
    </>
  );
}

/** One text, with the first mention of each of the explicit `ids` as a Term. */
export function TermText({
  text,
  ids,
  host,
}: {
  text: string;
  ids: readonly string[];
  host?: HTMLElement | null | undefined;
}) {
  return <TermParts parts={splitTerms([text], ids)[0] ?? [text]} host={host} />;
}

/** A topic chip's text as a Term when the glossary has the word; the chip as it was if not. */
export function termChip(concept: string, host: HTMLElement | null): ReactNode {
  const term = termForConcept(concept);
  return term ? (
    <Term id={term.id} host={host}>
      {concept}
    </Term>
  ) : (
    concept
  );
}
