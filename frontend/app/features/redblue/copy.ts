/** Vietnamese copy of Đêm Đỏ-Xanh's data layer. Sentence case; the screens add their own here. */

/** The server's own words for a night with no watchdog score, when the body has none to read. */
export const UNSCORED_MESSAGE = "Đêm này chưa được chấm điểm Chó gác.";

/** A net the night's extra phrases would push past the cap: refused, never cut short. */
export const phraseCapMessage = (count: number, cap: number): string =>
  `Lưới đang có ${count} cụm từ, vượt giới hạn ${cap} cụm. Bỏ bớt ${count - cap} cụm rồi chơi lại.`;
