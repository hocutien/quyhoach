/**
 * ZALO TỰ ĐỘNG – xếp file trong _ZALO_TAM mà không cần Claude (0 token Claude).
 *
 * Tầng 1 – luật cứng, không AI:
 *   • Trùng MD5 với file đã có trong kho (hoặc trùng nhau trong _ZALO_TAM) → thùng rác.
 *   • File nén (.zip/.rar – sổ mục kê) và file khớp từ khóa "KHÔNG LIÊN QUAN" → _KHONG LIEN QUAN QH (lay ve).
 *   • Đọc chữ trang đầu bằng OCR của Google Drive (miễn phí) → số hiệu, ngày ban hành, cơ quan, trích yếu, nhãn.
 *   • Bảng từ khóa SD_TUKHOA (anh tự thêm dòng) → dự án. Đủ số hiệu + ngày + đúng 1 dự án → XẾP THẲNG, đánh STT.
 * Tầng 2 – Gemini (miễn phí): file còn mơ hồ → _TIN MOI/Chờ duyệt + tab HÀNG CHỜ → anh bấm Duyệt trên trang.
 * Bộ hồ sơ bản vẽ QHC xã (01., QH05_, -Layout1, -Model, Thuyết minh…): tìm tên xã bằng tìm kiếm toàn văn của Drive,
 *   không ra thì hỏi Gemini 1 file → chuyển cả bộ vào 6. QH CHUNG XÃ/Xã …/năm/"Hồ sơ QHC xã … (Zalo dd.mm.yyyy)".
 * Nhật ký: tab ZALO_NHAT_KY. Bản tin 8h45: Google Doc "dd.mm.yyyy - Bản tin Zalo" trong _TIN MOI + thẻ trên trang.
 *
 * Cài một lần: chạy hàm caiDatZalo() (tạo tab, đặt lịch mỗi giờ + bản tin 8h45).
 */
const ZALO_ID = '1_0es47uQ9hw-OzXc68ePOlsAfZJtGUWA';
const ZALO_KLQ = '_KHONG LIEN QUAN QH (lay ve)';
const ZALO_KHAC_PB = '_KHAC PHIEN BAN (xem lai)';
const ZALO_CHUA_RO = '_BO HO SO CHUA RO (xep tay)';
const QHC_XA_PATH = '6. QH CHUNG XÃ (sau sáp nhập 2025)';
const TIN_MOI_PATH = '_TIN MOI';
const TAB_TUKHOA = 'SD_TUKHOA';
const HDR_TUKHOA = ['Từ khóa (cách nhau dấu |, không phân biệt hoa thường)', 'Loại (DỰ ÁN / KHÔNG LIÊN QUAN)',
  'Mã dự án (SD_DUAN) hoặc đường dẫn thư mục', 'Mức (Ưu tiên / Cụ thể / Chung)', 'Nhãn ép (trống = tự nhận)', 'Ghi chú'];
const TAB_ZLOG = 'ZALO_NHAT_KY';
const HDR_ZLOG = ['Thời gian', 'Tên gốc', 'Kết quả', 'Đích / tên mới', 'Ghi chú', 'fileId', 'Link'];
const ZALO_CHO_PHUT = 10;          // file mới tải < 10 phút thì để lượt sau (đồng bộ có thể đang dở)
const ZALO_OCR_MAX = 10 * 1024 * 1024;
const ZALO_GEMINI_MAX = 20 * 1024 * 1024;   // file lớn hơn: không gửi Gemini (dễ quá 6 phút)
const ZALO_FILE_LON = '_FILE LON (xep tay)';

const SEED_TUKHOA = [
  ['nhiệm vụ quy hoạch.*Ngũ Lạc|phân khu.*Khu công nghiệp Ngũ Lạc|QHPK.*Ngũ Lạc|NVQH.*NGU LAC', 'DỰ ÁN', '3. KKT ĐỊNH AN/2. KCN Ngũ Lạc/QHPK KCN Ngũ Lạc (điều chỉnh)', 'Ưu tiên', 'Lập - Công bố QH', ''],
  ['bồi thường.*Khu công nghiệp Ngũ Lạc|giải phóng mặt bằng.*Khu công nghiệp Ngũ Lạc|GPMB KCN Ngũ Lạc|BỒI THƯỜNG KCN', 'DỰ ÁN', 'gpmbnl', 'Ưu tiên', 'GPMB', ''],
  ['ĐT914|ĐT 914|Tỉnh lộ 914|đường tỉnh 914|đường vào Khu công nghiệp Ngũ Lạc|Đường vào KCN Ngũ Lạc', 'DỰ ÁN', 'dt914', 'Ưu tiên', '', ''],
  ['một số dự án trọng điểm|các dự án trọng điểm|dự án trọng điểm:|các công trình trọng điểm', 'DỰ ÁN', 'datd', 'Ưu tiên', '', 'Báo cáo chung nhiều dự án'],
  ['Cổ Chiên 2', 'DỰ ÁN', '2. TỈNH/Dự án trọng điểm/Cầu Cổ Chiên 2', 'Ưu tiên', '', ''],
  ['QL54 - ĐH38|ĐH38|đường huyện 38', 'DỰ ÁN', 'ql54dh38', 'Ưu tiên', '', ''],
  ['CT\\.33|CT33|cao tốc Vĩnh Long - Cần Thơ|Hồ Chí Minh - Vĩnh Long - Cần Thơ - Cà Mau', 'DỰ ÁN', 'ct33', 'Cụ thể', '', ''],
  ['CT\\.36|CT36|Hồng Ngự - Trà Vinh|An Hữu - Trà Vinh', 'DỰ ÁN', 'ct36', 'Cụ thể', '', ''],
  ['QL60|Quốc lộ 60|Cổ Chiên - Đại Ngãi', 'DỰ ÁN', 'ql60', 'Cụ thể', '', ''],
  ['QL54|Quốc lộ 54', 'DỰ ÁN', '1. QUỐC GIA - NGÀNH/QL54 cải tạo nâng cấp', 'Cụ thể', '', ''],
  ['Green iP|Green i-Park|hạ tầng Khu công nghiệp Ngũ Lạc', 'DỰ ÁN', '3. KKT ĐỊNH AN/2. KCN Ngũ Lạc/Hạ tầng KCN Ngũ Lạc (Green iP-2)', 'Cụ thể', '', ''],
  ['D3A|vành đai phía tây sông Long Toàn', 'DỰ ÁN', 'd3a', 'Cụ thể', '', ''],
  ['D1B', 'DỰ ÁN', 'd1b', 'Cụ thể', '', ''],
  ['Tuyến đường số 03|tuyến đường số 3|cầu Long Toàn - sông Giồng Ổi', 'DỰ ÁN', '3. KKT ĐỊNH AN/1. Đô thị Duyên Hải/7. Tuyến đường số 03', 'Cụ thể', '', ''],
  ['kè chống sạt lở.*Trường Long Hòa|kè.*Trường Long Hòa', 'DỰ ÁN', 'ke', 'Cụ thể', '', ''],
  ['hành lang ven biển', 'DỰ ÁN', 'hlvb', 'Cụ thể', '', ''],
  ['đường bộ ven biển|Hàm Luông 2', 'DỰ ÁN', 'venbien', 'Cụ thể', '', ''],
  ['ĐT913|ĐT 913|ĐT\\.913', 'DỰ ÁN', 'dt913', 'Cụ thể', '', ''],
  ['ĐT915B|ĐT 915B', 'DỰ ÁN', 'dt915b', 'Cụ thể', '', ''],
  ['ĐT912B|ĐT 912B', 'DỰ ÁN', '2. TỈNH/ĐT912B mở rộng (Tiểu Cần)', 'Cụ thể', '', ''],
  ['ĐT912 kéo dài|ĐT 912 kéo dài|Mỹ Chánh', 'DỰ ÁN', '2. TỈNH/ĐT912 kéo dài (QL54 Mỹ Chánh - QL53 Cầu Ngang)', 'Cụ thể', '', ''],
  ['ĐT911|ĐT 911', 'DỰ ÁN', '2. TỈNH/ĐT911 nâng cấp (Tập Sơn)', 'Cụ thể', '', ''],
  ['Đường D6', 'DỰ ÁN', '4. ĐÔ THỊ NGOÀI KKT/TP Trà Vinh/Đường D6 mở rộng TP Trà Vinh', 'Cụ thể', '', ''],
  ['Vũ Đình Liệu', 'DỰ ÁN', '4. ĐÔ THỊ NGOÀI KKT/TP Trà Vinh/Đường Vũ Đình Liệu (đoạn còn lại)', 'Cụ thể', '', ''],
  ['Trương Văn Kỉnh', 'DỰ ÁN', '4. ĐÔ THỊ NGOÀI KKT/TP Trà Vinh/Đường Trương Văn Kỉnh (P. Long Đức)', 'Cụ thể', '', ''],
  ['KCN Long Đức|Khu công nghiệp Long Đức', 'DỰ ÁN', '4. ĐÔ THỊ NGOÀI KKT/TP Trà Vinh/KCN Long Đức (điều chỉnh QHCT)', 'Cụ thể', '', ''],
  ['Tây Nam phường 7|KĐT Tây Nam', 'DỰ ÁN', 'tnp7', 'Cụ thể', '', ''],
  ['Pali', 'DỰ ÁN', 'pali', 'Cụ thể', '', ''],
  ['Khu dân cư Tuyến số 1|KDC Tuyến số 1', 'DỰ ÁN', 'kdct1', 'Cụ thể', '', ''],
  ['Căn cứ Tỉnh ủy', 'DỰ ÁN', 'ditich', 'Cụ thể', '', ''],
  ['KCN Cổ Chiên|Khu công nghiệp Cổ Chiên|Nhị Long', 'DỰ ÁN', 'kccc', 'Cụ thể', '', ''],
  ['Cầu Quan', 'DỰ ÁN', 'kccq', 'Cụ thể', '', ''],
  ['hệ số điều chỉnh giá đất|bảng giá đất|giá đất cụ thể', 'DỰ ÁN', 'giadat', 'Cụ thể', '', ''],
  ['tách thửa|hợp thửa|hạn mức giao đất', 'DỰ ÁN', 'csdd', 'Cụ thể', '', ''],
  ['phát triển Khu công nghiệp tỉnh|Đề án phát triển khu công nghiệp', 'DỰ ÁN', '2. TỈNH/Đề án khu công nghiệp 2025-2030', 'Cụ thể', '', ''],
  ['cụm công nghiệp', 'DỰ ÁN', 'ccn', 'Cụ thể', '', ''],
  ['Chương trình phát triển đô thị', 'DỰ ÁN', '2. TỈNH/Chương trình phát triển đô thị', 'Cụ thể', '', ''],
  ['thành lập phường|sắp xếp đơn vị hành chính|địa giới hành chính', 'DỰ ÁN', 'dgh', 'Cụ thể', '', ''],
  ['giấy phép xây dựng có thời hạn', 'DỰ ÁN', '2. TỈNH/Quy định cấp GPXD có thời hạn', 'Cụ thể', '', ''],
  ['ấp Giồng Lớn', 'DỰ ÁN', '2. TỈNH/Cầu và đường GTNT ấp Giồng Lớn (Cầu Kè)', 'Cụ thể', '', ''],
  ['Nghị quyết 274|NQ 274|274/2025', 'DỰ ÁN', 'nq274', 'Cụ thể', '', ''],
  ['điện gió Thăng Long', 'DỰ ÁN', '2. TỈNH/Dự án ngoài ngân sách/Điện gió Thăng Long (Long Vĩnh)', 'Cụ thể', '', ''],
  ['cảng biển Trà Vinh', 'DỰ ÁN', 'cangtv', 'Cụ thể', '', ''],
  ['bến tổng hợp Định An|cảng Định An', 'DỰ ÁN', 'cangda', 'Cụ thể', '', ''],
  ['Đôn Xuân', 'DỰ ÁN', '3. KKT ĐỊNH AN/4. KCN Đôn Xuân - Đôn Châu', 'Cụ thể', '', ''],
  ['Ba Động', 'DỰ ÁN', '3. KKT ĐỊNH AN/6. Khu du lịch Ba Động', 'Cụ thể', '', ''],
  ['KCN Định An|Khu công nghiệp Định An', 'DỰ ÁN', '3. KKT ĐỊNH AN/7. KCN Định An (Đôn Châu)', 'Cụ thể', '', ''],
  ['cảng.*Long Toàn|dịch vụ cảng Long Toàn', 'DỰ ÁN', '3. KKT ĐỊNH AN/5. Khu cảng và dịch vụ cảng Long Toàn', 'Chung', '', ''],
  ['Long Vĩnh', 'DỰ ÁN', '3. KKT ĐỊNH AN/8. Khu dự trữ phát triển KCN Long Vĩnh', 'Chung', '', ''],
  ['QL53|Quốc lộ 53', 'DỰ ÁN', '1. QUỐC GIA - NGÀNH/QL53 nâng cấp mở rộng', 'Chung', '', ''],
  ['quy hoạch sử dụng đất|kế hoạch sử dụng đất', 'DỰ ÁN', 'sdd0', 'Chung', '', ''],
  ['quy hoạch tỉnh', 'DỰ ÁN', 'qhvl', 'Chung', '', ''],
  ['đầu tư công|dự án trọng điểm|giải ngân vốn', 'DỰ ÁN', 'datd', 'Chung', '', ''],
  ['Khu kinh tế Định An|KKT Định An', 'DỰ ÁN', 'kkt', 'Chung', '', ''],
  ['thi hành án|THADS|bảng lương|sao kê|đăng ký doanh nghiệp|Agribank|hợp đồng mua bán|TB-TCS|vụ án|khoản vay|đề xuất giải ngân|lệ phí trước bạ|cho thuê BĐS',
    'KHÔNG LIÊN QUAN', ZALO_KLQ, 'Cụ thể', '', 'Chỉ áp dụng khi không khớp dự án mức Ưu tiên/Cụ thể']
];

/* ---------- Cài đặt ---------- */
function caiDatZalo() {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  bangTuKhoa_(ss); soNhatKy_(ss);
  ScriptApp.getProjectTriggers().filter(t => ['xuLyZaloTuDong', 'banTinZalo'].indexOf(t.getHandlerFunction()) >= 0)
    .forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('xuLyZaloTuDong').timeBased().everyHours(1).create();
  ScriptApp.newTrigger('banTinZalo').timeBased().atHour(8).nearMinute(45).everyDays(1).inTimezone('Asia/Ho_Chi_Minh').create();
  Logger.log('Đã cài: xử lý _ZALO_TAM mỗi giờ, bản tin Zalo 8h45 hằng ngày.');
}

function bangTuKhoa_(ss) {
  let sh = ss.getSheetByName(TAB_TUKHOA);
  if (!sh) {
    sh = ss.insertSheet(TAB_TUKHOA);
    sh.getRange(1, 1, 1, HDR_TUKHOA.length).setValues([HDR_TUKHOA]).setFontWeight('bold');
    sh.getRange(2, 1, SEED_TUKHOA.length, HDR_TUKHOA.length).setValues(SEED_TUKHOA);
    sh.setFrozenRows(1); sh.setColumnWidth(1, 420); sh.setColumnWidth(3, 360);
  }
  return sh;
}
function soNhatKy_(ss) {
  let sh = ss.getSheetByName(TAB_ZLOG);
  if (!sh) {
    sh = ss.insertSheet(TAB_ZLOG);
    sh.getRange(1, 1, 1, HDR_ZLOG.length).setValues([HDR_ZLOG]).setFontWeight('bold');
    sh.setFrozenRows(1); sh.setColumnWidth(2, 320); sh.setColumnWidth(4, 420);
  }
  return sh;
}

/** Lịch mỗi giờ. */
function xuLyZaloTuDong() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  const t0 = Date.now();
  try {
    xuLyZalo_(200000); thuLaiGemini_(t0 + 200000); nhatMoCoi_(t0 + 200000);
    if (Date.now() < t0 + 240000) try { capNhatLienDoi_(t0 + 270000); } catch (x) { Logger.log('Liên đới: ' + x); }
  } finally { lock.releaseLock(); }
}

/** Dòng chờ duyệt mà Gemini lỗi quá tải (429/5xx): tự phân loại lại, tối đa 3 file mỗi giờ. */
function thuLaiGemini_(hetGio) {
  const sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName(TAB_QUEUE);
  if (!sh || sh.getLastRow() < 2) return 0;
  const v = sh.getRange(2, 1, sh.getLastRow() - 1, 9).getValues();
  let n = 0;
  for (let i = 0; i < v.length && n < 3 && Date.now() < hetGio; i++) {
    if (String(v[i][5]).trim() !== 'Chờ duyệt' || !/Gemini lỗi (429|5\d\d)/.test(String(v[i][7]))) continue;
    n++;
    try { phanLoai_(String(v[i][8]), i + 2, null); } catch (x) { Logger.log('Thử lại Gemini, dòng ' + (i + 2) + ': ' + x); }
  }
  return n;
}

/** File nằm trong Chờ duyệt mà không có dòng HÀNG CHỜ (lượt trước bị Google ngắt giữa chừng) → phân loại lại, 1 file mỗi giờ. */
function nhatMoCoi_(hetGio) {
  if (Date.now() > hetGio) return;
  try {
    const sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName(TAB_QUEUE), co = idsTrongKeHoach_();
    if (sh.getLastRow() > 1) sh.getRange(2, 9, sh.getLastRow() - 1, 1).getValues().forEach(r => co[String(r[0])] = 1);
    const it = getPath_(INBOX_PATH, true).getFiles();
    while (it.hasNext()) {
      const f = it.next();
      if (co[f.getId()] || !/\.(pdf|docx?|xlsx?|jpe?g|png)$/i.test(f.getName()) || f.getSize() > ZALO_GEMINI_MAX) continue;
      if (Date.now() - f.getLastUpdated().getTime() < 30 * 60000) continue;
      phanLoai_(f.getId(), null, 'Zalo (tự động)'); return;
    }
  } catch (x) { Logger.log('Nhặt file sót: ' + x); }
}

/* ---------- Xử lý chính ---------- */
function xuLyZalo_(maxMs) {
  const t0 = Date.now(), ss = SpreadsheetApp.openById(SHEET_ID);
  const zalo = DriveApp.getFolderById(ZALO_ID);
  const daGiu = idsTrongKeHoach_();
  const nay = Date.now(), files = [];
  const it = zalo.getFiles();
  while (it.hasNext()) {
    const f = it.next();
    if (daGiu[f.getId()]) continue;
    if (nay - f.getDateCreated().getTime() < ZALO_CHO_PHUT * 60000) continue;
    files.push(f);
  }
  const kq = { tong: files.length, trung: 0, klq: 0, xep: 0, cho: 0, bo: 0, chuaRo: 0, conLai: 0 };
  if (!files.length) return kq;
  files.sort((a, b) => a.getSize() - b.getSize());

  const shLog = soNhatKy_(ss);
  const ghi = (f, ketQua, dich, ghiChu) => { // ghi ngay để lượt chạy bị ngắt giữa chừng vẫn còn nhật ký
    try { shLog.appendRow([new Date(), f.getName(), ketQua, dich || '', ghiChu || '', f.getId(), f.getUrl()]); SpreadsheetApp.flush(); } catch (x) { Logger.log('Không ghi được nhật ký: ' + x); }
  };
  const trungKho = []; // {t, path} file trùng kho → dùng đoán dự án cho bộ hồ sơ cùng lần tải
  const md5Kho = chiMucMd5_();
  const tuKhoa = docTuKhoa_(ss);
  const payload = buildPayload_(), byId = {};
  payload.nodes.forEach(n => byId[n.id] = n);
  const thayDoi = {};
  const banVe = [];

  for (const f of files) {
    if (Date.now() - t0 > maxMs - 80000) { kq.conLai++; continue; } // chừa 80 giây xếp bộ hồ sơ, không thì bản vẽ kẹt mãi
    try {
      const md5 = md5Cua_(f.getId());
      if (md5 && md5Kho[md5] && md5Kho[md5].id !== f.getId()) {
        if (md5Kho[md5].path !== '_ZALO_TAM') trungKho.push({ t: f.getDateCreated().getTime(), path: md5Kho[md5].path });
        f.setTrashed(true); kq.trung++;
        ghi(f, 'Trùng – thùng rác', md5Kho[md5].path, 'Đã có: ' + md5Kho[md5].name); continue;
      }
      if (md5) md5Kho[md5] = { id: f.getId(), name: f.getName(), path: '_ZALO_TAM' };
      const ten = f.getName();
      if (/\.(zip|rar|7z)$/i.test(ten)) {
        f.moveTo(thuMucCon_(zalo, ZALO_KLQ)); kq.klq++; ghi(f, 'Không liên quan', ZALO_KLQ, 'File nén (sổ mục kê) – không lưu kho'); continue;
      }
      if (banVeRo_(ten)) { banVe.push({ f, chu: '' }); continue; }
      const mime = f.getMimeType();
      const ocr = { loi: '' };
      const chu = (f.getSize() <= ZALO_OCR_MAX && /pdf|image|word|google-apps\.document|text\//i.test(mime) && !/sheet|presentation/i.test(mime)) ? docChuDau_(f, ocr) : '';
      const vb = phanTichVB_(chu);
      const khopTy = khopTuKhoa_(ten + '\n' + vb.tyDay, tuKhoa, byId);
      const khop = khopTy.duAn ? khopTy : khopTuKhoa_(ten + '\n' + chu.slice(0, 3000), tuKhoa, byId);
      if (!khopTy.duAn && khop.duAn) khop.moHo = true; // chỉ thấy trong thân văn bản → để Gemini xem
      if (khopTy.klq && !khop.duAn) {
        f.moveTo(thuMucCon_(zalo, ZALO_KLQ)); kq.klq++; ghi(f, 'Không liên quan', ZALO_KLQ, 'Khớp từ khóa: ' + khopTy.klq); continue;
      }
      if (laBanVe_(ten, vb)) { banVe.push({ f, chu }); continue; }
      if (vb.so && vb.ngay && khop.duAn && !khop.moHo) {
        const nhan = khop.nhan || nhanTuDong_(vb, chu);
        const ext = (ten.match(/\.[A-Za-z0-9]{2,5}$/) || [''])[0].toLowerCase();
        const tenMoi = sach_(vb.ngay + ' [' + nhan + '] ' + vb.coQuan + ' - ' + vb.so + ' ' + vb.trichYeu) + ext;
        const dich = getPath_(khop.duAn + '/' + vb.ngay.slice(6), true);
        f.moveTo(dich); f.setName(tenMoi); danhSo_(dich);
        thayDoi[khop.duAn + '/' + vb.ngay.slice(6)] = 1; kq.xep++;
        ghi(f, 'Xếp thẳng', khop.duAn + '/' + vb.ngay.slice(6) + '/' + f.getName(), 'Từ khóa: ' + khop.tu); continue;
      }
      // Mơ hồ → Gemini đề xuất, chờ duyệt
      if (f.getSize() > ZALO_GEMINI_MAX) {
        f.moveTo(thuMucCon_(zalo, ZALO_FILE_LON)); kq.chuaRo++;
        ghi(f, 'File lớn – xếp tay', ZALO_FILE_LON, 'Trên ' + (ZALO_GEMINI_MAX >> 20) + ' MB, không gửi Gemini' + (khop.duAn ? ' – gợi ý: ' + khop.ds.join(', ') : '')); continue;
      }
      f.moveTo(getPath_(INBOX_PATH, true));
      let ghiChu = (ocr.loi ? 'OCR lỗi ' + ocr.loi + '; ' : '') + (!vb.so ? 'Chưa đọc được số hiệu' : !vb.ngay ? 'Chưa đọc được ngày' : !khop.duAn ? 'Không khớp từ khóa dự án' : !khopTy.duAn ? 'Dự án chỉ thấy trong thân văn bản (' + khop.ds.join(', ') + ')' : 'Khớp nhiều dự án: ' + khop.ds.join(', '));
      try { const r = phanLoai_(f.getId(), null, 'Zalo (tự động)'); ghiChu += ' → Gemini: ' + r.thuMuc; } catch (x) { ghiChu += ' → Gemini lỗi: ' + String(x.message || x).slice(0, 80); }
      kq.cho++; ghi(f, 'Chờ duyệt', INBOX_PATH, ghiChu);
    } catch (x) {
      ghi(f, 'Lỗi', '', String(x && x.message || x).slice(0, 200));
    }
  }

  if (banVe.length && Date.now() - t0 < maxMs) {
    const r = xepBoHoSo_(banVe, zalo, t0, maxMs, ghi, trungKho);
    kq.bo += r.bo; kq.chuaRo += r.chuaRo; Object.assign(thayDoi, r.thayDoi);
  }

  try { if (Object.keys(thayDoi).length) vaCache_(Object.keys(thayDoi)); } catch (x) {}
  PropertiesService.getScriptProperties().setProperty('ZALO_LUC', Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'dd.MM.yyyy HH:mm'));
  return kq;
}

/* ---------- Bộ hồ sơ bản vẽ QHC xã ---------- */
/** Tên mở đầu bằng ngày (19.12.2026, 04-12-26) hoặc có chữ công văn, báo cáo… là văn bản, không phải bản vẽ. */
function laVanBan_(ten) {
  const s = boDau_(ten).toLowerCase().replace(/[_\s]+/g, ' ');
  return /^\d{1,2}[.\-]\d{1,2}[.\-]\d{2,4}/.test(s) || /(^|[^a-z])(cv|ttr|bc|qd|cong van|to trinh|bao cao|quyet dinh|dang ky|cam ket|de nghi|giay moi|thong bao)([^a-z]|$)/.test(s);
}
/** Bản vẽ/thuyết minh nhận ra ngay từ tên (QH05…, -Model, Layout1, TMTH…) → khỏi OCR. */
function banVeRo_(ten) {
  return !laVanBan_(ten) && /^QH[-_ ]?\d{1,2}|layout\d*\.|-model\.|^\d{1,2}[.\-_ ]+ *so ?do|^tm(th)?[-_ ]|^thuyet ?minh/i.test(boDau_(ten));
}
function laBanVe_(ten, vb) {
  if (vb.so && vb.ngay) return false;
  if (laVanBan_(ten)) return false;
  return /^(\d{1,2}[.\-_ ]|QH\d{1,2}[._ \-])|layout\d*\.|-model\.|bando|ban ?do|sodo|so ?do|ban ?ve|banve|thuy[eế]t ?minh|^tm[ _]|quy ?dinh ?quan ?ly|ph[uụ] ?l[uụ]c|^qhc[ _]/i.test(ten);
}

function xepBoHoSo_(ds, zalo, t0, maxMs, ghi, trungKho) {
  const r = { bo: 0, chuaRo: 0, thayDoi: {} };
  const homNay0 = Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'dd.MM.yyyy');
  // (a) Cùng lần tải có file trùng kho → cả bộ thuộc dự án đó
  const duAnCua = t => {
    const ps = (trungKho || []).filter(d => Math.abs(d.t - t) <= 20 * 60000).map(d => d.path.split(/\/20\d{2}(?:\/|$)/)[0]);
    const u = ps.filter((p, i) => ps.indexOf(p) === i);
    return u.length === 1 && u[0].indexOf('_ZALO_TAM') !== 0 ? u[0] : '';
  };
  const conBo = [];
  ds.forEach(x => {
    const da = duAnCua(x.f.getDateCreated().getTime());
    if (!da) { conBo.push(x); return; }
    const d = getPath_(da + '/' + homNay0.slice(6) + '/xx.xx.' + homNay0.slice(6) + ' [Tham khảo - Dự thảo] Hồ sơ bổ sung (Zalo ' + homNay0 + ')', true);
    x.f.moveTo(d); r.bo++; r.thayDoi[da + '/' + homNay0.slice(6)] = 1;
    ghi(x.f, 'Bộ hồ sơ QHC xã', da + '/' + homNay0.slice(6) + '/' + d.getName(), 'Theo dự án của file trùng cùng lần tải');
  });
  ds = conBo;
  if (!ds.length) return r;
  const goc = getPath_(QHC_XA_PATH, true);
  const xaThuMuc = {};
  const itx = goc.getFolders();
  while (itx.hasNext()) {
    const d = itx.next(), m = d.getName().match(/^Xã\s+([^(]+?)\s*(\(|$)/i);
    if (m) xaThuMuc[m[1].trim().toLowerCase()] = { ten: m[1].trim(), folder: d };
  }
  const gan = {}; // fileId -> tên xã (thường)
  const timTheoXa = ten => {
    const q = "'" + ZALO_ID + "' in parents and trashed = false and (fullText contains '\"quy hoạch chung xã " + ten.replace(/'/g, '') + "\"' or fullText contains '\"quy hoạch chung đô thị " + ten.replace(/'/g, '') + "\"')";
    const it = DriveApp.searchFiles(q), ids = [];
    while (it.hasNext()) ids.push(it.next().getId());
    return ids;
  };
  const conLai = () => ds.filter(x => gan[x.f.getId()] === undefined);
  const ganXa = key => {
    timTheoXa(xaThuMuc[key].ten).forEach(id => { if (gan[id] === undefined) gan[id] = key; else if (gan[id] !== key) gan[id] = null; });
    ds.forEach(x => { // tên xã trong chữ OCR hoặc tên file (vd LongHuu)
      const s = (x.chu.slice(0, 2000) + ' ' + x.f.getName()).toLowerCase(), k = key.replace(/\s+/g, '');
      if ((s.indexOf('xã ' + key) >= 0 || boDau_(s).replace(/[\s_]+/g, '').indexOf(boDau_(k)) >= 0) && gan[x.f.getId()] === undefined) gan[x.f.getId()] = key;
    });
  };
  Object.keys(xaThuMuc).forEach(ganXa);

  // Xã chưa có thư mục: hỏi Gemini 1 file nhỏ nhất còn lại (tối đa 3 lần mỗi lượt)
  for (let lan = 0; lan < 3 && conLai().length && Date.now() - t0 < maxMs - 60000; lan++) {
    const mau = conLai().sort((a, b) => a.f.getSize() - b.f.getSize())[0];
    let ai = {};
    try { ai = hoiXaGemini_(mau.f); } catch (x) { gan[mau.f.getId()] = null; continue; }
    const ten = String(ai.xa || '').replace(/^xã\s+/i, '').trim();
    if (ai.la_qhc_xa === false) { // không phải QHC xã → tìm dự án theo tên đồ án
      const k = khopTuKhoa_(String(ai.ten_qh || ''), docTuKhoa_(SpreadsheetApp.openById(SHEET_ID)), {});
      const nhom = conLai();
      nhom.forEach(x => { gan[x.f.getId()] = null; });
      if (k.duAn && !k.moHo) {
        const d = getPath_(k.duAn + '/' + homNay0.slice(6) + '/xx.xx.' + homNay0.slice(6) + ' [Tham khảo - Dự thảo] ' + sach_(ai.ten_qh, 50) + ' (Zalo ' + homNay0 + ')', true);
        nhom.forEach(x => { x.f.moveTo(d); r.bo++; ghi(x.f, 'Bộ hồ sơ QHC xã', k.duAn + '/' + d.getName(), 'Gemini: ' + String(ai.ten_qh).slice(0, 80)); x.daXep = true; });
        r.thayDoi[k.duAn + '/' + homNay0.slice(6)] = 1;
      }
      break;
    }
    if (!ten) { gan[mau.f.getId()] = null; continue; }
    const key = ten.toLowerCase();
    if (!xaThuMuc[key]) {
      const tenTM = 'Xã ' + ten; // tên ngắn; các xã cũ ghi ở phần mô tả thư mục
      xaThuMuc[key] = { ten, folder: goc.createFolder(tenTM).setDescription(ai.xa_cu ? 'Sáp nhập từ: ' + ai.xa_cu : ''), moi: true };
    }
    ganXa(key);
    if (gan[mau.f.getId()] === undefined) gan[mau.f.getId()] = key;
  }

  const homNay = Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'dd.MM.yyyy');
  const nam = homNay.slice(6), hoSo = {};
  ds.forEach(x => {
    if (x.daXep) return;
    const key = gan[x.f.getId()];
    if (!key) {
      x.f.moveTo(thuMucCon_(zalo, ZALO_CHUA_RO)); r.chuaRo++;
      ghi(x.f, 'Bộ hồ sơ chưa rõ xã', ZALO_CHUA_RO, 'Cần xếp tay'); return;
    }
    const xa = xaThuMuc[key];
    if (!hoSo[key]) {
      const namTM = thuMucCon_(xa.folder, nam);
      const duoi = '(Zalo ' + homNay + ')';
      let d = null; const it = namTM.getFolders(); let dem = 0;
      while (it.hasNext()) { const c = it.next(); dem++; if (c.getName().indexOf(duoi) >= 0) d = c; }
      dem += namTM.getFiles().hasNext() ? 1 : 0;
      if (!d) d = namTM.createFolder((dem + 1) + '. xx.xx.' + nam + ' [Tham khảo - Dự thảo] Hồ sơ QHC ' + duoi);
      hoSo[key] = d;
      r.thayDoi[QHC_XA_PATH + '/' + xa.folder.getName() + '/' + nam] = 1;
    }
    const tenSach = x.f.getName().replace(/(\.signed)+/gi, '').replace(/\s*\(\d+\)(?=\.[A-Za-z0-9]{2,5}$)/, '');
    x.f.moveTo(hoSo[key]); if (tenSach !== x.f.getName()) x.f.setName(tenSach);
    r.bo++;
    ghi(x.f, 'Bộ hồ sơ QHC xã', xa.folder.getName() + '/' + nam + '/' + hoSo[key].getName(), xa.moi ? 'Tạo thư mục xã mới' : '');
  });
  return r;
}

function hoiXaGemini_(file) {
  const key = prop_('GEMINI_KEY');
  if (!key) throw new Error('Chưa có GEMINI_KEY');
  const model = prop_('GEMINI_MODEL') || 'gemini-2.5-flash';
  const blob = file.getBlob(), bytes = blob.getBytes();
  const part = bytes.length <= 18 * 1024 * 1024 ? { inline_data: { mime_type: file.getMimeType(), data: Utilities.base64Encode(bytes) } }
    : { file_data: { mime_type: file.getMimeType(), file_uri: taiLenGemini_(blob, key) } };
  const prompt = 'Đây là 1 file trong bộ hồ sơ quy hoạch chung xã/phường (tỉnh Vĩnh Long, khu vực Trà Vinh cũ). ' +
    'Đọc khung tên/trang bìa, trả JSON: {"xa": tên xã/phường được lập quy hoạch (chỉ tên, vd "Long Hữu"), ' +
    '"xa_cu": các xã cũ sáp nhập + huyện cũ nếu văn bản ghi (vd "Ninh Thới + Phong Phú + Phong Thạnh, Cầu Kè cũ"), hoặc "", ' +
    '"la_qhc_xa": true nếu đây là đồ án QUY HOẠCH CHUNG của một xã/phường hoặc đô thị thuộc xã (vd "Quy hoạch chung đô thị Càng Long" → xa = "Càng Long"), false nếu là đồ án khác (QH chi tiết/phân khu khu công nghiệp, dự án giao thông…), ' +
    '"ten_qh": tên đồ án/dự án đúng như khung tên (vd "Điều chỉnh tổng thể QHCT Khu công nghiệp Long Đức")}. Không đoán.';
  const body = { contents: [{ role: 'user', parts: [part, { text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0 } };
  const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + key;
  let res = UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify(body), muteHttpExceptions: true });
  if (res.getResponseCode() === 404) {
    const m2 = chonModel_(key); PropertiesService.getScriptProperties().setProperty('GEMINI_MODEL', m2);
    res = UrlFetchApp.fetch(url.replace(/models\/[^:]+:/, 'models/' + m2 + ':'), { method: 'post', contentType: 'application/json', payload: JSON.stringify(body), muteHttpExceptions: true });
  }
  if (res.getResponseCode() !== 200) throw new Error('Gemini ' + res.getResponseCode());
  const txt = (((JSON.parse(res.getContentText()).candidates || [])[0] || {}).content || { parts: [{ text: '{}' }] }).parts.map(p => p.text || '').join('');
  return JSON.parse(txt.replace(/^```json\s*|```\s*$/g, ''));
}

/* ---------- Đọc chữ & phân tích văn bản ---------- */
function docChuDau_(f, ocr) {
  ocr = ocr || {};
  try {
    if (f.getMimeType() === 'application/vnd.google-apps.document') return DocumentApp.openById(f.getId()).getBody().getText().normalize('NFC').slice(0, 8000);
    const tok = ScriptApp.getOAuthToken();
    const c = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + f.getId() + '/copy?ocrLanguage=vi', {
      method: 'post', contentType: 'application/json', headers: { Authorization: 'Bearer ' + tok }, muteHttpExceptions: true,
      payload: JSON.stringify({ name: 'tmp-ocr-' + Date.now(), mimeType: 'application/vnd.google-apps.document' })
    });
    if (c.getResponseCode() !== 200) { ocr.loi = c.getResponseCode() + ' ' + c.getContentText().slice(0, 120).replace(/\s+/g, ' '); return ''; }
    const id = JSON.parse(c.getContentText()).id;
    try {
      const t = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + id + '/export?mimeType=text/plain', { headers: { Authorization: 'Bearer ' + tok }, muteHttpExceptions: true });
      if (t.getResponseCode() !== 200) { ocr.loi = 'export ' + t.getResponseCode(); return ''; }
      const s = t.getContentText().normalize('NFC');
      if (!s.trim()) ocr.loi = 'OCR rỗng';
      return s.slice(0, 8000);
    } finally { try { DriveApp.getFileById(id).setTrashed(true); } catch (x) {} }
  } catch (x) { ocr.loi = String(x.message || x).slice(0, 120); return ''; }
}

function phanTichVB_(chu) {
  const t = String(chu || '').replace(/ /g, ' ').replace(/[ \t]+/g, ' ');
  const flat = t.replace(/\s*\n\s*/g, ' ');
  const out = { so: '', ngay: '', coQuan: '', trichYeu: '', loai: '', duThao: /DỰ THẢO|\(\s*Dự thảo\s*\)/.test(flat.slice(0, 300)), tyDay: '' };
  const ms = flat.match(/Số\s*:?\s*(\d{1,6})\s*[\/\-]?\s*(?:(\d{4})\s*\/\s*)?([A-ZĐ][A-ZĐa-zđ0-9&.]*(?:-[A-ZĐa-zđ0-9&.]+)*)/);
  if (ms) {
    const kh = ms[3].replace(/\.$/, ''), dau = kh.split('-')[0].toUpperCase();
    const map = { 'QĐ': 'QĐ', 'NQ': 'NQ', 'BC': 'BC', 'TTR': 'TTr', 'KH': 'KH', 'GM': 'GM', 'TB': 'TB', 'ĐA': 'ĐA', 'CT': 'CT', 'HD': 'HD', 'KL': 'KL', 'TC': 'TC' };
    out.loai = map[dau] || 'CV';
    out.so = out.loai + ' ' + ms[1] + (ms[2] ? '-' + ms[2] : '');
  }
  let ngayKySo = '';
  if (!ms) { // "Số: /STC-QLĐTC … 13412 Vĩnh Long, ngày 21 tháng 12 năm 2026"
    const a = flat.slice(0, 1500).match(/Số\s*:?\s*\/\s*([A-ZĐ][A-ZĐa-zđ0-9&.]*(?:-[A-ZĐa-zđ0-9&.]+)*)/);
    const b = a && flat.slice(0, 1500).match(/(?:^|\s)(\d{1,6})\s+[A-ZĐ][^\d,]{2,25},\s*ngày\s*(\d{1,2})\s*tháng\s*(\d{1,2})\s*năm\s*(20\d{2})/);
    if (b) {
      out.loai = { 'QĐ': 'QĐ', 'NQ': 'NQ', 'BC': 'BC', 'TTR': 'TTr', 'KH': 'KH', 'GM': 'GM', 'TB': 'TB' }[a[1].split('-')[0].toUpperCase()] || 'CV';
      out.so = out.loai + ' ' + b[1];
      ngayKySo = ('0' + b[2]).slice(-2) + '.' + ('0' + b[3]).slice(-2) + '.' + b[4];
    }
  }
  const iSo = ms ? flat.indexOf(ms[0]) : 0;
  const mn = flat.slice(Math.max(0, iSo - 120), iSo + 320).match(/ngày\s*(\d{1,2})\s*tháng\s*(\d{1,2})\s*năm\s*(20\d{2})/i);
  if (mn) out.ngay = ('0' + mn[1]).slice(-2) + '.' + ('0' + mn[2]).slice(-2) + '.' + mn[3];
  if (ngayKySo) out.ngay = ngayKySo;
  const dauVB = flat.slice(0, Math.max(0, flat.search(/Số\s*:?\s*[\d\/]/)) || 400);
  out.coQuan = coQuan_(dauVB || flat.slice(0, 400));
  const loaiChu = { 'QĐ': 'QUYẾT ĐỊNH', 'NQ': 'NGHỊ QUYẾT', 'BC': 'BÁO CÁO', 'TTr': 'TỜ TRÌNH', 'KH': 'KẾ HOẠCH', 'GM': 'GIẤY MỜI', 'TB': 'THÔNG BÁO', 'ĐA': 'ĐỀ ÁN' }[out.loai];
  let ty = '';
  if (loaiChu) {
    const i = flat.indexOf(loaiChu, ms ? flat.indexOf(ms[0]) : 0);
    if (i >= 0) ty = flat.slice(i + loaiChu.length, i + loaiChu.length + 400);
  }
  if (!ty) { const v = flat.match(/V\/v\s*(.{5,300})/); if (v) ty = v[1]; }
  ty = ty.split(/\s(Căn cứ (?!Tỉnh ủy)|CỘNG H[ÒO]|Kính gửi|Thực hiện|Nhằm|Theo đề nghị|Qua |HỘI ĐỒNG NHÂN|ỦY BAN NHÂN|Ngày \d|_{3,})/)[0];
  ty = ty.replace(/^(Về việc|V\/v|về)\s*/i, '').replace(/[“”"]/g, '').trim();
  out.tyDay = ty.slice(0, 300);
  out.trichYeu = ty.split(/\s+/).slice(0, 16).join(' ').replace(/[,;:\-–]+$/, '');
  return out;
}

function coQuan_(dau) {
  dau = String(dau).replace(/C[ỘO]NG H(?:ÒA|OÀ|OA|ÒA) X[ÃA] H[ỘO]I CH[ỦU] NGH[ĨI]A VI[ỆE]T NAM/gi, ' ').replace(/Độc lập\s*[-–]\s*Tự do\s*[-–]\s*Hạnh phúc/gi, ' ').replace(/[_\-]{3,}/g, ' ').replace(/\s+/g, ' ');
  const s = boDauHoa_(dau);
  const R = [
    [/CHI NHANH PHAT TRIEN QUY DAT\s*(\d)/, m => 'CN PTQĐ ' + m[1]], [/TRUNG TAM PHAT TRIEN QUY DAT/, 'Trung tâm PTQĐ'],
    [/SO XAY DUNG/, 'Sở Xây dựng'], [/SO TAI CHINH/, 'Sở Tài chính'], [/SO NONG NGHIEP/, 'Sở NN&MT'], [/SO NOI VU/, 'Sở Nội vụ'],
    [/SO CONG THUONG/, 'Sở Công Thương'], [/SO VAN HOA/, 'Sở VHTTDL'], [/SO TU PHAP/, 'Sở Tư pháp'],
    [/BAN QUAN LY KHU KINH TE/, 'BQL KKT'], [/DU AN GIAO THONG/, 'Ban QLDA Giao thông'], [/DAN DUNG VA CONG NGHIEP/, 'Ban QLDA DD&CN'],
    [/DU AN NONG NGHIEP/, 'Ban QLDA Nông nghiệp'], [/HOI DONG (BT|BOI THUONG)/, 'Hội đồng BTHT'], [/VAN PHONG TINH UY/, 'VP Tỉnh ủy'],
    [/TINH UY/, 'Tỉnh ủy'], [/HOI DONG NHAN DAN TINH|HDND TINH/, 'HĐND tỉnh'], [/VAN PHONG/, 'VP UBND tỉnh'],
    [/(?:UY BAN NHAN DAN|UBND)\s+(XA|PHUONG)\s+([A-Z ]{2,25}?)(?=\s{2,}|\s+CONG HOA|\s+DOC LAP|$)/, null],
    [/UY BAN NHAN DAN TINH|UBND TINH/, 'UBND tỉnh'], [/BO XAY DUNG/, 'Bộ Xây dựng'], [/THU TUONG/, 'Thủ tướng Chính phủ']
  ];
  for (const [re, v] of R) {
    const m = s.match(re);
    if (!m) continue;
    if (v === null) { // lấy tên xã/phường có dấu từ chuỗi gốc
      const g = dau.match(/(?:ỦY BAN NHÂN DÂN|UỶ BAN NHÂN DÂN|UBND)\s+(XÃ|PHƯỜNG)\s+([A-ZÀ-Ỹ ]{2,25}?)(?=\s{2,}|\s+CỘNG|\s+Độc|$)/i);
      return g ? 'UBND ' + g[1].toLowerCase() + ' ' + hoaChuDau_(g[2]) : 'UBND ' + m[1].toLowerCase();
    }
    return typeof v === 'function' ? v(m) : v;
  }
  const cty = dau.match(/CÔNG TY (?:CỔ PHẦN |TNHH )?[A-ZÀ-ỸĐ0-9&\- ]{2,40}?(?=\s+[0-9]|\s+[A-ZÀ-ỸĐ][a-zà-ỹđ]|\s*$)/);
  return cty ? hoaChuDau_(cty[0]).replace(/^Công Ty Cổ Phần/, 'Công ty CP').replace(/^Công Ty Tnhh/, 'Công ty TNHH').replace(/^Công Ty/, 'Công ty') : 'Chưa rõ cơ quan';
}

function nhanTuDong_(vb, chu) {
  const s = (String(vb.tyDay || vb.trichYeu || '') + ' ' + String(chu || '').slice(0, 300)).toLowerCase();
  if (vb.duThao) return 'Tham khảo - Dự thảo';
  if (vb.loai === 'QĐ' && /phê duyệt[^.]{0,60}quy hoạch|quy hoạch[^.]{0,40}phê duyệt/.test(s)) return 'QĐ-QH';
  if (vb.loai === 'QĐ' || vb.loai === 'NQ') return 'Pháp lý';
  if (/bồi thường|giải phóng mặt bằng|gpmb|kiểm đếm|kê biên|tái định cư/.test(s)) return 'GPMB';
  if (/đôn đốc|khẩn trương/.test(s)) return 'Đôn đốc';
  if (vb.loai === 'TTr' || vb.loai === 'ĐA' || /đề xuất chủ trương|chủ trương đầu tư/.test(s)) return 'Chủ trương - Tờ trình';
  if (/nhiệm vụ quy hoạch|công bố quy hoạch|lấy ý kiến[^.]{0,40}quy hoạch/.test(s)) return 'Lập - Công bố QH';
  if (vb.loai === 'BC') return 'Tiến độ';
  if (vb.loai === 'GM' || /xin ý kiến|lấy ý kiến|phối hợp/.test(s)) return 'Phối hợp';
  if (/^(UBND|VP UBND|Tỉnh ủy|VP Tỉnh ủy)/.test(vb.coQuan)) return 'Chỉ đạo';
  return 'Phối hợp';
}

/* ---------- Từ khóa ---------- */
function docTuKhoa_(ss) {
  const sh = bangTuKhoa_(ss);
  if (sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 5).getValues().filter(r => String(r[0]).trim()).map(r => {
    let re = null;
    try { re = new RegExp(String(r[0]).split('|').map(x => x.trim()).filter(Boolean).join('|'), 'i'); } catch (x) {}
    const muc = boDau_(String(r[3] || 'Cụ thể').toLowerCase());
    return { re, raw: String(r[0]), klq: /khong/i.test(boDau_(String(r[1]))), dich: String(r[2]).trim(), muc: muc.indexOf('uu') >= 0 ? 3 : muc.indexOf('chung') >= 0 ? 1 : 2, nhan: String(r[4] || '').trim() };
  }).filter(x => x.re);
}

function khopTuKhoa_(text, ds, byId) {
  const s = String(text).normalize('NFC');
  const hit = { 1: [], 2: [], 3: [] }; let klq = '';
  ds.forEach(k => {
    const m = s.match(k.re); if (!m) return;
    if (k.klq) { klq = klq || m[0]; return; }
    const path = byId[k.dich] ? byId[k.dich].path : k.dich.replace(/\\/g, '/').replace(/^QUY HOACH\//, '');
    if (hit[k.muc].every(h => h.path !== path)) hit[k.muc].push({ path, tu: m[0], nhan: k.nhan });
  });
  // QHC xã: "quy hoạch chung xã X" → thư mục xã nếu đã có
  const mx = s.match(/quy hoạch chung (?:xã|đô thị)\s+([A-ZÀ-Ỹa-zà-ỹ]+(?:\s+[A-ZÀ-Ỹa-zà-ỹ]+)?)/i);
  if (mx) {
    const p = thuMucXa_(mx[1]);
    if (p && hit[3].every(h => h.path !== p)) hit[3].push({ path: p, tu: mx[0], nhan: '' });
  }
  const muc = hit[3].length ? 3 : hit[2].length ? 2 : hit[1].length ? 1 : 0;
  if (!muc) return { klq };
  const h = hit[muc];
  return { duAn: h[0].path, tu: h[0].tu, nhan: h[0].nhan, moHo: h.length > 1, ds: h.map(x => x.path.split('/').pop()), klq: muc >= 2 ? '' : klq };
}

function thuMucXa_(ten) {
  const tree = readCache_(); if (!tree) return '';
  const goc = (tree.children || []).find(c => c.type === 'folder' && c.name === QHC_XA_PATH);
  if (!goc) return '';
  const w = boDau_(ten.toLowerCase()).split(/\s+/);
  const c = (goc.children || []).find(x => x.type === 'folder' && boDau_(x.name.toLowerCase()).indexOf('xa ' + w.join(' ')) === 0);
  return c ? QHC_XA_PATH + '/' + c.name : '';
}

/* ---------- MD5 ---------- */
function md5Cua_(id) {
  const r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + id + '?fields=md5Checksum&supportsAllDrives=true',
    { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  return r.getResponseCode() === 200 ? (JSON.parse(r.getContentText()).md5Checksum || '') : '';
}

/** md5 → {id,name,path} của mọi file trong kho QUY HOACH (trừ file nằm ngay gốc _ZALO_TAM). */
function chiMucMd5_() {
  const tree = readCache_(), folders = {};
  (function walk(n, p) { (n.children || []).forEach(c => { if (c.type === 'folder') { folders[c.id] = p ? p + '/' + c.name : c.name; walk(c, folders[c.id]); } }); })(tree || { children: [] }, '');
  const zalo = DriveApp.getFolderById(ZALO_ID), it = zalo.getFolders();
  while (it.hasNext()) { const d = it.next(); folders[d.getId()] = '_ZALO_TAM/' + d.getName(); }
  delete folders[ZALO_ID];
  const out = {}, tok = ScriptApp.getOAuthToken();
  let page = '';
  do {
    const url = 'https://www.googleapis.com/drive/v3/files?pageSize=1000&fields=nextPageToken,files(id,name,md5Checksum,parents)' +
      '&q=' + encodeURIComponent("trashed=false and 'me' in owners and mimeType != 'application/vnd.google-apps.folder'") + (page ? '&pageToken=' + page : '');
    const j = JSON.parse(UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + tok } }).getContentText());
    (j.files || []).forEach(f => {
      const p = (f.parents || []).find(x => folders[x]);
      if (p && f.md5Checksum && !out[f.md5Checksum]) out[f.md5Checksum] = { id: f.id, name: f.name, path: folders[p] };
    });
    page = j.nextPageToken || '';
  } while (page);
  return out;
}

/** id file đang được kế hoạch xếp (Claude soạn) giữ lại – không đụng tới. */
function idsTrongKeHoach_() {
  const out = {};
  try { dsKeHoach_().forEach(p => ((p.k && p.k.ops) || []).forEach(o => { if (!o.xong && o.id) out[o.id] = 1; })); } catch (x) {}
  return out;
}

/* ---------- Thao tác "trungThi" cho kế hoạch xếp ---------- */
/** {op:"trungThi", id, voiId, neuKhac:{toId, sub, ten}} – trùng MD5 với voiId thì thùng rác, khác thì chuyển theo neuKhac. */
function opTrungThi_(o, cham) {
  const a = md5Cua_(o.id), b = md5Cua_(o.voiId);
  if (a && b && a === b) { DriveApp.getFileById(o.id).setTrashed(true); return 'trùng MD5 → thùng rác'; }
  if (o.neuKhac) return 'khác nội dung → ' + chayOp_(Object.assign({ op: 'move', id: o.id }, o.neuKhac), cham);
  return 'khác nội dung – giữ nguyên';
}

/* ---------- Bản tin 8h45 & thẻ trên trang ---------- */
function nhatKyTu_(tu) {
  const sh = SpreadsheetApp.openById(SHEET_ID).getSheetByName(TAB_ZLOG);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, HDR_ZLOG.length).getValues().filter(r => r[0] instanceof Date && r[0].getTime() > tu);
}

function banTinZalo() {
  const props = PropertiesService.getScriptProperties();
  const tu = Number(props.getProperty('ZALO_BANTIN_MS') || 0) || (Date.now() - 86400000);
  const rows = nhatKyTu_(tu);
  props.setProperty('ZALO_BANTIN_MS', String(Date.now()));
  if (!rows.length) return '';
  const ngay = Utilities.formatDate(new Date(), 'Asia/Ho_Chi_Minh', 'dd.MM.yyyy');
  const doc = DocumentApp.create(ngay + ' - Bản tin Zalo'), body = doc.getBody();
  body.appendParagraph('Bản tin Zalo ' + ngay).setHeading(DocumentApp.ParagraphHeading.HEADING1);
  body.appendParagraph('File mới trong _ZALO_TAM từ ' + Utilities.formatDate(new Date(tu), 'Asia/Ho_Chi_Minh', 'dd.MM.yyyy HH:mm') +
    ' – script tự xử lý (không dùng Claude). Trang duyệt: https://hocutien.github.io/quyhoach/');
  const nhom = [['Chờ duyệt', 'Chờ anh duyệt (Gemini đã đề xuất tên, thư mục) – mở thẻ "Tải lên & duyệt"'],
    ['Xếp thẳng', 'Đã xếp thẳng vào kho'], ['Bộ hồ sơ QHC xã', 'Bộ hồ sơ (bản vẽ, thuyết minh)'],
    ['Bộ hồ sơ chưa rõ xã', 'Bộ hồ sơ chưa rõ xã – nằm ở _ZALO_TAM/' + ZALO_CHUA_RO],
    ['File lớn – xếp tay', 'File lớn (trên 20 MB) – nằm ở _ZALO_TAM/' + ZALO_FILE_LON],
    ['Không liên quan', 'Không liên quan quy hoạch – để ở _ZALO_TAM/' + ZALO_KLQ + ' cho anh lấy về'],
    ['Trùng – thùng rác', 'Trùng với file đã có – đã bỏ vào thùng rác (khôi phục được 30 ngày)'], ['Lỗi', 'Lỗi']];
  nhom.forEach(([k, tieuDe]) => {
    const ds = rows.filter(r => r[2] === k);
    if (!ds.length) return;
    body.appendParagraph(tieuDe + ' (' + ds.length + ')').setHeading(DocumentApp.ParagraphHeading.HEADING2);
    ds.slice(0, 80).forEach(r => {
      const li = body.appendListItem(String(r[1]) + (r[3] && k !== 'Trùng – thùng rác' ? ' → ' + r[3] : '') + (r[4] ? ' — ' + r[4] : ''));
      if (r[6] && k !== 'Trùng – thùng rác' && String(r[1]).length) li.editAsText().setLinkUrl(0, String(r[1]).length - 1, String(r[6]));
    });
    if (ds.length > 80) body.appendParagraph('… và ' + (ds.length - 80) + ' file khác (xem tab ZALO_NHAT_KY).');
  });
  doc.saveAndClose();
  DriveApp.getFileById(doc.getId()).moveTo(getPath_(TIN_MOI_PATH, true));
  props.setProperty('ZALO_BANTIN_TEN', ngay + ' - Bản tin Zalo|' + doc.getUrl());
  return doc.getUrl();
}

/** Tóm tắt cho thẻ "Zalo mới" trên trang (3 ngày gần nhất). */
function zaloTomTat_() {
  const rows = nhatKyTu_(Date.now() - 3 * 86400000);
  const dem = {}; rows.forEach(r => dem[r[2]] = (dem[r[2]] || 0) + 1);
  let conTrongZalo = 0; const it = DriveApp.getFolderById(ZALO_ID).getFiles(); while (it.hasNext() && conTrongZalo < 500) { it.next(); conTrongZalo++; }
  const bt = String(PropertiesService.getScriptProperties().getProperty('ZALO_BANTIN_TEN') || '').split('|');
  return {
    luc: PropertiesService.getScriptProperties().getProperty('ZALO_LUC') || '', dem, conTrongZalo,
    banTin: bt[0] ? { ten: bt[0], url: bt[1] || '' } : null,
    ds: rows.slice(-60).reverse().map(r => ({ t: Utilities.formatDate(r[0], 'Asia/Ho_Chi_Minh', 'dd.MM HH:mm'), ten: r[1], kq: r[2], dich: r[3], gc: r[4], url: r[2] === 'Trùng – thùng rác' ? '' : r[6] }))
  };
}

/* ---------- Tiện ích ---------- */
function thuMucCon_(cha, ten) { const it = cha.getFoldersByName(ten); return it.hasNext() ? it.next() : cha.createFolder(ten); }
function boDau_(s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D'); }
function boDauHoa_(s) { return boDau_(s).toUpperCase().replace(/\s+/g, ' '); }
function hoaChuDau_(s) { return String(s).toLowerCase().trim().replace(/(^|\s)(\S)/g, (m, a, b) => a + b.toUpperCase()); }


/** Chạy tay trong trình chỉnh sửa (không cần trang web). */
function chayKeHoachNgay() { Logger.log(JSON.stringify(chayKeHoach_(), null, 1)); }
function xuLyZaloNgay() { Logger.log(JSON.stringify(xuLyZalo_(200000))); }
