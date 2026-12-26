import { useHydrated } from "~/lib/useHydrated";

import { PROJECTOR_CLASS, PROJECTOR_PARAM } from "./projector";

const SCRIPT = `if(new URLSearchParams(location.search).get("${PROJECTOR_PARAM}")==="1")document.documentElement.classList.add("${PROJECTOR_CLASS}")`;

/**
 * The mode's size on a page the build wrote, whose HTML is one for every query: a script the
 * browser runs as it parses the page, so the room does not see the text grow once React is up.
 * From then on the class is `useProjectorClass`'s. The page's CSP allows the script by its hash.
 */
export function ProjectorFirstPaint() {
  if (useHydrated()) return null;
  // Built from this feature's own constants.
  // nosemgrep: typescript.react.security.audit.react-dangerouslysetinnerhtml.react-dangerouslysetinnerhtml
  return <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />;
}
