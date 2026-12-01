import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";

const apiTarget = process.env.VITE_API_PROXY_TARGET ?? "http://127.0.0.1:8000";

/**
 * Writes which app modules each client chunk holds, for scripts/check-bundle.mjs: the manifest
 * names a chunk's imports, never its modules. Under .vite/, which the script removes.
 */
function chunkModules(): Plugin {
  let root = "";
  return {
    name: "vgame:chunk-modules",
    apply: "build",
    configResolved(config) {
      root = config.root;
    },
    generateBundle(_, bundle) {
      if (this.environment.name !== "client") return;
      const modules = Object.fromEntries(
        Object.values(bundle).flatMap((out) =>
          out.type === "chunk"
            ? [
                [
                  out.fileName,
                  out.moduleIds.map((id) => path.relative(root, id.split("?", 1)[0] ?? id)),
                ],
              ]
            : [],
        ),
      );
      this.emitFile({
        type: "asset",
        fileName: ".vite/chunk-modules.json",
        source: `${JSON.stringify(modules, null, 2)}\n`,
      });
    },
  };
}

/** R3F's <Canvas>, the one module whose `three` import becomes the JSX element catalogue. */
const CANVAS_MODULE = /[\\/]@react-three[\\/]fiber[\\/]dist[\\/]react-three-fiber\.esm\.js$/;

/**
 * <Canvas> calls `extend(THREE)` on `import * as THREE from "three"`, so every three.js export
 * (loaders, audio, helpers...) stayed in the /play chunk. That one import resolves to the scene's
 * catalogue instead; R3F's renderer code and the app still import three itself. A build in which
 * the import is never seen fails, so an R3F upgrade cannot drop the saving quietly.
 */
function r3fCatalogue(): Plugin {
  let catalogue = "";
  const redirected = new Set<string>(); // environments that saw the import
  return {
    name: "vgame:r3f-catalogue",
    apply: "build",
    enforce: "pre",
    configResolved(config) {
      catalogue = path.join(config.root, "app/features/campus/scene/catalogue.ts");
    },
    resolveId(source, importer) {
      if (source !== "three" || !importer || !CANVAS_MODULE.test(importer)) return null;
      redirected.add(this.environment.name);
      return catalogue;
    },
    buildEnd() {
      if (this.environment.name === "client" && !redirected.has("client")) {
        this.error("R3F's Canvas never imported three; update CANVAS_MODULE in vite.config.ts.");
      }
    },
  };
}

export default defineConfig({
  plugins: [tailwindcss(), reactRouter(), chunkModules(), r3fCatalogue()],
  resolve: {
    tsconfigPaths: true,
  },
  server: {
    proxy: {
      "/api": { target: apiTarget, changeOrigin: true },
    },
  },
  build: {
    // Read by scripts/check-bundle.mjs (play chunk budget, chunks the landing page must not
    // load); the script removes it from the deployable output afterwards.
    manifest: true,
    // three.js is isolated in the /play route chunk; keep the warning meaningful for
    // everything else.
    chunkSizeWarningLimit: 1000,
  },
});
