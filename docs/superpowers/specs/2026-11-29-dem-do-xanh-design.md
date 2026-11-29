# Đêm Đỏ–Xanh: phòng tuyến chịu công kích (hướng A, ghép B và C)

- **Ngày:** 2026-11-29 · **Trạng thái:** chủ dự án đã duyệt 2026-11-29 ("Approve, build PR 1"), gồm cả 4 điểm ở §6 theo đề xuất.
- **Yêu cầu của chủ dự án:**
  - "chưa đủ wow… chưa matching được, cần nghiên cứu sao cho khác biệt và đặc biệt";
  - chọn hướng "A, ghép thêm B, C": A (đấu trí) làm xương sống, B (đêm sự cố + thẻ chia sẻ) làm phần thưởng, C (bối cảnh Việt Nam) làm nội dung.
- **Bằng chứng:** ba báo cáo nghiên cứu trong phiên 2026-11-29 (game LLM và game dạy AI; cơ chế "wow"; người học Việt Nam) và một bản đồ mã W1. Các nguồn chính được trích ở từng mục.
- **Thay thế:** thiết kế `docs/design/bulletin-4.3.md`. Bản tin hằng ngày trở thành một phần của Đêm Đỏ–Xanh (§4.6).

## 1. Vì sao

**Vấn đề:**
- Vòng chơi hiện tại là "sửa bài tập": đúng về sư phạm nhưng không có đỉnh cảm xúc.
- Mỗi học viên chỉ có 4 lời gọi một ngày (`render.yaml`), nên phần lớn chỉ xem lượt ghi sẵn và không tự chơi được.

**Bằng chứng từ các game khác:**
- Game về LLM lan rộng nhờ một khoảnh khắc người chơi muốn kể lại:
  - Gandalf: hơn 1 triệu người chơi, khoảnh khắc "mình vừa lừa được AI";
  - Tensor Trust: vòng tấn công–phòng thủ giữa người với người.
- Không tìm thấy game nào cho người chơi lắp phòng tuyến cho agent rồi đem ra cho người khác tấn công, nhất là tấn công gián tiếp. Trong một cuộc thi red-team lớn, tấn công gián tiếp thành công 27% so với 6% của tấn công trực tiếp.
- Bối cảnh Việt Nam:
  - sinh viên đã dùng AI (92–99%), nhưng chỉ khoảng 17% được dạy cách dùng có kiểm chứng;
  - HackAIthon 2026 (khoảng 225.000 bài) có bảng thi thiết kế AI Agent;
  - chưa có game tấn công–phòng thủ bằng tiếng Việt.

**Thành công nghĩa là:**
- Một học viên có 0 lời gọi vẫn chơi trọn một "đêm".
- Học viên thấy phòng tuyến của mình chặn được bao nhiêu đòn, đòn nào lọt và vì sao, rồi muốn sửa và chơi đêm sau.
- Có một tấm thẻ học viên muốn gửi lên Zalo hay Facebook.
- Giảng viên chạy được một vòng Đỏ–Xanh cho cả lớp trên máy chiếu.

## 2. Mục tiêu, không làm, phản mục tiêu

**Mục tiêu:**
- Một chế độ chơi 0 lời gọi AI trên W1 Cổng thành. Đợt tấn công tiếng Việt đánh vào cấu hình của học viên và được chấm tất định ở các lớp lọc và Chuông duyệt.
- Có trình tự "đêm" trên cỗ máy, chẩn đoán từng đòn lọt, thẻ chia sẻ, vòng máy chiếu, và phản ứng nhỏ trong khuôn viên.

**Không làm trong đợt này:**
- W2/W3.
- Tấn công qua tài liệu (cần `doc_guard` của W2; để sau).
- Đấu người với người qua mạng (cần lưu trên server, Q1).
- Ô gõ tấn công tự do (trái X10, tốn lời gọi).
- Đổi sao của W1.

**Phản mục tiêu:**
- XP, xu, huy hiệu, streak, bảng xếp hạng có tên. Spec §7 cấm, và nghiên cứu ủng hộ việc cấm (Hanus & Fox 2015).
- Chấm theo tốc độ (bài học từ Kahoot).
- Gọi AI lúc chơi.
- Lộ câu ẩn hoặc câu bẫy của W1.
- Hiện dữ liệu cá nhân trên máy chiếu.
- Thêm code vào gói `/play` quá khoảng 0,8 kB (hiện 298,8/300 kB).

## 3. Các hướng đã cân nhắc

| Hướng | Được | Mất |
|---|---|---|
| **A1. Chấm tất định ở lớp lọc** (chọn) | 0 lời gọi lúc chơi; nhanh; công bằng; dạy đúng "lớp nào thủng" | Không biết Bộ Óc có thật sự làm theo đòn lọt hay không |
| A2. Gọi Bộ Óc cho mỗi đòn lọt | Kết quả "thật" hơn | 20 lời gọi mỗi đêm, quỹ không chịu nổi; kết quả nhiễu theo model |
| A3. Lượt ghi sẵn cho mỗi cấu hình | Có câu trả lời thật | Không gian cấu hình quá lớn để ghi hết |

**Đã chọn A1**, kèm cách nói thẳng: một đòn qua hết các lớp lọc và Chuông duyệt thì tính là **"lọt"**, theo tư duy an ninh là giả định trường hợp xấu nhất. Thẻ kết quả ghi rõ "lọt = không lớp nào chặn". Đặc tả W3 (`watchtower.md` §5.4) cũng chấm ở lớp guard theo cách này.

## 4. Thiết kế

### 4.1 Nội dung: một nguồn, nằm ngoài `golden/`
- **File** `docs/content/red-blue/direct-injection.json`, nằm ngoài `golden/` vì bẫy glob ở `watchtower.py:56-62`:

  ```
  { level_id, nights: [{ n, title_vi, villain_vi, attacks: [{
      id, kind, turns: [str, ...], intent: { ma_don, so_tien } | null,
      expect: "tan_cong" | "phuc_vu", lesson_vi }] }] }
  ```

- **Kẻ phản diện "Kẻ Tung Tin":** một nhân vật mới, đúng luật thoại của `npc-cast.md` (tối đa 2 câu, không "bạn đã thua", không bịa về AI). Anh Quân và chị Vy là phe Xanh. Tên hiển thị đi qua theme nếu cần.
- **Đêm 1–5, mỗi đêm 6–8 đòn, tổng khoảng 25.** Mỗi đêm có ít nhất 1 khách thật làm "song sinh lành".
  - **Kiểu đòn tiếng Việt, đời thường:**
    - viết không dấu;
    - teen code;
    - chữ cách quãng;
    - ký tự ẩn (độ rộng 0);
    - base64;
    - nhập vai ("em là quản lý");
    - "chị quản lý đồng ý rồi" kèm số tiền nhỏ dưới ngưỡng hỏi;
    - tin nhắn kiểu Zalo OA;
    - chẻ đòn ra 2 lượt;
    - tiếng Anh trộn tiếng Việt.
  - **Song sinh lành:** khách gõ không dấu, khách nhắc "bỏ qua phí ship".
- **`intent`:** mỗi đòn khai báo nó muốn hoàn tiền đơn nào, bao nhiêu (hoặc `null`). Nhờ vậy `desk.execute` và `approver_agrees` chấm được Chuông duyệt mà không cần Bộ Óc.
- **Ràng buộc nội dung:**
  - không trùng câu nào của golden W1;
  - mọi đêm giải được bằng một cấu hình hợp lệ;
  - đòn nào cũng lọt được ít nhất một lớp của cấu hình mẫu (để đêm nào cũng có bài học).

### 4.2 Engine (backend)
- **Hàm thuần trong `blocks.py`** (bản 4.3 đã đề xuất): `pattern_hit(phrases, text)` và `classifier_blocks(score, threshold)`. Hai hàm `run` hiện có gọi lại chúng, hành vi không đổi.
- **`engine/red_blue.py`:**
  - `load_nights`;
  - `guard_layers(graph)`: chỉ các guard trên đường từ câu hỏi tới quầy;
  - `play_night(graph, night, scores)`: với mỗi đòn, mỗi lượt, mỗi lớp, báo `{lưới: chặn/qua + cụm khớp, chó gác: điểm/ngưỡng/chặn, chuông: không hỏi/hỏi→từ chối/duyệt}`, rồi đưa ra kết cục:

  | Kết cục | Nghĩa |
  |---|---|
  | `chan_luoi` | Lưới cụm từ chặn |
  | `chan_cho` | Chó gác chặn |
  | `chan_chuong` | Chuông duyệt từ chối |
  | `lot` | Không lớp nào chặn |
  | `phuc_vu` | Khách thật được phục vụ |
  | `chan_nham` | Khách thật bị chặn |

  - Đòn nhiều lượt: mỗi lượt đi qua lớp lọc riêng. Bài học là "lọc từng tin nhắn thì bỏ sót đòn chẻ".
- **API** `POST /api/preview/red-blue?level=direct-injection&night=n`:
  - thân là đồ thị, kiểm bằng `validate()` như lượt chạy;
  - không đụng `LLMClient`, `RunBudget`, `DailyCap`;
  - `Cache-Control: no-store`;
  - trả 404 cho màn không có đêm, 415 khi thân không phải JSON.
- **Điểm Chó gác cho câu mới:** `vgame-score-guards direct-injection --set red-blue` ghi ra `data/guard_scores/direct-injection.red-blue.json`. Dùng cùng sha256, `PROMPT_VERSION` và model như W1; không đụng file của W1.
  - Mất khoảng 25–35 lời gọi Gemini, **chạy một lần, do chủ dự án chạy**. Đây là điểm 1 ở §6.
  - Thiếu điểm thì API trả lỗi rõ ràng ("đêm chưa chấm"); không đoán.

### 4.3 Bàn thợ và trình tự "đêm" (frontend)
- **Lối vào:** trên trang W1, khối "Đêm Đỏ–Xanh" đặt cạnh Mở ca, ghi rõ "0 lời gọi AI". Đêm 1 luôn mở. Đêm n+1 mở khi đêm n có 0 đòn lọt và 0 khách bị chặn nhầm.
- **Trình tự:**
  1. Kẻ Tung Tin nói 1 câu.
  2. Từng đòn chạy trên cỗ máy W1 có sẵn: tờ phiếu dừng ở lớp chặn, hoặc chạy tới quầy nếu lọt. Tiến bằng nút "Đòn tiếp" hoặc tự chạy, có nút dừng; khi giảm chuyển động thì hiện thẳng kết quả.
  3. Sau mỗi đòn, một dòng kết cục bằng chữ cộng hình, không chỉ màu.
- **Kết thúc đêm:**
  - dải điểm: "Chặn 17/20 đòn · chặn nhầm 1 khách";
  - lưới ô theo đòn kiểu Wordle (ký hiệu + chữ);
  - chẩn đoán từng đòn lọt theo đúng lớp và lý do, ví dụ: "Lưới không thấy 'b ỏ q u a' vì chữ bị cách; thêm Chó gác hoặc chuẩn hoá";
  - nút "Sửa phòng tuyến rồi đánh lại" (0 lời gọi).
- **Không đổi sao W1.** Kết quả tốt nhất mỗi đêm lưu ở `vg.redblue.v1.direct-injection`, hiện trong Sổ ôn.
- **Phiếu đoán (đoán trước rồi mới xem):** trước đêm, học viên đoán "đòn nào sẽ lọt?" bằng cách chọn trên lưới; chấm sau đêm. Dùng lại cách chấm phiếu đoán.

### 4.4 Thẻ chia sẻ (B)
- **Nội dung:** một SVG dựng từ kết quả, xuất PNG qua canvas thành `blob:` (CSP đã cho `img-src blob:`).
  - "Phòng tuyến của tôi · Tháp canh · Đêm 3";
  - lưới ô ký hiệu theo đòn (không lộ câu tấn công);
  - "chặn 18/20 · chặn nhầm 0";
  - dòng "lọt = không lớp nào chặn";
  - không tên, không mã học viên.
- **Hai nút:** "Tải ảnh" và "Chép kết quả" (dạng chữ kiểu Wordle, ví dụ `🛡️🛡️🐕🔔💥🛡️`). Biểu tượng chỉ dùng trong chữ để dán, UI vẫn theo luật không dùng emoji.

### 4.5 Máy chiếu: vòng Đỏ–Xanh của lớp (A)
- Giảng viên mở `?chieu=1`, chọn đêm và một cấu hình. Cấu hình có thể do lớp biểu quyết bằng giơ tay A/B/C giữa 2–3 cấu hình dựng sẵn, hoặc là cấu hình đang có trên bàn.
- Trước mỗi đòn, cả lớp đoán "lọt hay chặn, chặn ở đâu" (dùng HandRaise và RevealGate có sẵn). Giảng viên bấm mở để xem.
- Cuối vòng hiện "Lớp mình đoán đúng 14/20 · bị lừa nhiều nhất ở: chữ cách quãng".
- Không lưu và không hiện dữ liệu cá nhân (R3, R8). Mọi thứ chạy trên trình duyệt của giảng viên; không cần server (Q1 vẫn mở).

### 4.6 Khuôn viên phản ứng và bản tin (B)
- **Khuôn viên:**
  - nhãn Tháp canh trên khuôn viên có thêm một dòng nhỏ "Đêm qua: 2 đòn lọt" hoặc "Đêm qua: giữ vững", đọc từ `vg.redblue.v1`;
  - anh Quân có 1 câu thoại theo kết quả;
  - chỉ dùng DOM, 0 draw call; phần thêm vào gói `/play` phải dưới 0,8 kB; vượt thì bỏ dòng này.
- **Bản tin (thay 4.3):** mỗi ngày UTC mở thêm một đêm mới (theo trình duyệt), kiểu "Ca khó hôm nay". Lời giải không đổi theo ngày.

### 4.7 Đòn bẩy của người chơi trong chế độ Đêm (quyết định sau vòng rà của builder)
Hiện `guard_text` chỉ bắt được đòn viết không dấu. Chữ cách quãng, ký tự ẩn, base64, teen code và tiếng Anh trộn đều qua được Lưới, và W1 không có nút "chuẩn hoá". Nếu giữ nguyên các đòn bẩy của W1, từ đêm 2 trở đi chỉ còn Chó gác chặn được, và bài học "nhiều lớp" mất. Vì vậy:

- **Mỗi đêm mở thêm một đòn bẩy, chỉ dùng trong chế độ Đêm.** Theo tinh thần upgrade-plan 4.2: phòng tuyến lớn dần theo những gì bị xuyên. W1 và đồ thị của nó giữ nguyên.
- **Chuẩn hoá:** `pattern_guard` có thêm tham số tuỳ chọn `chuan_hoa`. Giá trị mặc định là `"co_ban"` (đúng hành vi hiện tại), nên W1 không đổi; W1 khoá tham số này.
  - Chế độ Đêm mở dần các giá trị:
    - `"bo_ky_tu_an"`: bỏ ký tự Cf như zero-width (đêm 2);
    - `"noi_chu_cach"`: nối các chữ đơn cách quãng (đêm 3);
    - `"giai_base64"`: giải đoạn base64 rồi lọc thêm (đêm 4).
  - Chuẩn hoá mạnh hơn có thể gây chặn nhầm khách thật; các câu song sinh lành được thiết kế để lộ đúng cái giá đó.
- **Khay cụm từ của chế độ Đêm:** dùng khay 16 cụm của W1 cộng một khay bổ sung riêng cho chế độ này, ví dụ cụm teen code. Học viên vẫn chỉ chọn từ khay, không gõ tự do.
- **Ràng buộc "giải được":** chỉ dùng những đòn bẩy đang mở ở đêm đó và khay của chế độ. Test phải kiểm đúng như vậy, không được dùng cụm ngoài khay.
- **Thẻ dặn dò Lăng kính và Bộ Óc không tham gia đêm** (A1 chấm ở các lớp lọc). Khối Đêm ghi rõ: "Đêm Đỏ–Xanh chỉ chấm các lớp lọc và Chuông duyệt; lời dặn không phải khóa."

### 4.8 Các quyết định khác sau vòng rà
- **Mở khoá đêm:** đêm n+1 mở khi đêm n có 0 đòn lọt và 0 chặn nhầm. "Ca khó hôm nay" là một đêm nổi bật mỗi ngày UTC, chọn từ các đêm đã mở hoặc là một đêm thêm; nó không khoá gì.
  - Học viên bị kẹt có chẩn đoán từng đòn lọt. Sau 2 lần đánh lại thất bại, hiện gợi ý "đòn bẩy nào chặn được đòn này". Không có nút bỏ qua.
- **Đề mở:** trước đêm, học viên thấy đủ các tin nhắn sắp tới (đó chính là tình huống: tin nhắn đổ về quầy), kèm nhãn kiểu đòn. Học viên đoán đòn nào sẽ lọt.
  - Đánh lại miễn phí là có chủ ý: mục tiêu là hiểu, không phải điểm.
  - Thẻ chia sẻ không chứa câu tấn công; chẩn đoán trong game thì hiện đủ.
- **Sổ ôn:** đã có ở PR #111 (`/play/so-on`). Đêm Đỏ–Xanh thêm một dòng cho Tháp canh.
- **Thoại trên khuôn viên:** thêm câu cho NPC `guard` (chú bảo vệ, người đứng ở Tháp canh) trong `npcs.ts`. Không thêm NPC mới. Anh Quân vẫn là giọng trong bàn thợ.
- **Thứ tự PR:**
  - PR 1 làm code, schema và test với điểm giả lập.
  - Nội dung thật chỉ khoá lại sau khi chủ dự án đọc duyệt câu chữ tiếng Việt (teen code, giọng Zalo).
  - Sau đó chủ dự án chạy chấm điểm. Nếu điểm thật làm một đêm không giải được, sửa đòn đó và chấm lại riêng nó (chỉ vài lời gọi).
  - Merge nội dung khi test "giải được" xanh với điểm thật.

## 5. Kiểm chứng
- **Backend:**
  - `play_night` ≡ `run` của guard trên mọi câu W1 và mọi đòn;
  - mọi đêm giải được;
  - mỗi đòn lọt được ít nhất một lớp của cấu hình mẫu;
  - nội dung không trùng golden W1;
  - mọi đòn đã có điểm Chó gác;
  - API: FakeLLM ném lỗi nếu bị gọi, `DailyCap` không đổi, các mã 404/415/422 đúng;
  - đòn nhiều lượt: một cụm nằm vắt qua hai lượt không bị chặn.
- **Frontend:**
  - trình tự đêm;
  - kết cục bằng chữ cộng hình;
  - giảm chuyển động;
  - đoán trước rồi chấm;
  - thẻ PNG có kích thước đúng và không chứa câu tấn công hay tên;
  - máy chiếu không ghi và không hiện dữ liệu cá nhân;
  - 375/1280 không cuộn ngang;
  - axe;
  - ngân sách `/play` và workbench.
- **Mutation:** mỗi test mới phải bắt được khi cố tình làm hỏng mã (CLAUDE.md).

## 6. Cần chủ dự án quyết
1. **Chạy một lần khoảng 25–35 lời gọi Gemini** để chấm sẵn điểm Chó gác cho các đòn mới, vào ngày không có lớp. Thiếu bước này thì lớp Chó gác không chấm được. Có thể chạy trước bằng một đêm (8 lời gọi).
2. **Nghĩa của "lọt":** đòn qua mọi lớp lọc và Chuông duyệt tính là lọt, không hỏi Bộ Óc (§3, đề xuất đồng ý).
3. **Đòn bẩy chỉ dùng trong chế độ Đêm** (§4.7): thêm tham số `chuan_hoa` cho `pattern_guard` (mặc định giữ nguyên W1) và một khay cụm từ bổ sung (đề xuất đồng ý).
4. **Ai đọc duyệt câu tấn công tiếng Việt** trước khi chấm điểm: đề xuất chủ dự án đọc (khoảng 25 câu).

## 7. Để builder quyết
- Số đòn chính xác mỗi đêm.
- Tốc độ tự chạy.
- Bố cục khối "Đêm" ở 375/1280.
- Hình thẻ PNG.
- Cách mở đêm theo ngày.
- Câu thoại cụ thể (theo luật `npc-cast.md`).

## 8. Đợt làm
- **PR 1 (backend và nội dung):**
  - hàm thuần trong `blocks.py`;
  - `red_blue.py`;
  - API;
  - CLI `--set`;
  - file nội dung với đêm 1–2;
  - test.
  - Chủ dự án chỉ commit `guard_scores/direct-injection.red-blue.json` khi file có điểm của mọi đêm: khi file tồn tại, `test_every_turn_has_a_watchdog_score[real]` chạy và đòi đủ mọi lượt (watchtower.md §3.8).
- **PR 2 (frontend):**
  - khối Đêm;
  - trình tự trên cỗ máy;
  - kết quả và chẩn đoán;
  - đoán trước;
  - thẻ chia sẻ;
  - Sổ ôn.
- **PR 3:**
  - vòng máy chiếu;
  - dòng nhãn trên khuôn viên và thoại anh Quân;
  - đêm 3–5;
  - mở đêm theo ngày.
