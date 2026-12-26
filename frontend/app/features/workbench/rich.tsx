import type { ReactNode } from "react";

/** Every second part is what stood between two marks: drawn strong, the rest as plain text. */
const strong = (parts: readonly string[]): ReactNode =>
  parts.map((part, index) => (index % 2 === 1 ? <strong key={index}>{part}</strong> : part));

/** `*X*` in server messages becomes <strong>X</strong>; the rest stays plain text. */
export const rich = (text: string): ReactNode => strong(text.split(/\*([^*]+)\*/));

/**
 * The model's answer with `**X**` as <strong>X</strong>. Elements, never HTML: the text is the
 * model's, so a tag in it stays a tag on the page. A lone `*` (a list bullet) stays as typed.
 */
export const bold = (text: string): ReactNode => strong(text.split(/\*\*([^*\n]+)\*\*/));
