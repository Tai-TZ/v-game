import { Link } from "react-router";

import { buttonClass } from "~/components/ui/button";

import { FIRST_LEVEL } from "./firstLevel";

export function CallToAction() {
  return (
    <section className="bg-brand text-on-brand">
      <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-4 py-14 sm:px-6 md:flex-row md:items-center md:justify-between">
        <div className="space-y-2">
          <h2 className="font-display text-title font-bold">Thư viện đang mở</h2>
          <p className="text-on-brand/85">
            Bắt đầu với màn đầu tiên: dạy trợ lý tra cứu thôi bịa điều luật.
          </p>
        </div>
        {/* On the brand colour the filled light button leads, not `primary`. */}
        <div className="flex flex-wrap gap-3">
          <Link to={FIRST_LEVEL} prefetch="intent" className={buttonClass("secondary")}>
            Vào màn đầu tiên
          </Link>
          <Link to="/play" prefetch="intent" className={buttonClass("on-ink")}>
            Vào khuôn viên
          </Link>
        </div>
      </div>
    </section>
  );
}
