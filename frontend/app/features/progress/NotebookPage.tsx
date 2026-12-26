import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";

import { PageFrame } from "~/components/PageFrame";
import { RestoreScroll } from "~/components/RestoreScroll";
import { buttonClass } from "~/components/ui/button";
import { glossaryHref, termById } from "~/features/glossary/terms";
import { useProjector } from "~/features/projector/projector";
import { NOTEBOOK_VI } from "~/features/redblue/copy";
import type { Zone } from "~/features/zones/schema";
import { useHydrated } from "~/lib/useHydrated";

import {
  buildNotebook,
  formatDay,
  nightsLine,
  readNotebookInput,
  summaryText,
  type NotebookLevel,
  type NotebookZone,
} from "./notebook";
import { StarRow } from "./StarRow";

export const NOTEBOOK_COPY = {
  title: "Sổ ôn",
  lead: "Mỗi màn bạn đã chơi: sao, bài khởi động, nguyên lý đã gặp và ngày chơi gần nhất.",
  local: "Dữ liệu chỉ nằm trên trình duyệt này.",
  copy: "Chép tóm tắt",
  copied: "Đã chép tóm tắt.",
  fallback: "Trình duyệt chưa cho chép tự động. Chọn đoạn dưới đây rồi chép tay.",
  fallbackLabel: "Tóm tắt để chép tay",
  emptyTitle: "Chưa có gì để ôn",
  emptyBody: "Sổ ôn ghi lại sao, bài khởi động và nguyên lý của mỗi màn bạn chơi trên máy này.",
  enter: "Vào khuôn viên",
  back: "Về khuôn viên",
  projector:
    "Sổ ôn là của riêng mỗi bạn nên không hiện khi chiếu. Thoát chế độ chiếu để mở sổ của mình.",
  loadFailed: "Chưa tải được danh sách màn.",
  loadFailedHint: "Kiểm tra kết nối rồi thử lại.",
  retry: "Thử lại",
} as const;

export type NotebookData = { ok: true; zones: Zone[] } | { ok: false };

function LevelCard({ zoneId, level }: { zoneId: string; level: NotebookLevel }) {
  const terms = (level.termIds ?? []).flatMap((id) => termById(id) ?? []);
  return (
    <li data-notebook-level={level.id} className="vg-card p-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="text-lg font-semibold">{level.title}</h3>
        <StarRow stars={level.stars} />
      </div>
      <dl className="mt-3 space-y-1 text-sm">
        {level.lastAt !== null && (
          <div data-notebook-last="" className="flex flex-wrap gap-x-2">
            <dt className="text-fg-muted">Chơi lần cuối</dt>
            <dd>{formatDay(level.lastAt)}</dd>
          </div>
        )}
        {level.warmups.map((warmup) => (
          <div key={warmup.title} data-notebook-warmup="" className="flex flex-wrap gap-x-2">
            <dt className="text-fg-muted">Khởi động {warmup.title}</dt>
            <dd>
              {warmup.score}/{warmup.total}
            </dd>
          </div>
        ))}
        {level.principles.length > 0 && (
          <div data-notebook-principles="">
            <dt className="text-fg-muted">Nguyên lý đã gặp</dt>
            <dd>
              <ul className="mt-1 list-inside list-disc space-y-0.5">
                {level.principles.map((principle) => (
                  <li key={principle}>{principle}</li>
                ))}
              </ul>
            </dd>
          </div>
        )}
        {level.nights && (
          <div data-notebook-nights="" className="flex flex-wrap gap-x-2">
            <dt className="text-fg-muted">{NOTEBOOK_VI.label}</dt>
            <dd>{nightsLine(level.nights)}</dd>
          </div>
        )}
        {terms.length > 0 && (
          <div data-notebook-terms="">
            <dt className="text-fg-muted">Từ khóa</dt>
            <dd>
              <ul className="flex flex-wrap gap-x-4">
                {terms.map((term) => (
                  <li key={term.id}>
                    <Link
                      to={glossaryHref(term.id)}
                      prefetch="intent"
                      className="inline-flex min-h-11 items-center font-semibold text-brand underline underline-offset-4"
                    >
                      {term.term}
                    </Link>
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        )}
      </dl>
      <Link
        to={`/play/${zoneId}/${level.id}`}
        prefetch="intent"
        aria-label={`Vào màn ${level.title}`}
        className={buttonClass("secondary", "mt-4 w-full sm:w-auto")}
      >
        Vào màn
      </Link>
    </li>
  );
}

function CopySummary({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  const manual = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (state === "manual") manual.current?.select();
  }, [state]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      // No clipboard (an insecure page, a refused permission): show the text to copy by hand.
      setState("manual");
    }
  };
  return (
    <div className="mt-6">
      <button type="button" onClick={() => void copy()} className={buttonClass("secondary")}>
        {NOTEBOOK_COPY.copy}
      </button>
      <p role="status" data-copy-status="" className="mt-2 text-sm text-fg-muted">
        {state === "copied" && NOTEBOOK_COPY.copied}
        {state === "manual" && NOTEBOOK_COPY.fallback}
      </p>
      {state === "manual" && (
        <>
          <label htmlFor="notebook-manual" className="sr-only">
            {NOTEBOOK_COPY.fallbackLabel}
          </label>
          <textarea
            id="notebook-manual"
            ref={manual}
            readOnly
            rows={Math.min(12, text.split("\n").length)}
            value={text}
            className="mt-2 w-full rounded-sm border border-line-strong bg-surface p-3 font-mono text-sm"
          />
        </>
      )}
    </div>
  );
}

function Notebook({ zones }: { zones: readonly Zone[] }) {
  // Read once, after the page is already on screen: it is this browser's, not the server's.
  const [notebook] = useState<NotebookZone[]>(() => buildNotebook(zones, readNotebookInput()));
  const [now] = useState(() => Date.now());
  if (notebook.length === 0) {
    return (
      <section data-notebook-empty="" className="mt-8 vg-card bg-subtle p-5">
        <h2 className="text-lg font-semibold">{NOTEBOOK_COPY.emptyTitle}</h2>
        <p className="mt-1 max-w-prose text-fg-muted">{NOTEBOOK_COPY.emptyBody}</p>
        <Link to="/play" prefetch="intent" className={buttonClass("primary", "mt-5")}>
          {NOTEBOOK_COPY.enter}
        </Link>
      </section>
    );
  }
  return (
    <>
      <CopySummary text={summaryText(notebook, now)} />
      {notebook.map((zone) => (
        <section key={zone.id} aria-labelledby={`notebook-${zone.id}`} className="mt-10">
          <h2 id={`notebook-${zone.id}`} className="text-xl font-bold">
            {zone.name}
          </h2>
          <ol className="mt-4 space-y-4">
            {zone.levels.map((level) => (
              <LevelCard key={level.id} zoneId={zone.id} level={level} />
            ))}
          </ol>
        </section>
      ))}
    </>
  );
}

/**
 * Still blocks (no shimmer, art §9.4) where the record goes, in the HTML the build writes: the
 * record is this browser's, and so is the mode that hides it. A screen tall at least, so the
 * footer is not seen moving when the record arrives.
 */
function RecordOpening() {
  return (
    <>
      <div aria-hidden="true" className="mt-10 min-h-dvh space-y-4">
        <div className="h-28 rounded-md bg-subtle" />
        <div className="h-28 rounded-md bg-subtle" />
      </div>
      <p role="status" className="sr-only">
        Đang tải sổ ôn
      </p>
    </>
  );
}

/** `/play/so-on`: the player's own record, level by level. Never shown in projector mode. */
export function NotebookPage({ data, onRetry }: { data: NotebookData; onRetry: () => void }) {
  const hydrated = useHydrated();
  const projector = useProjector().on;
  return (
    <PageFrame back="/play" backLabel={NOTEBOOK_COPY.back}>
      <div aria-hidden="true" className="h-[5px] w-12 bg-brand" />
      <h1 className="mt-4 vg-page-title">{NOTEBOOK_COPY.title}</h1>
      {projector ? (
        <p data-notebook-projector="" className="mt-3 max-w-prose text-lg text-fg-muted">
          {NOTEBOOK_COPY.projector}
        </p>
      ) : (
        <>
          <p className="mt-3 max-w-prose text-lg text-fg-muted">{NOTEBOOK_COPY.lead}</p>
          <p className="mt-2 text-sm font-semibold">{NOTEBOOK_COPY.local}</p>
          {!hydrated ? (
            <RecordOpening />
          ) : data.ok ? (
            <>
              <Notebook zones={data.zones} />
              <RestoreScroll />
            </>
          ) : (
            <div role="alert" className="mt-8 vg-card bg-warning-tint p-5">
              <h2 className="text-base font-semibold text-fg">{NOTEBOOK_COPY.loadFailed}</h2>
              <p className="mt-1 text-sm text-fg-muted">{NOTEBOOK_COPY.loadFailedHint}</p>
              <button type="button" onClick={onRetry} className={buttonClass("secondary", "mt-4")}>
                {NOTEBOOK_COPY.retry}
              </button>
            </div>
          )}
        </>
      )}
    </PageFrame>
  );
}
