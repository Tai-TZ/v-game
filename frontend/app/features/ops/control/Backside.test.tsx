import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Backside } from "./Backside";
import { CONTROL_BACKSIDE_VI } from "./copy";

afterEach(cleanup);

/** The repository root: vitest runs in frontend/. */
const ROOT = path.resolve(process.cwd(), "..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : name.endsWith(".py") ? [full] : [];
  });
}

describe("Lật mặt sau", () => {
  it("lays out the burn rate, symptoms, labels and V-Game, in that order", () => {
    const { container } = render(<Backside id="side" />);
    expect([...container.querySelectorAll("h2, h3")].map((h) => h.textContent)).toEqual([
      "Mặt sau: ngoài đời thật",
      "Báo động theo tốc độ đốt ngân sách lỗi",
      "Báo theo triệu chứng, không theo nguyên nhân",
      "Nhãn metric có giá",
      "V-Game thật đang giám sát thế nào",
    ]);
    const text = container.textContent;
    // The SRE workbook's page: 14,4 × 0,1 % on both a 1-hour and a 5-minute window, 2 % an hour.
    expect(text).toContain("gấp 14,4 lần mức đó (1,44 %) trên cả cửa sổ 1 giờ lẫn cửa sổ 5 phút");
    expect(text).toContain("mất 2 % ngân sách của cả tháng");
    expect((14.4 * 0.1).toFixed(2)).toBe("1.44");
    expect(Math.round((14.4 / (30 * 24)) * 1000) / 10).toBe(2);
    // The carried line: load is not a symptom.
    expect([...container.querySelectorAll("[data-cr-symptom]")].at(-1)?.textContent).toContain(
      "Lượt hỏi là tải, không phải triệu chứng: luật trên lượt hỏi không bắt được sự cố nào ở đây.",
    );
    expect(container.querySelector("[data-cr-labels]")?.textContent).toContain("(PII)");
    expect(text).not.toContain("—");
  });

  it("says V-Game has no alerting, as the code and docs say", () => {
    const { container } = render(<Backside id="side" />);
    const vgame = [...container.querySelectorAll("[data-cr-vgame] li")].map((li) => li.textContent);
    expect(vgame).toEqual([...CONTROL_BACKSIDE_VI.vgame]);
    expect(vgame[0]).toBe(
      "V-Game chưa có luật báo động nào như trong màn này: API không xuất metric, nên không có P95, tỉ lệ từ chối hay số chuỗi nào được theo dõi tự động.",
    );

    // No metrics or alerting library anywhere in the API's code or dependencies.
    const sources = walk(path.join(ROOT, "backend/src")).map((f) => readFileSync(f, "utf8"));
    const deps = read("backend/pyproject.toml");
    for (const lib of ["prometheus", "opentelemetry", "sentry", "statsd", "datadog"]) {
      expect(deps.toLowerCase()).not.toContain(lib);
      for (const src of sources) expect(src.toLowerCase()).not.toContain(lib);
    }

    // The health check, and what it answers.
    expect(read("docs/deploy.md")).toContain("health check `/api/health`");
    expect(read("render.yaml")).toContain("healthCheckPath: /api/health");
    expect(read("backend/src/vgame/api/routes/health.py")).toContain(
      'return HealthResponse(status="ok")',
    );

    // The model-call log: name, model, status and cooldown, never the body (engine-v0.2).
    expect(read("docs/design/engine-v0.2.md")).toContain(
      "Log chỉ ghi `model`, `status`, `cooldown_s`, không ghi thân lỗi.",
    );

    // The smoke test: 07:00 daily, those four paths, an email on a failed daily run, and only a
    // warning after a deploy.
    const deploy = read("docs/deploy.md");
    expect(deploy).toContain("Nó cũng chạy mỗi sáng 07:00");
    expect(deploy).toContain("Lỗi thì GitHub gửi email cho chủ repo.");
    for (const p of ["trang chủ", "`/play`", "`/api/health`", "`/api/zones`"]) {
      expect(deploy).toContain(p);
    }
    const smoke = read(".github/workflows/deploy-smoke.yml");
    expect(smoke).toContain('cron: "0 0 * * *"'); // 00:00 UTC is 07:00 in Vietnam
    expect(smoke).toContain("continue-on-error: ${{ github.event_name == 'deployment_status' }}");
  });
});
