import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { Backside } from "./Backside";
import { CONTROL_BACKSIDE_VI } from "./copy";

afterEach(cleanup);

/** The repository root, from this file: frontend/app/features/ops/control/ is five levels down. */
const ROOT = path.resolve(import.meta.dirname, "../../../../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : name.endsWith(".py") ? [full] : [];
  });
}

/** Metrics and alerting libraries, by their Python import names and their package names. */
const METRIC_IMPORTS =
  /^\s*(?:import|from)\s+(?:prometheus_client|opentelemetry|sentry_sdk|statsd|datadog|ddtrace|newrelic)\b/m;
const METRIC_PACKAGES =
  /^(?:prometheus-client|prometheus-fastapi-instrumentator|opentelemetry|sentry-sdk|statsd|datadog|ddtrace|newrelic)\b/;

/** The quoted requirement names of pyproject.toml's dependency lists ("fastapi==…" → fastapi). */
const requirements = (toml: string): string[] =>
  [...toml.matchAll(/^\s*"([A-Za-z0-9_.-]+)(?:\[[^\]]*\])?\s*(?:[<>=!~;]|")/gm)].map((m) =>
    (m[1] ?? "").toLowerCase(),
  );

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

  it("says what V-Game watches, each line as the repository's config has it", () => {
    const { container } = render(<Backside id="side" />);
    const vgame = [...container.querySelectorAll("[data-cr-vgame] li")].map((li) => li.textContent);
    expect(vgame).toEqual([...CONTROL_BACKSIDE_VI.vgame]);
    const [rules, metrics, logs, byHand, nearest] = vgame;

    // No alert rule, nothing tracking refusals or series; and no claim about P95 elsewhere.
    expect(rules).toBe(
      "V-Game chưa có luật báo động nào như trong màn này, và không nơi nào theo dõi tỉ lệ từ chối hay số chuỗi metric.",
    );
    expect(vgame.join(" ")).not.toMatch(/không có P95|P95 .*không/);

    // "API không xuất metric": no metrics or alerting library in the API's code or dependencies.
    expect(metrics).toBe("API không xuất metric: backend không dùng thư viện metric nào.");
    for (const file of walk(path.join(ROOT, "backend/src"))) {
      expect(METRIC_IMPORTS.test(readFileSync(file, "utf8")), file).toBe(false);
    }
    const deps = requirements(read("backend/pyproject.toml"));
    expect(deps).toContain("fastapi"); // the parser reads the list at all
    expect(deps.filter((d) => METRIC_PACKAGES.test(d))).toEqual([]);

    // The logs: uvicorn's access line per request (the start command keeps it), the vgame logger
    // at INFO so the per-run Gemini count reaches the log, and the model-call warning's fields.
    expect(logs).toContain("mỗi yêu cầu một dòng (đường dẫn và mã trạng thái)");
    expect(logs).toContain("mỗi lượt chạy một dòng đếm lời gọi Gemini");
    expect(logs).toContain("Không có gì tự đọc các dòng đó.");
    const start = /^\s*startCommand:\s*(.+)$/m.exec(read("render.yaml"))?.[1] ?? "";
    expect(start).toMatch(/\buvicorn\b/);
    expect(start).not.toMatch(/--no-access-log|--log-level[ =](?:warning|error|critical)/);
    const main = read("backend/src/vgame/main.py");
    expect(main).toMatch(
      /def _show_app_logs\(\)[\s\S]*?getLogger\("vgame"\)[\s\S]*?setLevel\(logging\.INFO\)/,
    );
    expect(main).toMatch(/def create_app\([\s\S]*?\n\s+_show_app_logs\(\)/);
    expect(read("backend/src/vgame/engine/runtime.py")).toMatch(
      /logger\.info\(\s*"run %s llm reserved=%d committed=%d"/,
    );
    expect(read("backend/src/vgame/engine/llm.py")).toContain(
      '"gemini call failed: %s model=%s status=%s cooldown_s=%.0f"',
    );

    // Render's Metrics tab by hand; the health check answers ok while the process runs.
    expect(byHand).toContain("Tab Metrics của Render được xem bằng tay.");
    expect(read("docs/deploy.md")).toMatch(/tab Metrics của Render/);
    expect(read("render.yaml")).toMatch(/^\s*healthCheckPath:\s*\/api\/health\s*$/m);
    expect(read("backend/src/vgame/api/routes/health.py")).toMatch(
      /return HealthResponse\(status="ok"\)/,
    );

    // The nearest things to an alert: Render's email alerts, the 07:00 smoke test, UptimeRobot.
    expect(nearest).toMatch(/email cảnh báo của Render[\s\S]*07:00[\s\S]*UptimeRobot/);
    const deploy = read("docs/deploy.md");
    expect(deploy).toMatch(/Notifications/);
    expect(deploy).toMatch(/07:00/);
    expect(deploy).toMatch(/UptimeRobot/);
    // 00:00 UTC is 07:00 in Vietnam.
    expect(read(".github/workflows/deploy-smoke.yml")).toMatch(/cron:\s*"0 0 \* \* \*"/);
  });
});
