import { useEffect, useState } from "react";

import { CLASS_VI } from "./copy";
import { readJson, writeJson } from "./store";

/**
 * The class code (daily-shift §3.4): where the server has one set, every run is sent with it.
 * Typed once; this browser then keeps it, for all its tabs, until the server refuses it. The whole
 * class shares it, so it is nobody's password and plain storage is enough. A blocked store keeps
 * it for this page.
 */
export const CLASS_KEY = "vg.class.v1";

/** A code once `normalCode`: any keyboard can type it and any header can carry it. */
const USABLE = /^[a-z0-9]+$/;

/** As the server compares it (class_code.py): capitals, spaces and dashes only help reading. */
export const normalCode = (typed: string) => typed.toLowerCase().replace(/[\s\p{Pd}\p{Cf}]/gu, "");

export function loadCode(): string | null {
  const kept = readJson(CLASS_KEY);
  return typeof kept === "string" && USABLE.test(kept) ? kept : null;
}

/** The field beside Mở ca, while there is something to type. */
export interface ClassCodeView {
  draft: string;
  error: string | null;
  onType: (typed: string) => void;
  onLeave: () => void;
}

/** `needed`: the server said, before any run, that it wants a code for the run on offer. */
export function useClassCode(needed: boolean) {
  const [known, setKnown] = useState(loadCode);
  /** A run was refused for want of it: true even when /api/quota could not be read. */
  const [refused, setRefused] = useState(false);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    // Another tab was told it, or was refused.
    const follow = (event: StorageEvent) => {
      if (event.key === CLASS_KEY) setKnown(loadCode());
    };
    window.addEventListener("storage", follow);
    return () => window.removeEventListener("storage", follow);
  }, []);

  const asked = known === null && (needed || refused);
  /** What goes with the next run; "" for nothing. */
  const code = known ?? (asked ? normalCode(draft) : "");

  /** Why what is typed cannot be a code. */
  const flaw = !asked || USABLE.test(code) ? null : code ? CLASS_VI.letters : CLASS_VI.empty;

  const field: ClassCodeView | null = asked
    ? {
        draft,
        error,
        onType: (typed) => {
          setDraft(typed);
          setError(null);
        },
        // Only what was typed is judged here: walking past an empty field is no mistake.
        onLeave: () => {
          if (code && flaw) setError(flaw);
        },
      }
    : null;

  return {
    field,
    code,
    /** Before a run: false, with the reason on the field, when there is no code to send. */
    ready: (): boolean => {
      if (flaw) setError(flaw);
      return flaw === null;
    },
    /** The server started a run sent with `code`. */
    accepted: () => {
      if (!code) return;
      writeJson(CLASS_KEY, code);
      setKnown(code);
    },
    /** The server refused it: ask, in its own words or in ours for a code kept from before. */
    refuse: (words: string) => {
      if (known !== null) setDraft("");
      setError(known === null ? words : CLASS_VI.stale);
      setRefused(true);
      setKnown(null);
      writeJson(CLASS_KEY, null);
    },
  };
}
