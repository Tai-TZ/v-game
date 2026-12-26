import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import { buttonClass } from "~/components/ui/button";

/**
 * A button that asks before it acts (§8.4, §8.5). Opening it focuses its question, so a screen
 * reader reads it; closing it (a button, or Escape anywhere in it) gives focus back to the button.
 */
export function Confirm({
  label,
  question,
  yes,
  no,
  onYes,
  disabled = false,
  offered = true,
  openerClass = buttonClass("inline"),
  yesClass = buttonClass("primary"),
  noClass = buttonClass("secondary"),
}: {
  /** The button that asks. */
  label: string;
  question: string;
  yes: string;
  no: string;
  onYes: () => void;
  disabled?: boolean;
  /** False takes the button away; a question already asked stays until it is answered. */
  offered?: boolean;
  openerClass?: string;
  yesClass?: string;
  noClass?: string;
}) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const asked = useRef<HTMLParagraphElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) asked.current?.focus();
    else if (wasOpen.current) opener.current?.focus();
    wasOpen.current = open;
  }, [open]);
  if (!open) {
    return offered ? (
      <button
        ref={opener}
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
        className={openerClass}
      >
        {label}
      </button>
    ) : null;
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") setOpen(false);
  };
  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- Escape from any of its controls closes the confirm
    <div onKeyDown={onKeyDown} className="vg-card p-4">
      <p ref={asked} tabIndex={-1} className="text-sm">
        {question}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            onYes();
          }}
          disabled={disabled}
          className={yesClass}
        >
          {yes}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          disabled={disabled}
          className={noClass}
        >
          {no}
        </button>
      </div>
    </div>
  );
}
