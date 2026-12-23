import { Link } from "react-router";

import { buttonClass } from "~/components/ui/button";
import { useActiveTheme } from "~/features/theme/context";
import { themeAssetUrl } from "~/features/theme/paths";
import type { Zone } from "~/features/zones/schema";

import { ContinueLink } from "./ContinueLink";

export function Hero({ zones }: { zones: readonly Zone[] }) {
  const theme = useActiveTheme();
  const { hero, brand } = theme;
  const srcSet = hero.sources
    .map((source) => `${themeAssetUrl(theme.id, source.src)} ${source.width}w`)
    .join(", ");
  const largest = hero.sources.at(-1) ?? hero.sources[0];
  const programLead = brand.programName
    ? `Bài học của chương trình ${brand.programName}`
    : "Bài học AI thực chiến";

  return (
    <section className="relative isolate overflow-hidden bg-ink text-on-ink">
      {/* Below lg the art is its own band above the text; from lg it fills the section. */}
      <div className="relative lg:absolute lg:inset-0 lg:-z-20">
        <img
          key={theme.id}
          src={largest ? themeAssetUrl(theme.id, largest.src) : undefined}
          srcSet={srcSet}
          sizes="100vw"
          width={hero.width}
          height={hero.height}
          alt={hero.alt}
          fetchPriority="high"
          decoding="async"
          data-hero-art=""
          className="block aspect-video max-h-[28rem] w-full object-cover object-[60%_center] lg:aspect-auto lg:size-full lg:max-h-none"
        />
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-8 bg-linear-to-t from-ink lg:hidden"
        />
      </div>
      {/* From lg the text column (at most 59 % of the width) sits on 90 % ink or more. */}
      <div
        aria-hidden="true"
        data-hero-scrim=""
        className="absolute inset-0 -z-10 hidden bg-linear-to-r from-ink from-30% via-ink/90 via-60% to-transparent lg:block"
      />
      <div className="mx-auto flex max-w-6xl flex-col px-4 pt-8 pb-16 sm:px-6 lg:min-h-[max(40rem,33vw)] lg:justify-center lg:py-24">
        <div className="max-w-xl space-y-6">
          <h1 className="font-display text-display font-bold sm:text-display-lg">
            Học AI bằng cách sửa những agent đang làm hỏng việc
          </h1>
          <p className="text-lg text-on-ink-muted">
            {programLead} được dựng thành những ca trực trong một khuôn viên thu nhỏ. Bạn lắp agent,
            cho nó chạy thật trên câu hỏi của người dùng, rồi lần theo dấu vết để hiểu vì sao nó
            đúng hay sai.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link to="/play" prefetch="intent" className={buttonClass("primary")}>
              Vào khuôn viên
            </Link>
            <ContinueLink zones={zones} />
            <a href="#ca-truc" className={buttonClass("on-ink")}>
              Xem một ca trực
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
