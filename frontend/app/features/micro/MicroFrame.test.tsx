import { cleanup, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { readMicro } from "./lastResult";
import { GradeBox } from "./MicroFrame";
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
