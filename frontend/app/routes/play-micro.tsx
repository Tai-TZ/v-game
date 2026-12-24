import { data } from "react-router";

import { MicroOpening } from "~/features/micro/MicroFrame";
import { microOpening } from "~/features/micro/openings.server";
import { loadMicroPage } from "~/features/micro/pages";
import { findMicro } from "~/features/micro/registry";

import type { Route } from "./+types/play-micro";

/** A micro lesson of the registry, under its own zone only. */
function lessonOf({ zoneId, lessonId }: Route.LoaderArgs["params"]) {
  const lesson = findMicro(zoneId, lessonId);
  if (lesson === null) {
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- React Router convention
    throw data("Not Found", { status: 404 });
  }
  return lesson;
}

/** Runs at build time only: the title and the lead, for the page's HTML. */
export function loader({ params }: Route.LoaderArgs) {
  return { opening: microOpening(lessonOf(params).id) };
}

/** `/play/:zoneId/vi-mo/:lessonId`: the page comes with its own content, loaded here and nowhere
 * else (plan v0.7 4.5). */
export async function clientLoader({ params }: Route.ClientLoaderArgs) {
  const lesson = lessonOf(params);
  return { title: lesson.title, Page: await loadMicroPage(lesson.id) };
}
// On a page the build wrote too: `opening` is on screen until the lesson is here.
clientLoader.hydrate = true as const;

export const meta: Route.MetaFunction = ({ loaderData }) => [
  { title: `${"opening" in loaderData ? loaderData.opening.title : loaderData.title} · V-Game` },
];

export default function PlayMicro({ loaderData }: Route.ComponentProps) {
  if ("opening" in loaderData) return <MicroOpening lesson={loaderData.opening} />;
  const { Page } = loaderData;
  return <Page />;
}
