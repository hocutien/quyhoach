/**
 * MỤC LỤC + SƠ ĐỒ VĂN BẢN QUY HOẠCH
 * Tự quét thư mục Drive "QUY HOACH", lập mục lục và sơ đồ cây.
 */
const ROOT_ID = '1-0DERAHpqrR7o7zLD6umF5BF3mr28XDc';   // thư mục QUY HOACH
const EXCLUDE = ['_ZALO_TAM', '_TIN MOI'];                // thư mục cấp 1 bỏ qua
const TZ = 'Asia/Ho_Chi_Minh';
const RE = /^(?:(\d+)\.\s*)?((?:\d{2}|xx)\.\d{2}\.\d{4})\s*\[([^\]]+)\]\s*(.*)$/;
const TAG_COPY = 'Văn bản chung - Bản sao';
const SHEET_ID = '1zEcTvKK_57AJ3hAUdj9JvW9uTnrpvZEhQlTq4xM321I';   // Sheet MỤC LỤC QUY HOẠCH
function ss_() { return SpreadsheetApp.getActive() || SpreadsheetApp.openById(SHEET_ID); }

function onOpen() {
  try {
    SpreadsheetApp.getUi().createMenu('Quy hoạch')
      .addItem('Cập nhật mục lục', 'capNhatMucLuc')
      .addItem('Mở sơ đồ', 'moSoDo')
      .addSeparator()
      .addItem('Bật tự cập nhật hằng ngày (21h)', 'batTuDong')
      .addToUi();
  } catch (e) { Logger.log("Bỏ qua lỗi UI context."); }
}

function lk_(text, url) {
  if (!url) return SpreadsheetApp.newRichTextValue().setText('').build();
  return SpreadsheetApp.newRichTextValue().setText(text || url).setLinkUrl(url).build();
}

function moSoDo() {
  const url = ScriptApp.getService().getUrl();
  if (!url) {
    SpreadsheetApp.getUi().alert("Vui lòng Triển khai (Deploy) dự án dưới dạng Web App trước.");
    return;
  }
  const html = HtmlService.createHtmlOutput("<script>window.open('" + url + "', '_blank');google.script.host.close();</script>").setWidth(10).setHeight(10);
  SpreadsheetApp.getUi().showModalDialog(html, "Đang mở sơ đồ...");
}

function batTuDong() {
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === 'capNhatMucLuc') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('capNhatMucLuc').timeBased().everyDays(1).atHour(21).inTimezone(TZ).create();
  try { SpreadsheetApp.getUi().alert("Đã bật tự động cập nhật lúc 21h hằng ngày!"); } catch(e) {}
}

function nat_(a, b) { return a.localeCompare(b, 'vi', { numeric: true }); }

function walk_(folder, path, pathIds, files, folders) {
  const node = { id: folder.getId(), name: folder.getName(), type: 'folder', url: folder.getUrl(), children: [], n: 0 };
  folders[node.id] = node;
  const subs = [];
  const it = folder.getFolders();
  while (it.hasNext()) {
    const f = it.next();
    if (path.length === 0 && EXCLUDE.indexOf(f.getName()) >= 0) continue;
    subs.push(f);
  }
  subs.sort((a, b) => nat_(a.getName(), b.getName()));
  subs.forEach(f => {
    const c = walk_(f, path.concat(f.getName()), pathIds.concat(f.getId()), files, folders);
    node.children.push(c);
    node.n += c.n;
  });

  const fl = [];
  const fi = folder.getFiles();
  while (fi.hasNext()) fl.push(fi.next());
  fl.sort((a, b) => nat_(a.getName(), b.getName()));
  const inCopyFolder = /\(bản sao\)/i.test(folder.getName());
  fl.forEach(f => {
    if (f.getId() === SHEET_ID) return;
    const name = f.getName();
    const m = name.match(RE);
    const tag = m ? m[3].trim() : '';
    const isCopy = tag === TAG_COPY || inCopyFolder;
    const fn = { id: f.getId(), name: name, type: 'file', url: f.getUrl(), tag: tag, date: m ? m[2] : '', copy: isCopy };
    node.children.push(fn);
    node.n++;
    files.push({ node: fn, name: name, m: m, path: path, pathIds: pathIds, size: f.getSize(), mime: f.getMimeType(), updated: f.getLastUpdated(), copy: isCopy, copies: [], id: fn.id, url: fn.url });
  });
  return node;
}

function viTri_(path, pathIds) {
  const yi = path.findIndex(p => /^\d{4}$/.test(p));
  const r = { cap1: path[0] || '', group: '', project: '', projectId: '', year: '', sub: '' };
  if (yi > 0) {
    r.project = path[yi - 1]; r.projectId = pathIds[yi - 1];
    r.group = yi - 1 > 1 ? path.slice(1, yi - 1).join(' › ') : '';
    r.year = path[yi]; r.sub = path.slice(yi + 1).join(' › ');
  } else if (path.length) {
    r.project = path[path.length - 1]; r.projectId = pathIds[pathIds.length - 1];
    r.group = path.length > 2 ? path.slice(1, -1).join(' › ') : '';
  }
  if (r.project === r.cap1) r.project = '';
  return r;
}

function ngay_(s) {
  if (!s) return 0;
  const p = s.replace(/^xx/, '01').split('.');
  return Number(p[2]) * 10000 + Number(p[1]) * 100 + Number(p[0]);
}

function capNhatMucLuc() {
  const ss = ss_();
  const rootFolder = DriveApp.getFolderById(ROOT_ID);
  const files = [], folders = {};
  const tree = walk_(rootFolder, [], [], files, folders);

  const goc = {};
  files.forEach(f => {
    f.pos = viTri_(f.path, f.pathIds);
    if (!f.copy && f.size > 0) (goc[f.size + '|' + f.mime] = goc[f.size + '|' + f.mime] || []).push(f);
  });
  files.forEach(f => {
    if (!f.copy || !(f.size > 0)) return;
    const c = goc[f.size + '|' + f.mime];
    if (c && c.length) {
      const o = c[0];
      f.node.copyOf = o.id; f.goc = o;
      const pj = f.pos.project || f.pos.cap1;
      if (o.copies.indexOf(pj) < 0) o.copies.push(pj);
      f.gocTen = [o.pos.cap1, o.pos.group, o.pos.project].filter(String).join(' › ');
    }
  });

  // ----- Sheet MỤC LỤC -----
  const head = ['#', 'Cấp 1', 'Khu vực / nhóm', 'Dự án', 'Năm', 'Thư mục con', 'STT', 'Ngày', 'Nhãn', 'Cơ quan', 'Tên văn bản', 'Loại', 'Liên kết', 'Mở file', 'Sửa lần cuối'];
  const rows = [], bgs = [];
  files.forEach((f, i) => {
    const p = f.pos, m = f.m;
    let cq = '', ten = f.name;
    if (m) {
      const rest = m[4];
      const k = rest.indexOf(' - ');
      cq = k > 0 ? rest.substring(0, k) : '';
      ten = k > 0 ? rest.substring(k + 3) : rest;
    }
    let loai = f.copy ? 'Bản sao' : (p.sub ? 'Hồ sơ kèm' : (m ? 'Văn bản' : 'Chưa chuẩn tên'));
    let lk = '';
    if (f.copy) lk = f.gocTen ? 'Gốc tại: ' + f.gocTen : 'Chưa tìm thấy bản gốc';
    else if (f.copies.length) lk = 'Có bản sao ở: ' + f.copies.join('; ');
    rows.push([i + 1, p.cap1, p.group, p.project, p.year, p.sub, m && m[1] ? Number(m[1]) : '', m ? m[2] : '', m ? m[3] : '', cq, ten, loai, lk, '', Utilities.formatDate(f.updated, TZ, 'dd.MM.yyyy')]);
    const c = loai === 'Bản sao' ? '#fff4e6' : loai === 'Hồ sơ kèm' ? '#f1f3f5' : loai === 'Chưa chuẩn tên' ? '#fff5f5' : '#ffffff';
    bgs.push(new Array(head.length).fill(c));
  });

  let sh = ss.getSheetByName('MỤC LỤC') || ss.insertSheet('MỤC LỤC', 0);
  if (sh.getFilter()) sh.getFilter().remove();
  sh.clear();
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#1c7ed6').setFontColor('#ffffff');
  if (rows.length) {
    const rg = sh.getRange(2, 1, rows.length, head.length);
    rg.setValues(rows);
    rg.setBackgrounds(bgs);
    sh.getRange(2, 14, rows.length, 1).setRichTextValues(files.map(f => [lk_('Mở', f.url)]));
  }
  sh.setFrozenRows(1);
  sh.getRange(1, 1, Math.max(rows.length + 1, 2), head.length).createFilter();
  
  sh.setColumnWidth(1, 40);   sh.setColumnWidth(2, 150);  sh.setColumnWidth(3, 170);
  sh.setColumnWidth(4, 230);  sh.setColumnWidth(5, 55);   sh.setColumnWidth(6, 150);
  sh.setColumnWidth(7, 45);   sh.setColumnWidth(8, 85);   sh.setColumnWidth(9, 150);
  sh.setColumnWidth(10, 150); sh.setColumnWidth(11, 420); sh.setColumnWidth(12, 90);
  sh.setColumnWidth(13, 260); sh.setColumnWidth(14, 55);   sh.setColumnWidth(15, 90);

  // ----- Sheet THỐNG KÊ -----
  const agg = {};
  files.forEach(f => {
    const p = f.pos;
    const key = [p.cap1, p.group, p.project].join('|');
    const a = agg[key] = agg[key] || { cap1: p.cap1, group: p.group, project: p.project, id: p.projectId, vb: 0, bs: 0, kem: 0, d: 0, ten: '' };
    if (f.copy) a.bs++; else if (p.sub) a.kem++; else a.vb++;
    const d = f.m ? ngay_(f.m[2]) : 0;
    if (d >= a.d && !(p.sub)) { a.d = d; a.ten = f.name; }
  });
  const th = [['Cấp 1', 'Khu vực / nhóm', 'Dự án', 'Văn bản', 'Bản sao', 'Hồ sơ kèm', 'Văn bản mới nhất', 'Thư mục']];
  Object.keys(agg).map(k => agg[k]).sort((x, y) => nat_(x.cap1 + x.group + x.project, y.cap1 + y.group + y.project))
    .forEach(a => th.push([a.cap1, a.group, a.project, a.vb, a.bs, a.kem, a.ten, a.id && folders[a.id] ? folders[a.id].url : '']));
  
  let st = ss.getSheetByName('THỐNG KÊ') || ss.insertSheet('THỐNG KÊ', 1);
  st.clear();
  st.getRange(1, 1).setValue('Cập nhật: ' + Utilities.formatDate(new Date(), TZ, 'dd.MM.yyyy HH:mm') + '  |  Tổng: ' + files.length + ' file, ' + Object.keys(folders).length + ' thư mục').setFontWeight('bold');
  st.getRange(3, 1, th.length, th[0].length).setValues(th);
  if (th.length > 1) st.getRange(4, 8, th.length - 1, 1).setRichTextValues(th.slice(1).map(r => [r[7] ? lk_('Mở', r[7]) : lk_('', '')]));
  
  const wu = ScriptApp.getService().getUrl();
  if (wu) {
    st.getRange(2, 1).setRichTextValue(lk_('▶ MỞ SƠ ĐỒ CÂY', wu)).setFontWeight('bold');
    st.getRange(2, 2).setRichTextValue(lk_('↻ Cập nhật ngay', wu + '?a=capnhat'));
  }
  st.getRange(3, 1, 1, th[0].length).setFontWeight('bold').setBackground('#1c7ed6').setFontColor('#ffffff');
  st.setFrozenRows(3);
  
  st.setColumnWidth(1, 150); st.setColumnWidth(2, 170); st.setColumnWidth(3, 260);
  st.setColumnWidth(4, 70);  st.setColumnWidth(5, 70);  st.setColumnWidth(6, 80);
  st.setColumnWidth(7, 520); st.setColumnWidth(8, 60);

  // ----- Lưu dữ liệu dạng Cache (chia khúc, mỗi khúc dưới 100 KB) -----
  luuCay_(JSON.stringify(tree));
}

function luuCay_(s) {
  const c = CacheService.getScriptCache(), N = 30000;
  const n = Math.ceil(s.length / N);
  for (let i = 0; i < n; i++) c.put('tree_data_' + i, s.substr(i * N, N), 21600);
  c.put('tree_data_n', String(n), 21600);
}

function doGet(e) {
  if (e && e.parameter && e.parameter.a === 'capnhat') {
    capNhatMucLuc();
    return HtmlService.createHtmlOutput("<script>alert('Đã cập nhật mục lục xong!'); window.location.href='" + ScriptApp.getService().getUrl() + "';</script>");
  }
  return HtmlService.createTemplateFromFile('Index').evaluate().setTitle("Sơ đồ quy hoạch").setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function getTreeJson() {
  const trong = '{"name":"Chưa có dữ liệu, hãy bấm cập nhật mục lục"}';
  const c = CacheService.getScriptCache();
  const n = Number(c.get('tree_data_n') || 0);
  if (!n) return trong;
  let s = '';
  for (let i = 0; i < n; i++) {
    const p = c.get('tree_data_' + i);
    if (p == null) return trong;
    s += p;
  }
  return s;
}
