# Thư viện · Cổng nạp liệu: màn cho vai trò kỹ sư dữ liệu

- **Ngày:** 2026-12-02.
- **Trạng thái:** sau PR #118 chủ dự án nói "làm tiếp đi". Người làm (builder) được giao tự chọn từ trước ("bạn tự chọn rồi làm luôn đi"), nên mọi điểm dưới đây là quyết định của builder.
- **Nguồn:** kịch bản [`intake-gate.md`](../../content/scenarios/intake-gate.md) v0.1 (2026-10-08), gọi tắt là "kịch bản".
  - Kịch bản vẫn là nguồn cho: dữ liệu (§4), đồ chơi (§5), ca test (§6), luật chấm (§7), chẩn đoán và gợi ý (§8), Lật mặt sau (§9).
  - Tài liệu này chỉ ghi những gì đổi hoặc chốt thêm so với kịch bản.

## 1. Vì sao chọn màn này

- **Vai trò:** kỹ sư dữ liệu là vai trò thứ ba trong đội AI, sau người dựng agent (Thư viện, Tháp canh) và người vận hành (Trạm vận hành).
- **Nội dung:** Ngày 10 của khoá (pipeline dữ liệu, NFC, upsert idempotent, 6 chiều chất lượng) chưa có màn chơi nào.
- **Chi phí lời gọi:**
  - Màn chơi được trọn mà không tốn lời gọi AI.
  - Độ tương đồng giữa câu hỏi và bản ghi được **tính sẵn một lần** bằng mô hình e5 mà Thư viện đang dùng. Mô hình này đã có trong cache cục bộ, nên việc tính sẵn cũng không gọi Gemini.

## 2. Mục tiêu học

Giữ nguyên kịch bản §2:
1. Câu trả lời trông như bịa thường là lỗi pipeline.
2. Cổng chất lượng phải chấm hai chiều.
3. Upsert theo khoá ổn định.
4. NFC trước khi bỏ trùng; che PII trước khi embed.

## 3. Quyết định của builder (khác hoặc thêm so với kịch bản)

1. **Mã màn** là `library-intake`, đặt vào khu `library` với thứ tự 4.
   - Loại màn là `simulation`: chạy hoàn toàn ở client, giống hai màn của Trạm vận hành.
   - Có mặt trong `SIM_LEVELS` để mở được khi API ngủ.
   - **Mở ngay, không chờ sao 1 ở L2.** Lý do: mỗi học viên chỉ có 4 lời gọi một ngày, nên nhiều người không có sao L2.
2. **Không có "lượt đã ghi" với câu trả lời của trợ lý.**
   - Kịch bản cần 3 lời gọi Gemini để ghi câu trả lời của cấu hình khởi đầu. Bỏ phần này.
   - Ba lời than ở §3 được kể bằng chữ.
   - Màn hiện thùng 3 bản ghi mà trợ lý sẽ nhận (đúng §8: "không giả câu trả lời"). Tem: "Tính sẵn từ chỉ mục".
3. **Chấm ở client, không ở server.**
   - Bảng cosine (câu × biến thể bản ghi) đóng gói vào chunk của màn.
   - Đáp án của câu ẩn vì vậy nằm trong mã client. Điều này chấp nhận được với một màn luyện tập, giống seed ẩn của Trạm vận hành. Bỏ yêu cầu D4 của kịch bản §10 cho màn này.
4. **Cân đo bằng "chữ" (số từ tách theo khoảng trắng), không bằng token.** Bỏ `count_tokens` của Gemini.
   - Thang của Cân: 0–40 chữ, bước 5.
   - `tb-09` dài khoảng 15–20 chữ.
   - Ngưỡng bẫy chốt ở cổng hiệu chỉnh: I-N2 ở mức "Cân 25 cho sạch" phải loại `tb-09`, còn lời giải mẫu đặt "Cân ≤ 5".
5. **Biến thể bản ghi được tính sẵn:** bản gốc, bản đã NFC, bản đã che PII, bản đã NFC rồi che PII. Mỗi biến thể có một vector e5 riêng.
   - Script build trong `backend/` dùng `vgame.engine.retrieval` với mô hình `intfloat/multilingual-e5-large` đã cache, đặt `local_files_only`.
   - Script xuất `frontend/app/features/library-intake/data/cosines.json` và commit file này. Không commit vector, chỉ commit cosine đã làm tròn 4 chữ số.
   - Chạy lại script phải ra đúng file cũ.
   - Có test kiểm `corpus_sha256` khớp với nội dung.
6. **Dữ liệu:** 30 bản ghi, lô biến thể 6 bản và 10 câu. Tất cả viết mới, hư cấu, dùng Trường Đại học Sao Mai.
   - Không trùng câu hỏi golden của Thư viện.
   - Nằm trong `docs/content/intake/` dưới dạng JSON, là nguồn duy nhất. Script build và frontend đều đọc từ đây.
7. **Ngày trong truyện** là 2026-10-08, để so với `hieu_luc_den`. Đây là hằng số trong config.
8. **Đổi thứ tự trạm** bằng nút "Lên" và "Xuống" có nhãn, dùng được bằng bàn phím. Kéo thả chỉ là phần thêm, có hay không cũng được.
9. **Giọng nói của màn:**
   - cô Lan (thủ thư, NPC `librarian`) giao việc;
   - Bống (học việc) nói câu của Bống.

   Trong code app chỉ gọi theo vai trò (luật `npcs.test.ts`). Câu thoại theo luật trong [npc-cast.md](../../content/scenarios/npc-cast.md).
10. **Dùng lại hạ tầng của Trạm vận hành:**
    - thang gợi ý và cổng gợi ý 3;
    - kiểu lưu trữ: khoá `vg.ops.v1` đổi thành khoá riêng `vg.intake.v1.library-intake`;
    - dòng sao, ranh giới lỗi khi tải chunk, và khung trang.

    Tách code dùng chung ra khỏi `features/ops/` chỉ khi cần. Không được đổi hành vi của hai màn ops.
11. **Ngân sách:**
    - chunk của màn ≤ 60 kB gzip, kể cả `cosines.json`;
    - workbench tăng tối đa khoảng 0,3 kB (do thêm mục trong `SIM_LEVELS`);
    - `/play` không tăng.
12. **Máy chiếu:** không đọc, không ghi dữ liệu người học, và ẩn gợi ý.
13. **Telemetry:** không làm, giống hai màn ops.

## 4. Sao và hiệu chỉnh

Giữ đúng kịch bản §7:
- **Câu đạt** khi:
  - bản ghi đáp án nằm trong top 3;
  - không bản ghi hết hạn, hỏng mã hoá, hoặc chứa PII chưa che nào nằm trong top 3;
  - top 3 không có hai bản cùng nội dung (so sau NFC).
- **Sao 1:** ≥ 8/10 câu đạt.
- **Sao 2** (sửa 2026-12-03): sau hai lần chạy, kho chứa đúng tập bản ghi hợp lệ, mỗi bản ghi một lần, không có hai bản cùng nội dung (so sau NFC), và lần chạy thứ hai thêm 0 bản. Chỉ đếm số bản ghi thì không đủ: lưới dò tìm ra những cấu hình đủ số bản mà vẫn sai một bài học §2.
- **Sao 3:** cả hai câu bẫy đạt, và kho không có PII chưa che.
- Sao 2 và 3 chỉ tính khi có sao 1.
- **Truy xuất** (sửa 2026-12-03): top 3 hiện mỗi mã bản ghi một lần; khi `noi_them` cất một mã hai lần, bản cất trước thắng. Kho nhân đôi vì thế không chiếm thùng của câu hỏi mà trượt sao 2. Hai mã khác nhau cùng nội dung, như `tb-07` và `tb-07b`, vẫn là hai ứng viên.

**Cổng hiệu chỉnh** (test bảng):
- Lời giải mẫu đạt 3 sao.
- I-N1…I-N4 trượt đúng sao, vì đúng lý do ở kịch bản §7.
- Thêm **I-N5**: đặt Máy soi trùng trước Máy là chữ. Cặp NFD lọt qua, nên trượt sao 2.
- Lưới dò cách lách không tìm thấy cấu hình nào đạt 3 sao mà vẫn sai một bài học §2. Ví dụ: không có Tem hạn mà vẫn qua được `t02`; Cân cao mà `tb-09` vẫn sống.

**Lời giải mẫu** (kịch bản §7): Máy là chữ → Kính soi chữ → Ô kiểm trường (`noi_dung`, `ngay_ban_hanh`) → Tem hạn → Máy soi trùng → Kính PII (`che`), Cân ≤ 5, `ghi_de_theo_ma`.

## 5. Kiểm chứng

- **Đơn vị:**
  - Dây chuyền tất định.
  - Thứ tự trạm có tác dụng, ví dụ trùng NFD.
  - Chạy hai lần: `noi_them` thì nhân đôi, `ghi_de_theo_ma` thì không.
  - Truy xuất top 3 từ bảng cosine.
  - Cổng hiệu chỉnh.
  - Lưới dò cách lách.
  - Chẩn đoán điền số lấy từ kết quả.
  - Script build cho ra cùng một file khi chạy lại.
- **Giao diện:**
  - Nút Lên/Xuống dùng được bằng bàn phím.
  - Thùng cách ly có chip lý do.
  - "Chiếu câu mẫu" chỉ cho 3 câu thấy được.
  - Không lộ chữ của câu ẩn hay câu bẫy (kịch bản §6).
  - 375 px và 1280 px không cuộn ngang; axe sạch.
  - Máy chiếu không ghi dữ liệu.
- **Mutation:** mỗi test mới phải bắt được khi cố tình làm hỏng mã.
