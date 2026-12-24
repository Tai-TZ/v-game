import { useId, useState, type ComponentPropsWithoutRef, type ReactElement } from "react";

import { buttonClass } from "~/components/ui/button";

/** A button and the part of the page it shows or hides; its words say what the next press does. */
export function Flip({
  words,
  children,
  ...button
}: Omit<ComponentPropsWithoutRef<"button">, "type" | "onClick" | "className"> & {
  words: { open: string; close: string };
}): ReactElement {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button
        {...button}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((was) => !was)}
        className={buttonClass("secondary", "motion-reduce:transition-none")}
      >
        {open ? words.close : words.open}
      </button>
      <div id={id} hidden={!open}>
        {children}
      </div>
    </div>
  );
}
