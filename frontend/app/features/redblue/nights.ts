/**
 * The levels that have Đêm Đỏ–Xanh nights (docs/content/red-blue/). Static, so a level without
 * nights asks the server nothing: the workbench imports only this, and the block itself is a lazy
 * chunk loaded where it is used.
 */
export const NIGHT_LEVELS: readonly string[] = ["direct-injection"];

export const hasNights = (levelId: string) => NIGHT_LEVELS.includes(levelId);
