import { DATA_KINDS } from "./dataKinds";
import type { MicroIntro, MicroLesson, MicroLessonId } from "./registry";
import { RRF } from "./rrf";
import { TOOL_RISK } from "./toolRisk";

const CONTENT: Readonly<Record<MicroLessonId, MicroLesson & MicroIntro>> = {
  "thang-rui-ro-tool": TOOL_RISK,
  "ba-loai-du-lieu": DATA_KINDS,
  "tu-tay-tron-rrf": RRF,
};

/** What a lesson's page opens with, for the HTML the build writes. For the build only: in the
 * browser these words come with the lesson's own chunk, and would pull all three in here. */
export const microOpening = (id: MicroLessonId) => CONTENT[id];
