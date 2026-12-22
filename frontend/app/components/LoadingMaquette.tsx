/**
 * A still campus block for the hydrate fallback. Plain SVG with classes only: it is pre-rendered
 * into the SPA shell, where the CSP refuses style attributes. Faded fills are the shaded faces.
 */
export function LoadingMaquette() {
  return (
    <svg
      aria-hidden="true"
      data-loading-maquette=""
      viewBox="0 0 240 180"
      className="h-auto w-40 motion-safe:animate-hover"
    >
      {/* Base slab */}
      <polygon points="120,33 232,89 120,145 8,89" className="fill-subtle" />
      <polygon points="8,89 120,145 120,157 8,101" className="fill-line-strong" />
      <polygon points="120,145 232,89 232,101 120,157" className="fill-line-strong/70" />

      {/* Back house: walls, hip roof, windows */}
      <polygon points="76,67 140,99 140,77 76,45" className="fill-highlight" />
      <polygon points="140,99 188,75 188,53 140,77" className="fill-highlight/70" />
      <polygon points="76,45 124,21 124,29" className="fill-accent/60" />
      <polygon points="124,21 188,53 140,37 124,29" className="fill-accent/60" />
      <polygon points="76,45 140,77 140,37 124,29" className="fill-accent" />
      <polygon points="140,77 188,53 140,37" className="fill-accent/80" />
      <polygon points="88,57 100,63 100,73 88,67" className="fill-brand" />
      <polygon points="112,69 124,75 124,85 112,79" className="fill-brand" />
      <polygon points="152,77 162,72 162,82 152,87" className="fill-brand" />
      <polygon points="170,68 180,63 180,73 170,78" className="fill-brand" />

      {/* Front house */}
      <polygon points="70,118 98,132 98,115 70,101" className="fill-highlight" />
      <polygon points="98,132 134,114 134,97 98,115" className="fill-highlight/70" />
      <polygon points="70,101 106,83 106,85 98,89" className="fill-accent/60" />
      <polygon points="106,83 134,97 106,85" className="fill-accent/60" />
      <polygon points="70,101 98,115 98,89" className="fill-accent" />
      <polygon points="98,115 134,97 106,85 98,89" className="fill-accent/80" />
      <polygon points="78,109 88,114 88,122 78,117" className="fill-brand" />
      <polygon points="112,112 124,106 124,114 112,120" className="fill-brand" />
    </svg>
  );
}
