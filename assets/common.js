'use strict';
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const GRADES = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر', 'الحادي عشر', 'الثاني عشر'];
const TERMS = ['', 'الفصل الأول', 'الفصل الثاني'];
const latin = s => String(s || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
const store = {get(k, d) { try { return JSON.parse(localStorage.getItem('abu_' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('abu_' + k, JSON.stringify(v)); } catch {} }};

// ---- حد السحب: صفحات لكل جهاز خلال 24 ساعة (والقيمة نفسها في Code.gs) ----
const LIMIT = 10, DAY = 864e5, OWNER = '0795828339';

// ---- الاتصال بقاعدة البيانات ----
async function api(a, data = {}, ms = 0) {
  if (!window.ABU_API) throw new Error('لم يُضبط رابط قاعدة البيانات بعد');
  const r = await fetch(window.ABU_API, {method: 'POST', headers: {'Content-Type': 'text/plain;charset=utf-8'}, body: JSON.stringify({a, ...data}), ...(ms && AbortSignal.timeout ? {signal: AbortSignal.timeout(ms)} : {})});
  const j = await r.json();
  if (!j.ok) { const e = new Error(j.error || 'تعذر تنفيذ الطلب'); e.code = j.code; throw e; }
  return j;
}

// ---- المكتبة: الملفات المرفوعة مع الموقع + ما أضافه المدير ----
// كل خطة: {id, kind:'day'|'term', g, s, t, u, unit, l, title, n, pack, d:[موضع,طول], p:[موضع,طول], b, x:{docx,pdf}}
function flatten(ix) {
  const o = [];
  for (const [pf, k] of Object.entries(ix.packs)) {
    const base = {g: k.g, s: k.s, t: k.t, pack: k.f};
    if (k.term) o.push({...base, id: pf + '-T', kind: 'term', title: 'الخطة الفصلية', ...k.term});
    for (const u of k.units) for (const l of u.lessons) o.push({...base, id: `${pf}-${u.u}-${l.l}`, kind: 'day', u: u.u, unit: u.title, ...l});
  }
  return o;
}
function merge(plans, r) {
  const m = new Map(plans.map(p => [p.id, p])), hid = new Set(r.hidden || []);
  for (const e of r.extra || []) {
    const b = m.get(e.id) || {}, own = e.docx || e.pdf;
    m.set(e.id, {...b, id: e.id, kind: e.kind, g: +e.g, s: e.s, t: +e.t, u: +e.u || b.u, unit: e.unit, l: +e.l || b.l, title: e.title, edited: true, ...(own ? {x: {docx: e.docx, pdf: e.pdf}, n: 0} : {})});
  }
  const L = [...m.values()].filter(p => p.pack || p.x);
  for (const p of L) p.hidden = hid.has(p.id);
  return L.sort((a, b) => a.g - b.g || a.t - b.t || (a.u || 0) - (b.u || 0) || (a.l || 0) - (b.l || 0));
}
async function loadLibrary(device) {
  const ix = await (await fetch('library/index.json', {cache: 'no-cache'})).json();
  let r = store.get('lib', {});
  if (window.ABU_API) try { r = await api('lib', {device}); store.set('lib', {hidden: r.hidden, extra: r.extra, years: r.years}); } catch {}
  return {plans: merge(flatten(ix), r), years: r.years || [], v: r.v, quota: r.quota};
}
const cache = new Map();
async function planFile(p, kind) {  // kind: docx | pdf
  const key = p.id + kind; if (cache.has(key)) return cache.get(key).slice(0);
  let buf;
  if (p.x) {
    if (!p.x[kind]) return null;
    const r = await api('file', {id: p.id, kind});
    buf = Uint8Array.from(atob(r.data), c => c.charCodeAt(0)).buffer;
  } else {
    const [o, n] = kind === 'pdf' ? p.p : p.d;
    const r = await fetch('library/' + p.pack, {headers: {Range: `bytes=${o}-${o + n - 1}`}});
    if (!r.ok) throw new Error('تعذر جلب ملف الخطة');
    buf = await r.arrayBuffer(); if (r.status !== 206) buf = buf.slice(o, o + n);
  }
  cache.set(key, buf); return buf.slice(0);
}

// ---- تعبئة بيانات المعلم في ملف Word: المحتوى التربوي لا يُمس ----
const LABELS = {school: ['المدرسة', 'اسم المدرسة', 'School'], teacher: ['المعلم', 'اسم المعلم', 'المعلم/ة', 'Teacher'], area: ['المنطقة التعليمية', 'المديرية', 'المنطقة', 'Education Area'], section: ['الشعبة', 'Section'], day: ['اليوم والتاريخ', 'التاريخ', 'Day / Date'], year: ['العام الدراسي', 'School year'], subject: ['المادة'], grade: ['الصف']};
const NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const pen = document.createElement('canvas').getContext('2d');
const measure = (s, w) => { pen.font = `${w} 100px Plex, Arial, sans-serif`; return pen.measureText(s).width / 100 * 1.03; };  // عرض النص لكل نقطة من حجم الخط
const labelSize = r => { const z = r && r.getElementsByTagNameNS(NS, 'sz')[0]; return z ? z.getAttributeNS(NS, 'val') / 2 : 12; };
const shortArea = s => (s || '').replace(/^(ال)?منطقة\s+/, '').replace(/\s+التعليمية$/, '') || s;  // الخانة عنوانها «المنطقة التعليمية» فلا تتكرر الكلمتان
async function fillDocx(buf, v) {
  await Promise.all([400, 700].map(w => document.fonts.load(w + ' 20px Plex', 'أبجد Abc'))).catch(() => {});
  const z = await JSZip.loadAsync(buf), name = 'word/document.xml', src = await z.file(name).async('string');
  const doc = new DOMParser().parseFromString(src, 'application/xml'), done = {};
  if (doc.getElementsByTagName('parsererror').length) throw new Error('ملف Word غير سليم');
  const E = (n, r) => [...r.getElementsByTagNameNS(NS, n)];
  const kids = (r, n) => [...r.childNodes].filter(x => x.localName === n && x.namespaceURI === NS);
  const text = r => E('t', r).map(x => x.textContent).join('').replace(/[\u200e\u200f\u00a0]/g, ' ').replace(/\s+/g, ' ').trim();
  const mk = (n, a = {}) => { const e = doc.createElementNS(NS, 'w:' + n); for (const [k, x] of Object.entries(a)) e.setAttributeNS(NS, 'w:' + k, x); return e; };
  const which = s => Object.keys(LABELS).find(k => LABELS[k].includes(s));
  const add = (par, model, val, width) => {
    const r = mk('r'), q = model && kids(model, 'rPr')[0], pr = q ? q.cloneNode(true) : mk('rPr');
    const ar = /[\u0600-\u06ff]/.test(val); let size = 24;
    for (const c of [...pr.childNodes]) { if (c.localName === 'sz') size = +c.getAttributeNS(NS, 'val'); if (['b', 'bCs', 'color', 'sz', 'szCs', 'rtl'].includes(c.localName)) c.remove(); }
    if (width) size = Math.max(10, Math.min(size, Math.floor(2 * width / measure(val, 400))));  // تصغير الاسم الطويل كي لا يزيد سطراً
    pr.append(mk('sz', {val: size}), mk('szCs', {val: size})); if (ar) pr.append(mk('rtl'));
    r.appendChild(pr); const t = mk('t'); t.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve'); t.textContent = val; r.appendChild(t); par.appendChild(r);
  };
  const width = tc => { const w = E('tcW', tc)[0]; return w && w.getAttributeNS(NS, 'type') === 'dxa' ? w.getAttributeNS(NS, 'w') / 20 - 8 : 0; };  // عرض الخلية بالنقاط
  for (const p of E('p', doc)) {  // خانات {{المعلم}} في القوالب الجديدة
    const ts = E('t', p), s = ts.map(x => x.textContent).join(''); if (!s.includes('{{')) continue;
    const o = s.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (m, k) => { const w = which(k.replace(/_/g, ' ')); if (!w) return m; done[w] = 1; return v[w] || ''; });
    if (o !== s) ts.forEach((t, i) => { t.textContent = i ? '' : o; });
  }
  for (const tr of E('tr', doc)) {
    const cs = kids(tr, 'tc');
    cs.forEach((tc, i) => {
      const s = text(tc), colon = /:$/.test(s), k = which(s.replace(/\s*:$/, '')); if (!k || !v[k]) return;
      const next = cs[i + 1], runs = E('r', tc), model = runs[runs.length - 1];
      if (next && !text(next) && !done['c' + k] && !colon) {  // عنوان، ثم خلية فارغة
        const val = k === 'school' && v.termMode && v.area ? `${v.school} – ${v.area}` : k === 'teacher' && v.termMode && v.section ? `${v.teacher} (الشعبة ${v.section})` : v[k];
        if (k === 'school' && v.termMode) done.area = 1;
        const ps = kids(next, 'p'); add(ps[ps.length - 1], model, val, width(next)); done[k] = done['c' + k] = 1;
      } else if (colon) { const ps = kids(tc, 'p'); add(ps[ps.length - 1], model, k === 'area' && /المنطقة|Area/.test(s) ? shortArea(v[k]) : v[k], width(tc) && Math.max(20, width(tc) - (measure(s, 700) + .5) * labelSize(runs[0]))); done[k] = 1; }
    });
  }
  if (!done.teacher || !done.school) {  // قالب بلا خانات: سطر واحد في أعلى الصفحة
    const p = mk('p'), pp = mk('pPr'); pp.append(mk('bidi'), mk('spacing', {before: 0, after: 0}), mk('jc', {val: 'center'})); p.appendChild(pp);
    const r = mk('r'), pr = mk('rPr'); pr.append(mk('sz', {val: 20}), mk('szCs', {val: 20}), mk('rtl')); r.appendChild(pr); const t = mk('t'); t.textContent = headLine(v); r.appendChild(t); p.appendChild(r);
    const body = E('body', doc)[0]; body.insertBefore(p, body.firstChild);
  }
  let out = new XMLSerializer().serializeToString(doc); if (!out.startsWith('<?xml')) out = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + out;
  z.file(name, out);
  return z.generateAsync({type: 'uint8array', compression: 'DEFLATE', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
}
const headLine = v => [['المنطقة التعليمية', v.area], ['المدرسة', v.school], ['المعلم', v.teacher], ['الشعبة', v.section], ['اليوم والتاريخ', v.day]].filter(x => x[1]).map(x => x.join(': ')).join('   |   ');

// ---- تعبئة نسخة PDF: تُرسم البيانات فوق الخانات الفارغة نفسها ----
async function label(pdf, s, w, h, center) {  // نص عربي سليم الوصل، بدقة طباعة
  const k = 6, c = document.createElement('canvas'), x = c.getContext('2d'); await document.fonts.load('600 20px Plex', s).catch(() => {});
  let z = Math.min(h * .72, 11); const F = () => { x.font = `600 ${z * k}px Plex, Arial, sans-serif`; return x.measureText(s).width / k; };
  while (F() > w && z > 4) z -= .25;
  const tw = Math.min(w, F() + 2); c.width = Math.ceil(tw * k); c.height = Math.ceil(h * k); F();
  x.direction = /[\u0600-\u06ff]/.test(s) ? 'rtl' : 'ltr'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#000'; x.fillText(s, c.width / 2, c.height / 2);
  return {img: await pdf.embedPng(c.toDataURL('image/png')), w: tw, h};
}
async function fillPdf(buf, v, p) {
  const pdf = await PDFLib.PDFDocument.load(buf), pages = pdf.getPages(), done = {};
  const put = async (pg, s, x0, y0, x1, y1, rtl) => { if (!s) return; const k = [s, x1 - x0, y1 - y0].join(); const L = done[k] = done[k] || await label(pdf, s, x1 - x0, y1 - y0); pg.drawImage(L.img, {x: rtl ? x1 - L.w : x0, y: pg.getHeight() - y1, width: L.w, height: L.h}); };
  if (p.x || !p.b) { for (const pg of pages) await put(pg, headLine(v), 28, 3, pg.getWidth() - 28, 16, true); }
  else if (p.kind === 'term') { const f = {school: v.area ? `${v.school} – ${v.area}` : v.school, teacher: v.section ? `${v.teacher} (الشعبة ${v.section})` : v.teacher, year: v.year}; for (const [k, b] of Object.entries(p.b.f)) await put(pages[0], f[k], ...b, p.b.r); }
  else for (const pg of pages) for (const [k, b] of Object.entries(p.b.f)) await put(pg, k === 'area' ? shortArea(v[k]) : v[k], ...b, p.b.r);
  return pdf.save();
}
