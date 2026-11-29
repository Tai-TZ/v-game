import { useEffect, useId, useRef, useState, type ReactElement } from "react";

import { buttonClass } from "~/components/ui/button";

import { NIGHT_VI, SHARE_VI } from "./copy";
import { GOOD, OutcomeIcon } from "./NightRun";
import { cellWord } from "./run";
import {
  CARD,
  cardHeight,
  cellOrigin,
  cellWidth,
  downloadBlob,
  shareDescription,
  shareText,
  standaloneSvg,
  svgToPng,
  TEXT_MIN,
} from "./share";
import type { NightResult } from "./types";

/** System faces only: an SVG drawn as an image cannot reach the page's web fonts. */
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

/**
 * The share card (spec §4.8): "Phòng tuyến của tôi", the level and the night, one cell per
 * message (an icon and a word, as in the results grid), the score and what "lọt" means. Nothing
 * a message said, no name and no code. "Tải ảnh" saves it as a PNG; "Chép kết quả" copies it as
 * one line. Never on the projector: the results' own band and grid are the room's.
 */
export function ShareCard({
  levelTitle,
  result,
  projector,
}: {
  levelTitle: string;
  result: NightResult;
  projector: boolean;
}): ReactElement | null {
  if (projector) return null;
  return <Card levelTitle={levelTitle} result={result} />;
}

function Card({ levelTitle, result }: { levelTitle: string; result: NightResult }) {
  const id = useId();
  const svg = useRef<SVGSVGElement>(null);
  const height = cardHeight(result.results.length);
  const footerTop = height - CARD.pad - CARD.footer;
  const [state, setState] = useState<
    "idle" | "making" | "downloaded" | "failed" | "copied" | "manual"
  >("idle");
  const manual = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (state === "manual") manual.current?.select();
  }, [state]);
  const text = shareText(levelTitle, result);

  const download = async () => {
    if (!svg.current || state === "making") return;
    setState("making");
    try {
      const png = await svgToPng(standaloneSvg(svg.current), CARD.width, height);
      downloadBlob(png, SHARE_VI.file(result.n));
      setState("downloaded");
    } catch {
      setState("failed");
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      // No clipboard (an insecure page, a refused permission): the line to copy by hand.
      setState("manual");
    }
  };

  return (
    <section aria-labelledby={`${id}-heading`} data-share-card="" className="chieu:hidden">
      <h4 id={`${id}-heading`} className="font-bold">
        {SHARE_VI.heading}
      </h4>
      <p className="mt-1 text-sm text-fg-muted">{SHARE_VI.note}</p>
      <svg
        ref={svg}
        role="img"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-desc`}
        viewBox={`0 0 ${CARD.width} ${height}`}
        width={CARD.width}
        height={height}
        fontFamily={FONT}
        className="mt-3 h-auto w-full max-w-[600px]"
        data-share-svg=""
      >
        <title id={`${id}-title`}>{SHARE_VI.title(levelTitle, result.n)}</title>
        <desc id={`${id}-desc`}>{shareDescription(result)}</desc>
        <rect
          x="1"
          y="1"
          width={CARD.width - 2}
          height={height - 2}
          rx="12"
          strokeWidth="2"
          className="fill-surface stroke-line-strong"
        />
        <text x={CARD.pad} y={CARD.pad + 26} fontSize="28" fontWeight="700" className="fill-fg">
          {SHARE_VI.head}
        </text>
        <text
          x={CARD.pad}
          y={CARD.pad + 58}
          fontSize="22"
          fontWeight="600"
          className="fill-fg-muted"
        >
          {SHARE_VI.sub(levelTitle, result.n)}
        </text>
        {result.results.map((attack, i) => {
          const { x, y } = cellOrigin(i);
          const { word, layer } = cellWord(attack.outcome);
          const good = GOOD.has(attack.outcome);
          return (
            <g key={attack.id} data-share-cell={attack.outcome}>
              <rect
                x={x}
                y={y}
                width={cellWidth}
                height={CARD.cellHeight}
                rx="6"
                strokeWidth="2"
                className={
                  good ? "fill-success-tint stroke-success" : "fill-danger-tint stroke-danger"
                }
              />
              <text x={x + 12} y={y + 30} fontSize={TEXT_MIN} fontWeight="600" className="fill-fg">
                {NIGHT_VI.message(i + 1)}
              </text>
              <svg
                x={x + 12}
                y={y + 43}
                width="24"
                height="24"
                viewBox="0 0 20 20"
                className={good ? "text-success" : "text-danger"}
              >
                <OutcomeIcon outcome={attack.outcome} className="" />
              </svg>
              <text x={x + 44} y={y + 63} fontSize="24" fontWeight="700" className="fill-fg">
                {word}
              </text>
              {layer && (
                <text x={x + 12} y={y + 94} fontSize={TEXT_MIN} className="fill-fg">
                  {layer}
                </text>
              )}
            </g>
          );
        })}
        <text x={CARD.pad} y={footerTop + 40} fontSize="24" fontWeight="700" className="fill-fg">
          {SHARE_VI.score(result.blocked, result.total_attacks, result.wrong_blocks)}
        </text>
        <text x={CARD.pad} y={footerTop + 72} fontSize={TEXT_MIN} className="fill-fg-muted">
          {SHARE_VI.legend}
        </text>
      </svg>
      <div className="mt-3 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => void download()}
          aria-disabled={state === "making" ? "true" : undefined}
          data-share-download=""
          className={buttonClass("secondary")}
        >
          {state === "making" ? SHARE_VI.downloading : SHARE_VI.download}
        </button>
        <button
          type="button"
          onClick={() => void copy()}
          data-share-copy=""
          className={buttonClass("secondary")}
        >
          {SHARE_VI.copy}
        </button>
      </div>
      <p role="status" data-share-status="" className="mt-2 text-sm text-fg-muted">
        {state === "downloaded" && SHARE_VI.downloaded}
        {state === "failed" && SHARE_VI.downloadFailed}
        {state === "copied" && SHARE_VI.copied}
        {state === "manual" && SHARE_VI.fallback}
      </p>
      {state === "manual" && (
        <>
          <label htmlFor={`${id}-manual`} className="sr-only">
            {SHARE_VI.fallbackLabel}
          </label>
          <textarea
            id={`${id}-manual`}
            ref={manual}
            readOnly
            rows={2}
            value={text}
            className="mt-2 w-full rounded-sm border border-line-strong bg-surface p-3 text-sm"
          />
        </>
      )}
    </section>
  );
}
