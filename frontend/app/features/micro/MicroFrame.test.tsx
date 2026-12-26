import { cleanup, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { readMicro, saveMicro } from "./lastResult";
import { GradeBox, MicroFrame } from "./MicroFrame";
import { MICRO_LESSONS } from "./registry";
import { renderLesson } from "./test-render";

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

// Every lesson's page hands its grade to this box, so a lesson cannot forget to keep it.
it.each(MICRO_LESSONS.map((lesson) => [lesson.id, lesson] as const))(
  "keeps the grade of %s as its last result when the graded box appears",
  (_id, lesson) => {
    expect(readMicro(lesson.id)).toBeNull();
    renderLesson(
      <GradeBox lesson={lesson} right={3} total={5} onStartOver={() => undefined}>
        <p>grade</p>
      </GradeBox>,
    );
    expect(screen.getByText("grade")).toBeDefined();
    expect(readMicro(lesson.id)).toMatchObject({ score: 3, total: 5 });
  },
);

// Projector mode: the page on the wall is the room's. The check there is the class's answer, so
// it must not become the teacher's own "last result", and the teacher's earlier one must not
// show on the wall.
describe("on the projector", () => {
  const lesson = MICRO_LESSONS[0];
  if (!lesson) throw new Error("no micro lesson");
  const graded = (entry: string) =>
    renderLesson(
      <GradeBox lesson={lesson} right={3} total={5} onStartOver={() => undefined}>
        <p>grade</p>
      </GradeBox>,
      entry,
    );

  it("keeps the room's result out of this browser", () => {
    graded("/play/x?chieu=1");
    expect(screen.getByText("grade")).toBeDefined();
    expect(readMicro(lesson.id)).toBeNull();
  });

  it("still keeps a pair's own result off the projector", () => {
    graded("/play/x");
    expect(readMicro(lesson.id)).toMatchObject({ score: 3, total: 5 });
  });

  it("does not show the teacher's last result on the projected page", () => {
    saveMicro(lesson.id, 4, 5);
    const page = (
      <MicroFrame lesson={{ ...lesson, lead: "lead", terms: [], how: "Làm đi." }}>
        <p>body</p>
      </MicroFrame>
    );
    renderLesson(page, "/play/x?chieu=1");
    expect(screen.getByText("body")).toBeDefined();
    expect(document.querySelector("[data-last-result]")).toBeNull();
    cleanup();
    renderLesson(page, "/play/x");
    expect(document.querySelector("[data-last-result]")?.textContent).toBe("Lần trước: 4/5");
  });
});
