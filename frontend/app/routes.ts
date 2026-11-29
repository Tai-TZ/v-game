import { index, route, type RouteConfig } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("play", "routes/play.tsx"),
  route("play/tu-dien", "routes/play-glossary.tsx"),
  route("play/so-on", "routes/play-notebook.tsx"),
  route("play/:zoneId", "routes/play-zone.tsx"),
  route("play/:zoneId/:levelId", "routes/play-level.tsx"),
  route("play/:zoneId/vi-mo/:lessonId", "routes/play-micro.tsx"),
  route("*", "routes/not-found.tsx"),
] satisfies RouteConfig;
