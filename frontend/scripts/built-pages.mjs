import { readdir } from "node:fs/promises";
import path from "node:path";

/** Every page the build wrote, by address: ["/play/library", "play/library/index.html"], sorted. */
export async function builtPages(clientDir) {
  const files = await readdir(clientDir, { recursive: true });
  return files
    .filter((file) => path.basename(file) === "index.html")
    .sort()
    .map((file) => {
      const address = path.dirname(file).split(path.sep).join("/");
      return [address === "." ? "/" : `/${address}`, file];
    });
}
