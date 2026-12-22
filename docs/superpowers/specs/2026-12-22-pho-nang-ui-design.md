# Phố nắng + Bản đồ tuyến: nâng cấp giao diện

Ngày: 2026-12-22. Trạng thái: chờ chủ dự án duyệt.

Mockup: canvas "V-Game: 3 hướng giao diện mới" (claude.ai artifact, riêng tư), artboard A và C.

## Ý định

Chủ dự án thấy giao diện hiện tại "xấu" và không bắt mắt, muốn đẹp hơn mà vẫn nhẹ.

Khảo sát ngày 2026-12-22 trên vgame.ai20k.cloud (theme `town`):

- **Khuôn viên:** xám và xanh rêu; cỏ, đường và tường gần cùng độ sáng nên không nổi khối. Nhãn là hộp trắng trơn.
- **Màn chơi:** nền trắng và chữ đơn sắc kiểu tài liệu. Nút phẳng có góc 6 px.
- **Màn chờ:** chữ "Đang tải V-Game…" trên nền trắng.

Kỹ thuật đồ hoạ rẻ đã có đủ (màu nướng, bóng giả, instancing), nên vấn đề là chỉ đạo mỹ thuật.

Chủ dự án chọn **A (Phố nắng) cho toàn bộ giao diện, và C (Bản đồ tuyến) cho sơ đồ máy ở bàn làm việc**.

## Mục tiêu

1. Theme `town` chuyển sang bảng màu Phố nắng:
   - giấy kem làm nền;
   - mực nâu đen thay cho xám xanh;
   - xanh ngọc cho hành động chính;
   - đỏ son làm điểm nhấn;
   - vàng nghệ làm mảng sáng.
2. Một ngôn ngữ hình khối chung cho mọi màn:
   - nút và thẻ có viền mực 2 px và cạnh đáy dày 4 px;
   - nút lún xuống khi bấm;
   - chip có viền mực.
3. Font tiêu đề có cá tính: Bricolage Grotesque 800 cho `town`. Các theme khác tự khai font tiêu đề của mình.
4. Sa bàn `town` nổi khối:
   - tường vàng nghệ và kem;
   - mái đỏ son hoặc xanh ngọc;
   - cỏ đậm hơn đường;
   - nước xanh ngọc.

   Đây là đổi màu trong manifest, không thêm draw call.
5. Màn chờ có hình: sa bàn tĩnh vẽ bằng SVG/CSS trên nền giấy kem, thay cho dòng chữ trơn.
6. Sơ đồ máy đọc như sơ đồ tuyến:
   - tuyến dày tô màu theo thứ chạy trên đó (câu hỏi và trả lời một màu, lệnh gọi tool một màu);
   - ổ trống là vòng nét đứt có dấu cộng;
   - các bước đi qua là "ga" đánh số trên một đường;
   - một "chuyến" (dấu tròn) chạy tới ga đang xem khi bấm từng bước;
   - chú giải màu tuyến nằm dưới sơ đồ.

## Không làm

- Đổi màu theme thương hiệu (`vinuni`). Theme đó chỉ nhận ngôn ngữ hình khối và token mới, với giá trị lấy từ màu của chính nó.
- Thêm draw call, shader, hậu kỳ (bloom, outline pass, SSAO), drei hay thư viện animation.
- Trời gradient, mây trôi, vòng lặp idle: lệnh cấm trong art bible §1.3 và §7 giữ nguyên.
- Viết lại `MachineMap` thành bản đồ phẳng 2D. Xem mục Cách làm, phương án đã loại.

## Điều cấm (anti-goal)

- Kitsch du lịch: không nón lá, không đèn lồng, không hoa văn trống đồng. Màu phố là đủ.
- Bóng đổ mờ, glassmorphism, gradient tím xanh, emoji làm icon.
- Màn nào cũng bị đổi một chút mà không màn nào thật sự đẹp hơn. Ưu tiên các màn người học thấy nhiều nhất:
  - trang chủ;
  - khuôn viên;
  - trang khu;
  - đầu màn chơi;
  - sơ đồ máy;
  - kết quả.

## Ràng buộc

- CSP `style-src 'self'`: không thuộc tính `style` trong HTML pre-render. SVG dùng thuộc tính `fill`/`stroke` hoặc class.
- Chỉ dùng token ngữ nghĩa trong `app/app.css`. Màu mới phải thành token có tên theo vai trò, khai ở mọi theme pack.
- Ngân sách:
  - `/play` ≤ 300 kB gzip;
  - bàn làm việc ≤ 120 kB, hiện khoảng 117.8 kB, nên phần C phải gần như không thêm JS;
  - mỗi màn mô phỏng ≤ 60 kB;
  - campus < 80 draw call, `frameloop="demand"`.
- Font tự host qua `@fontsource` như IBM Plex Mono (đúng `font-src 'self'`). Chỉ hai subset latin và vietnamese, chỉ woff2, một weight.
- Tương phản WCAG AA: chữ 4.5:1, thành phần UI 3:1. Mọi cặp màu mới được kiểm bằng test.
- Giảm chuyển động: nút không lún và chuyến nhảy thẳng tới ga, không trượt. `forced-colors` vẫn đọc được.
- Chế độ chiếu `?chieu=1` giữ nguyên hành vi (R1–R10).
- Kiểm tra ở 375 px và 1280 px, không cuộn ngang, axe sạch.
- Không dùng em dash trong copy.

## Cách làm

| Phương án | Mô tả | Vì sao |
|---|---|---|
| **C trên máy isometric** (chọn) | Giữ sa bàn máy isometric của #106, đổi ngôn ngữ thị giác sang sơ đồ tuyến: băng chuyền thành tuyến dày theo màu dữ liệu, bước thành ga, thêm chuyến và chú giải | Giữ được thứ đã đúng (đồ chơi có chi tiết riêng, ổ trống, nhánh tool). Thêm gần như 0 kB, vừa trần 120 kB. Rủi ro thấp cho 2.118 dòng đã có test |
| C phẳng 2D | Viết lại `MachineMap` thành bản đồ ga phẳng như mockup | Giống mockup nhất, nhưng là viết lại toàn bộ. Mất chi tiết đồ chơi, ước tính 3–5 kB, dễ vượt 120 kB, phải làm lại a11y. Loại |
| Chỉ A | Bỏ C | Bàn làm việc là nơi người học ở lâu nhất. Loại |

### A: theme, hình khối, sa bàn, màn chờ

**Token mới**, khai ở `town` và `vinuni` (vinuni lấy từ màu của nó):

- `--vg-highlight` / `--color-highlight`: mảng sáng vàng nghệ. Chữ trên nó luôn là `fg`.
- `--vg-font-display` / `font-display`: font tiêu đề.
- `--vg-edge` / `--color-edge`: màu viền mực của nút, thẻ và chip.

**Giá trị `town`** (đề xuất, builder chỉnh để đạt tương phản):

| Token | Màu |
|---|---|
| canvas | `#f6eedc` |
| surface | `#fffaf0` |
| subtle | `#efe4cc` |
| text | `#2a2522` |
| text-muted | `#5c4f45` |
| border | `#e2d5b8` |
| border-strong | `#8c7b66` |
| ink | `#2a2522` |
| brand | `#1f6f6b` |
| brand-strong | `#134845` |
| brand-tint | `#d6ebe7` |
| accent | `#b5482f` |
| accent-tint | `#f8e1d6` |
| highlight | `#e8b84a` |
| edge | `#2a2522` |
| scene-sky | `#cfe6e2` |

- **Font tiêu đề:** Bricolage Grotesque 800 (OFL, có subset vietnamese, đã kiểm tra trong `METADATA.pb` của google/fonts), tự host trong `public/themes/town/fonts/`. Nó áp cho `text-display*`, `text-title` và h1/h2 của trang chủ, trang khu, đầu màn và kết quả. Chữ thân vẫn là Be Vietnam Pro.
- **Hình khối:**
  - `buttonClass` (43 file dùng) và `CHIP` đổi một chỗ là cả site đổi;
  - primary là nền `brand`, viền `brand-strong` 2 px, đáy 4 px;
  - secondary là nền `surface`, viền `edge` 2 px, đáy 4 px;
  - bấm thì `translate-y` 2 px trong 80 ms, `motion-reduce` không lún;
  - góc `radius-md`;
  - không dùng `box-shadow`;
  - một tiện ích CSS `vg-card` (viền `edge` 2 px, đáy 4 px, `radius-md`) cho thẻ khu, thẻ màn, đầu màn và hộp kết quả;
  - nhãn HUD trên khuôn viên cũng có viền `edge`.
- **Sa bàn:** đổi `campus` trong `town/manifest.json`, giữ nguyên cấu trúc:
  - đất, đường, sân, nước, tán cây;
  - tường, gờ và mái của từng toà;
  - bốn preset ánh sáng giữ nguyên.

  Có thể phải cập nhật các test đang ghim hex. Ghi rõ từng test bị sửa và lý do.
- **Màn chờ:** khung pre-render khi tải (`root.tsx`, `SceneLoader`) dùng nền `canvas`, một sa bàn nhỏ vẽ bằng SVG tĩnh với `fill` bằng `currentColor` hoặc class token, và dòng chữ cũ. Chỉ vòng lặp chờ đã có (`animate-hover`) được giữ.
- **Art bible:** thêm §15 (2026-12-22), ghi:
  - bảng màu Phố nắng;
  - font tiêu đề;
  - ngôn ngữ hình khối;
  - nút lún (chuyển động trả lời một lần bấm, hợp §7);
  - chuyến của sơ đồ máy.

  Không mở lệnh cấm nào.

### C: sơ đồ máy thành sơ đồ tuyến

Chỉ sửa `features/workbench/MachineMap.tsx` và test của nó:

- **Tuyến.** Băng chuyền chính tô `brand`, dày gấp đôi hiện tại. Nhánh tool (Watchtower) tô `accent`. Đoạn bị cắt vẫn là nét đứt `danger`.
- **Ga.** Các nút bước bên trên thành dải ga: vòng tròn đánh số nối bằng một đường, nhãn dưới. Ga đang xem tô đặc. Vẫn là `<button aria-pressed>`, vẫn bấm được bằng bàn phím. Ở 375 px dải cuộn ngang trong khung của nó, không cuộn cả trang.
- **Chuyến.** Một dấu tròn viền mực nằm trên tuyến, tại đồ chơi của bước đang xem. Đổi bước thì nó trượt tới bằng `transform` 250 ms; giảm chuyển động thì nhảy thẳng. Khi chưa chọn bước, nó đứng ở "Khách gõ cửa". Không chạy khi không ai bấm.
- **Ổ trống.** Vòng nét đứt có dấu cộng, màu `accent`, nhãn "Gắn …" như hiện nay.
- **Chú giải.** Một dòng dưới sơ đồ: "câu hỏi và trả lời", "lệnh gọi tool" (chỉ khi có nhánh), "ổ trống, bấm để gắn".
- **Mực đồ chơi.** Viền đồ chơi dùng `edge` để khớp phần A.

## Chia PR

Mỗi PR mở xong thì merge khi CI xanh.

1. **PR 1, A:** token, font tiêu đề, `buttonClass`/`CHIP`/`vg-card`, các màn ưu tiên, manifest sa bàn `town`, màn chờ, art bible §15.
2. **PR 2, C:** `MachineMap` thành sơ đồ tuyến.

## Để builder quyết

- Hex cuối cùng, miễn đạt tương phản và giữ tinh thần bảng trên.
- Màn nào nhận `vg-card`, trong danh sách ưu tiên.
- Cách vẽ sa bàn SVG của màn chờ.
- Độ dày tuyến và vị trí chú giải.
