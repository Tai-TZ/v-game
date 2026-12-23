import type { ReactNode } from "react";

import { buttonClass } from "./button";

/** A page whose data did not load: says so, with a way to try again and one back. */
export function LoadError({
  title,
  onRetry,
  back,
}: {
  title: string;
  onRetry: () => void;
  back: ReactNode;
}) {
  return (
    <div role="alert" className="vg-card bg-warning-tint p-5">
      <h1 className="text-base font-semibold text-fg">{title}</h1>
      <p className="mt-1 text-sm text-fg-muted">Kiểm tra kết nối rồi thử lại.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={onRetry} className={buttonClass("secondary")}>
          Thử lại
        </button>
        {back}
      </div>
    </div>
  );
}
