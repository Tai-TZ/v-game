import type { SimulationLevel } from "~/features/workbench/api";

/**
 * The simulation levels the route opens without asking the API (Task 4 ruling 1). A 0-call level
 * runs in the browser, so it must open while a free instance sleeps: the route reads this map
 * before any fetch. It copies zones.json (the one source of zone content) field for field, in
 * its order, and levels.test.ts pins the two equal so they cannot drift. Metadata only: no
 * simulator code here, so the route chunk stays small. Besides Trạm vận hành's two levels, the
 * Library's Cổng nạp liệu (library-intake design §3.1) and the market's Lịch sử phình to
 * (history-compaction.md) are here.
 */
export const SIM_LEVELS: Readonly<Record<string, Omit<SimulationLevel, "id">>> = {
  "library-intake": {
    zoneId: "library",
    title: "Cổng nạp liệu",
    brief:
      "30 thông báo của năm học 2026–2027 được nạp vội vào kho, và trợ lý bắt đầu trích lịch thi năm ngoái. Dựng dây chuyền kiểm chất lượng để kho chỉ nhận tờ còn hiệu lực, không trùng, không hỏng chữ và đã che thông tin cá nhân.",
    concepts: [
      "Chất lượng dữ liệu",
      "Chuẩn hóa Unicode NFC",
      "Upsert theo khóa",
      "Che PII trước khi embed",
    ],
  },
  "history-compaction": {
    zoneId: "market",
    title: "Lịch sử phình to",
    brief:
      "Sân khấu chợ đêm dựng nhầm sân vì trợ lý quên lời đính chính giữa một buổi trò chuyện 30 lượt. Chọn cách nén lịch sử để thùng context không tràn mà lời dặn vẫn còn.",
    concepts: ["Nén lịch sử", "Trạng thái phải giữ", "Ngân sách token", "Cache theo phần đầu"],
  },
  "ops-rush-hour": {
    zoneId: "operations",
    title: "Giờ cao điểm",
    brief:
      "19:00, đêm mở đăng ký học phần: 30 sinh viên cùng hỏi trợ lý, một người chạy script hỏi liên tục, và bảng đèn đỏ rực. Chỉnh rate limit, cách thử lại và model dự phòng để câu hỏi được trả lời trong 20 giây.",
    concepts: ["Rate limit", "Thử lại có giãn cách", "Model dự phòng", "P95/P99 và SLO"],
  },
  "ops-control-room": {
    zoneId: "operations",
    title: "Phòng điều khiển",
    brief:
      "Ba sự cố ẩn trong 14 ngày số liệu giám sát: độ trễ phình dần, trợ lý từ chối nhiều, hoá đơn tăng vọt. Ghép luật báo động để biết sớm mà không bị báo giả.",
    concepts: [
      "Báo theo triệu chứng",
      "Chất lượng là metric",
      "Cửa sổ và thời gian giữ",
      "So với nền",
      "Nhãn metric và PII",
    ],
  },
};

/** The level at `/play/:zoneId/:levelId` when it is a known simulation in that zone; else null. */
export function simLevel(
  zoneId: string | undefined,
  levelId: string | undefined,
): SimulationLevel | null {
  if (!zoneId || !levelId || !Object.hasOwn(SIM_LEVELS, levelId)) return null;
  const level = SIM_LEVELS[levelId];
  if (level?.zoneId !== zoneId) return null;
  return { id: levelId, ...level, concepts: [...level.concepts] };
}
