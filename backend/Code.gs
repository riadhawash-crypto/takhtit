/**
 * ابن النديم – قاعدة البيانات ولوحة المدير (Google Apps Script)
 * تُحفظ البيانات في جدول Google Sheets خاص بك، والملفات المضافة في مجلد خاص على Google Drive.
 * الرقم السري لا يُكتب هنا: ضعه في Project Settings ← Script properties باسم ADMIN_PIN
 */
var TABS = {
  teachers: ['device', 'teacher', 'school', 'area', 'phone', 'first', 'last', 'visits', 'downloads', 'email'],
  events: ['time', 'device', 'type', 'plan', 'title', 'format', 'pages'],
  ideas: ['time', 'device', 'text'],
  plans: ['id', 'kind', 'g', 's', 't', 'u', 'unit', 'l', 'title', 'docx', 'pdf', 'updated'],
  admin: ['time', 'action', 'details']
};
var LIMIT = 10, DAY = 24 * 3600 * 1000; // حد السحب: صفحات لكل جهاز خلال 24 ساعة
function props_() { return PropertiesService.getScriptProperties(); }

/** شغّل هذه الدالة مرة واحدة: تنشئ الجدول والمجلد وتطلب الإذن */
function setup() {
  var p = props_();
  if (!p.getProperty('SHEET')) p.setProperty('SHEET', SpreadsheetApp.create('ابن النديم – بيانات المنصة').getId());
  if (!p.getProperty('FOLDER')) p.setProperty('FOLDER', DriveApp.createFolder('ابن النديم – ملفات الخطط المضافة').getId());
  for (var k in TABS) tab_(k);
  Logger.log(p.getProperty('ADMIN_PIN') ? 'تم الإعداد. الرقم السري موجود.' : 'تم الإعداد. بقي أن تضيف ADMIN_PIN في Script properties.');
}
function tab_(k) {
  var b = SpreadsheetApp.openById(props_().getProperty('SHEET')), s = b.getSheetByName(k);
  if (!s) { s = b.insertSheet(k); s.appendRow(TABS[k]); s.setFrozenRows(1);
    // الأعمدة النصية نص صريح، كي لا يحوّل الجدول أرقام الهواتف والخطط إلى أرقام أو تواريخ
    TABS[k].forEach(function (n, i) { if (['time', 'first', 'last', 'updated', 'visits', 'downloads'].indexOf(n) < 0) s.getRange(1, i + 1, s.getMaxRows(), 1).setNumberFormat('@'); });
  }
  return s;
}
function rows_(k) {
  var s = tab_(k), v = s.getDataRange().getValues(), h = TABS[k];
  if (v[0].length < h.length) s.getRange(1, 1, 1, h.length).setValues([h]); // أعمدة أضيفت في إصدار أحدث
  return v.slice(1).map(function (r, i) { var o = {_row: i + 2}; h.forEach(function (n, j) { o[n] = r[j] === undefined ? '' : r[j]; }); return o; });
}
/** نص آمن: طول محدود، ولا يُنفذ معادلةً داخل الجدول */
function txt_(x, n) { x = String(x === undefined || x === null ? '' : x).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n || 120); return /^[=+\-@0]/.test(x) ? "'" + x : x; }
function raw_(x) { return String(x === undefined || x === null ? '' : x).replace(/^'/, ''); }
function put_(k, o, row) {
  var s = tab_(k), v = TABS[k].map(function (n) { return o[n] === undefined ? '' : o[n]; });
  if (row) s.getRange(row, 1, 1, v.length).setValues([v]); else s.appendRow(v);
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function fail_(m, code) { var e = new Error(m); e.code = code; throw e; }

function doGet() { return out_({ok: true, name: 'ابن النديم'}); }
function doPost(e) {
  try {
    var d = JSON.parse(e.postData.contents), f = PUBLIC[d.a];
    if (!f) { f = ADMIN[d.a]; if (!f) fail_('طلب غير معروف'); if (!d.token || !CacheService.getScriptCache().get('t' + String(d.token).slice(0, 60))) fail_('انتهت الجلسة. أدخل الرقم السري من جديد.', 'auth'); }
    var lock = null;
    if (WRITES.indexOf(d.a) >= 0) { lock = LockService.getScriptLock(); lock.waitLock(20000); }
    try { var r = f(d) || {}; } finally { if (lock) lock.releaseLock(); }
    r.ok = true; return out_(r);
  } catch (x) { return out_({ok: false, error: x.message, code: x.code}); }
}
var WRITES = ['register', 'forget', 'visit', 'download', 'take', 'idea', 'grant', 'login', 'save', 'hide', 'years', 'pin'];

function find_(device) { var r = rows_('teachers').filter(function (x) { return x.device === device; }); return r[0]; }
function dev_(d) { var x = String(d.device || ''); if (!/^[\w.-]{8,60}$/.test(x)) fail_('طلب غير صالح'); return x; }
function hidden_() { return JSON.parse(props_().getProperty('HIDDEN') || '[]'); }
function touch_(id, k) {
  var t = find_(id); if (!t) return; t.last = new Date(); t[k] = (+t[k] || 0) + 1;
  ['teacher', 'school', 'area', 'phone', 'email'].forEach(function (n) { t[n] = txt_(raw_(t[n])); }); put_('teachers', t, t._row);
}
function event_(id, type, d) { put_('events', {time: new Date(), device: id, type: type, plan: txt_(d.plan, 40), title: txt_(d.title, 200), format: d.fmt === 'pdf' ? 'PDF' : d.fmt === 'docx' ? 'Word' : '', pages: d.pages ? pages_(d) : ''}); }
function pages_(d) { var n = Math.round(+d.pages); if (!(n >= 1 && n <= 500)) fail_('عدد الصفحات غير صالح'); return n; }
/** صفحات كل جهاز خلال آخر 24 ساعة: {device: [[وقت, صفحات]]}. السماح الإضافي من المدير يُسجل بعدد سالب */
function pulls_() {
  var s = tab_('events'), n = s.getLastRow(), a = Math.max(2, n - 3999), o = {}, c = Date.now() - DAY; if (n < 2) return o;
  s.getRange(a, 1, n - a + 1, TABS.events.length).getValues().forEach(function (r) { var t = +new Date(r[0]), p = +r[6]; if (p && t > c) (o[r[1]] = o[r[1]] || []).push([t, p]); });
  return o;
}
function sum_(L, from) { return L.reduce(function (x, e) { return e[0] > from ? x + e[1] : x; }, 0); }
/** المتبقي الآن، ومتى يتسع الرصيد للعدد المطلوب */
function quota_(L, need) {
  var now = Date.now(), left = Math.max(0, LIMIT - sum_(L, now - DAY)), at = 0;
  if (need > left && need <= LIMIT) L.map(function (e) { return e[0] + DAY; }).sort(function (a, b) { return a - b; }).some(function (t) { if (LIMIT - sum_(L, t - DAY) >= need) { at = t; return true; } });
  return {left: left, at: at};
}

var PUBLIC = {
  lib: function (d) {
    var h = hidden_();
    return {v: 2, quota: d.device ? quota_(pulls_()[dev_(d)] || [], 1) : null, hidden: h, years: JSON.parse(props_().getProperty('YEARS') || '[]'), extra: rows_('plans').filter(function (p) { return h.indexOf(p.id) < 0; }).map(pub_)};
  },
  file: function (d) {
    if (hidden_().indexOf(d.id) >= 0) fail_('هذه الخطة غير متاحة حالياً');
    var p = rows_('plans').filter(function (x) { return x.id === d.id; })[0], f = p && p[d.kind === 'pdf' ? 'pdf' : 'docx'];
    if (!f) fail_('الملف غير موجود');
    return {data: Utilities.base64Encode(DriveApp.getFileById(f).getBlob().getBytes())};
  },
  register: function (d) {
    var id = dev_(d); if (d.consent !== true) fail_('الموافقة مطلوبة لحفظ البيانات');
    if (!/^\+?\d{9,15}$/.test(String(d.phone))) fail_('رقم الهاتف غير صحيح');
    if (d.email && !/^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(String(d.email))) fail_('البريد الإلكتروني غير صحيح');
    var t = find_(id), n = new Date(), o = {device: id, teacher: txt_(d.teacher, 60), school: txt_(d.school, 80), area: txt_(d.area, 60), phone: "'" + d.phone, first: t ? t.first : n, last: n, visits: t ? t.visits : 1, downloads: t ? t.downloads : 0, email: txt_(d.email, 120)};
    put_('teachers', o, t && t._row); event_(id, t ? 'تعديل بيانات' : 'تسجيل', {});
  },
  forget: function (d) { var t = find_(dev_(d)); if (t) tab_('teachers').deleteRow(t._row); },
  visit: function (d) { var id = dev_(d); event_(id, 'دخول', {}); touch_(id, 'visits'); },
  download: function (d) { var id = dev_(d); event_(id, 'تنزيل', d); touch_(id, 'downloads'); },
  /** طلب سحب: يتحقق من رصيد الجهاز ويسجله في خطوة واحدة */
  take: function (d) {
    var id = dev_(d), n = pages_(d), L = pulls_()[id] || [], q = quota_(L, n);
    if (n > q.left) return {allowed: false, left: q.left, at: q.at};
    event_(id, 'تنزيل', d); touch_(id, 'downloads'); L.push([Date.now(), n]); q = quota_(L, 1); return {allowed: true, left: q.left, at: q.at};
  },
  idea: function (d) {
    var id = dev_(d), x = txt_(d.text, 1000), c = Date.now() - DAY; if (x.length < 5) fail_('اكتب مقترحك أولاً');
    if (rows_('ideas').filter(function (r) { return r.device === id && +new Date(r.time) > c; }).length >= 5) fail_('وصلتنا منك خمسة مقترحات اليوم. شكراً لك، أكمل غداً.');
    put_('ideas', {time: new Date(), device: id, text: x});
  },
  login: function (d) {
    var c = CacheService.getScriptCache(), n = +(c.get('fails') || 0), pin = props_().getProperty('ADMIN_PIN');
    if (!pin) fail_('لم يُضبط الرقم السري بعد. أضف ADMIN_PIN في Script properties.');
    if (n >= 8) fail_('محاولات كثيرة خاطئة. انتظر ربع ساعة ثم حاول.');
    if (String(d.pin || '') !== String(pin)) { c.put('fails', String(n + 1), 900); fail_('الرقم السري غير صحيح'); }
    c.remove('fails'); var t = Utilities.getUuid(); c.put('t' + t, '1', 21600); log_('دخول المدير', ''); return {token: t};
  }
};
function pub_(p) { return {id: p.id, kind: p.kind, g: p.g, s: raw_(p.s), t: p.t, u: p.u, unit: raw_(p.unit), l: p.l, title: raw_(p.title), docx: !!p.docx, pdf: !!p.pdf}; }
function log_(a, x) { put_('admin', {time: new Date(), action: a, details: txt_(x, 200)}); }
function day_(x) { return Utilities.formatDate(new Date(x), 'Asia/Amman', 'yyyy-MM-dd'); }

var ADMIN = {
  dash: function () {
    var T = rows_('teachers'), E = rows_('events'), dv = {}, days = {}, top = {}, names = {}, who = {}, P = pulls_(), nd = 0, nv = 0;
    T.forEach(function (t) { names[t.device] = raw_(t.teacher); who[t.device] = t; });
    E.forEach(function (e) {
      dv[e.device] = 1; var k = day_(e.time), q = days[k] = days[k] || {day: k, visits: 0, downloads: 0};
      if (e.type === 'دخول') { q.visits++; nv++; }
      if (e.type === 'تنزيل') { q.downloads++; nd++; var p = top[e.plan] = top[e.plan] || {id: e.plan, title: raw_(e.title), n: 0}; p.n++; }
    });
    return {
      total: {visitors: Object.keys(dv).length, teachers: T.length, visits: nv, downloads: nd},
      teachers: T.map(function (t) { return {device: t.device, left: quota_(P[t.device] || [], 1).left, email: raw_(t.email), teacher: raw_(t.teacher), school: raw_(t.school), area: raw_(t.area), phone: raw_(t.phone), first: t.first, last: t.last, visits: t.visits, downloads: t.downloads}; }).reverse(),
      days: Object.keys(days).sort().slice(-14).reverse().map(function (k) { return days[k]; }),
      counts: Object.keys(top).map(function (k) { return top[k]; }).sort(function (a, b) { return b.n - a.n; }),
      recent: E.slice(-200).reverse().map(function (e) { return {time: e.time, who: names[e.device] || 'زائر لم يوافق على حفظ بياناته', type: e.type, title: raw_(e.title), format: e.format}; }),
      ideas: rows_('ideas').slice(-300).reverse().map(function (r) { var t = who[r.device] || {}; return {time: r.time, text: raw_(r.text), who: raw_(t.teacher), school: raw_(t.school), phone: raw_(t.phone)}; }),
      hidden: hidden_(), years: JSON.parse(props_().getProperty('YEARS') || '[]'), extra: rows_('plans').map(pub_)
    };
  },
  /** سماح إضافي لجهاز معلم اتصل بالمدير: 10 صفحات صالحة 24 ساعة */
  grant: function (d) {
    var id = dev_(d), t = find_(id); if (!t) fail_('المعلم غير موجود');
    put_('events', {time: new Date(), device: id, type: 'سماح إضافي', title: LIMIT + ' صفحات', pages: -LIMIT}); log_('سماح إضافي', raw_(t.teacher)); return {left: quota_(pulls_()[id] || [], 1).left};
  },
  /** إضافة خطة، أو تعديل بيانات خطة قائمة أو استبدال ملفها. النسخة القديمة تبقى في Drive */
  save: function (d) {
    var id = d.id ? String(d.id).slice(0, 40) : 'x' + Date.now(); if (!/^[\w-]+$/.test(id)) fail_('رقم الخطة غير صالح');
    var g = +d.g, t = +d.t; if (!(g >= 1 && g <= 12) || (t !== 1 && t !== 2) || !String(d.s || '').trim()) fail_('الصف والمادة والفصل مطلوبة');
    if (d.kind !== 'term' && (!(+d.u > 0) || !(+d.l > 0) || !String(d.title || '').trim())) fail_('الوحدة والدرس وعنوانه مطلوبة');
    var old = rows_('plans').filter(function (x) { return x.id === id; })[0] || {};
    if (!d.id && !d.docx) fail_('ملف Word مطلوب للخطة الجديدة');
    var F = DriveApp.getFolderById(props_().getProperty('FOLDER')), nm = id + ' – ' + (d.title || 'الخطة الفصلية') + ' – ' + Utilities.formatDate(new Date(), 'Asia/Amman', 'yyyy-MM-dd HH-mm');
    var up = function (b64, sig, mime, ext) {
      if (!b64) return ''; var by = Utilities.base64Decode(b64);
      for (var i = 0; i < sig.length; i++) if (by[i] !== sig.charCodeAt(i)) fail_('ملف ' + ext + ' غير صالح');
      return F.createFile(Utilities.newBlob(by, mime, nm + '.' + ext)).getId();
    };
    var w = up(d.docx, 'PK', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx'), p = up(d.pdf, '%PDF', 'application/pdf', 'pdf');
    // عند استبدال ملف Word وحده لا تبقى نسخة PDF قديمة لا تطابقه
    put_('plans', {id: id, kind: d.kind === 'term' ? 'term' : 'day', g: g, s: txt_(d.s, 60), t: t, u: +d.u || '', unit: txt_(d.unit, 120), l: +d.l || '', title: txt_(d.title || 'الخطة الفصلية', 160), docx: w || old.docx || '', pdf: p || (w ? '' : old.pdf) || '', updated: new Date()}, old._row);
    log_(d.id ? 'تعديل خطة' : 'إضافة خطة', id + ' ' + (d.title || '')); return {id: id};
  },
  hide: function (d) {
    var h = hidden_(), ids = (d.ids || []).map(String).filter(function (x) { return /^[\w-]{3,40}$/.test(x); });
    h = h.filter(function (x) { return ids.indexOf(x) < 0; }); if (d.hidden) h = h.concat(ids);
    var j = JSON.stringify(h); if (j.length > 8500) fail_('عدد الخطط المخفية كبير. أظهر بعضها أولاً.');
    props_().setProperty('HIDDEN', j); log_(d.hidden ? 'إخفاء' : 'إظهار', ids.length + ' خطة: ' + ids.slice(0, 5).join('، ')); return {hidden: h};
  },
  years: function (d) { var y = (d.years || []).map(function (x) { return String(x).trim(); }).filter(function (x) { return /^\d{4}\/\d{4}$/.test(x); }).slice(0, 10); props_().setProperty('YEARS', JSON.stringify(y)); log_('الأعوام الدراسية', y.join('، ')); return {years: y}; },
  pin: function (d) { if (!/^\d{6,12}$/.test(String(d.pin))) fail_('الرقم السري من 6 إلى 12 رقماً'); props_().setProperty('ADMIN_PIN', String(d.pin)); log_('تغيير الرقم السري', ''); }
};
