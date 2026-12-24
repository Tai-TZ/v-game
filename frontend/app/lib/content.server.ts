import { readFile } from "node:fs/promises";
import path from "node:path";

import * as v from "valibot";

import { ApiError, type ReadContent } from "./api";

/** The files `vgame-export-content` writes: the browser gets the same ones from /content. */
const CONTENT_DIR = path.resolve(process.cwd(), "public", "content");

/** `getContent` for the build: the site's own files, read where they lie, and no API behind them. */
export const readContent: ReadContent = async (name, schema) => {
  let file: string;
  try {
    file = await readFile(path.join(CONTENT_DIR, `${name}.json`), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    throw new ApiError(`public/content${name}.json không có.`, 404);
  }
  return v.parse(schema, JSON.parse(file));
};
