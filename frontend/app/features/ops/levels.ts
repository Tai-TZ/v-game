import type { SimulationLevel } from "~/features/workbench/api";

/**
 * Every simulation level's words, copied from zones.json (the one source of zone content) field
 * for field, in its order; levels.test.ts pins the two equal so they cannot drift. Metadata only,
 * and its own lazy chunk: `sim-routes.ts` loads it for a simulation level alone, so a workbench
 * level never pays for it (check-bundle's workbench budget).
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
  "context-packing": {
    zoneId: "market",
    title: "Đóng thùng context",
    brief:
      "Khách đem thiếu tiền vì trợ lý báo giá theo bảng phí 2024: tờ mới bị đẩy ra khỏi thùng. Chọn tờ nào vào thùng context, xếp bao nhiêu và chừa chỗ cho câu trả lời.",
    concepts: ["Cửa sổ ngữ cảnh", "Lọc bản hết hiệu lực", "Cỡ mảnh tài liệu", "max_tokens"],
  },
  "model-routing": {
    zoneId: "market",
    title: "Ghi ray",
    brief:
      "Cả quầy đã đổi sang model đắt nhất mà trợ lý vẫn báo sai tiền hoàn cho khách. Ghi từng việc vào đúng ray, chọn cỡ model cho mỗi ray, và chỉ gắn dụng cụ tra cứu ở nơi cần.",
    concepts: ["Định tuyến model", "Chọn cỡ model", "Dụng cụ tra cứu (tool)", "Chi phí và độ trễ"],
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
