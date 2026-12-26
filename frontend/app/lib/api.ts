import * as v from "valibot";

export const API_BASE = import.meta.env.VITE_API_BASE_URL ?? "";

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

/**
 * GET a JSON resource and validate it against `schema`. Anything that does not match the
 * contract is treated as an error rather than rendered.
 */
async function readJson<TSchema extends v.GenericSchema>(
  url: string,
  schema: TSchema,
  signal?: AbortSignal,
): Promise<v.InferOutput<TSchema>> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { Accept: "application/json" },
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError("Không kết nối được tới máy chủ. Kiểm tra mạng rồi thử lại.", 0);
  }

  if (!response.ok) {
    const message =
      response.status === 404
        ? "Không tìm thấy nội dung bạn yêu cầu."
        : "Máy chủ đang gặp sự cố. Thử lại sau ít phút.";
    throw new ApiError(message, response.status);
  }

  const result = v.safeParse(schema, await response.json());
  if (!result.success) {
    throw new ApiError("Dữ liệu từ máy chủ không đúng định dạng.", response.status);
  }
  return result.output;
}

/**
 * Fixed content: `path` as the API names it (`/zones/library`). The site carries a file of each
 * answer (`vgame-export-content`), so a page opens while the free API instance sleeps; the API is
 * asked only when the file cannot be read. The site's own 404 is final: this build has no such
 * zone or level, and asking a sleeping API would only take a minute to say the same.
 */
export async function getContent<TSchema extends v.GenericSchema>(
  path: string,
  schema: TSchema,
  signal?: AbortSignal,
): Promise<v.InferOutput<TSchema>> {
  try {
    return await readJson(`/content${path}.json`, schema, signal);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    if (error instanceof ApiError && error.status === 404) throw error;
  }
  return readJson(`${API_BASE}/api${path}`, schema, signal);
}

/** How a page's data is read: `getContent` in the browser, `readContent` at build time. */
export type ReadContent = typeof getContent;
