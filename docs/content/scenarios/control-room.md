> **Trạng thái:** kịch bản v0.1 (2026-12-02), ~~đang xây~~ **đã xây 2026-12-02**: mã màn, mục trong `zones.json`, bản đóng sẵn của khu, trang, mô phỏng, bộ chấm, gợi ý, Lật mặt sau và lời của cô Thục đều đã có, làm theo [đặc tả Phòng điều khiển](../../superpowers/specs/2026-12-02-ops-control-room-design.md) (bản đầy đủ, có cả quyết định của builder và kiểm chứng). Chủ dự án đã giao builder tự chọn cách làm, nên mọi điểm ở đây là quyết định của builder; chủ dự án có thể đổi. Phác thảo gốc ở [rush-hour.md §10](rush-hour.md#10-level-thứ-hai-của-khu-phòng-điều-khiển-đã-xây-2026-12-02). Các con số ghi "chốt ở cổng hiệu chỉnh" chưa phải số cuối.
> **Nguồn:** Ngày 13 (SLO, quan sát hệ thống); báo động nhiều cửa sổ theo tốc độ đốt ngân sách SLO (Google SRE workbook, chỉ ở Lật mặt sau); [rush-hour.md](rush-hour.md) (khung màn mô phỏng); [npc-cast.md](npc-cast.md) (cô Thục: báo động, chi phí, nhãn metric và PII).
> **Liên quan:** [Nhân vật](npc-cast.md) (cô Thục) · [Giờ cao điểm](rush-hour.md) (màn thứ nhất của khu)

# Trạm vận hành · Phòng điều khiển

**Tem ở tiêu đề level:** "Mô phỏng". Level không gọi AI: mọi con số đến từ một mô phỏng có seed chạy trong trình duyệt. Sao vẫn tất định.

**Vì sao level này đáng làm:** Giờ cao điểm dạy giữ hệ thống chạy trong một giờ đông người. Phòng điều khiển dạy việc thứ hai của người vận hành: biết hệ thống hỏng **trước khi người dùng kêu**, mà không bị báo động giả đánh thức lúc 3 giờ sáng. Ngày 13 của khoá có nói SLO và quan sát hệ thống, nhưng chưa có màn chơi nào.

## 1. Metadata

| Trường | Giá trị |
|---|---|
| Mã level | `ops-control-room`, loại `simulation` (chạy ở client), thứ tự 2 trong khu `operations` |
| Nơi chốn | Trạm vận hành: một xấp giấy in số liệu trên bàn, màn hình giám sát |
| NPC | Cô Thục, trực vận hành |
| Mở khi | Mở ngay cùng Giờ cao điểm, không khoá sau màn 1 |
| Thời lượng | 10 phút |
| Lời gọi | 0 |
| Lưu trữ | `vg.ops.v1.ops-control-room`; chế độ máy chiếu không ghi, không đọc dữ liệu người học, ẩn gợi ý |

## 2. Mục tiêu học

1. **Báo theo triệu chứng người dùng thấy:** độ trễ và chất lượng câu trả lời, không chỉ lỗi máy chủ.
2. **Chất lượng là một metric.** Tỉ lệ trợ lý trả lời "không tìm thấy trong quy chế" nhảy vọt sau một lần nạp dữ liệu thì không có lỗi 5xx nào báo cả.
3. **Cửa sổ và thời gian giữ đổi báo động giả lấy độ trễ phát hiện.** Cửa sổ 5 phút không giữ thì kêu ầm vì nhiễu; cửa sổ 1 ngày thì im nhưng biết muộn.
4. **So với nền bắt được rò rỉ chậm mà ngưỡng tĩnh bỏ lỡ.** Nền là cùng giờ đó của 7 ngày trước.
5. **Nhãn metric có giá:** thêm nhãn `user_id` làm số chuỗi metric nổ ra, nên hoá đơn giám sát tăng vọt; đồng thời đưa định danh người dùng vào kho metric (PII).

**Hiểu lầm nhắm tới:** "không có lỗi 500 là hệ thống ổn"; "càng nhiều báo động càng an toàn"; "đặt ngưỡng 4 giây là đủ cho độ trễ".

## 3. Mồi truyện

Sáng thứ Hai, cô Thục đặt lên bàn một xấp in: 14 ngày số liệu giám sát của trợ lý tra cứu quy chế. Trong 14 ngày đó có ba chuyện không ai báo kịp: độ trễ phình dần; trợ lý bỗng từ chối nhiều sau một lần nạp quy chế mới; hoá đơn giám sát cuối tháng tăng gấp mấy lần.

- Cô Thục: "Máy không hỏng lúc nó sập. Máy hỏng từ lúc nó bắt đầu chậm mà không ai biết."

Người chơi ghép luật báo động từ menu, rồi "phát lại" 14 ngày xem luật nào kêu, lúc nào.

## 4. Mô hình mô phỏng

Hàm thuần `telemetry(seed) → Series` sinh 14 ngày, mỗi điểm 5 phút (4.032 điểm mỗi metric), bắt đầu thứ Hai 00:00. Mọi số đều tất định theo seed; cùng seed luôn cho cùng kết quả. Sinh 14 ngày và đánh giá 4 luật mất dưới 30 ms ở client.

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
| Ngưỡng | Thanh kéo theo từng metric và kiểu; miền chốt ở cổng hiệu chỉnh |

Burn rate không có trong menu: nó chỉ nằm ở Lật mặt sau, để menu vừa sức trong 10 phút.

**Đợt báo động:** các điểm kêu liền nhau, nghỉ dưới 1 giờ, gộp thành một đợt.

**Chấm một đêm:**
- *Bắt được* sự cố X khi có một đợt bắt đầu trong [lúc X bắt đầu, lúc X kết thúc].
- *Thời gian phát hiện* (TTD) = lúc đợt đầu tiên bắt đầu trừ lúc X bắt đầu.
- *Báo động giả* là một đợt không chồng lên sự cố nào, có cộng 2 giờ ân hạn sau khi sự cố kết thúc.
- *Xét theo lúc bắt đầu* (sửa 2026-12-02): một đợt không phải báo động giả chỉ khi nó bắt đầu trong một sự cố cùng metric, hoặc trong 2 giờ ân hạn sau đó. Một đợt đã kêu từ trước khi sự cố bắt đầu, kể cả một luật kêu liền 14 ngày, vẫn là báo động giả dù nó chồng lên sự cố.
- *Theo metric* (sửa 2026-12-02): một đợt chỉ bắt được sự cố X khi luật của nó nhìn đúng metric của X (A: `p95_ms`, B: `tu_choi`, C: `so_chuoi`, D: `loi_5xx`), và báo động giả cũng xét theo metric của luật. Một luật nhiễu trên metric khác tình cờ kêu giữa lúc sự cố diễn ra thì không tính là bắt được.

## 5. Chấm và sao

Người chơi nghịch trên **seed mẫu**. Sao chấm trên **3 seed ẩn**, chỉ hiện tổng (như Giờ cao điểm): cấu hình không chỉ khớp một kịch bản. Sao 2 và 3 chỉ tính khi có sao 1.

| Sao | Điều kiện trên cả 3 đêm ẩn |
|---|---|
| 1 | Bắt được cả A, B, C |
| 2 | TTD trung bình của ba sự cố ≤ 6 giờ (chốt ở cổng hiệu chỉnh; A là sự cố chậm nên kéo trung bình). Sửa 2026-12-02: đồng thời mỗi sự cố còn có hạn riêng theo cột "bắt tốt bằng": A ≤ 16 giờ, B ≤ 2 giờ, C ≤ 1 giờ, D ≤ 2 giờ. Hạn riêng chặn bộ luật toàn cửa sổ 1 ngày: ngưỡng sát nền vẫn thấy bước nhảy của B và C trong vài giờ, nhưng không trong 2 giờ |
| 3 | Không quá 1 báo động giả trong 14 ngày |

**Cấu hình ngây thơ phải trượt** (cổng hiệu chỉnh: mỗi cấu hình trượt đúng sao và đúng lý do):

| Mã | Cấu hình | Trượt vì |
|---|---|---|
| CR-N1 | Một luật: `p95_ms` > 4.000 ms, 5 phút, không giữ | Bắt A muộn hoặc không bắt; bỏ lỡ B và C: trượt sao 1 |
| CR-N2 | Một luật: `loi_5xx` > 2 %, 5 phút, không giữ | Không bắt sự cố nào; kêu vì provider chập chờn: trượt sao 1 |
| CR-N3 | Đủ ba luật đúng metric, nhưng 5 phút, không giữ, ngưỡng sát nền (sửa 2026-12-02: P95 so với nền > 1,15; `tu_choi` > 11 %; `so_chuoi` > 1.300) | Bắt đủ nhưng kêu giả vì nhiễu đêm: trượt sao 3 |
| CR-N4 | Đủ ba luật đúng metric, cửa sổ 1 ngày | Bắt đủ nhưng biết muộn: trượt sao 2 |
| CR-N5 | Không có luật trên `tu_choi` | Bỏ lỡ B ("không có lỗi 500 là ổn"): trượt sao 1 |

**Lời giải mẫu** (chốt ở cổng hiệu chỉnh, sửa 2026-12-02):
- `p95_ms` so với nền > 1,10, cửa sổ 1 giờ, giữ 1 giờ (hệ số 1,25 ban đầu bắt A muộn 27–34 giờ trên các đêm ẩn nên mất sao 2);
- `tu_choi` > 12 %, cửa sổ 1 giờ, giữ 15 phút;
- `so_chuoi` > 3.000, cửa sổ 5 phút, giữ 15 phút;
- `loi_5xx` > 3 %, cửa sổ 1 giờ, giữ 15 phút (luật thứ tư, để bắt sự cố D của bài biến thể; cửa sổ 1 giờ có giữ không kêu vì provider chập chờn).

Cổng hiệu chỉnh cũng tìm trong lưới cấu hình hợp lý xem có cấu hình rẻ nào đạt 3 sao mà phạm một bài học ở mục 2 (ví dụ một luật cửa sổ rất lớn cho mỗi metric, hay ngưỡng đặt đúng mức sự cố đã thấy ở seed mẫu), và báo lại.

## 6. Giao diện

Dùng lại khung và cách vẽ của Giờ cao điểm.

**Trên trang, theo thứ tự:**
1. Tem "Mô phỏng" và lời mở của cô Thục.
2. **Bộ dựng luật:** tối đa 4 thẻ luật, mỗi thẻ là các menu và thanh kéo gốc (`<input type="range">`), mỗi ô có nhãn nhìn thấy. Có nút "Thêm luật" và "Bỏ luật".
3. **Biểu đồ d3:** 5 dải thời gian xếp chồng, mỗi dải một metric, dùng chung trục 14 ngày. Mỗi luật vẽ thành một vạch ngưỡng hoặc đường nền nhân k trên đúng dải của nó. Đợt báo động là dấu ở dải trên cùng. Biểu đồ gộp điểm theo giờ khi vẽ, để không quá vài nghìn nút SVG.
4. **Kết quả lên ngay** khi sửa luật: số đợt báo động trên đêm mẫu và thời điểm của chúng.
   - Vùng sự cố **chỉ tô sau lần chấm đầu**, vì tự tìm ra sự cố là một phần bài.
   - Chỉ tô vùng của đêm mẫu, không bao giờ tô đêm ẩn.

**Bảng chính ở 375 px** (bảng là giao diện chính, hình là lớp phủ, theo [luật trực quan](../../design/frontend-architecture.md#8-trực-quan-hoá-luật-chốt-2026-10-08)): mỗi ngày một hàng. Cột gồm lượt hỏi, P95 lớn nhất, tỉ lệ từ chối lớn nhất, lỗi 5xx lớn nhất, số chuỗi và số đợt báo động. Ở màn hẹp biểu đồ là lớp phủ mở thêm. Bảng mang đủ mọi con số mà biểu đồ cho thấy.

**Chấm và các phần sau chấm** dùng lại thang gợi ý, cổng gợi ý 3, bài biến thể (một seed có thêm một sự cố thứ tư: tỉ lệ 5xx tăng thật kéo dài 3 giờ) và Lật mặt sau của Giờ cao điểm.

**Chẩn đoán điền số theo giọng cô Thục** (mỗi câu là mẫu điền số từ mô phỏng):

Sửa 2026-12-02: chấm theo metric, nên mỗi câu nêu metric của nó; câu "còn chậm" nói "bắt đầu kêu" và nêu hạn riêng của sự cố, để người đọc thấy vì sao sự cố đó được nêu tên. Các câu dưới đây là câu đã xây.

| Tình huống | Cô Thục nói |
|---|---|
| Đã bắt, còn chậm (quá hạn riêng) | "Sự cố {X} bắt đầu {lúc}, luật đầu tiên trên {metric} bắt đầu kêu sau {t}, quá hạn {hạn} của sự cố này." |
| Đã bắt, trong hạn riêng nhưng trung bình quá 6 giờ | "Sự cố {X} bắt đầu {lúc}, luật đầu tiên trên {metric} bắt đầu kêu sau {t}, trong hạn {hạn} của sự cố này nhưng kéo trung bình quá 6 giờ." |
| Bỏ lỡ | "Sự cố {X} bắt đầu {lúc} mà chưa luật nào trên {metric} bắt đầu kêu trong lúc nó diễn ra." |
| Báo động giả | "{n} đợt báo động không ứng với sự cố nào trên đúng metric của nó; {m} đợt rơi vào ban đêm, khi ít lượt hỏi." |
| Không nhìn tỉ lệ từ chối | "Không luật nào nhìn vào tỉ lệ từ chối; trong sự cố B, trợ lý từ chối gấp {r} lần so với ngày trước đó, mà lỗi 5xx vẫn chỉ {e} %." |
| Số chuỗi nổ | "Số chuỗi metric tăng từ {a} lên {b} trong 5 phút: nhãn mới có bao nhiêu giá trị?" |
| Có luật trên lượt hỏi (sửa 2026-12-02) | "Lượt hỏi là tải, không phải triệu chứng: luật trên lượt hỏi không bắt được sự cố nào ở đây." |

**Gợi ý** (thang N16 như Giờ cao điểm; gợi ý 3 đưa lời giải nên đi qua cổng gợi ý 3 ở [overview §4](overview.md#4-các-luật-dùng-chung-cho-mọi-kịch-bản) luật 5):
1. "Sự cố nào người dùng thấy mà máy chủ không báo lỗi?"
2. Bảng tô đậm cột tỉ lệ từ chối và số chuỗi.
3. Lời giải mẫu: ba luật đầu của lời giải mẫu §5, cho A, B, C (sửa 2026-12-02). Luật 5xx không nằm trong gợi ý: bắt sự cố D là việc của bài biến thể, tự làm không gợi ý.

**Lật mặt sau: Ngoài đời thật:**
- Báo động nhiều cửa sổ theo tốc độ đốt ngân sách SLO (Google SRE workbook): ví dụ cửa sổ 1 giờ và 5 phút với hệ số 14,4.
- Báo theo triệu chứng, không theo nguyên nhân.
- Giới hạn số giá trị của nhãn và không đặt định danh người dùng làm nhãn metric (PII).
- Hiện trạng thật của V-Game: câu này phải đúng với code, nên builder đọc [engine-v0.2](../../design/engine-v0.2.md) và [deploy.md](../../deploy.md), không đoán. Đã xây (sửa 2026-12-02): V-Game chưa có luật báo động nào như trong màn này, và không nơi nào theo dõi tỉ lệ từ chối hay số chuỗi metric. API không xuất metric (backend không dùng thư viện metric nào); nó ghi log lên Render, mỗi yêu cầu một dòng (uvicorn, start command không tắt access log) và mỗi lượt chạy một dòng đếm lời gọi Gemini (logger `vgame` ở mức INFO, `main.py`), cùng cảnh báo và lỗi, nhưng không có gì tự đọc chúng. Tab Metrics của Render được xem bằng tay. Gần một báo động nhất là email cảnh báo của Render (nếu bật trong Notifications), smoke test 07:00 mỗi sáng và monitor UptimeRobot tuỳ chọn. Ghi chú: engine-v0.2 §14 ("uvicorn chỉ hiện WARNING trở lên") đã cũ so với `_show_app_logs`.
- Lượt hỏi là tải, không phải triệu chứng: luật trên lượt hỏi không bắt được sự cố nào ở màn này (sửa 2026-12-02).

## 7. Kỹ thuật và kiểm chứng

- **`zones.json`** (`backend/src/vgame/content/data/zones.json`, nguồn duy nhất của nội dung khu): level `ops-control-room`, loại `simulation`, thứ tự 2. **Đã làm 2026-12-02**, cùng `SIM_LEVELS` và bản đóng sẵn của khu để mở được khi API ngủ (một bài test ghim hai bên bằng nhau).
- **Kỹ thuật:** `telemetry` và bộ chấm là hàm thuần trong frontend (`features/ops/control/`), có test đơn vị: tất định theo seed; lời giải mẫu đạt 3 sao trên 3 seed ẩn và seed biến thể; CR-N1…N5 trượt đúng sao và đúng lý do; gộp đợt, TTD, ân hạn; biên (cửa sổ 1 ngày ở đầu chuỗi, luật so với nền trong 7 ngày đầu, 0 và 4 luật, một metric hai luật). Seed ẩn nằm trong mã client: chấp nhận được với một level luyện tập không dùng để thi.
- **Ngân sách:** `/play` không tăng quá 0,5 kB gzip; workbench không tăng; trang ops tải lười, mỗi chunk ≤ 60 kB gzip; chỉ `d3-scale`, `d3-shape`, `d3-array`.
- **Giao diện:** thêm, bỏ và sửa luật, kết quả lên ngay; vùng sự cố chỉ hiện sau lần chấm đầu; ở 375 px và 1280 px không cuộn ngang; axe sạch; không có `style` nội tuyến; máy chiếu không ghi dữ liệu.
- **Telemetry:** `control.open` → `rule.change{metric, kind, window, hold}` → `grade{s1, s2, s3}` → `backside.open`.
- **Lời chào của cô Thục:** ba lượt cũ về báo động và PII (ghi ở [npc-cast](npc-cast.md#cô-thục-operator-trực-trạm-vận-hành)) đã viết lại cho đúng màn này theo luật lời thoại và đưa lại (sửa 2026-12-02): lời chào thứ hai nhắc báo động; ba lượt khi khu mở dẫn tới cả hai phòng, nói về báo động ồn với rò rỉ chậm, và về nhãn metric mang mã người dùng. Bài test ghim từng ý (`npcs.test.ts`); luồng hub → Trạm vận hành → Phòng điều khiển có e2e trong `e2e/ops.spec.ts`.
