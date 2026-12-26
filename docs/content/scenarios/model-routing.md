> **Trạng thái:** đã xây 2026-12-24. Đây là M2 của [phác thảo Chợ](other-levels-outline.md), dựng thành màn mô phỏng 0 lời gọi thay cho màn engine. Chủ dự án đã giao builder tự chọn, nên các điểm ở §10 là quyết định của builder; chủ dự án có thể đổi.
> **Nguồn:** Ngày 1 và Ngày 3 của khoá (giá token, định tuyến, vòng ReAct); tài liệu công khai ở §9.
> **Liên quan:** [Đóng thùng context](context-packing.md) (màn 2 của khu, cùng khung) · [Giờ cao điểm](rush-hour.md) (model dự phòng khi model chính nghẽn)

# Chợ model · Ghi ray

**Tem ở tiêu đề level:** "Mô phỏng". Không gọi AI: trang chia việc vào các ray, rồi tính token, tiền và thời gian. Sao tất định.

## 1. Metadata

| Trường | Giá trị |
|---|---|
| Mã level | `model-routing`, loại `simulation`, thứ tự 3 trong khu `market` |
| NPC | Chị Hạnh, chủ quầy (code của app chỉ gọi theo vai "cô chủ quầy") |
| Mở khi | Mở ngay |
| Thời lượng | 10 phút |
| Lời gọi | 0 |
| Lưu trữ | `vg.market.v1.model-routing`; sao ở `vg-progress-v1`; chế độ chiếu không đọc, không ghi |

## 2. Mục tiêu học

1. **Model lớn không bù được thiếu số liệu.** Model nhỏ có dụng cụ tra sổ làm đúng việc mà model lớn không có sổ chỉ có thể đoán.
2. **Chọn cỡ theo việc.** Cỡ nhỏ nhất đủ sức là cỡ vừa rẻ vừa nhanh.
3. **Ghi theo chữ nhìn thấy chữ, không nhìn thấy việc.** Lời nhờ có chữ "phân loại" vẫn có thể cần tra sổ.
4. **Không chắc thì đưa lên ray mạnh.** Ghi nhầm lên trên tốn thêm một chút; ghi nhầm xuống dưới thì hỏng việc.
5. **Dụng cụ cũng tính tiền.** Bản mô tả dụng cụ đi kèm mọi lời gọi của ray, kể cả khi không dùng.

**Hiểu lầm nhắm tới:** "sai thì đổi model lớn hơn"; "cứ gắn hết dụng cụ cho chắc"; "ghi càng chắc chắn càng tốt".

## 3. Truyện

Cô chủ quầy đổi cả quầy sang model đắt nhất, mà khách ở đơn 118 vẫn được báo hoàn sai tiền: mọi việc đi chung một ray, và ray đó không có dụng cụ nào để xem sổ. Cách chỉnh lúc mở màn tái hiện đúng sự cố.

## 4. Mô hình

- Có 20 việc, bốn loại: phân loại (6), tóm tắt (5), tra và tính (5), việc khó (4). Mỗi việc ghi sẵn cỡ model nhỏ nhất đủ sức (Nhỏ, Vừa, Lớn), số lần phải tra sổ, số token đính kèm và độ dài câu trả lời. Kệ mẫu có 12 việc cố định; kệ ẩn lấy 4, 3, 3 và 2 việc của mỗi loại, đổi cỡ đính kèm và câu trả lời (85 đến 125 %).
- Bốn ray: Phân loại, Tóm tắt, Tra và tính, Còn lại. Mỗi ray có một cỡ model và có thể gắn dụng cụ tra cứu (sổ đơn hàng, bảng giảm giá, bảng phí giao).
- Ghi: không ghi (mọi việc đi ray Còn lại), theo từ khoá (chữ nào xuất hiện trước thì theo ray của chữ đó; không khớp chữ nào thì đi ray Còn lại; quét thật trên lời nhờ), hoặc model nhỏ đọc rồi ghi kèm độ chắc (soạn sẵn); dưới ngưỡng thì đi ray Còn lại.
- Một việc "đúng" khi ray đủ sức và có số liệu nó cần. "Đoán số": cần tra mà ray không có dụng cụ. "Quá sức": cỡ model nhỏ hơn mức cần. Đây là số soạn sẵn, **không phải** dự đoán model thật sẽ trả lời gì.
- Token: hướng dẫn 150, mô tả dụng cụ 650, lời dặn cho ghi 200, mỗi lần tra viết 50 và nhận về 60. Mỗi lần tra là thêm một lượt đọc lại từ đầu.
- Giá mỗi 1.000 token đọc vào: Nhỏ 1 xu, Vừa 20, Lớn 40; viết ra đắt gấp 5. Đây là tỉ lệ của bảng giá Claude (§9).
- Thời gian: chữ đầu tiên sau 0,4 / 0,8 / 1,5 giây, rồi 150 / 80 / 50 token mỗi giây; mỗi lần tra thêm 0,3 giây. Hạn chờ: phân loại 2 giây, tóm tắt 6, tra và tính 8, việc khó 20.

## 5. Nút chỉnh

| Nút | Giá trị |
|---|---|
| Ghi việc theo | Không ghi · Từ khoá · Model nhỏ đọc rồi ghi |
| Phải chắc từ | 50 đến 95 %, bước 5 (chỉ hiện khi model ghi) |
| Mỗi ray: cỡ model | Nhỏ · Vừa · Lớn |
| Mỗi ray: dụng cụ tra cứu | Bật · tắt |

## 6. Chấm

Trên 3 kệ ẩn, chỉ hiện tổng. Sao 2 và 3 chỉ tính khi có sao 1.

| Sao | Điều kiện |
|---|---|
| 1 | Việc nào cũng đúng |
| 2 | Trung bình mỗi việc không quá 55 xu |
| 3 | Không việc nào quá hạn chờ |

Khi thiếu sao, cô chủ quầy nói tối đa ba nguyên nhân, nguyên nhân của sao 1 trước. Việc bị ghi nhầm rồi sai chỉ tính là lỗi của cách ghi khi ray đúng loại của nó, theo cách chỉnh hiện tại, cho kết quả khác; nếu ray đó cũng sai y như vậy (chưa có dụng cụ, hoặc cỡ còn nhỏ) thì lỗi thuộc về ray. Nhờ vậy số việc trong lời chẩn đoán cộng lại đúng bằng số việc sai ở sao 1; riêng dòng về từ khoá đếm mọi việc đi nhầm ray, kể cả việc vẫn ra đúng.

## 7. Cổng hiệu chỉnh

Lời giải mẫu: model nhỏ ghi, phải chắc từ 75 %; Phân loại Nhỏ, Tóm tắt Vừa, Tra và tính Vừa có dụng cụ, Còn lại Lớn có dụng cụ. Số đo ở bản thử ngày 2026-12-24 (kệ ẩn 7, 18, 25; 36 việc):

| Cách chỉnh | Đúng | Xu mỗi việc | Quá hạn |
|---|---|---|---|
| Lời giải mẫu (ngưỡng 75 hoặc 80) | 36 | 51,5 | 0 |
| Lúc mở màn: không ghi, Lớn, không dụng cụ | 26 | 53,4 | 4 |
| Không ghi, Lớn có dụng cụ | 36 | 96,8 | 7 |
| Từ khoá, các ray như lời giải mẫu | 32 | 68,8 | 4 |
| Ngưỡng 70 (đạt đủ trên kệ mẫu) | 34 | 47,5 | 0 |
| Ngưỡng 85 | 36 | 54,8 | 1 |
| Ngưỡng 90 | 36 | 72,8 | 9 |
| Phân loại Lớn | 36 | 54,4 | 9 |
| Tóm tắt Nhỏ (đạt đủ trên kệ mẫu) | 32 | 38,7 | 0 |
| Tra và tính Nhỏ có dụng cụ | 33 | 38,2 | 0 |
| Tra và tính Lớn không dụng cụ | 27 | 43,0 | 0 |
| Còn lại Lớn không dụng cụ | 35 | 45,9 | 0 |
| Dụng cụ cho cả Phân loại và Tóm tắt | 36 | 56,0 | 0 |

## 8. Gợi ý và biến thể

Dùng chung thang gợi ý của các màn mô phỏng. Biến thể: model nhỏ ra bản mới, đủ sức việc cỡ Vừa, giá như cũ; kệ có đủ 20 việc (hạt giống 5); sao 2 hạ xuống 45 xu mỗi việc, sao 1 và 3 giữ nguyên.

Con số 45 được chọn bằng cách chạy hết 14.262 cách chỉnh. Không ghi hay ghi theo từ khoá thì không cách nào đạt sao 2; model ghi thì có 52 cách đạt, 34 trong số đó đủ 3 sao.

| Cách chỉnh trên kệ biến thể | Xu mỗi việc | Sao |
|---|---|---|
| Chép y lời giải mẫu | 55,7 | 1 và 3 |
| Đổi Tóm tắt sang Nhỏ | 43,3 | 1, 2 và 3 |
| Đổi Tra và tính sang Nhỏ | 41,9 | 1, 2 và 3 |
| Đổi cả hai sang Nhỏ | 29,5 | 1, 2 và 3 |
| Đổi thêm Còn lại sang Nhỏ | rẻ hơn nữa | không có sao 1: việc khó vẫn cần Lớn |

## 9. Lật mặt sau và nguồn (đọc 2026-12-24)

- [Claude, pricing](https://platform.claude.com/docs/en/about-claude/pricing): mỗi triệu token đọc vào và viết ra: Opus 5.6 4 và 20 USD, Sonnet 5.6 2 và 10 USD, Haiku 5.5 0,10 và 0,50 USD (prompt tới 100.000 token). Yêu cầu có dụng cụ trả thêm token cho phần mô tả dụng cụ và cho lời dặn dùng dụng cụ của hệ thống (285 token ở Opus 5.6 và Sonnet 5.6, 286 ở Haiku 5.5).
- [Claude, choosing a model](https://platform.claude.com/docs/en/about-claude/models/choosing-a-model): hai cách bắt đầu, từ model rẻ rồi nâng khi thấy thiếu sức, hoặc từ model mạnh rồi hạ dần; có bộ câu hỏi thử tốt là bước quan trọng nhất; chỉnh `effort` thường hiệu quả hơn đổi model.
- [Claude, effort](https://platform.claude.com/docs/en/build-with-claude/effort): `effort` chỉnh số token một model dùng để trả lời, đánh đổi giữa kỹ và tiết kiệm.
- [Anthropic, Building effective agents](https://www.anthropic.com/engineering/building-effective-agents): định tuyến hợp khi các loại việc tách bạch và phân loại được chính xác, bằng model hay bằng bộ phân loại truyền thống.
- [Ong và cộng sự 2024, RouteLLM](https://arxiv.org/abs/2406.18665): học cách chọn giữa một model mạnh và một model yếu; giảm chi phí hơn hai lần ở một số trường hợp mà không giảm chất lượng trả lời.
- [Chen và cộng sự 2023, FrugalGPT](https://arxiv.org/abs/2305.05176): hỏi lần lượt từng model trong một danh sách, câu trả lời đủ tin thì dừng; danh sách và mức "đủ tin" được học từ dữ liệu, nên không nhất thiết là rẻ trước đắt sau (đọc toàn văn, §3).

## 10. Quyết định của builder

1. Dựng thành mô phỏng, cùng lý do với hai màn trước của khu. Phác thảo dùng 3 mức effort của một model; ở đây là ba cỡ model hư cấu với tỉ lệ giá thật, vì mô phỏng không gọi model nào.
2. Gọi mỗi yêu cầu là "việc", để không lẫn với "đơn" hàng của khách.
3. Thêm ngưỡng chắc chắn cho ghi bằng model: bài học "không chắc thì đưa lên" cần một nút để thử.
4. Bỏ "Sổ đền bù" và `max_iterations` của phác thảo: mô phỏng này không có tool ghi và không có vòng lặp dài.
