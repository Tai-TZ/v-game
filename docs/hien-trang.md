# Hiện trạng V-Game

> **Cập nhật 2026-12-26**, tính tới commit `eaa9188` (PR 149). Đọc trang này trước khi bắt tay vào việc: ở đây ghi cái gì đang chạy, giới hạn nào đang có, việc nào chờ ai. Các tài liệu thiết kế ghi lý do. PR nào đổi thứ người chơi thấy, một giới hạn hay việc tiếp theo thì sửa trang này trong cùng PR.

V-Game chạy ở <https://vgame.ai20k.cloud>: trang tĩnh trên Vercel, API FastAPI trên Render, cả hai đều là gói miễn phí. Không có tài khoản và không có cơ sở dữ liệu: sao, sổ ôn và quỹ lượt của người chơi nằm trong trình duyệt của họ.

## 1. Đang chơi được

"Bàn thợ" nghĩa là người chơi lắp đồ thị rồi agent gọi Gemini thật. "Mô phỏng" nghĩa là tính ngay trên trình duyệt, 0 lời gọi AI.

| Khu | Màn | Cách chơi | Kịch bản |
|---|---|---|---|
| Thư viện `library` | Thôi bịa điều luật `grounded-citation` | Bàn thợ | [L1](content/scenarios/library-l1-grounded-citation.md) |
| | Lược dao chunk `chunk-tuning` | Bàn thợ | [L2](content/scenarios/library-l2-chunk-tuning.md) |
| | Hỏi bằng số điều `article-number-lookup` | Bàn thợ | [L3](content/scenarios/library-l3-article-number-lookup.md) |
| | Cổng nạp liệu `library-intake` | Mô phỏng | [intake-gate](content/scenarios/intake-gate.md) |
| Tháp canh `watchtower` | Cổng thành `direct-injection` | Bàn thợ | [watchtower §3](content/scenarios/watchtower.md) |
| | Tài liệu độc `poisoned-documents` | **Chưa xây**, hiện "Sắp mở" | [watchtower §4](content/scenarios/watchtower.md) |
| | Đổi phe `turncoat-agent` | **Chưa xây**, hiện "Sắp mở" | [watchtower §5](content/scenarios/watchtower.md) |
| Chợ model `market` | Lịch sử phình to `history-compaction` | Mô phỏng | [history-compaction](content/scenarios/history-compaction.md) |
| | Đóng thùng context `context-packing` | Mô phỏng | [context-packing](content/scenarios/context-packing.md) |
| | Ghi ray `model-routing` | Mô phỏng | [model-routing](content/scenarios/model-routing.md) |
| Trạm vận hành `operations` | Giờ cao điểm `ops-rush-hour` | Mô phỏng | [rush-hour](content/scenarios/rush-hour.md) |
| | Phòng điều khiển `ops-control-room` | Mô phỏng | [control-room](content/scenarios/control-room.md) |

Quanh các màn:

- **Khuôn viên 3D** ở `/play`; mỗi khu một trang ở `/play/<khu>`.
- **Đêm Đỏ–Xanh** trong màn Cổng thành: năm đêm đỡ đòn tấn công, 0 lời gọi AI. Câu chữ còn ở trạng thái `nhap` (mục 3).
- **Ba bài vi mô:** Ba loại dữ liệu và Tự tay trộn RRF (Thư viện), Thang rủi ro tool (Tháp canh).
- **Sổ ôn** ở `/play/so-on`, **Từ điển một chạm** ở `/play/tu-dien`.
- **Chế độ máy chiếu** cho giảng viên: thêm `?chieu=1` vào địa chỉ khu hoặc màn.
- **Mã lớp** (tuỳ chọn): đặt biến `CLASS_CODE` thì chỉ ai có mã mới mở ca được ([deploy.md](deploy.md#đặt-mã-lớp)).

## 2. Giới hạn cần biết trước khi hứa với lớp

- **Quỹ AI rất nhỏ.** Cả máy chủ có 200 lời gọi mỗi ngày (`DAILY_LLM_CALL_CAP`), mỗi trình duyệt 4. Bốn lời gọi đủ một lượt **Thử 3 câu mẫu**, chưa đủ một lượt chấm sao với đồ thị mới (7 đến 10 sau lượt mẫu). Nâng trần lên 500 thì mỗi người có 13; ba con số phải đổi cùng nhau, công thức ở `render.yaml`.
- **API ngủ** sau 15 phút không ai gọi. Trang và màn vẫn mở ngay; lượt chạy đầu tiên chờ khoảng một phút, đôi khi lâu hơn ([deploy.md](deploy.md)).
- **Mỗi lúc một lượt chạy** (`MAX_CONCURRENT_RUNS=1`). Người thứ hai được mời thử lại sau.
- **Bàn thợ gần hết ngân sách tải:** 119,7 trên 120 kB gzip. Thêm gì vào bàn thợ thì phải bớt hoặc tách ra tải sau; build đỏ khi vượt.

## 3. Việc tiếp theo và ai mở khoá

W1, W2, W3 là ba màn của Tháp canh theo thứ tự ở mục 1. Q1 và Q3 là số câu hỏi ở [kế hoạch v0.7 §6](design/upgrade-plan-v0.7.md).

| Việc | Cần gì trước | Ghi ở |
|---|---|---|
| Xây Tài liệu độc (W2), rồi Đổi phe (W3) | Chủ dự án trả lời sáu câu Q3 | [kế hoạch v0.7 §6](design/upgrade-plan-v0.7.md) |
| Chốt Đêm Đỏ–Xanh | Chủ dự án đọc duyệt câu chữ năm đêm; sau đó chấm sẵn điểm cho Chó gác (lớp lọc dùng model), khoảng 40 lời gọi Gemini | [watchtower §3.8](content/scenarios/watchtower.md) |
| Pilot với một lớp | Giảng viên đọc thử giáo án; trần 500 lời gọi; chọn nơi lưu bền hay giữ như hiện tại (Q1) | [giáo án](content/lesson-plan-library.md), [kế hoạch v0.7](design/upgrade-plan-v0.7.md) |
| Phòng chấm, khu tiếp theo đã chốt | Xong pilot đầu; hai người gắn nhãn 32 trace | [grading-room](content/scenarios/grading-room.md) |
| Viết ADR thay ADR 0003 | Không chờ ai. Bản cũ ghi Claude, PostgreSQL và Redis; engine đang dùng Gemini và không có cơ sở dữ liệu | [adr/0003](adr/0003-backend-stack.md) |

Đã thiết kế, chưa xây, chưa xếp lịch: [ca trực hằng ngày](content/scenarios/daily-shift.md), [dạy lại](content/scenarios/teach-back.md), [phòng ý tưởng](content/scenarios/brainstorm-room.md).

Lỗi nhỏ đã biết, chưa sửa:

- Trên điện thoại, nút nổi "Tới Mở ca" che một dòng chữ khi cuộn tới giữa màn.
- Phòng điều khiển ở 1280 px: hai cột đầu trang lệch nhau khoảng 175 px.
- Trang mô phỏng: bấm Tab rất sớm, khi trang còn đang tải, có thể mất vị trí focus một lần.
- Bàn thợ: khi hai món đang đóng đứng cạnh nhau, tên của chúng có thể lệch nhau 11 px, vì chỉ một bên có nút "Mở".
- Địa chỉ không tồn tại hiện trang "Không tìm thấy trang" nhưng trả mã 200.

## 4. Code nằm ở đâu

| Chỗ | Là gì |
|---|---|
| `frontend/app/features/workbench` | Bàn thợ: lắp đồ thị, mở ca, sao, chẩn đoán, gợi ý, quỹ, mã lớp |
| `frontend/app/features/ops` | Giờ cao điểm, và khung dùng chung của mọi màn mô phỏng (`Sim*.tsx`); `ops/control` là Phòng điều khiển |
| `frontend/app/features/{library-intake,history-compaction,context-packing,model-routing}` | Mỗi màn mô phỏng một thư mục |
| `frontend/app/features/{campus,redblue,micro,progress,glossary,projector,landing,zones}` | Khuôn viên 3D, Đêm Đỏ–Xanh, bài vi mô, sổ ôn, từ điển, máy chiếu, trang chủ, trang khu |
| `frontend/public/themes/<id>` | Theme; tên thương hiệu chỉ được nằm ở đây |
| `backend/src/vgame/{api,engine}` | Endpoint; engine chạy, chấm và phát lại |
| `backend/src/vgame/content/data/zones.json` | Nguồn duy nhất của danh sách khu và màn |
| `docs/content` | Kịch bản, kho quy chế, câu hỏi vàng, dữ liệu các màn mô phỏng |

Đổi khu, khối hoặc màn thì chạy `uv run vgame-export-content` trong `backend/`: trang đọc bản tĩnh ở `frontend/public/content` trước. Đổi câu hỏi vàng hoặc kho quy chế thì dựng lại index ([deploy.md](deploy.md)).

## 5. Số đo của commit này

| Hạng mục | Kết quả trên CI |
|---|---|
| Test giao diện (Vitest) | 3.080 đạt |
| Test API (pytest) | 1.219 đạt, 18 bỏ qua |
| Test trình duyệt (Playwright, desktop và điện thoại) | 793 đạt, 55 bỏ qua |
| `/play` | 264,5 trên 300 kB gzip |
| Bàn thợ | 119,7 trên 120 kB gzip |
| Màn mô phỏng nặng nhất (Phòng điều khiển) | 35,4 trên 60 kB gzip |

## 6. Vừa xong trong tháng 12/2026

- Giao diện mới "Phố nắng" và sơ đồ máy kiểu bản đồ tuyến (PR 130, 131, 134).
- Chợ model mở đủ ba màn (PR 138, 141, 143).
- Trang mở được cả khi API ngủ; mọi trang đã biết có sẵn HTML (PR 137, 144).
- Chỉ rõ bấm gì trước, kết quả mở từ đầu trang, tách các tệp lớn của bàn thợ (PR 142, 146, 147).
- Chặn yêu cầu quá cỡ và lạm dụng quỹ hoàn (PR 145); mã lớp (PR 148, 149).
