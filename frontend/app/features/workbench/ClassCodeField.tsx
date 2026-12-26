import { CLASS_VI } from "./copy";
import type { ClassCodeView } from "./useClassCode";

const NOTE = "wb-class-code-note";

/** The class code beside Mở ca, on the first run of a browser (daily-shift §3.4). */
export function ClassCodeField({
  view: { draft, error, onType, onLeave },
  covered,
  sending,
  onSubmit,
}: {
  view: ClassCodeView;
  /** On the projector: the room must not read the class's code off the wall (R8). */
  covered: boolean;
  sending: boolean;
  onSubmit: () => void;
}) {
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!sending) onSubmit();
      }}
    >
      <label htmlFor="wb-class-code" className="block text-sm font-semibold">
        {CLASS_VI.label}
      </label>
      <input
        id="wb-class-code"
        type={covered ? "password" : "text"}
        required
        value={draft}
        readOnly={sending}
        onChange={(event) => onType(event.currentTarget.value)}
        onBlur={onLeave}
        // As long as the header may be.
        maxLength={64}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
        aria-invalid={error !== null}
        aria-describedby={NOTE}
        // text-base: under 16 px, iOS zooms the page in on focus and leaves it there.
        className="mt-1 min-h-11 w-full rounded-sm border border-line-strong bg-surface px-3 text-base aria-invalid:border-danger"
      />
      {/* Two lines kept for either: the button must not move from under the press that asks. */}
      <p
        key={error}
        id={NOTE}
        role={error === null ? undefined : "alert"}
        className={`mt-1 min-h-10 text-sm ${error === null ? "text-fg-muted" : "text-danger"}`}
      >
        {error ?? CLASS_VI.note}
      </p>
    </form>
  );
}
