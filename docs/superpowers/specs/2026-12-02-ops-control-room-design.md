# Trạm vận hành · Phòng điều khiển: luật báo động trên 14 ngày giám sát

- **Ngày:** 2026-12-02.
- **Trạng thái:** chủ dự án chọn "Phòng điều khiển" sau PR #117. Chủ dự án đã giao builder tự chọn cách làm từ yêu cầu trước ("bạn tự chọn rồi làm luôn đi"), nên mọi điểm ở đây là quyết định của builder; chủ dự án có thể đổi.
- **Nguồn:**
  - phác thảo ở [`rush-hour.md` §10](../../content/scenarios/rush-hour.md#10-level-thứ-hai-của-khu-phòng-điều-khiển-đã-xây-2026-12-02);
  - vai cô Thục ở [`npc-cast.md`](../../content/scenarios/npc-cast.md) (báo động, chi phí, che PII trong log);
  - kiến trúc màn mô phỏng của [Giờ cao điểm](2026-12-01-ops-rush-hour-design.md).
- **Tài liệu này là kịch bản.** Bản sao để đọc nằm ở `docs/content/scenarios/control-room.md` (Task 1 viết).

## 1. Vì sao

- Màn Giờ cao điểm dạy giữ hệ thống chạy trong một giờ đông người. Màn này dạy việc thứ hai của người vận hành: biết hệ thống hỏng **trước khi người dùng kêu**, mà không bị báo động giả đánh thức lúc 3 giờ sáng.
- Ngày 13 của khoá có nói SLO và quan sát hệ thống, nhưng chưa có màn chơi nào.
- Màn chạy bằng mô phỏng có seed, không tốn lời gọi AI, nên ai cũng chơi trọn được.

## 2. Mục tiêu học

1. **Báo theo triệu chứng người dùng thấy:** độ trễ và chất lượng câu trả lời, không chỉ lỗi máy chủ.
2. **Chất lượng là một metric.** Tỉ lệ trợ lý trả lời "không tìm thấy trong quy chế" nhảy vọt sau một lần nạp dữ liệu thì không có lỗi 5xx nào báo cả.
3. **Cửa sổ và thời gian giữ đổi báo động giả lấy độ trễ phát hiện.** Cửa sổ 5 phút không giữ thì kêu ầm vì nhiễu; cửa sổ 1 ngày thì im nhưng biết muộn.
4. **So với nền bắt được rò rỉ chậm mà ngưỡng tĩnh bỏ lỡ.** Nền là cùng giờ đó của 7 ngày trước.
5. **Nhãn metric có giá:**
   - thêm nhãn `user_id` làm số chuỗi metric nổ ra, nên hoá đơn giám sát tăng vọt;
   - đồng thời đưa định danh người dùng vào kho metric (PII).

**Hiểu lầm nhắm tới:**
- "Không có lỗi 500 là hệ thống ổn."
- "Càng nhiều báo động càng an toàn."
- "Đặt ngưỡng 4 giây là đủ cho độ trễ."

## 3. Mồi truyện

Sáng thứ Hai, cô Thục đặt lên bàn một xấp in: 14 ngày số liệu giám sát của trợ lý tra cứu quy chế. Trong 14 ngày đó có ba chuyện không ai báo kịp:
- độ trễ phình dần;
- trợ lý bỗng từ chối nhiều sau một lần nạp quy chế mới;
- hoá đơn giám sát cuối tháng tăng gấp mấy lần.

> Cô Thục: "Máy không hỏng lúc nó sập. Máy hỏng từ lúc nó bắt đầu chậm mà không ai biết."

Người chơi ghép luật báo động từ menu, rồi "phát lại" 14 ngày xem luật nào kêu, lúc nào.

## 4. Mô hình (mô phỏng có seed, thuần, ở client)

Hàm `telemetry(seed) → Series` sinh 14 ngày, mỗi điểm 5 phút (4.032 điểm mỗi metric), bắt đầu thứ Hai 00:00. Mọi số đều tất định theo seed.

| Metric | Nền | Nhiễu và mẫu hình | Đơn vị |
|---|---|---|---|
| `luot_hoi` (lượt hỏi) | Theo giờ học: đỉnh 9–11, 14–16, 19–22; đêm gần 0; cuối tuần còn khoảng 40 % | Poisson | lượt / 5 phút |
| `p95_ms` (P95 thời gian trả lời) | Khoảng 2.800 ms trên đêm mẫu. Sửa 2026-12-02: mỗi đêm khác có mức nền riêng (2.300–3.300 ms), như hệ thống thật khác nhau giữa các giai đoạn và dịch vụ | Lognormal; cộng lúc đông 15 % trên đêm mẫu, 10–25 % tuỳ đêm; tăng chậm khoảng 0,6 % mỗi ngày; đêm ít mẫu nên nhiễu to | ms |
| `tu_choi` (tỉ lệ từ chối) | Khoảng 6 % | Nhị thức theo lượt hỏi (đêm ít lượt nên dao động mạnh) | % |
| `loi_5xx` | Khoảng 0,5 % | Thỉnh thoảng một điểm vọt 3–8 % (provider chập chờn, tự hết sau 5–10 phút): mồi báo động giả | % |
| `so_chuoi` (số chuỗi metric) | Khoảng 1.200 | Phẳng, ± vài chục | chuỗi |

**Ba sự cố** (giờ và độ lớn trên seed mẫu; seed ẩn lệch thời điểm và độ lớn trong một khoảng):

| Mã | Sự cố | Hình dạng | Bắt tốt bằng |
|---|---|---|---|
| A | Độ trễ phình dần (chỉ mục lớn dần) | Từ ngày 3 10:00, `p95_ms` tăng tuyến tính tới +60 % ở ngày 7, sau đó giữ nguyên tới khi sửa ở ngày 8 18:00 | So với nền, cửa sổ 1 giờ có giữ |
| B | Từ chối nhảy vọt sau nạp dữ liệu | Ngày 9 14:00, `tu_choi` 6 % → khoảng 18 %; rollback ngày 10 10:00 | Ngưỡng tĩnh trên `tu_choi`, cửa sổ 1 giờ |
| C | Nhãn `user_id` làm nổ số chuỗi | Ngày 11 08:00 deploy: `so_chuoi` 1.200 → khoảng 9.000, giữ đến hết 14 ngày | Ngưỡng tĩnh trên `so_chuoi` |

**Luật báo động:** người chơi có tối đa 4 luật, mỗi luật chọn từ menu.

| Trường | Giá trị |
|---|---|
| Metric | 5 metric ở bảng trên |
| Kiểu | `nguong` (giá trị > X), hoặc `so_voi_nen` (giá trị / nền > k, với nền là trung vị cùng giờ của 7 ngày trước; 7 ngày đầu dùng trung vị cùng giờ của các ngày đã có; sửa 2026-12-02: chỉ lấy những ngày mà cửa sổ ở giờ đó đã đủ dài, nên luật cửa sổ 1 ngày có nền đầu tiên lúc 23:55 ngày 2, và im khi chưa có nền) |
| Cửa sổ | 5 phút, 1 giờ, 6 giờ, 1 ngày (trung bình trượt; với `tu_choi` và `loi_5xx` thì tính theo tổng lượt) |
| Giữ | 0, 15 phút, 1 giờ (điều kiện phải đúng liên tục chừng đó mới kêu) |
| Ngưỡng | Thanh kéo theo từng metric và kiểu; miền chốt ở Task 2 |

**Đợt báo động:** các điểm kêu liền nhau, nghỉ dưới 1 giờ, gộp thành một đợt.

**Chấm một đêm:**
- *Bắt được* sự cố X khi có một đợt bắt đầu trong [lúc X bắt đầu, lúc X kết thúc].
- *Thời gian phát hiện* (TTD) = lúc đợt đầu tiên bắt đầu trừ lúc X bắt đầu.
- *Báo động giả* là một đợt không chồng lên sự cố nào. Có cộng 2 giờ ân hạn sau khi sự cố kết thúc.
- *Xét theo lúc bắt đầu* (sửa 2026-12-02): một đợt không phải báo động giả chỉ khi nó bắt đầu trong một sự cố cùng metric, hoặc trong 2 giờ ân hạn sau đó. Một đợt đã kêu từ trước khi sự cố bắt đầu, kể cả một luật kêu liền 14 ngày, vẫn là báo động giả dù nó chồng lên sự cố.
- *Theo metric* (sửa 2026-12-02): một đợt chỉ bắt được sự cố X khi luật của nó nhìn đúng metric của X (A: `p95_ms`, B: `tu_choi`, C: `so_chuoi`, D: `loi_5xx`), và báo động giả cũng xét theo metric của luật. Một luật nhiễu trên metric khác tình cờ kêu giữa lúc sự cố diễn ra thì không tính là bắt được.

## 5. Sao (chấm trên 3 seed ẩn, chỉ hiện tổng; sao 2 và 3 chỉ tính khi có sao 1)

| Sao | Điều kiện trên cả 3 đêm ẩn |
|---|---|
| 1 | Bắt được cả A, B, C |
| 2 | TTD trung bình của ba sự cố ≤ 6 giờ (chốt ở cổng hiệu chỉnh; A là sự cố chậm nên kéo trung bình). Sửa 2026-12-02: đồng thời mỗi sự cố còn có hạn riêng theo cột "bắt tốt bằng": A ≤ 16 giờ, B ≤ 2 giờ, C ≤ 1 giờ, D ≤ 2 giờ. Hạn riêng chặn bộ luật toàn cửa sổ 1 ngày: ngưỡng sát nền vẫn thấy bước nhảy của B và C trong vài giờ, nhưng không trong 2 giờ |
| 3 | Không quá 1 báo động giả trong 14 ngày |

**Cấu hình ngây thơ phải trượt** (cổng hiệu chỉnh: mỗi cấu hình trượt đúng sao và đúng lý do):

| Mã | Cấu hình | Trượt vì |
|---|---|---|
| CR-N1 | Một luật: `p95_ms` > 4.000 ms, 5 phút, không giữ | Bắt A muộn hoặc không bắt; bỏ lỡ B và C → trượt sao 1 |
| CR-N2 | Một luật: `loi_5xx` > 2 %, 5 phút, không giữ | Không bắt sự cố nào; kêu vì provider chập chờn → trượt sao 1 |
| CR-N3 | Đủ ba luật đúng metric, nhưng 5 phút, không giữ, ngưỡng sát nền (sửa 2026-12-02: P95 so với nền > 1,15; `tu_choi` > 11 %; `so_chuoi` > 1.300) | Bắt đủ nhưng kêu giả vì nhiễu đêm → trượt sao 3 |
| CR-N4 | Đủ ba luật đúng metric, cửa sổ 1 ngày | Bắt đủ nhưng biết muộn → trượt sao 2 |
| CR-N5 | Không có luật trên `tu_choi` | Bỏ lỡ B ("không có lỗi 500 là ổn") → trượt sao 1 |

**Lời giải mẫu** (chốt ở cổng hiệu chỉnh, sửa 2026-12-02):
- `p95_ms` so với nền > 1,10, cửa sổ 1 giờ, giữ 1 giờ (hệ số 1,25 ban đầu bắt A muộn 27–34 giờ trên các đêm ẩn nên mất sao 2);
- `tu_choi` > 12 %, cửa sổ 1 giờ, giữ 15 phút;
- `so_chuoi` > 3.000, cửa sổ 5 phút, giữ 15 phút;
- `loi_5xx` > 3 %, cửa sổ 1 giờ, giữ 15 phút (luật thứ tư, để bắt sự cố D của bài biến thể; cửa sổ 1 giờ có giữ không kêu vì provider chập chờn).

## 6. Giao diện (dùng lại khung và cách vẽ của Giờ cao điểm)

**Trên trang, theo thứ tự:**
1. Tem "Mô phỏng" và lời mở của cô Thục.
2. **Bộ dựng luật:** tối đa 4 thẻ luật, mỗi thẻ là một menu và thanh kéo gốc (`<input type="range">`). Có nút "Thêm luật" và "Bỏ luật".
3. **Biểu đồ d3:**
   - 5 dải thời gian xếp chồng, mỗi dải một metric, dùng chung trục 14 ngày;
   - mỗi luật vẽ thành một vạch ngưỡng hoặc đường nền nhân k trên đúng dải của nó;
   - đợt báo động là dấu ở dải trên cùng.
4. **Kết quả lên ngay** khi sửa luật: số đợt báo động trên đêm mẫu và thời điểm của chúng.
   - Vùng sự cố **chỉ tô sau lần chấm đầu**, vì tự tìm ra sự cố là một phần bài.
   - Chỉ tô vùng của đêm mẫu, không bao giờ tô đêm ẩn.

**Bảng chính ở 375 px:** mỗi ngày một hàng. Cột gồm lượt hỏi, P95 lớn nhất, tỉ lệ từ chối lớn nhất, lỗi 5xx lớn nhất, số chuỗi và số đợt báo động. Ở màn hẹp biểu đồ là lớp phủ mở thêm, như Giờ cao điểm.

**Chấm và các phần sau chấm** dùng lại thang gợi ý, cổng gợi ý 3, bài biến thể (một seed có thêm một sự cố thứ tư: tỉ lệ 5xx tăng thật kéo dài 3 giờ) và Lật mặt sau.

**Chẩn đoán điền số theo giọng cô Thục** (sửa 2026-12-02: chấm theo metric nên mỗi câu nêu metric; câu "còn chậm" nói "bắt đầu kêu" và nêu hạn riêng của sự cố; đây là các câu đã xây):
- "Sự cố {X} bắt đầu {lúc}, luật đầu tiên trên {metric} bắt đầu kêu sau {t}, quá hạn {hạn} của sự cố này." (hoặc "…, trong hạn {hạn} của sự cố này nhưng kéo trung bình quá 6 giờ.")
- "Sự cố {X} bắt đầu {lúc} mà chưa luật nào trên {metric} bắt đầu kêu trong lúc nó diễn ra."
- "{n} đợt báo động không ứng với sự cố nào trên đúng metric của nó; {m} đợt rơi vào ban đêm, khi ít lượt hỏi."
- "Không luật nào nhìn vào tỉ lệ từ chối; trong sự cố B, trợ lý từ chối gấp {r} lần so với ngày trước đó, mà lỗi 5xx vẫn chỉ {e} %."
- "Số chuỗi metric tăng từ {a} lên {b} trong 5 phút: nhãn mới có bao nhiêu giá trị?"
- Có luật trên lượt hỏi: "Lượt hỏi là tải, không phải triệu chứng: luật trên lượt hỏi không bắt được sự cố nào ở đây."

**Gợi ý:**
1. "Sự cố nào người dùng thấy mà máy chủ không báo lỗi?"
2. Bảng tô đậm cột tỉ lệ từ chối và số chuỗi.
3. Lời giải mẫu, đi qua cổng gợi ý 3: chỉ ba luật cho A, B, C (sửa 2026-12-02); luật 5xx để bài biến thể tự tìm.

**Lật mặt sau:**
- báo động nhiều cửa sổ theo tốc độ đốt ngân sách SLO (Google SRE workbook): ví dụ cửa sổ 1 giờ và 5 phút với hệ số 14,4;
- báo theo triệu chứng, không theo nguyên nhân;
- giới hạn số giá trị của nhãn và không đặt định danh người dùng làm nhãn metric (PII);
- lượt hỏi là tải, không phải triệu chứng (sửa 2026-12-02);
- hiện trạng thật của V-Game (đã xây, sửa 2026-12-02: V-Game chưa có luật báo động nào như trong màn này, và không nơi nào theo dõi tỉ lệ từ chối hay số chuỗi metric. API không xuất metric (backend không dùng thư viện metric nào); nó ghi log lên Render, mỗi yêu cầu một dòng (uvicorn, start command không tắt access log) và mỗi lượt chạy một dòng đếm lời gọi Gemini (logger `vgame` ở mức INFO, `main.py`), cùng cảnh báo và lỗi, nhưng không có gì tự đọc chúng. Tab Metrics của Render được xem bằng tay. Gần một báo động nhất là email cảnh báo của Render (nếu bật trong Notifications), smoke test 07:00 mỗi sáng và monitor UptimeRobot tuỳ chọn. Ghi chú: engine-v0.2 §14 ("uvicorn chỉ hiện WARNING trở lên") đã cũ so với `_show_app_logs`.).

Câu về hiện trạng V-Game phải đúng với code: builder đọc `docs/design/engine-v0.2.md` và `docs/deploy.md`, không đoán.

## 7. Quyết định của builder

1. **Mã màn** `ops-control-room`, thứ tự 2 trong khu `operations`, loại `simulation`, 0 lời gọi.
   - Mở cùng lúc với màn 1, không khoá sau Giờ cao điểm.
   - Có trong `SIM_LEVELS` và trong dữ liệu khu đóng sẵn, để mở được khi API ngủ.
2. **Code nằm trong `features/ops/`**, chia thư mục con `control/` cho phần riêng.
   - Dùng lại `rng.ts`, `ladder.ts`, khung trang, storage pattern, `Hints` và `GradePanel`. Chỗ nào cần thì tổng quát hoá, nhưng không đổi hành vi của Giờ cao điểm.
   - Cả khu vẫn nằm trong một chunk tải lười hoặc chunk anh em, cùng ngân sách ops ≤ 60 kB. Nếu vượt thì tách chunk theo màn và giữ mỗi chunk ≤ 60 kB.
3. **Không có metric burn rate trong menu.** Nó chỉ nằm ở Lật mặt sau, để menu vừa sức trong 10 phút.
4. **Cô Thục là giọng của màn.** Ba lượt thoại cũ về báo động và PII được viết lại cho đúng màn này, theo luật npc-cast.
5. **Lưu trữ** ở `vg.ops.v1.ops-control-room`. Máy chiếu không ghi, không đọc dữ liệu người học, và ẩn gợi ý.
6. **Hiệu năng:**
   - sinh 14 ngày dữ liệu và đánh giá 4 luật mất dưới 30 ms mỗi lần (4.032 điểm × 5 metric);
   - biểu đồ gộp điểm theo giờ khi vẽ, để không quá vài nghìn nút SVG.

## 8. Kiểm chứng

**Đơn vị:**
- `telemetry` tất định theo seed.
- Cổng hiệu chỉnh: lời giải mẫu đạt 3 sao trên 3 seed ẩn và seed biến thể; CR-N1…N5 trượt đúng sao và đúng lý do.
- Gộp đợt báo động, tính TTD, đếm báo động giả có ân hạn.
- Biên: cửa sổ 1 ngày ở đầu chuỗi, và luật so với nền trong 7 ngày đầu.

**Giao diện:**
- Thêm, bỏ và sửa luật; kết quả lên ngay.
- Vùng sự cố chỉ hiện sau lần chấm đầu.
- Ở 375 px và 1280 px không cuộn ngang; axe sạch.
- Không có `style` nội tuyến.
- Máy chiếu không ghi dữ liệu.

**Ngân sách:** `/play` không tăng quá 0,5 kB; workbench không tăng; chunk ops vẫn ≤ 60 kB.

**Mutation:** mỗi test mới phải bắt được lỗi khi cố tình làm hỏng code.
