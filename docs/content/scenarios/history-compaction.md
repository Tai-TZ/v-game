> **Trạng thái:** đã xây 2026-12-24. Đây là M3 của [phác thảo Chợ](other-levels-outline.md), dựng thành màn mô phỏng 0 lời gọi thay cho màn engine. Chủ dự án đã giao builder tự chọn, nên các điểm ở §10 là quyết định của builder; chủ dự án có thể đổi.
> **Nguồn:** Ngày 1 và Ngày 4 của khoá (token, cửa sổ ngữ cảnh, quản lý context); tài liệu công khai của Claude và Gemini ở §9.
> **Liên quan:** [Nhân vật](npc-cast.md) (chị Hạnh) · [Phòng điều khiển](control-room.md) (khung màn mô phỏng)

# Chợ model · Lịch sử phình to

**Tem ở tiêu đề level:** "Mô phỏng". Không gọi AI: trang đếm token và xem mỗi lượt gửi còn chứa thông tin nào. Sao tất định.

## 1. Metadata

| Trường | Giá trị |
|---|---|
| Mã level | `history-compaction`, loại `simulation`, thứ tự 1 trong khu `market` |
| NPC | Chị Hạnh, chủ quầy (code của app chỉ gọi theo vai "cô chủ quầy") |
| Mở khi | Mở ngay; khu Chợ mở cùng màn này, M1 và M2 vẫn "Sắp mở" |
| Thời lượng | 10 phút |
| Lời gọi | 0 |
| Lưu trữ | `vg.market.v1.history-compaction`; sao ở `vg-progress-v1`; chế độ chiếu không đọc, không ghi |

## 2. Mục tiêu học

1. **Model không tự nhớ.** Lượt nào cần biết điều gì thì lần gửi đó phải chứa điều ấy.
2. **Nén là chọn thứ để mất.** Ghi chú phải giữ quyết định, ràng buộc, đính chính mới nhất và câu hỏi còn mở; đính chính thay chỗ tin cũ.
3. **Có thứ ghi chú không giữ nổi.** Chi tiết trong tệp vừa dán chỉ còn khi mấy lượt cuối được giữ nguyên văn.
4. **Nén thường xuyên không rẻ.** Mỗi lần nén là một lần gọi thêm và làm hỏng cache của phần sau.
5. **Đợi tới sát trần là hết chỗ dự phòng.**

**Hiểu lầm nhắm tới:** "cửa sổ lớn thì cứ gửi hết"; "giữ mấy lượt cuối là đủ"; "nén càng nhiều càng tiết kiệm".

## 3. Truyện

Sân khấu chợ đêm dựng xong ở Sân A tối om. Cô chủ quầy đã đính chính "chuyển sang Sân B" ở lượt 21, nhưng máy ép chỉ ghi lại quyết định đầu. Cách chỉnh lúc mở màn tái hiện đúng sự cố: ở lượt 27, câu "kéo dây ra sân nào?" chỉ còn tin cũ là Sân A.

## 4. Mô hình

- Buổi mẫu có 30 lượt: 8 lời dặn (2 trong đó là đính chính), 5 tệp dán, 5 câu hỏi lại tệp đúng 3 lượt sau khi dán, 6 câu cần lời dặn, còn lại là chuyện phụ. Buổi ẩn xáo chuyện phụ và tệp, đổi cỡ tệp (85 đến 125 %), và đổi chỗ lời dặn với lượt chuyện phụ kề bên.
- Một lần gửi = hướng dẫn (300 token) + ghi chú tóm tắt + các lượt còn nguyên văn + tin nhắn mới. Thùng 2.200 token; vẫn tràn sau khi nén thì cắt lượt cũ nhất.
- Token ước lượng = số ký tự / 3. Đối chiếu với tokenizer của model e5 trong kho (không phải của Gemini hay Claude): 77 câu của màn ra 3,30 ký tự mỗi token, nên ước lượng hơi dư.
- Cache: phần giống hệt lần gửi trước, tính từ token đầu tiên. Đọc từ cache 0,1; đọc mới 1; viết ra 5 (**token quy đổi**, quy ước của màn).
- Lần tóm tắt tốn: hướng dẫn 120 token + ghi chú cũ + các lượt bị nén (đọc mới) + ghi chú mới (viết ra). Câu trả lời của trợ lý không tính vào chi phí vì cách chỉnh nào cũng như nhau.
- Một câu "còn đủ" khi lời dặn mới nhất nằm trong ghi chú hoặc trong lượt còn nguyên văn; "tin cũ" khi chỉ còn điều đã bị đính chính; "đã mất" khi không còn gì. Đây là thông tin có trong thùng, **không phải** dự đoán câu trả lời của model.

## 5. Nút chỉnh

| Nút | Giá trị |
|---|---|
| Gửi quá khứ thế nào | Gửi lại tất cả · Chỉ giữ mấy lượt cuối · Tóm tắt phần cũ, giữ mấy lượt cuối |
| Khi nào nén | Mỗi lượt · khi thùng quá 50 %, 70 %, 90 % |
| Giữ nguyên văn | 0 đến 12 lượt cuối |
| Ghi chú phải giữ | Quyết định · Ràng buộc · Đính chính · Câu hỏi còn mở · Chuyện bên lề và tệp đã dán |

## 6. Chấm

Trên 3 buổi ẩn, chỉ hiện tổng. Sao 2 và 3 chỉ tính khi có sao 1.

| Sao | Điều kiện |
|---|---|
| 1 | Mọi câu cần trí nhớ còn đủ thông tin mới nhất |
| 2 | Trung bình không quá 13.000 token quy đổi mỗi buổi |
| 3 | Lượt đầy nhất không quá 80 % thùng |

## 7. Cổng hiệu chỉnh

`calibration.test.ts` giữ các điều sau: lời giải mẫu (tóm tắt, 3 lượt cuối, bốn loại ghi chú đầu, nén ở 70 %) đạt 3 sao trên buổi ẩn và biến thể; giữ 4 lượt cũng đạt; "chỉ giữ mấy lượt cuối" không bao giờ qua sao 1; thiếu bất kỳ loại ghi chú nào trong bốn loại đều trượt sao 1; giữ 0 đến 2 lượt đều mất tệp; nén mỗi lượt, nén ở 50 %, giữ 6 lượt hay chép chuyện bên lề đều trượt sao 2; đợi tới 90 % rẻ nhất nhưng trượt sao 3.

## 8. Gợi ý và biến thể

Dùng chung thang gợi ý của các màn mô phỏng. Biến thể: buổi 42 lượt, sân khấu đổi chỗ hai lần, hạn sao 2 là 20.000 token quy đổi.

## 9. Lật mặt sau và nguồn (đọc 2026-12-24)

- [Claude, prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching): cache khớp theo phần đầu; đổi ở một tầng thì tầng đó và các tầng sau phải đọc lại. Giá đọc và ghi cache khác theo model.
- [Claude, compaction](https://platform.claude.com/docs/en/build-with-claude/compaction): mức kích hoạt mặc định 150.000 token, tối thiểu 50.000; chỉ dẫn riêng thay hẳn chỉ dẫn mặc định; lần tóm tắt tính tiền như một lần gọi.
- [Gemini, context caching](https://ai.google.dev/gemini-api/docs/generate-content/caching): khớp từ token đầu; tối thiểu 4.096 token với các model liệt kê; khuyên đặt phần cố định lên đầu.
- Engine của V-Game chưa có `history_compactor` ([engine v0.2](../../design/engine-v0.2.md)).

## 10. Quyết định của builder

1. Dựng thành mô phỏng thay vì màn engine: không tốn quỹ lượt chạy, mở được khi API ngủ, chấm tất định. Đổi lại, màn không cho thấy model tóm tắt sai; Lật mặt sau nói rõ điều này.
2. Mở khu Chợ với một màn chơi được và hai màn "Sắp mở", như Tháp canh đã làm.
3. Thêm các câu hỏi lại tệp vừa dán. Không có chúng thì giữ 0 lượt nguyên văn luôn là tốt nhất, và nút đó vô nghĩa.
