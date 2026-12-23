import type { ReactNode } from "react";

import { SERVER_SLEEPS_VI, useWakeRetry } from "~/lib/wake";

import { buttonClass } from "./button";

/** A page whose data did not load: waiting on a sleeping API, or an error with a retry. */
export function LoadError({
  title,
  data,
  onRetry,
  back,
}: {
  title: string;
  /** The loader's answer: a new object per try, which is what starts the next wait. */
  data: { asleep?: boolean };
  onRetry: () => void;
  back: ReactNode;
}) {
  const waking = useWakeRetry(data, onRetry);
  return (
    <div
      role={waking ? "status" : "alert"}
      data-api-waking={waking ? "" : undefined}
      className="vg-card bg-warning-tint p-5"
    >
      <h1 className="text-base font-semibold text-fg">
        {waking ? "Máy chủ đang thức dậy" : title}
      </h1>
      <p className="mt-1 text-sm text-fg-muted">
        {waking
          ? `${SERVER_SLEEPS_VI} Trang sẽ tự tải lại, bạn không cần bấm gì.`
          : "Kiểm tra kết nối rồi thử lại."}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {!waking && (
          <button type="button" onClick={onRetry} className={buttonClass("secondary")}>
            Thử lại
          </button>
        )}
        {back}
      </div>
    </div>
  );
}
