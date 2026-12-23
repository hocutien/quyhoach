# Quy hoạch Duyên Hải – Trà Vinh cũ

Trang theo dõi kho văn bản quy hoạch trên Google Drive (`QUY HOACH`):

- **Sơ đồ**: quan hệ giữa các dự án, bấm ô để xem văn bản, kéo ô để đổi vị trí, thêm/xóa quan hệ.
- **Mục lục**: toàn bộ văn bản, tìm theo tên, số hiệu, dự án (không cần dấu, nhiều từ = phải có đủ), lọc theo nhóm và nhãn.
- **Tải lên & duyệt**: kéo thả file → lên `_TIN MOI/Chờ duyệt` → Gemini đề xuất tên, thư mục, dự án liên quan → bấm **Duyệt** để đổi tên, đánh STT theo ngày ban hành, chuyển vào thư mục và chép bản sao.

Dữ liệu không nằm trong repo: trang gọi Web App Apps Script (thư mục `apps-script/`) bằng mã khóa riêng.

## Cài phần Apps Script (một lần)

1. script.google.com → mở dự án **So do quan he QH** (hoặc tạo mới).
2. Dán `apps-script/MotFile.gs` vào tệp `Mã`, `apps-script/Zalo.gs` vào tệp `Zalo`, `apps-script/LienDoi.gs` vào tệp `LienDoi`. Trong `Mã`, thay `__MAKHOA__` bằng mã khóa riêng (không đưa mã khóa thật lên GitHub).
3. (Có thể bỏ qua) Mã khóa mặc định nằm trong code; API key Gemini nhập ở hộp Cài đặt của trang.
   - `MA_KHOA`: mã khóa tự đặt (dài, khó đoán)
   - `GEMINI_KEY`: API key Gemini (aistudio.google.com)
   - (tùy chọn) `GEMINI_MODEL`, mặc định `gemini-2.5-flash`
4. Chọn hàm `caiDat` → **Chạy** → cấp quyền. Hàm này quét Drive lần đầu và đặt lịch quét mỗi giờ.
5. **Triển khai** → **Triển khai mới** → Ứng dụng web → *Thực thi với tư cách*: **Tôi**; *Ai có quyền truy cập*: **Bất kỳ ai** → chép địa chỉ `/exec`.
   (Bất kỳ ai mở được địa chỉ, nhưng không có mã khóa thì không đọc/ghi được gì.)
6. Mở trang GitHub → **Cài đặt** → dán địa chỉ `/exec` và mã khóa.

Khi sửa code Apps Script: **Triển khai** → **Quản lý bản triển khai** → ✏ → *Phiên bản*: **Mới** → Triển khai (giữ nguyên địa chỉ).

## Kế hoạch xếp file (Claude soạn, script chạy)

Khi Claude không tự chuyển được file (kết nối Drive của Claude chỉ sửa được file do chính nó tạo), Claude soạn file
`ke-hoach-xep <ngày>.json` vào `_TIN MOI/_HANG CHO (bản tin ghi, script tải)`. Script chạy bằng quyền của chủ Drive:

- Trang hiện nút **▶ Chạy kế hoạch xếp (N thao tác)** → bấm để chạy ngay; hoặc
- Lịch quét mỗi giờ tự chạy kế hoạch trước khi quét.

Thao tác: `move` (chuyển + đổi tên, tạo thư mục nếu thiếu, đánh lại STT theo ngày), `ren` (đổi tên file/thư mục), `copy`, `trash`,
`duan` (thêm/sửa dòng SD_DUAN), `quanhe` (thêm dòng SD_QUANHE nếu chưa có). Chạy xong file đổi tên thành `da-chay … .json`,
kết quả/lỗi từng thao tác ghi ngay trong file.

## Zalo tự động (`apps-script/Zalo.gs`, không cần Claude)

Tạo thêm tệp kịch bản `Zalo` trong dự án Apps Script, dán `Zalo.gs`, chạy hàm `caiDatZalo` một lần.

- Mỗi giờ script quét `_ZALO_TAM` (bỏ qua file vừa tải < 10 phút):
  1. Trùng MD5 với file đã có trong kho → thùng rác.
  2. File nén, file khớp từ khóa "KHÔNG LIÊN QUAN" → `_ZALO_TAM/_KHONG LIEN QUAN QH (lay ve)`.
  3. OCR trang đầu bằng Google Drive → số hiệu, ngày ban hành, cơ quan, trích yếu, nhãn. Khớp đúng 1 dự án
     (theo tab `SD_TUKHOA`, xét trên tên file + trích yếu) → xếp thẳng, đánh STT.
  4. Còn mơ hồ → `_TIN MOI/Chờ duyệt` + Gemini đề xuất → duyệt trên trang.
  5. Bộ bản vẽ QHC xã → tìm tên xã bằng tìm kiếm toàn văn Drive (không ra thì hỏi Gemini) → `6. QH CHUNG XÃ/Xã …/năm/Hồ sơ … (Zalo dd.mm.yyyy)`.
- Mỗi lượt 200 giây, chừa 80 giây cuối cho bước xếp bộ bản vẽ. Bản vẽ rõ tên (QH05…, -Model, TMTH…) không OCR; tên mở đầu bằng ngày hoặc có chữ công văn/báo cáo… không tính là bản vẽ.
- File nằm trong `Chờ duyệt` mà không có dòng HÀNG CHỜ (lượt trước bị ngắt) được phân loại lại, 1 file mỗi giờ.
- Kế hoạch xếp chuyển file đang ở HÀNG CHỜ thì dòng đó tự ghi "Đã xếp".
- Nhật ký: tab `ZALO_NHAT_KY`. Bản tin 8h45: `_TIN MOI/dd.mm.yyyy - Bản tin Zalo` + thẻ "Zalo mới" ở mục Tải lên & duyệt.
- Kế hoạch xếp có thêm thao tác `{op:"trungThi", id, voiId, neuKhac:{toId, sub, ten}}`.

- Tên file/thư mục do script đặt tối đa 100 ký tự (hàm `sach_`), để đường dẫn trên máy không quá 200 ký tự. Thư mục xã chỉ đặt "Xã …".
- File chờ duyệt bị Gemini quá tải (429/5xx) được tự phân loại lại, tối đa 3 file mỗi giờ.

## Tra cứu liên đới (`apps-script/LienDoi.gs`)

Chạy ké lịch mỗi giờ của Zalo: OCR tối đa 5 văn bản mới, lấy các số hiệu được dẫn (đủ loại, số, ngày) rồi nối với văn bản có trong kho.

- Tab `TRA CỨU LIÊN ĐỚI`: gõ số hiệu, dự án, xã vào ô B1 → văn bản, dẫn tới đâu, được văn bản nào dẫn, dự án liên đới.
- Tab `VB CẦN BỔ SUNG`: văn bản được từ 3 văn bản trở lên dẫn mà kho chưa có. Tab ẩn `LD_DULIEU`: dữ liệu nền.
- Chạy tay: hàm `lienDoiNgay`.

Đổi tên thư mục dự án thì sửa luôn cột Thư mục ở `SD_DUAN` và đường dẫn ở `SD_TUKHOA`, nếu không lần quét sau sẽ sinh dòng "Chưa xếp".

## Mục lục (`apps-script/muc-luc/`, dự án Apps Script "cap nhat danh muc")

Dự án riêng: 21h hằng ngày ghi lại tab MỤC LỤC, THỐNG KÊ; 9h20 tải các link trong `hangcho-*.json`.
Mục lục lấy danh sách qua Drive API, 20 thư mục mỗi lần gọi (~15 giây; cách cũ hỏi từng file nên quá 6 phút).
Chỉ nhận file tên `hangcho-*.json`, không đụng `so-do-cache.json` và `ke-hoach-xep*.json`.

## Khi sửa mã

GitHub không tự đẩy mã sang Google. Sửa ở đây xong phải dán sang Apps Script, rồi **Triển khai → Quản lý các tùy chọn triển khai → ✏ → Phiên bản mới**.
Chép ngược từ Google về thì phải đổi mã khóa thật trong tệp `Mã` thành `__MAKHOA__` trước.
