import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router";

import { PageFrame } from "~/components/PageFrame";
import { buttonClass } from "~/components/ui/button";
import { findMicro, microHref } from "~/features/micro/registry";
import { ProjectorLink } from "~/features/projector/ProjectorLink";
import { useHydrated } from "~/lib/useHydrated";

import { namesOf } from "./match";
import { TERMS, type GlossaryTerm } from "./terms";

/**
 * Lower case with the marks off, so "vom sao" finds "Vòm Sao" and "dieu" finds "điều". Lower case
 * comes first: "Đ" has to become "đ" before it can become "d".
 */
const fold = (text: string) =>
  text.normalize("NFD").toLowerCase().replace(/\p{M}/gu, "").replace(/đ/g, "d");

/** The id a `#hash` asks for; "" for none, and for a hash that is not valid percent-encoding. */
function hashId(hash: string): string {
  try {
    return decodeURIComponent(hash.slice(1));
  } catch {
    return "";
  }
}

/** ă, â, đ, ê, ô, ơ and ư are letters of their own; a tone is not. */
const ALPHABET = "aăâbcdđeêfghijklmnoôơpqrstuưvwxyz";
const TONES = /[\u0300\u0301\u0303\u0309\u0323]/g;

/** `text` with each letter as its place in the alphabet, and whatever is not one before them all. */
const sortKey = (text: string) =>
  Array.from(text.toLowerCase().normalize("NFD").replace(TONES, "").normalize("NFC"), (char) =>
    String.fromCharCode(ALPHABET.indexOf(char) + 1),
  ).join("");

/**
 * Every term, A to Z in Vietnamese order. Not `localeCompare`: the build writes this list into
 * the page's HTML, and a browser that sorts by other rules would have to draw it all again.
 */
export const ALPHABETICAL: readonly GlossaryTerm[] = TERMS.map((term) => ({
  term,
  key: sortKey(term.term),
}))
  .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
  .map(({ term }) => term);

/** The terms whose name or other name contains what was typed (marks and case ignored). */
export function filterTerms(query: string): readonly GlossaryTerm[] {
  const wanted = fold(query.trim());
  if (wanted === "") return ALPHABETICAL;
  return ALPHABETICAL.filter((term) => namesOf(term).some((name) => fold(name).includes(wanted)));
}

function Entry({ term, current }: { term: GlossaryTerm; current: boolean }) {
  const lesson = term.lesson ? findMicro(term.lesson.zone, term.lesson.id) : null;
  return (
    <li
      id={term.id}
      data-entry={term.id}
      data-current={current}
      tabIndex={-1}
      className="scroll-mt-6 vg-card p-4 data-[current=true]:border-brand data-[current=true]:bg-brand-tint"
    >
      <h2 className="text-lg font-semibold">{term.term}</h2>
      {term.aka.length > 0 && (
        <p className="text-sm text-fg-muted">Còn gọi là: {term.aka.join(", ")}</p>
      )}
      <p className="mt-2 max-w-prose">{term.short}</p>
      <p className="mt-2 max-w-prose text-fg-muted">Ví dụ: {term.example}</p>
      {lesson && (
        <ProjectorLink
          to={microHref(lesson)}
          prefetch="intent"
          className="mt-1 inline-flex min-h-11 items-center font-semibold text-brand underline underline-offset-4"
        >
          Làm bài khởi động: {lesson.title}
        </ProjectorLink>
      )}
    </li>
  );
}

/** `/play/tu-dien`: the glossary on one page, with a box that narrows it as you type. */
export function GlossaryPage() {
  const inputId = useId();
  const box = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const shown = useMemo(() => filterTerms(query), [query]);
  // The page can be typed in before its code is here.
  useEffect(() => {
    if (box.current) setQuery(box.current.value);
  }, []);

  // A link with `#<id>` lands on the word. The browser's own jump finds it only in the HTML the
  // build wrote (which knows no hash), and a router link never moves `:target`: the highlight
  // follows the location's hash instead.
  const { hash } = useLocation();
  const wanted = useHydrated() ? hashId(hash) : "";
  useEffect(() => {
    if (wanted === "") return;
    const entry = document.getElementById(wanted);
    entry?.scrollIntoView({ block: "start" });
    entry?.focus({ preventScroll: true });
  }, [wanted]);

  return (
    <PageFrame back="/play" backLabel="Về khuôn viên">
      <div aria-hidden="true" className="h-[5px] w-12 bg-brand" />
      <h1 className="mt-4 vg-page-title">Từ điển một chạm</h1>
      <p className="mt-3 max-w-prose text-lg text-fg-muted">
        Những từ chính của game, xếp A đến Z. Trong màn chơi, chạm vào từ có gạch chấm là hiện đúng
        thẻ ở đây.
      </p>

      <div className="mt-6 max-w-sm">
        <label htmlFor={inputId} className="block text-sm font-semibold">
          Lọc theo từ
        </label>
        <input
          ref={box}
          id={inputId}
          type="search"
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="mt-1 min-h-11 w-full rounded-sm border border-line-strong bg-surface px-3 text-base"
        />
      </div>
      <p role="status" data-count={shown.length} className="mt-2 text-sm text-fg-muted">
        {shown.length === 0
          ? `Không có từ nào khớp «${query.trim()}».`
          : `${shown.length}/${TERMS.length} từ`}
      </p>
      {shown.length === 0 && (
        <button
          type="button"
          onClick={() => setQuery("")}
          className={buttonClass("secondary", "mt-3")}
        >
          Xóa bộ lọc
        </button>
      )}

      <ul className="mt-6 space-y-4">
        {shown.map((term) => (
          <Entry key={term.id} term={term} current={term.id === wanted} />
        ))}
      </ul>
    </PageFrame>
  );
}
