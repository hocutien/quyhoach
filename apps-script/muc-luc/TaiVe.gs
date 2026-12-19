/**
 * TẢI VĂN BẢN TỪ BẢN TIN + DUYỆT XẾP THƯ MỤC
 * - Bản tin 8h45 ghi file hangcho-*.json vào thư mục _HANG CHO.
 * - taiHangCho() (9h20 hằng ngày) tải từng link về "_TIN MOI/Chờ duyệt", ghi vào tab HÀNG CHỜ.
 * - Anh tick ô "Duyệt" → file tự đổi tên (theo cột Tên file) và chuyển vào thư mục đề xuất.
 */
const HANG_CHO_ID = '12IOT7VaQ6LIncLRJTTfTIxtlSOH-eV91';
const CHO_DUYET_ID = '1sDOVCHGCuIELbF5cpfPUWfIvhYQV4Nnf';
const HC_HEAD = ['Ngày thêm', 'Tên file (sửa được)', 'Thư mục đề xuất (sửa được)', 'Nguồn', 'File tải về',
  'Trạng thái', 'Duyệt', 'Ghi chú', 'fileId', 'url'];

function shHangCho_() {
  const ss = ss_();
  let sh = ss.getSheetByName('HÀNG CHỜ');
  if (!sh) {
    sh = ss.insertSheet('HÀNG CHỜ', 0);
    sh.getRange(1, 1, 1, HC_HEAD.length).setValues([HC_HEAD]).setFontWeight('bold')
      .setBackground('#2f9e44').setFontColor('#ffffff');
    sh.setFrozenRows(1);
    [85, 420, 380, 60, 60, 150, 55, 260].forEach((w, i) => sh.setColumnWidth(i + 1, w));
    sh.hideColumns(9, 2);
  }
  return sh;
}

function taiHangCho() {
  caiTrigger_();
  const sh = shHangCho_();
  const last = sh.getLastRow();
  const daCo = new Set(last > 1 ? sh.getRange(2, 10, last - 1, 1).getValues().map(r => String(r[0])) : []);
  const choDuyet = DriveApp.getFolderById(CHO_DUYET_ID);
  const it = DriveApp.getFolderById(HANG_CHO_ID).getFiles();
  let n = 0;
  while (it.hasNext()) {
    const qf = it.next();
    if (!/^hangcho/i.test(qf.getName())) continue; // chỉ nhận hangcho-*.json, không đụng so-do-cache và ke-hoach-xep
    let items = [];
    try { items = JSON.parse(qf.getBlob().getDataAsString('UTF-8')); } catch (e) { qf.setName('DA XU LY (loi JSON) - ' + qf.getName()); continue; }
    if (!Array.isArray(items)) items = [items];
    items.forEach(x => {
      const url = String(x.url || '').trim();
      if (!url || daCo.has(url)) return;
      daCo.add(url);
      const ten = String(x.ten || x.name || 'van-ban-moi.pdf').replace(/[\\/:*?"<>|]/g, '-');
      const thuMuc = String(x.thu_muc || x.folder || '');
      let trangThai = 'Chờ duyệt', fileUrl = '', fileId = '', ghiChu = String(x.ghi_chu || '');
      try {
        const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, validateHttpsCertificates: false });
        const code = res.getResponseCode();
        const ct = String(res.getHeaders()['Content-Type'] || res.getHeaders()['content-type'] || '');
        if (code !== 200) trangThai = 'Lỗi tải (HTTP ' + code + ')';
        else if (/text\/html/i.test(ct)) trangThai = 'Lỗi: link là trang web, không phải file';
        else {
          const f = choDuyet.createFile(res.getBlob().setName(ten));
          fileUrl = f.getUrl(); fileId = f.getId();
        }
      } catch (e) { trangThai = 'Lỗi tải: ' + String(e.message).slice(0, 80); }
      const row = sh.getLastRow() + 1;
      sh.getRange(row, 1, 1, HC_HEAD.length).setValues([[
        Utilities.formatDate(new Date(), TZ, 'dd.MM.yyyy'), ten, thuMuc, '', '', trangThai, false, ghiChu, fileId, url]]);
      sh.getRange(row, 4).setRichTextValue(lk_('Mở', url));
      sh.getRange(row, 5).setRichTextValue(fileUrl ? lk_('Xem', fileUrl) : lk_('', ''));
      sh.getRange(row, 7).insertCheckboxes();
      sh.getRange(row, 1, 1, 8).setBackground(fileId ? '#fff9db' : '#fff5f5');
      n++;
    });
    qf.setName('DA XU LY - ' + qf.getName());
  }
  return n;
}

function timThuMuc_(duongDan) {
  const parts = String(duongDan).split(/\s*(?:\\|\/|›)\s*/).map(s => s.normalize('NFC').trim()).filter(String);
  let f = DriveApp.getFolderById(ROOT_ID);
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    let found = null;
    const it = f.getFolders();
    while (it.hasNext()) { const c = it.next(); if (c.getName().normalize('NFC').trim() === p) { found = c; break; } }
    if (!found && /^\d{4}$/.test(p) && i === parts.length - 1) found = f.createFolder(p);   // tự tạo thư mục năm
    if (!found) return { err: 'Không thấy thư mục: ' + p };
    f = found;
  }
  return { folder: f };
}

function duyetDong_(sh, row) {
  const v = sh.getRange(row, 1, 1, HC_HEAD.length).getValues()[0];
  if (!/^Chờ duyệt|^Lỗi: không thấy/.test(v[5]) || !v[8]) return;
  const r = timThuMuc_(v[2]);
  if (r.err) { sh.getRange(row, 6).setValue('Lỗi: ' + r.err); sh.getRange(row, 7).setValue(false); return; }
  const file = DriveApp.getFileById(v[8]);
  if (v[1]) file.setName(String(v[1]));
  file.moveTo(r.folder);
  sh.getRange(row, 6).setValue('Đã xếp ' + Utilities.formatDate(new Date(), TZ, 'dd.MM.yyyy'));
  sh.getRange(row, 1, 1, 8).setBackground('#ebfbee');
}

function khiSuaSheet(e) {   // trigger onEdit của Sheet mục lục
  const r = e.range, sh = r.getSheet();
  if (sh.getName() !== 'HÀNG CHỜ' || r.getColumn() !== 7 || r.getRow() < 2) return;
  if (r.getValue() === true) duyetDong_(sh, r.getRow());
}

function duyetTatCa() {
  const sh = shHangCho_();
  for (let row = 2; row <= sh.getLastRow(); row++) if (sh.getRange(row, 7).getValue() === true) duyetDong_(sh, row);
}

function caiTrigger_() {   // tự tạo lịch 9h20 + nút Duyệt nếu chưa có
  const has = h => ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === h);
  if (!has('taiHangCho')) ScriptApp.newTrigger('taiHangCho').timeBased().everyDays(1).atHour(9).nearMinute(20).inTimezone(TZ).create();
  if (!has('khiSuaSheet')) ScriptApp.newTrigger('khiSuaSheet').forSpreadsheet(SHEET_ID).onEdit().create();
}
