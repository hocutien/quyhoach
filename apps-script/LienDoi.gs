/**
 * TRA CỨU LIÊN ĐỚI: văn bản nào dẫn văn bản nào.
 * Chạy ké lịch mỗi giờ của xuLyZaloTuDong: đọc văn bản mới (OCR), lấy "Căn cứ … số … ngày …",
 * nối với văn bản có trong kho, ghi 3 tab: TRA CỨU LIÊN ĐỚI (gõ từ khóa), LD_DULIEU, VB CẦN BỔ SUNG.
 */
const TAB_LD = 'LD_DULIEU', TAB_LD_TIM = 'TRA CỨU LIÊN ĐỚI', TAB_LD_THIEU = 'VB CẦN BỔ SUNG';
const LD_TEP_MOI = 'lien-doi-khoi-tao.json'; // kết quả đọc trên máy, nạp 1 lần
const LD_MOI_GIO = 5;                        // số văn bản OCR mỗi giờ
const HDR_LD = ['ID', 'Link', 'Văn bản', 'Ngày', 'Khóa', 'Dự án', 'Thư mục', 'Dẫn tới (căn cứ, nhắc đến)', 'Được dẫn bởi', 'Dự án liên đới', 'Chữ tìm', 'Đọc nội dung'];
const LD_LOAI = { 'quyết định': 'QĐ', 'công văn': 'CV', 'tờ trình': 'TTr', 'báo cáo': 'BC', 'thông báo': 'TB', 'nghị quyết': 'NQ', 'kế hoạch': 'KH', 'giấy mời': 'GM' };

/** Lấy các văn bản được dẫn (chỉ nhận khi có đủ loại, số, ngày) → ["QĐ 5156/QĐ-UBND (24.08.2026)"]. */
function trichDan_(chu) {
  const t = String(chu || '').normalize('NFC').replace(/\s+/g, ' '), out = {};
  const re = /(Quyết định|Công văn|Tờ trình|Báo cáo|Thông báo|Nghị quyết|Kế hoạch|Giấy mời)\s*(?:số)?:?\s*(\d{1,5}[a-z]?)\s*\/\s*([A-ZĐa-zđ0-9&.\-–\/ ]{2,28}?)(?=[\s,;.()])(?=(.{0,60}))/gi;
  let m;
  while ((m = re.exec(t))) {
    const sau = m[4].split(/ số |Quyết định|Công văn|Tờ trình|Báo cáo|Thông báo|Nghị quyết|Kế hoạch|Giấy mời/i)[0];
    const n = sau.match(/ngày\s*(\d{1,2})\s*(?:[\/.\-]|tháng)\s*(\d{1,2})\s*(?:[\/.\-]|năm)\s*(\d{4})/);
    if (!n) continue;
    const k = LD_LOAI[m[1].toLowerCase()] + ' ' + m[2].replace(/^0+/, '') + '/' + m[3].trim().replace(/\s+/g, '') + ' (' + ('0' + n[1]).slice(-2) + '.' + ('0' + n[2]).slice(-2) + '.' + n[3] + ')';
    out[ldKhoa_(k)] = out[ldKhoa_(k)] || k;
  }
  return Object.keys(out).map(k => out[k]);
}
/** "QĐ 5156/QĐ-UBND (24.08.2026)" → "QĐ 5156 24.08.2026" */
function ldKhoa_(s) { return String(s).replace(/\/.*\((.+)\)$/, ' $1'); }

/** Tên file → {khoa, ngan, dan}: khóa số hiệu + ngày; dan = văn bản có ngày (nên đọc nội dung). */
function ldTen_(ten) {
  const m = String(ten).normalize('NFC').match(/^(?:\d+\.\s*)?((?:\d\d|xx)\.(?:\d\d|xx)\.\d{4})\s*\[([^\]]+)\]\s*(.*)$/);
  if (!m) return { khoa: '', ngan: String(ten).slice(0, 50), dan: false };
  const i = m[3].indexOf(' - '), cq = i > 0 ? m[3].slice(0, i) : '', nd = i > 0 ? m[3].slice(i + 3) : m[3];
  const s = nd.match(/^(QĐ|CV|TTr|BC|TB|NQ|KH|GM)\s?(\d+[a-z]?)/);
  return { khoa: s ? s[1] + ' ' + s[2].replace(/^0+/, '') + ' ' + m[1] : '', ngan: s ? s[1] + ' ' + s[2] + ' ' + cq + ' (' + m[1] + ')' : m[3].slice(0, 50) + ' (' + m[1] + ')', dan: true };
}

function capNhatLienDoi_(hetGio, batBuoc) {
  const ss = SpreadsheetApp.openById(SHEET_ID);
  let sh = ss.getSheetByName(TAB_LD);
  const cu = {};
  if (sh && sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, HDR_LD.length).getValues().forEach(r => {
    cu[r[0]] = { dan: String(r[7]).split('; ').filter(Boolean), doc: String(r[11]), ten: String(r[2]), tm: String(r[6]) };
  });
  const itf = getPath_(CACHE_PATH, true).getFilesByName(LD_TEP_MOI);
  let nap = null;
  if (itf.hasNext()) { nap = itf.next(); const j = JSON.parse(nap.getBlob().getDataAsString('UTF-8')); Object.keys(j).forEach(id => cu[id] = { dan: j[id].dan, doc: j[id].doc }); }

  const ds = [], payload = buildPayload_();
  payload.nodes.forEach(n => n.docs.forEach(d => {
    const id = (String(d.url).match(/[-\w]{25,}/) || [])[0]; if (!id) return;
    ds.push(Object.assign({ id, url: d.url, ten: d.n, ngay: d.d, da: n.label, tm: n.path + (d.s ? '/' + d.s : ''), sao: d.copy }, ldTen_(d.n)));
  }));
  if (!ds.length) return 0;
  let doi = !!nap || batBuoc || Object.keys(cu).length !== ds.length || ds.some(d => !cu[d.id] || cu[d.id].ten !== d.ten || cu[d.id].tm !== d.tm), n = 0;
  ds.forEach(d => {
    const c = cu[d.id];
    d.danTay = c ? c.dan : []; d.doc = c ? c.doc : '';
    if (d.doc && d.doc !== 'Chờ đọc') return;
    if (d.sao) { d.doc = 'Bản sao (xem bản gốc)'; return; }
    if (!d.dan) { d.doc = 'Hồ sơ, bản vẽ - không đọc'; return; }
    d.doc = 'Chờ đọc';
    if (n >= LD_MOI_GIO || Date.now() > hetGio) return;
    n++; doi = true;
    try {
      const f = DriveApp.getFileById(d.id), mime = f.getMimeType();
      if (f.getSize() > ZALO_OCR_MAX || !/pdf|image|word|google-apps\.document/i.test(mime)) { d.doc = 'File lớn/khác loại - không đọc'; return; }
      const loi = {}, chu = docChuDau_(f, loi);
      if (!chu) { d.doc = 'Không đọc được: ' + String(loi.loi || '').slice(0, 40); return; }
      d.danTay = trichDan_(chu); d.doc = 'OCR trang đầu';
    } catch (x) { d.doc = 'Lỗi: ' + String(x.message || x).slice(0, 60); }
  });
  if (!doi) return 0;

  const goc = {}, sao = {}, nguoc = {}, thieu = {};
  ds.forEach(d => { if (d.khoa) { if (d.sao) (sao[d.khoa] = sao[d.khoa] || []).push(d); else if (!goc[d.khoa]) goc[d.khoa] = d; } });
  ds.forEach(d => { // bỏ chính nó, gom chiều ngược
    d.danTay = d.danTay.filter(s => ldKhoa_(s) !== d.khoa);
    if (d.sao) return;
    d.danTay.forEach(s => {
      const k = ldKhoa_(s);
      if (goc[k]) (nguoc[k] = nguoc[k] || []).push(d);
      else (thieu[k] = thieu[k] || { s, ds: [] }).ds.push(d);
    });
  });
  ds.sort((a, b) => a.da === b.da ? String(b.ngay).localeCompare(String(a.ngay)) : a.da.localeCompare(b.da));
  const rows = ds.map(d => {
    const g = d.sao && goc[d.khoa] || d, boi = nguoc[d.khoa] || [], coKho = {}, lienDoi = {};
    g.danTay.forEach(s => { const x = goc[ldKhoa_(s)]; if (x) { coKho[s] = 1; lienDoi[x.da] = 1; } });
    boi.forEach(x => lienDoi[x.da] = 1);
    (sao[d.khoa] || []).concat(goc[d.khoa] || []).forEach(x => lienDoi[x.da] = 1);
    delete lienDoi[d.da];
    const dan = g.danTay.slice().sort((a, b) => (coKho[b] || 0) - (coKho[a] || 0)); // văn bản có trong kho lên trước
    const tenBoi = boi.map(x => x.ngan).filter((x, i, a) => a.indexOf(x) === i).join('; ');
    const tim = boDau_([d.ten, d.da, d.tm, Object.keys(lienDoi).join(' '), dan.join(' '), tenBoi].join(' ')).toLowerCase();
    return [d.id, d.url, d.ten, d.ngay, d.khoa, d.da, d.tm, dan.join('; '), tenBoi, Object.keys(lienDoi).join('; '), tim, d.doc].map(x => String(x || '').slice(0, 49000));
  });
  if (!sh) { sh = ss.insertSheet(TAB_LD, ss.getNumSheets()); sh.hideSheet(); }
  const thua = sh.getLastRow() - 1 - rows.length;
  sh.getRange(1, 1, rows.length + 1, HDR_LD.length).setNumberFormat('@').setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP).setValues([HDR_LD].concat(rows));
  if (thua > 0) sh.getRange(rows.length + 2, 1, thua, HDR_LD.length).clearContent();
  sh.setFrozenRows(1);

  const bang = Object.keys(thieu).map(k => {
    const boi = thieu[k].ds.map(x => x.ngan).filter((x, i, a) => a.indexOf(x) === i), da = thieu[k].ds.map(x => x.da).filter((x, i, a) => a.indexOf(x) === i);
    return [thieu[k].s, boi.length, da.join('; '), boi.slice(0, 8).join('; ')];
  }).filter(r => r[1] >= 3).sort((a, b) => b[1] - a[1]).slice(0, 300);
  let st = ss.getSheetByName(TAB_LD_THIEU);
  if (!st) { st = ss.insertSheet(TAB_LD_THIEU, ss.getNumSheets()); [260, 90, 420, 620].forEach((w, i) => st.setColumnWidth(i + 1, w)); }
  st.clearContents();
  st.getRange(1, 1, bang.length + 1, 4).setValues([['Văn bản được dẫn nhưng kho chưa có', 'Số VB dẫn', 'Dự án liên quan', 'Dẫn bởi']].concat(bang));
  st.getRange(1, 1, 1, 4).setFontWeight('bold'); st.setFrozenRows(1);

  if (batBuoc || !ss.getSheetByName(TAB_LD_TIM)) tabTimLienDoi_(ss);
  if (nap) nap.setTrashed(true);
  return n;
}

/** Tab gõ từ khóa: không cần dấu, nhiều từ = phải có đủ các từ; số hiệu (TTr 332) phải khớp nguyên cụm. */
function tabTimLienDoi_(ss) {
  const sh = ss.getSheetByName(TAB_LD_TIM) || ss.insertSheet(TAB_LD_TIM, 1);
  let q = 'LOWER(TRIM($B$1))';
  [['àáạảãâầấậẩẫăằắặẳẵ', 'a'], ['èéẹẻẽêềếệểễ', 'e'], ['ìíịỉĩ', 'i'], ['òóọỏõôồốộổỗơờớợởỡ', 'o'], ['ùúụủũưừứựửữ', 'u'], ['ỳýỵỷỹ', 'y'], ['đ', 'd']]
    .forEach(p => q = 'REGEXREPLACE(' + q + ';"[' + p[0] + ']";"' + p[1] + '")');
  const ct = '=IF(LEN(TRIM($B$1))<2;"Gõ từ khóa vào ô B1";LET(tu;SPLIT(REGEXREPLACE(REGEXREPLACE(' + q + ';"\\b(qd|cv|ttr|bc|tb|nq|kh|gm) ?(\\d)";"$1~$2");"(\\S+)";"_$1");" ");d;' + TAB_LD + '!$A$2:$L;k;INDEX(d;;11);' +
    'ok;REDUCE(ARRAYFORMULA((k<>"")*NOT(REGEXMATCH(INDEX(d;;3);"Bản sao")));tu;LAMBDA(a;w;ARRAYFORMULA(a*REGEXMATCH(k;"(^|[^a-z0-9])"&SUBSTITUTE(REGEXREPLACE(MID(w;2;60);"[^a-z0-9~]";".");"~";" ")&"([^0-9]|$)"))));' +
    'IF(SUM(ok)=0;"Không có văn bản nào khớp";LET(s;SORT(FILTER(d;ok>0);4;FALSE);HSTACK(CHOOSECOLS(s;4;2;3;6);ARRAYFORMULA(LEFT(CHOOSECOLS(s;8;9;10);250)))))))';
  sh.getRange('A1').setValue('TỪ KHÓA').setFontWeight('bold');
  sh.getRange('B1').setNumberFormat('@').setBackground('#fff2cc').setFontWeight('bold').setFontSize(13);
  if (!sh.getRange('B1').getValue()) sh.getRange('B1').setValue('QĐ 5156');
  sh.getRange('A2').setValue('Gõ số hiệu, tên dự án, xã… (không cần dấu; nhiều từ = phải có đủ). Kết quả gồm cả văn bản có dẫn tới số hiệu đó. Bấm tên văn bản để mở. Bản sao không hiện, cột cuối cho biết các dự án có bản sao.').setFontStyle('italic');
  sh.getRange(3, 1, 1, 6).setValues([['Ngày', 'Văn bản', 'Dự án', 'Dẫn tới (căn cứ, nhắc đến)', 'Được dẫn bởi', 'Dự án liên đới']]).setFontWeight('bold').setBackground('#d9e8f5');
  sh.getRange('A4:N').clearContent();
  sh.getRange('H4').setFormula(ct); // kết quả thô ở cột ẩn H:N; link phải nằm ngoài cùng mới bấm được
  sh.getRange('A4').setFormula('=ARRAYFORMULA(H4:H)');
  sh.getRange('B4').setFormula('=ARRAYFORMULA(IF(J4:J="";"";HYPERLINK(I4:I;J4:J)))');
  sh.getRange('C4').setFormula('=ARRAYFORMULA(K4:N)');
  sh.hideColumns(8, 7);
  [90, 460, 200, 380, 380, 260].forEach((w, i) => sh.setColumnWidth(i + 1, w));
  sh.getRange('B4:F').setWrapStrategy(SpreadsheetApp.WrapStrategy.WRAP); sh.getRange('A4:F').setVerticalAlignment('top');
  sh.setFrozenRows(3);
}

/** Chạy tay trong trình chỉnh sửa. */
function lienDoiNgay() { Logger.log('Đọc thêm: ' + capNhatLienDoi_(Date.now() + 120000, true)); }
