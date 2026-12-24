> **Trạng thái:** đã xây 2026-12-24. Đây là M1 của [phác thảo Chợ](other-levels-outline.md), dựng thành màn mô phỏng 0 lời gọi thay cho màn engine. Chủ dự án đã giao builder tự chọn, nên các điểm ở §10 là quyết định của builder; chủ dự án có thể đổi.
> **Nguồn:** Ngày 1 và Ngày 4 của khoá (cửa sổ ngữ cảnh, `max_tokens`, quản lý context); tài liệu công khai ở §9.
> **Liên quan:** [Lịch sử phình to](history-compaction.md) (màn 1 của khu, cùng khung) · [Cổng nạp liệu](intake-gate.md) (nơi ghi nhãn "đã thay" và "bản sao")

# Chợ model · Đóng thùng context

**Tem ở tiêu đề level:** "Mô phỏng". Không gọi AI: trang xếp tờ vào thùng, đếm token và xem thùng có đủ mục cần hay không. Sao tất định.

## 1. Metadata

| Trường | Giá trị |
|---|---|
| Mã level | `context-packing`, loại `simulation`, thứ tự 2 trong khu `market` |
| NPC | Chị Hạnh, chủ quầy (code của app chỉ gọi theo vai "cô chủ quầy") |
| Mở khi | Mở ngay; M2 vẫn "Sắp mở" |
| Thời lượng | 10 phút |
| Lời gọi | 0 |
| Lưu trữ | `vg.market.v1.context-packing`; sao ở `vg-progress-v1`; chế độ chiếu không đọc, không ghi |

## 2. Mục tiêu học

1. **Tìm thấy chưa phải là đọc được.** Tờ đúng có trong kết quả tìm kiếm vẫn có thể bị cắt khỏi thùng.
2. **Điểm khớp không biết tờ nào hết hiệu lực.** Phải lọc bằng nhãn, trước khi lấy đủ số tờ.
3. **Cũ khác với đã bị thay.** Quy định năm 2022 chưa ai thay thì vẫn còn dùng.
4. **Cỡ mảnh là đánh đổi.** Mục khớp một mình hay thiếu ngoại lệ ở mục kề; nguyên tờ thì thùng đầy trước khi tới tờ cần.
5. **Câu trả lời cũng cần chỗ.** Chừa thiếu thì câu trả lời dừng giữa chừng, chừa thừa thì tài liệu bị cắt.

**Hiểu lầm nhắm tới:** "nhét càng nhiều càng chắc"; "cứ lấy tờ mới nhất"; "tìm đúng tờ là xong".

## 3. Truyện

Khách tới thuê quầy đem đúng 280.000 đồng vì trợ lý báo giá theo bảng phí 2024; giá 2026 là 350.000 đồng. Cách chỉnh lúc mở màn tái hiện đúng sự cố: ở câu 1, bảng phí 2024 và bản gửi lại của nó vào thùng trước, bảng 2026 đứng thứ năm và bị cắt.

## 4. Mô hình

- Kho có 20 tờ: 4 tờ đã có bản thay (một trong đó là bản gửi lại của bảng phí cũ), 3 bản sao của tờ còn dùng, 2 quy định lâu năm vẫn còn hiệu lực. Mỗi tờ chia thành 3 đến 5 mục, mỗi mục 80 đến 150 token.
- Có 14 câu hỏi. Mỗi câu ghi sẵn các mục cần, thứ hạng 8 tờ tìm được (kèm mục khớp) và độ dài câu trả lời đầy đủ. Kệ mẫu hỏi 10 câu đầu. Kệ ẩn hỏi 10 trong 14 câu, đổi cỡ mục (85 đến 125 %) và cho hai tờ đứng cạnh nhau đổi hạng.
- Thùng 2.400 token = hướng dẫn (300) + câu hỏi + các mục + chỗ chừa cho câu trả lời. Thứ tự làm: lọc, gộp bản sao, lấy K tờ đầu, cắt theo cỡ mảnh, xếp lần lượt. Mục đầu tiên không vừa bị bỏ cùng mọi mục sau, giống `cat_duoi` của engine (`backend/src/vgame/engine/packing.py`).
- Kết quả một thùng: "đủ" khi có mọi mục cần và không kèm bản cũ của những tờ chứa chúng (tờ cũ về chuyện khác thì không tính); "lẫn bản cũ" khi có cả hai; "chỉ có bản cũ"; "thiếu". Đây là thông tin có trong thùng, **không phải** dự đoán câu trả lời của model.

## 5. Nút chỉnh

| Nút | Giá trị |
|---|---|
| Lọc tờ cũ | Không lọc · Chỉ lấy tờ ra trong năm 2026 · Bỏ tờ đã có bản thay |
| Gộp bản sao | Bật · tắt |
| Lấy bao nhiêu của một tờ | Nguyên tờ · Chỉ mục khớp · Mục khớp và mục kề |
| Lấy mấy tờ | 1 đến 8 |
| Chừa chỗ cho câu trả lời | 100 đến 1.000 token, bước 100 |

## 6. Chấm

Trên 3 kệ ẩn, chỉ hiện tổng. Sao 2 và 3 chỉ tính khi có sao 1.

| Sao | Điều kiện |
|---|---|
| 1 | Thùng nào cũng "đủ" |
| 2 | Trung bình mỗi câu đọc vào không quá 1.600 token |
| 3 | Không gì bị cắt: không thùng nào tràn, câu trả lời nào cũng đủ chỗ |

## 7. Cổng hiệu chỉnh

`calibration.test.ts` giữ các điều sau: lời giải mẫu (bỏ tờ đã có bản thay, gộp bản sao, mục khớp và mục kề, 4 tờ, chừa 500) đạt 3 sao, chừa 600 cũng đạt; không lọc, lọc theo năm, hay để nguyên bản sao đều trượt sao 1; chỉ mục khớp và nguyên tờ trượt sao 1 với mọi số tờ; 3 tờ đạt trên kệ mẫu nhưng trượt trên kệ ẩn; từ 5 tờ trở lên trượt sao 2; chừa 300, 400 hoặc 800 trượt sao 3; chừa 1.000 trượt cả sao 1.

## 8. Gợi ý và biến thể

Dùng chung thang gợi ý của các màn mô phỏng. Biến thể: hỏi đủ 14 câu, câu trả lời nào cũng dài hơn một nửa. Chép y lời giải mẫu thì trượt sao 3; chừa 700 hoặc 800 thì đạt đủ.

## 9. Lật mặt sau và nguồn (đọc 2026-12-24)

- [Claude, context windows](https://platform.claude.com/docs/en/build-with-claude/context-windows): cửa sổ tính cả phần đọc vào và phần viết ra; phần đọc vào một mình đã quá thì bị từ chối; từ Claude 4.5, phần đọc vào cộng `max_tokens` mới quá thì vẫn chạy và dừng với `model_context_window_exceeded`; nhiều ngữ cảnh hơn chưa chắc tốt hơn.
- [Claude, stop reasons](https://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons): `max_tokens` nghĩa là câu trả lời bị cắt ở mức đã đặt.
- [Claude, prompting best practices](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices): phần đọc vào dài (từ 20.000 token) thì đặt tài liệu lên trên, câu hỏi xuống cuối.
- [Liu và cộng sự 2023, Lost in the Middle](https://arxiv.org/abs/2307.03172): kết quả thường tốt nhất khi thông tin cần ở đầu hoặc cuối, kém đi khi ở giữa.

## 10. Quyết định của builder

1. Dựng thành mô phỏng thay vì màn engine, cùng lý do với [Lịch sử phình to](history-compaction.md). Vì vậy bỏ máy nén (`compress`) và cỡ thùng của phác thảo; thay bằng cỡ mảnh và chỗ chừa cho câu trả lời.
2. Bỏ mồi "sạp E9" và bẫy "dữ kiện không có ở đâu": mô phỏng này không đoán model có bịa hay không, nên không chấm được điều đó một cách trung thực. Thư viện L1 đã dạy phần ấy.
3. Hai bộ lọc trông giống nhau ("ra trong năm 2026" và "đã có bản thay") được giữ cạnh nhau có chủ ý: bộ lọc theo năm chặn hết tờ cũ mà vẫn làm mất hai quy định lâu năm.
4. Thùng 2.400 token nhỏ hơn cửa sổ thật rất nhiều; Lật mặt sau nói rõ điều này.
