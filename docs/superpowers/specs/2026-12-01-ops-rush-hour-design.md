# Trạm vận hành · Giờ cao điểm: màn đầu cho vai trò kỹ sư vận hành AI

- **Ngày:** 2026-12-01.
- **Trạng thái:** chủ dự án giao cho builder tự chọn ("bạn tự chọn rồi làm luôn đi"). Mọi điểm dưới đây là quyết định của builder; chủ dự án có thể đổi.
- **Yêu cầu gốc:** "thêm thư viện d3js hay các thư viện vẽ hình ảnh 3D đẹp, làm luôn các màn mới phù hợp với role AI engineer cũng như là các role khác".
- **Nguồn chi tiết:** kịch bản [`docs/content/scenarios/rush-hour.md`](../../content/scenarios/rush-hour.md) v0.1 (2026-10-08). Tài liệu này giữ kịch bản đó làm nguồn: mô hình mô phỏng, đồ chơi, sao, cấu hình ngây thơ, chẩn đoán, gợi ý, Lật mặt sau. Ở đây chỉ ghi những gì đổi hoặc chốt thêm.

## 1. Vì sao chọn màn này

- **Vai trò mới.** V-Game hiện chỉ dạy phần dựng agent: RAG ở Thư viện, lớp chặn ở Tháp canh. Ngày 12–13 của khoá (gateway, rate limit, P99, SLO) chưa có màn nào. Kỹ sư vận hành AI là vai trò thứ hai rõ ràng nhất trong một đội AI.
- **0 lời gọi.** Mỗi học viên chỉ có 4 lời gọi một ngày, mà màn này là mô phỏng có seed chạy ngay trong trình duyệt, nên ai cũng chơi trọn được.
- **Hợp với đồ hoạ dữ liệu.** Đây là chỗ d3 làm lợi nhiều nhất: sóng thử lại, đồng hồ RPM, dải chờ có vạch SLO, đuôi P95/P99. Kịch bản đã thiết kế sẵn phần trực quan (§6).
- **Hiện trạng các màn khác:**
  - Chợ model (dành cho kỹ sư AI) cần lượt chạy ghi sẵn, tức phải gọi Gemini.
  - Phòng chấm (QA và đánh giá) cần người gắn nhãn 32 trace.
  - Tháp canh W2 đang chờ 6 câu Q3.

  Ba màn đó vì vậy làm sau.

## 2. Mục tiêu, không làm, phản mục tiêu

**Mục tiêu:**
- Khu thứ tư "Trạm vận hành" (`operations`) với màn `ops-rush-hour`, đúng theo `rush-hour.md`.
- Bảng giờ cao điểm vẽ bằng d3.
- Sao chấm trên 3 seed ẩn; chẩn đoán điền số; thang gợi ý có cổng; bài biến thể; Lật mặt sau.
- Giảm cân gói `/play` để khuôn viên có chỗ cho khu mới.

**Không làm trong đợt này:**
- Phòng điều khiển (màn 2 của khu).
- Cổng nạp liệu, Phòng chấm, Chợ model.
- Toà nhà 3D mới trên khuôn viên.
- Số độ trễ thật lấy từ log.

**Phản mục tiêu:**
- Gọi AI lúc chơi.
- Thêm XP, huy hiệu hay bảng xếp hạng.
- Đẩy d3 vào gói `/play` hoặc gói workbench.
- Dùng `style` nội tuyến (CSP).
- Lộ chi tiết từng seed ẩn.

## 3. Các hướng đã cân nhắc

| Hướng | Được | Mất |
|---|---|---|
| **A. Trạm vận hành, mô phỏng ở client, đồ hoạ d3** (chọn) | Vai trò mới, 0 lời gọi, kịch bản có sẵn, d3 có đất dùng | Số độ trễ còn tạm |
| B. Thêm toà nhà 3D và hiệu ứng cho khuôn viên | Đẹp ngay khi vào | `/play` chỉ còn 340 B; không dạy thêm gì |
| C. Chợ model cho kỹ sư AI | Đúng vai trò AI engineer | Cần lượt ghi sẵn và gọi Gemini; chậm, tốn quỹ |

**3D:** khuôn viên đã dùng three.js. Đợt này không thêm cảnh 3D mới. Phần "đẹp" đến từ đồ hoạ dữ liệu bằng d3 trong màn chơi, nơi nó giúp hiểu bài.

## 4. Quyết định của builder

1. **d3 theo module.**
   - Chỉ dùng `d3-scale`, `d3-shape` và `d3-array`. Khi cần thì thêm `d3-time-format`.
   - React vẽ SVG; d3 chỉ tính toán. Không dùng `d3-selection` hay `d3-transition`.
   - Không có `style` nội tuyến: dùng thuộc tính trình bày SVG và class Tailwind.
   - Chạy được khi người dùng bật giảm chuyển động (không có chuyển động).
2. **Gói tải lười riêng.** Trang mô phỏng là một chunk tải lười, ngân sách riêng ≤ 60 kB gzip, thêm vào `check-bundle.mjs`. Gói workbench (≤ 120 kB) và `/play` không được tăng vì d3.
3. **`/play` giảm cân trước.**
   - Mục tiêu lấy lại ít nhất 3 kB gzip mà không đổi hành vi.
   - Cách làm: đo module nặng, tải lười phần chỉ cần sau tương tác, bỏ trùng.
   - Nếu không đạt 3 kB, khu mới vẫn vào được qua thẻ "Các khu" và chú Tùng, chỉ bỏ nhãn trên khuôn viên.
4. **Khu `operations` trên khuôn viên.**
   - Không có toà nhà 3D mới.
   - NPC `operator` (đã đứng trên khuôn viên, đang có `zone: null`) dẫn tới khu, và thẻ khu nằm trong "Các khu".
   - Nhãn trên khuôn viên đặt ở chỗ NPC đứng, chỉ khi `/play` còn chỗ.
5. **Mở ngay, không chờ sao 1 ở Thư viện L1.** Đây là thay đổi so với `rush-hour.md` §1. Lý do: hạn mức 4 lời gọi khiến nhiều học viên không có sao L1, trong khi màn này không cần lời gọi.
6. **Loại màn `simulation`** (`LevelKind`):
   - Backend phục vụ metadata của màn nhưng không có đồ thị hay ca.
   - Route `/play/:zoneId/:levelId` thấy `kind: "simulation"` thì tải trang mô phỏng thay cho bàn thợ.
7. **Độ trễ tạm.**
   - Dùng số tạm cho model chính và model dự phòng, ghi "tạm" trong Lật mặt sau (câu hỏi mở 1 của kịch bản).
   - Cổng hiệu chỉnh là test: lời giải mẫu đạt 3 sao trên mọi seed ẩn, và mỗi cấu hình ngây thơ G-N1…G-N6 trượt đúng sao dự định.
8. **Sao lưu bằng `recordStars` như các màn khác.**
   - Gợi ý, lần chấm và ghi chú của màn lưu riêng ở `vg.ops.v1.<level>`.
   - Máy chiếu (`?chieu=1`) không ghi gì.
9. **Bảng theo phút là giao diện chính**, mặc định ở 375 px. Lớp phủ d3 hiện ở màn rộng, và ở màn hẹp mở được bằng một nút.
10. **Không chi tiết seed ẩn**, kể cả sau khi đạt 3 sao (câu hỏi mở 2 của kịch bản).
11. **Telemetry:** dùng sự kiện ở `rush-hour.md` §11 nếu frontend đã có kênh telemetry. Không có thì bỏ, ghi lại.

## 5. Kiểm chứng

**Đơn vị:**
- `simulate` tất định: cùng cấu hình và seed cho cùng sự kiện; chạy dưới 50 ms.
- Bảng cổng hiệu chỉnh: lời giải mẫu đạt 3 sao, G-N1…G-N6 trượt đúng sao.
- Chấm sao: sao 2 và 3 chỉ tính khi đã có sao 1.
- Chẩn đoán điền số đúng.
- Cổng gợi ý 3 đúng luật 5 của overview.

**Giao diện:**
- 375 và 1280 không cuộn ngang; axe sạch.
- Thanh kéo là `<input type="range">` gốc.
- Bóng mờ của lần chạy trước.
- Giảm chuyển động.
- Máy chiếu không ghi.

**Ngân sách gói:**
- `/play` giảm ít nhất 3 kB, hoặc ghi rõ phương án dự phòng.
- Workbench không tăng.
- Chunk mô phỏng ≤ 60 kB.

**Mutation:** mỗi test mới phải bắt được khi cố tình làm hỏng mã.

## 6. Đợt sau (đề xuất, chưa làm)

1. **Phòng điều khiển:** luật cảnh báo trên telemetry 14 ngày, cho vai trò vận hành.
2. **Cổng nạp liệu:** pipeline dữ liệu, cho vai trò kỹ sư dữ liệu.
3. **Phòng chấm:** đánh giá và LLM-as-judge, cho vai trò QA. Cần 32 nhãn người.
4. **Chợ model:** cho kỹ sư AI. Cần lượt ghi sẵn.
