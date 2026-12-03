import type { SimulationLevel } from "~/features/workbench/api";
import type { Zone } from "~/features/zones/schema";

import { SIM_LEVELS } from "./levels";

/**
 * Trạm vận hành's own page while the API sleeps (final review I2). Its levels run in the
 * browser, so every way in (the operator, the label over her, the "Các khu" card) must open
 * without the API: the zone page falls back to this when the zone cannot be fetched in time, or
 * when an older API does not know the zone yet. zones.json stays the one source:
 * zones/page.test.tsx pins this stub equal to its entry, field for field, and the levels come from
 * SIM_LEVELS, pinned the same way by levels.test.ts.
 */
const SIM_ZONES: Readonly<Record<string, Omit<Zone, "id" | "status" | "levels">>> = {
  operations: {
    name: "Trạm vận hành",
    summary:
      "Giữ trợ lý chạy ổn lúc đông người và biết nó hỏng trước khi người dùng kêu: giới hạn lượt gọi, thử lại có giãn cách, model dự phòng, độ trễ ở phần đuôi và luật báo động.",
    concepts: [
      "Rate limit",
      "Thử lại có giãn cách",
      "Model dự phòng",
      "P95/P99 và SLO",
      "Luật báo động",
      "Nhãn metric và PII",
    ],
    location: "operations",
  },
};

/** The bundled page of a zone made only of simulation levels, or null for any other zone. */
export function simZone(zoneId: string): Zone | null {
  if (!Object.hasOwn(SIM_ZONES, zoneId)) return null;
  const zone = SIM_ZONES[zoneId];
  if (!zone) return null;
  const levels = Object.entries(SIM_LEVELS)
    .filter(([, level]) => level.zoneId === zoneId)
    .map(([id, level], index) => ({
      id,
      order: index + 1,
      title: level.title,
      brief: level.brief,
      concepts: [...level.concepts],
      kind: "simulation" as const,
      status: "open" as const,
    }));
  return { id: zoneId, ...zone, concepts: [...zone.concepts], status: "open", levels };
}

/**
 * The simulation levels of a zone the API draws, such as the Library's Cổng nạp liệu: what its
 * page can still offer while the API sleeps (final review M1). Empty for a zone with none, and
 * for a zone with a bundled page, which `simZone` draws whole.
 */
export function simLevelsIn(zoneId: string): SimulationLevel[] {
  if (Object.hasOwn(SIM_ZONES, zoneId)) return [];
  return Object.entries(SIM_LEVELS)
    .filter(([, level]) => level.zoneId === zoneId)
    .map(([id, level]) => ({ id, ...level, concepts: [...level.concepts] }));
}
