import { GlossaryPage } from "~/features/glossary/GlossaryPage";

import type { Route } from "./+types/play-glossary";

export const meta: Route.MetaFunction = () => [{ title: "Từ điển một chạm · V-Game" }];

/** `/play/tu-dien`: its own route chunk, so the glossary never loads with the hub. */
export default function PlayGlossary() {
  return <GlossaryPage />;
}
