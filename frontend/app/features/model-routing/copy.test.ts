import { describe, expect, it } from "vitest";

import {
  RAYS,
  ROUTERS,
  SIZES,
  STARTER,
  SURE_MAX,
  SURE_MIN,
  SURE_STEP,
  WORKED_EXAMPLE,
  type RaySetup,
  type RoutingConfig,
} from "./config";
import {
  BACKSIDE_VI,
  CARDS_VI,
  decisionText,
  diagnosisText,
  evidence,
  HINTS_VI,
  outcomeText,
  RAY_VI,
  ROUTER_VI,
  VARIANT_VI,
} from "./copy";
import { gradeRouting, gradeVariant, SAMPLE } from "./grade";
import { KEYWORDS, travel } from "./simulate";

const on = (size: RaySetup["size"], tools = false): RaySetup => ({ size, tools });
/** The sample's task `n`, counted from 1 as the page does. */
const ride = (n: number, change: Partial<RoutingConfig> = {}) => {
  const task = SAMPLE[n - 1];
  if (!task) throw new Error(`no task ${n}`);
  return travel(task, { ...WORKED_EXAMPLE, ...change });
};

/** Enough settings to meet every line of the diagnosis: each router, and each track at its extremes. */
function* settings(): Generator<RoutingConfig> {
  const ends = SIZES.flatMap((size) => [on(size), on(size, true)]);
  for (const router of ROUTERS)
    for (let sure = SURE_MIN; sure <= SURE_MAX; sure += SURE_STEP)
      for (const ray of RAYS)
        for (const setup of ends) {
          const rays = { ...WORKED_EXAMPLE.rays, [ray]: setup };
          yield { router, sure, rays };
          yield { router, sure, rays: { ...STARTER.rays, [ray]: setup } };
        }
}

describe("what the page says of one task", () => {
  it("tells who picked the track, and why", () => {
    expect(decisionText(ride(1, { router: "khong" }), 75)).toContain("ray chung");
    // “tính ra cũng đáng tiền”: the word is there, the work is not.
    expect(decisionText(ride(4, { router: "tu_khoa" }), 75)).toBe(
      "Thấy chữ “tính” trước tiên nên đi ray Tra và tính.",
    );
    expect(decisionText(ride(10, { router: "tu_khoa" }), 75)).toBe(
      "Không thấy từ khoá nào nên đi ray Còn lại.",
    );
    expect(decisionText(ride(9), 75)).toBe(
      "Đoán ray Tra và tính, chắc 82%. Đủ mức 75% nên đi ray đó.",
    );
    expect(decisionText(ride(12), 75)).toBe(
      "Đoán ray Tra và tính, mới chắc 68%. Chưa đủ mức 75% nên đi ray Còn lại.",
    );
  });

  it("tells what came of it: the answer, the book it could not open, or the size it needs", () => {
    expect(outcomeText(ride(1))).toBe("Hoàn 120.000 đồng.");
    expect(outcomeText(ride(1, STARTER))).toBe(
      "Phải xem sổ đơn hàng mà ray không có dụng cụ, nên con số là đoán.",
    );
    expect(outcomeText(ride(5, STARTER))).toContain("bảng giảm giá và bảng phí giao");
    const small = { ...WORKED_EXAMPLE.rays, tra_tinh: on("nho", true) };
    expect(outcomeText(ride(5, { rays: small }))).toBe(
      "Việc này cần cỡ Vừa trở lên, mà ray dùng cỡ Nhỏ.",
    );
    const middling = { ...WORKED_EXAMPLE.rays, con_lai: on("vua", true) };
    expect(outcomeText(ride(12, { rays: middling }))).toBe(
      "Việc này cần cỡ Lớn, mà ray dùng cỡ Vừa.",
    );
  });
});

describe("a task's row", () => {
  it("says a wrong answer is wrong, and late on top of that", () => {
    expect(CARDS_VI.state({ outcome: "dung", late: false })).toBe("Đúng");
    expect(CARDS_VI.state({ outcome: "dung", late: true })).toBe("Quá hạn");
    expect(CARDS_VI.state({ outcome: "doan", late: false })).toBe("Đoán số");
    expect(CARDS_VI.state({ outcome: "qua_suc", late: true })).toBe("Quá sức, quá hạn");
  });
});

describe("the knobs' words", () => {
  it("list every word the keyword switch looks for", () => {
    for (const { words } of KEYWORDS)
      for (const word of words) expect(ROUTER_VI.tu_khoa.note).toContain(`“${word}”`);
  });

  it("say what each size costs", () => {
    expect(CARDS_VI.lede).toContain("Nhỏ 1 xu, Vừa 20 xu, Lớn 40 xu");
    expect(CARDS_VI.lede).toContain("gấp 5 lần");
  });
});

describe("the hints", () => {
  it("spell out the worked example, whatever its numbers are", () => {
    expect(HINTS_VI.texts[2]).toContain(
      "phải chắc từ 75%. Phân loại cỡ Nhỏ, Tóm tắt cỡ Vừa, Tra và tính cỡ Vừa có dụng cụ, Còn lại cỡ Lớn có dụng cụ.",
    );
  });

  it("send the learner to tasks that show the point", () => {
    // Hint 1, task 1: no size gets it right without the ledger, the smallest does with it.
    expect(HINTS_VI.texts[0]).toContain("việc 1");
    expect(ride(1, { rays: { ...STARTER.rays } }).outcome).toBe("doan");
    expect(ride(1, { rays: { ...WORKED_EXAMPLE.rays, tra_tinh: on("nho", true) } }).outcome).toBe(
      "dung",
    );
    // Hint 2, task 9: its first keyword takes it to a track without the ledger.
    expect(HINTS_VI.texts[1]).toContain("việc 9");
    expect(ride(9, { router: "tu_khoa" })).toMatchObject({ ray: "phan_loai", outcome: "doan" });
  });
});

describe("the diagnosis", () => {
  const lines = [...settings()].flatMap((config) =>
    gradeRouting(config).diagnosis.map((d) => ({ d, config, text: diagnosisText(d, config) })),
  );

  it("has words for every kind", () => {
    const kinds = new Set(lines.map(({ d }) => d.kind));
    expect([...kinds].sort()).toEqual([
      "idle-tools",
      "keywords",
      "no-tools",
      "one-track",
      "too-big",
      "too-small",
      "too-strict",
      "too-trusting",
    ]);
    for (const { text } of lines) expect(text).not.toMatch(/undefined|NaN|\s\s|\s[.,]/u);
  });

  it("names the tracks it is about, and the shared one by its own name", () => {
    for (const { d, config, text } of lines)
      for (const ray of d.rays)
        expect(text.toLowerCase()).toContain(
          config.router === "khong" ? "ray chung" : `ray ${RAY_VI[ray].toLowerCase()}`,
        );
  });

  it("counts the tasks it is about", () => {
    const counted = lines.filter(({ d }) => d.count > 0);
    expect(counted.length).toBeGreaterThan(0);
    for (const { d, text } of counted) expect(text).toContain(`${d.count} việc`);
  });

  it("quotes no task the learner cannot open", () => {
    const orders = new Set(SAMPLE.flatMap((task) => task.text.match(/đơn \d+/gu) ?? []));
    const said = [...lines.map((l) => l.text), ...HINTS_VI.texts].flatMap(
      (text) => text.match(/đơn \d+/gu) ?? [],
    );
    expect(said.length).toBeGreaterThan(0);
    expect(said.filter((order) => !orders.has(order))).toEqual([]);
  });
});

describe("the evidence", () => {
  it("shows the totals behind each star", () => {
    const { totals } = gradeRouting(STARTER);
    expect(evidence(totals, 1)).toBe("26/36 việc đúng; 10 việc đoán số.");
    expect(evidence(totals, 2)).toBe("53,4 xu mỗi việc (hạn 55).");
    expect(evidence(totals, 3)).toBe("4/36 việc quá hạn.");
    expect(evidence(gradeRouting(WORKED_EXAMPLE).totals, 1)).toBe("36/36 việc đúng.");
    const wrong = (rays: Partial<RoutingConfig["rays"]>) =>
      evidence(
        gradeRouting({ ...WORKED_EXAMPLE, rays: { ...WORKED_EXAMPLE.rays, ...rays } }).totals,
        1,
      );
    expect(wrong({ con_lai: on("vua", true) })).toBe("30/36 việc đúng; 6 việc quá sức.");
    expect(wrong({ con_lai: on("vua", true), tra_tinh: on("vua") })).toBe(
      "21/36 việc đúng; 9 việc đoán số, 6 việc quá sức.",
    );
  });

  it("holds the variant to its own limit, and says so before it runs", () => {
    expect(evidence(gradeVariant(WORKED_EXAMPLE).totals, 2)).toBe("55,7 xu mỗi việc (hạn 45).");
    expect(VARIANT_VI.body(2)).toContain("45 xu");
    expect(VARIANT_VI.body(2)).toContain("20 việc");
  });
});

describe("every word of the level", () => {
  it("is written without an em dash, and cites its price list with the day it was read", () => {
    const files = import.meta.glob<string>(["./*.ts", "./*.tsx"], {
      query: "?raw",
      import: "default",
      eager: true,
    });
    expect(Object.keys(files).length).toBeGreaterThan(5);
    for (const [name, text] of Object.entries(files))
      expect(text.includes("\u2014"), name).toBe(false);
    expect(JSON.stringify(BACKSIDE_VI)).toContain("24/12/2026");
  });
});
