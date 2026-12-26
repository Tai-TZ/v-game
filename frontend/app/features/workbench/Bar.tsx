/** Horizontal bar as SVG attributes (no style attribute, CSP). Red when over `max`. */
export function Bar({ value, max }: { value: number; max: number }) {
  const width = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <svg aria-hidden="true" viewBox="0 0 100 4" preserveAspectRatio="none" className="h-1.5 w-full">
      <rect width="100" height="4" className="fill-subtle" />
      <rect width={width} height="4" className={value > max ? "fill-danger" : "fill-brand"} />
    </svg>
  );
}
