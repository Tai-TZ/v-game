import type { Config } from "@react-router/dev/config";

import { prerenderPaths } from "./app/prerender";

export default {
  // Static deployment: no runtime server. Every page whose address is known is written at build
  // time, with its title and lead (/play: its scene loader), so it is read before any JS runs. Any
  // other address falls back to the SPA shell (__spa-fallback.html).
  ssr: false,
  prerender: prerenderPaths,
} satisfies Config;
