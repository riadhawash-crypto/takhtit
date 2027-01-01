'use strict';
let LIB = [], YEARS = [], me = store.get('me', null), run = 0;
const sel = store.get('sel', {kind: 'day'});
const device = store.get('device', null) || (() => { const d = crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random(); store.set('device', d); return d; })();

// ---- إرسال الأحداث: ما يتعذر إرساله ينتظر الزيارة التالية ----
async function flush() {
  if (!window.ABU_API) return;
  const q = store.get('queue', []); store.set('queue', []);
  for (let i = 0; i < q.length; i++) try { await api(q[i].a, q[i]); } catch { store.set('queue', [...q.slice(i), ...store.get('queue', [])].slice(-50)); return; }
}
function send(a, d = {}) { store.set('queue', [...store.get('queue', []), {a, device, ...d}].slice(-50)); return flush(); }

// ---- حد السحب اليومي للجهاز: يحكم فيه الخادم، وعند تعذر الاتصال يحكم سجل الجهاز ----
let quota = null;
const pulls = () => store.get('pulls', []).filter(e => e[0] > Date.now() - DAY);
function localQuota(need) {
  const L = pulls(), sum = c => L.reduce((x, e) => e[0] > c ? x + e[1] : x, 0), left = Math.max(0, LIMIT - sum(Date.now() - DAY));
  return {left, at: need > left ? L.map(e => e[0] + DAY).sort((a, b) => a - b).find(t => LIMIT - sum(t - DAY) >= need) || 0 : 0};
}
const pagesAr = n => n === 1 ? 'صفحة واحدة' : n === 2 ? 'صفحتان' : n <= 10 ? `${n} صفحات` : `${n} صفحة`;
const pagesOfMax = LIMIT + ' صفحات', call = `<a href="tel:${OWNER}"><bdi>${OWNER}</bdi></a>`;
function showQuota() { const q = quota || localQuota(1); $('#quota').innerHTML = `لا يمكنك سحب أكثر من <b>${pagesOfMax}</b> كل 24 ساعة من هذا الجهاز. <b>${q.left ? `المتبقي لك الآن: ${pagesAr(q.left)}` : 'لم يبق لك رصيد الآن'}</b>.<br>لسحب المزيد اتصل مع صاحب البرنامج: <a class="tel" href="tel:+962${OWNER.slice(1)}" dir="ltr">${OWNER}</a>`; }
class Limit extends Error {}
function refuse(n, q) {
  const t = q.at && new Date(q.at).toLocaleString('ar-JO-u-nu-latn', {weekday: 'long', hour: 'numeric', minute: '2-digit'});
  const e = new Limit('limit'); e.html = `لا يمكنك سحب أكثر من ${pagesOfMax} كل 24 ساعة. هذا الملف ${pagesAr(n)}، والمتبقي لك ${q.left ? pagesAr(q.left) : 'صفر'}.${t ? ` يمكنك تنزيله بعد ${t}.` : ''} عُد لزيارة الصفحة حينها، أو اتصل بصاحب البرنامج: ${call}`; return e;
}
async function take(n, d) {
  let r = null; if (window.ABU_API) try { r = await api('take', {device, pages: n, ...d}, 20000); } catch (e) { console.warn(e); }
  if (r) { quota = {left: r.left, at: r.at}; if (!r.allowed) { showQuota(); throw refuse(n, r); } }
  else { const q = localQuota(n); if (n > q.left) { quota = null; showQuota(); throw refuse(n, q); } send('download', {pages: n, ...d}); }
  store.set('pulls', [...pulls(), [Date.now(), n]]); if (!r) quota = null; showQuota();
}

// ---- مقترحات المعلمين ----
$('#idea').onclick = () => { $('#ideaMsg').textContent = ''; $('#ideaMsg').className = 'msg'; $('#ideaOk').hidden = false; $('#ideaBox').showModal(); };
$('#ideaX').onclick = () => $('#ideaBox').close();
$('#ideaForm').onsubmit = async e => {
  e.preventDefault(); const f = e.target, m = (t, c) => { $('#ideaMsg').textContent = t; $('#ideaMsg').className = 'msg ' + c; }, text = f.text.value.trim();
  if (text.length < 5) { m('اكتب مقترحك أولاً.', 'bad'); f.text.focus(); return; }
  $('#ideaOk').disabled = true; m('جارٍ الإرسال…', '');
  try { await api('idea', {device, text}, 20000); f.reset(); $('#ideaOk').hidden = true; m('وصل مقترحك إلى المدير. شكراً لك.', 'good'); } catch (x) { m(x.name === 'Error' ? x.message : 'تعذر الإرسال. تحقق من الاتصال بالإنترنت وحاول مرة أخرى.', 'bad'); }
  $('#ideaOk').disabled = false;
};

// ---- بيانات المعلم ----
function showMe() { $('#me').innerHTML = me ? `${esc(me.teacher)} – ${esc(me.school)}<br><u>تعديل بياناتي</u>` : '<u>أدخل بياناتك</u>'; }
function askMe() { const f = $('#regForm'); if (me) { for (const k of ['teacher', 'school', 'area', 'phone', 'email']) f[k].value = me[k] || ''; f.consent.checked = !!me.consent; } $('#regX').hidden = !me; $('#regMsg').textContent = ''; $('#reg').showModal(); }
$('#me').onclick = askMe; $('#regX').onclick = () => $('#reg').close();
$('#reg').addEventListener('cancel', e => { if (!me) e.preventDefault(); });
$('#regForm').onsubmit = e => {
  e.preventDefault(); const f = e.target, v = {}; for (const k of ['teacher', 'school', 'area', 'phone', 'email']) v[k] = f[k].value.trim().replace(/\s+/g, ' ');
  v.phone = latin(v.phone).replace(/[\s()-]/g, ''); v.consent = f.consent.checked;
  const bad = !v.teacher ? ['teacher', 'اكتب اسم المعلم.'] : !v.school ? ['school', 'اكتب اسم المدرسة.'] : !v.area ? ['area', 'اكتب المنطقة التعليمية أو المديرية.'] : !/^\+?\d{9,15}$/.test(v.phone) ? ['phone', 'رقم الهاتف غير مكتمل. مثال: 0791234567'] : v.email && !/^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(v.email) ? ['email', 'البريد الإلكتروني غير صحيح. صححه أو اتركه فارغاً.'] : null;
  if (bad) { $('#regMsg').textContent = bad[1]; f[bad[0]].focus(); return; }
  const had = me && me.consent; me = v; store.set('me', me); showMe(); $('#reg').close();
  if (v.consent) send('register', {teacher: v.teacher, school: v.school, area: v.area, phone: v.phone, email: v.email, consent: true}); else if (had) send('forget');
  if (sel.plan) preview();
};

// ---- الاختيار المترابط ----
const uniq = a => [...new Set(a)];
function draw() {
  for (const b of $('#kinds').children) b.setAttribute('aria-pressed', b.dataset.k === sel.kind);
  let L = LIB.filter(p => p.kind === sel.kind && !p.hidden), H = '';
  const step = (key, name, opts, list) => {
    if (!opts.some(o => o[0] === sel[key])) sel[key] = opts.length === 1 ? opts[0][0] : null;
    H += `<fieldset><legend>${name}</legend><div class="${list ? 'list' : 'chips'}">` + opts.map(([v, t, n]) => `<button type="button" data-s="${key}" data-v="${esc(v)}" aria-pressed="${v === sel[key]}">${t}${n || ''}</button>`).join('') + '</div></fieldset>';
    return sel[key] != null;
  };
  const go = () => {
    if (!step('g', 'الصف', uniq(L.map(p => p.g)).map(g => [g, GRADES[g - 1]]))) return; L = L.filter(p => p.g === sel.g);
    if (!step('s', 'المادة', uniq(L.map(p => p.s)).map(s => [s, esc(s)]))) return; L = L.filter(p => p.s === sel.s);
    if (!step('t', 'الفصل الدراسي', uniq(L.map(p => p.t)).map(t => [t, TERMS[t]]))) return; L = L.filter(p => p.t === sel.t);
    if (sel.kind === 'term') { if (step('year', 'العام الدراسي', YEARS.map(y => [y, esc(y)]))) return L[0]; return; }
    if (!step('u', 'الوحدة', uniq(L.map(p => p.u)).map(u => [u, `<i>${u}</i><span>${esc(L.find(p => p.u === u).unit.replace(/^\d+ – /, ''))}</span>`]), 1)) return; L = L.filter(p => p.u === sel.u);
    if (!step('plan', 'الدرس', L.map(p => [p.id, `<i>${p.l}</i><span>${esc(p.title)}</span>`, p.n > 1 ? `<small>${p.n === 2 ? 'حصتان' : p.n + ' حصص'}</small>` : '']), 1)) return;
    return L.find(p => p.id === sel.plan);
  };
  const p = LIB.length ? go() : null;
  $('#steps').innerHTML = H || '<p>لا توجد خطط متاحة هنا حالياً.</p>';
  store.set('sel', {kind: sel.kind, g: sel.g, s: sel.s, t: sel.t, u: sel.u, year: sel.year});
  current = p || null; $('#empty').hidden = !!p; $('#plan').hidden = !p; if (p) preview();
}
let current = null;
$('#steps').onclick = e => {
  const b = e.target.closest('button'); if (!b) return; const k = b.dataset.s, v = 'gtu'.includes(k) ? +b.dataset.v : b.dataset.v;
  sel[k] = v; if (k !== 'plan' && k !== 'year') sel.plan = null; if ('gst'.includes(k)) sel.u = null;
  draw(); const n = $(`#steps [data-s="${k}"][aria-pressed=true]`); if (n) n.focus({preventScroll: true});
  if (current && innerWidth < 900) $('#sheet').scrollIntoView({behavior: 'smooth'});
};
$('#kinds').onclick = e => { if (e.target.dataset.k) { sel.kind = e.target.dataset.k; sel.plan = null; draw(); } };

// ---- المعاينة والتنزيل ----
function values(p) {
  const d = $('#day').value, D = d && p.kind === 'day' ? new Date(d + 'T12:00') : null, en = p.s === 'اللغة الإنجليزية';
  return {...(me || {}), section: $('#section').value.trim(), termMode: p.kind === 'term', year: p.kind === 'term' ? sel.year : '', subject: p.s, grade: GRADES[p.g - 1], day: D ? D.toLocaleDateString(en ? 'en-GB' : 'ar-JO-u-nu-latn', {weekday: 'long'}) + ' ' + D.getDate() + '/' + (D.getMonth() + 1) + '/' + D.getFullYear() : ''};
}
let pdfjs;
async function preview() {
  const p = current, my = ++run; if (!p) return; const box = $('#pages'), en = /[A-Za-z]/.test(p.title) && !/[\u0600-\u06ff]/.test(p.title);
  $('#title').textContent = p.kind === 'day' ? p.title : `الخطة الفصلية – ${p.s}`; $('#title').dir = en ? 'ltr' : 'rtl';
  $('#where').textContent = [`الصف ${GRADES[p.g - 1]}`, p.s, TERMS[p.t], p.kind === 'day' ? `الوحدة ${p.u}، الدرس ${p.l}` : sel.year].join(' – ');
  $('#dayBox').hidden = p.kind === 'term'; const noPdf = p.x && !p.x.pdf; const U = unitPlans(p), un = U.length, up = U.reduce((a, q) => a + q.n, 0); $('#unit').hidden = un < 2 || up > LIMIT; $('#unitNo').hidden = un < 2 || up <= LIMIT; $('#unitNo').textContent = `الوحدة كاملة ${pagesAr(up)}، أي أكثر من الحد اليومي. نزّل دروسها درساً درساً.`; showQuota(); $('#unit').textContent = `تنزيل الوحدة كاملة للطباعة – PDF (${un === 2 ? "درسان" : un > 10 ? un + " درساً" : un + " دروس"})`; $('#pdfOpt').hidden = noPdf; if (noPdf) $('[name=fmt][value=docx]').checked = true;
  if (!$('#msg').dataset.keep) say(''); delete $('#msg').dataset.keep; box.setAttribute('aria-busy', 'true');
  try {
    if (noPdf) { const b = await fillDocx(await planFile(p, 'docx'), values(p)); if (my !== run) return; box.innerHTML = ''; await docx.renderAsync(new Blob([b]), box, null, {inWrapper: false}); return; }
    const b = await fillPdf(await planFile(p, 'pdf'), values(p), p); if (my !== run) return;
    if (!pdfjs) { pdfjs = await import('../vendor/pdf.min.js'); pdfjs.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js'; }
    const D = await pdfjs.getDocument({data: b}).promise, cs = [];
    for (let i = 1; i <= D.numPages; i++) { const g = await D.getPage(i), vp = g.getViewport({scale: 1.7}), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; c.setAttribute('role', 'img'); c.setAttribute('aria-label', `صفحة ${i} من الخطة`); await g.render({canvasContext: c.getContext('2d'), viewport: vp}).promise; if (my !== run) return; cs.push(c); }
    box.replaceChildren(...cs); box.scrollTop = 0;
  } catch (e) { if (my === run) { box.innerHTML = ''; say('تعذر عرض الخطة. تحقق من الاتصال بالإنترنت ثم أعد الاختيار.', 'bad'); console.error(e); } }
  finally { if (my === run) box.removeAttribute('aria-busy'); }
}
const say = (t, c = '') => { $('#msg').textContent = t; $('#msg').className = 'msg ' + c; };
let tm; for (const i of ['#section', '#day']) $(i).oninput = () => { clearTimeout(tm); tm = setTimeout(preview, 500); };
const short = s => s.replace(/^(اللغة|التربية) /, '').replace(/^ال/, '');
function fileName(p, ext) {
  const a = ['ابن_النديم_خطة', p.kind === 'day' ? 'يومية' : 'فصلية', short(p.s), GRADES[p.g - 1], TERMS[p.t]]; if (p.kind === 'day') a.push(`الوحدة_${p.u}_الدرس_${p.l}`);
  return a.join('_').replace(/[\s\\/:*?"<>|]+/g, '_') + '.' + ext;
}
function saveFile(out, fmt, n) {
  const u = URL.createObjectURL(new Blob([out], {type: fmt === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'})), a = document.createElement('a');
  a.href = u; a.download = n; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); say(`نزلت الخطة: ${n}`, 'good');
}
async function busy(f) {
  if (!me) return askMe(); const B = [$('#dl'), $('#unit')]; B.forEach(b => b.disabled = true); say('جارٍ تجهيز الملف…');
  try { await f(); } catch (e) { if (e instanceof Limit) { say('', 'bad'); $('#msg').innerHTML = e.html; } else { console.error(e); say('تعذر تنزيل الخطة. تحقق من الاتصال بالإنترنت وحاول مرة أخرى.', 'bad'); } }
  B.forEach(b => b.disabled = false);
}
// عدد الصفحات: من الفهرس، أو من ملف PDF، وملف Word الذي أضافه المدير دون PDF يُحسب صفحة واحدة
async function pageCount(p) { if (p.kind === 'day' && p.n) return p.n; const b = p.x && !p.x.pdf ? null : await planFile(p, 'pdf'); return b ? (await PDFLib.PDFDocument.load(b)).getPageCount() : 1; }
const place = p => `${p.s} – ${GRADES[p.g - 1]} – ${TERMS[p.t]}`;
$('#dl').onclick = () => { const p = current, fmt = $('[name=fmt]:checked').value, v = p && values(p); if (p) busy(async () => {
  const out = fmt === 'docx' ? await fillDocx(await planFile(p, 'docx'), v) : await fillPdf(await planFile(p, 'pdf'), v, p);
  await take(await pageCount(p), {plan: p.id, title: `${p.kind === 'day' ? p.title : 'الخطة الفصلية'} – ${place(p)}`, fmt}); saveFile(out, fmt, fileName(p, fmt));
}); };
// الوحدة كاملة: خطط دروسها بالترتيب في ملف PDF واحد للطباعة
const unitPlans = p => p.kind !== 'day' ? [] : LIB.filter(q => q.kind === 'day' && !q.hidden && q.g === p.g && q.s === p.s && q.t === p.t && q.u === p.u && !(q.x && !q.x.pdf)).sort((a, b) => a.l - b.l);
$('#unit').onclick = () => { const p = current, L = p ? unitPlans(p) : []; if (L.length) busy(async () => {
  const O = await PDFLib.PDFDocument.create();
  for (const [i, q] of L.entries()) { say(`جارٍ تجهيز الدرس ${i + 1} من ${L.length}…`); const D = await PDFLib.PDFDocument.load(await fillPdf(await planFile(q, 'pdf'), {...values(q), day: ''}, q)); for (const g of await O.copyPages(D, D.getPageIndices())) O.addPage(g); }
  const out = await O.save(); await take(O.getPageCount(), {plan: p.id.replace(/-\d+$/, ''), title: `الوحدة ${p.u} كاملة – ${place(p)}`, fmt: 'pdf'}); saveFile(out, 'pdf', fileName(p, 'pdf').replace(/_الدرس_\d+/, '_كاملة'));
}); };

(async () => {
  showMe(); if (!me) askMe();
  const n = new Date(), y = n.getFullYear() - (n.getMonth() < 6 ? 1 : 0);
  try { const r = await loadLibrary(device); LIB = r.plans; quota = r.quota || null; $('#idea').hidden = $('#emailBox').hidden = !(r.v >= 2); YEARS = r.years.length ? r.years : [`${y}/${y + 1}`, `${y + 1}/${y + 2}`]; draw(); }
  catch (e) { console.error(e); $('#steps').innerHTML = '<p>تعذر فتح المكتبة. تحقق من الاتصال بالإنترنت ثم حدّث الصفحة.</p>'; }
  const today = n.toDateString(); if (store.get('visit') !== today) { store.set('visit', today); send('visit'); } else flush();
})();
