'use strict';
let tok = sessionStorage.getItem('abu_t') || '', D = null, BASE = [], ALL = [], editing = null;
const say = (t, c = '') => { $('#msg').textContent = t; $('#msg').className = 'msg ' + c; };
const adm = async (a, d = {}) => { try { return await api(a, {token: tok, ...d}); } catch (e) { if (e.code === 'auth') { leave(); $('#gmsg').textContent = e.message; } throw e; } };
const when = t => t ? new Date(t).toLocaleString('ar-JO-u-nu-latn', {dateStyle: 'short', timeStyle: 'short'}) : '';
const table = (h, r, none) => r.length ? `<table><thead><tr>${h.map(x => `<th>${x}</th>`).join('')}</tr></thead><tbody>${r.join('')}</tbody></table>` : `<p class="empty">${none}</p>`;
const td = (...a) => a.map(x => `<td>${esc(x)}</td>`).join('');
function leave() { tok = ''; sessionStorage.removeItem('abu_t'); $('#desk').hidden = $('#out').hidden = true; $('#gate').hidden = false; }
$('#out').onclick = leave;
$('#gate').onsubmit = async e => { e.preventDefault(); $('#gmsg').textContent = ''; try { tok = (await api('login', {pin: latin($('#pin').value.trim())})).token; sessionStorage.setItem('abu_t', tok); $('#pin').value = ''; await open(); } catch (x) { $('#gmsg').textContent = x.message; } };
function tab(t) { for (const b of $('#tabs').children) b.setAttribute('aria-pressed', b.dataset.t === t); document.querySelectorAll('[data-p]').forEach(s => { s.hidden = s.dataset.p !== t; }); }
$('#tabs').onclick = e => { if (e.target.dataset.t) { say(''); tab(e.target.dataset.t); if (e.target.dataset.t === 'edit') edit(null); } };

async function open() {
  D = await adm('dash'); if (!BASE.length) BASE = flatten(await (await fetch('library/index.json', {cache: 'no-cache'})).json());
  ALL = merge(BASE.map(p => ({...p})), D); $('#gate').hidden = true; $('#desk').hidden = $('#out').hidden = false; draw();
  if (![...$('#tabs').children].some(b => b.getAttribute('aria-pressed') === 'true')) tab('stats');
}
function draw() {
  const T = D.total, cnt = Object.fromEntries(D.counts.map(c => [c.id, c.n]));
  $('#nums').innerHTML = [['زائر', T.visitors], ['معلم مسجل', T.teachers], ['دخول', T.visits], ['تنزيل', T.downloads], ['خطة متاحة', ALL.filter(p => !p.hidden).length], ['خطة مخفية', ALL.filter(p => p.hidden).length]].map(x => `<div><b>${x[1]}</b>${x[0]}</div>`).join('');
  $('#days').innerHTML = table(['اليوم', 'الدخول', 'التنزيل'], D.days.map(d => `<tr>${td(d.day, d.visits, d.downloads)}</tr>`), 'لا نشاط بعد.');
  $('#topp').innerHTML = table(['الخطة', 'المرات'], D.counts.slice(0, 50).map(d => `<tr>${td(d.title, d.n)}</tr>`), 'لم تُنزّل أي خطة بعد.');
  $('#recent').innerHTML = table(['الوقت', 'الاسم', 'النشاط', 'الخطة', 'الصيغة'], D.recent.map(d => `<tr>${td(when(d.time), d.who, d.type, d.title, d.format)}</tr>`), 'لا نشاط بعد.');
  $('#ideasTab').hidden = !D.ideas; if (D.ideas) { $('#ideasTab').textContent = `المقترحات (${D.ideas.length})`; $('#ideas').innerHTML = table(['الوقت', 'المقترح', 'الاسم', 'المدرسة', 'الهاتف'], D.ideas.map(d => `<tr>${td(when(d.time), d.text, d.who || 'لم يوافق على حفظ بياناته', d.school)}<td><span class="tel">${esc(d.phone)}</span></td></tr>`), 'لا مقترحات بعد.'); }
  people(); $('#yf').y.value = D.years.join('، ');
  const S = [...new Set(ALL.map(p => p.s))]; $('#subs').innerHTML = S.map(s => `<option value="${esc(s)}">`).join('');
  const keep = [$('#fg').value, $('#fs').value]; $('#fg').innerHTML = [...new Set(ALL.map(p => p.g))].map(g => `<option value="${g}">${GRADES[g - 1]}</option>`).join(''); if (keep[0]) $('#fg').value = keep[0];
  if (!$('#ef').g.options.length) $('#ef').g.innerHTML = GRADES.map((g, i) => `<option value="${i + 1}">${g}</option>`).join('');
  D.cnt = cnt; lib(keep[1]);
}
function people() { const q = $('#q').value.trim(); $('#people').innerHTML = table(['الاسم', 'الهاتف', 'البريد', 'المدرسة', 'المنطقة', 'أول دخول', 'آخر دخول', 'الدخول', 'التنزيل', 'المتبقي اليوم'], D.teachers.filter(t => !q || [t.teacher, t.school, t.phone, t.email, t.area].join(' ').includes(latin(q))).map(t => `<tr>${td(t.teacher)}<td><span class="tel">${esc(t.phone)}</span></td><td><span class="tel">${esc(t.email)}</span></td>${td(t.school, t.area, when(t.first), when(t.last), t.visits, t.downloads)}<td>${t.device ? `${esc(t.left)} <button data-x="${esc(t.device)}">إضافة 10 صفحات</button>` : ''}</td></tr>`), 'لا يوجد معلمون هنا بعد.'); }
$('#q').oninput = people;
$('#people').onclick = async e => { const x = e.target.dataset.x; if (!x) return; const t = D.teachers.find(q => q.device === x); e.target.disabled = true; try { t.left = (await adm('grant', {device: x})).left; people(); say(`أُضيفت 10 صفحات إلى ${t.teacher}، وتصلح 24 ساعة.`, 'good'); } catch (r) { e.target.disabled = false; say(r.message, 'bad'); } };
$('#csv').onclick = () => { const c = x => { x = String(x ?? ''); if (/^[=+\-@0]/.test(x)) x = '\u200e' + x; return '"' + x.replace(/"/g, '""') + '"'; }; const s = [['الاسم', 'الهاتف', 'البريد', 'المدرسة', 'المنطقة', 'أول دخول', 'آخر دخول', 'الدخول', 'التنزيل'], ...D.teachers.map(t => [t.teacher, t.phone, t.email, t.school, t.area, when(t.first), when(t.last), t.visits, t.downloads])].map(r => r.map(c).join(',')).join('\r\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + s], {type: 'text/csv'})); a.download = 'ابن_النديم_المعلمون.csv'; a.click(); };
$('#bak').onclick = () => { const {cnt, ...d} = D, a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({saved: new Date(), ...d}, null, 2)], {type: 'application/json'})); a.download = 'ابن_النديم_نسخة_احتياطية.json'; a.click(); };
let shown = [];
function lib(s) {
  const k = $('#fk').value, g = +$('#fg').value, t = +$('#ft').value, S = [...new Set(ALL.filter(p => p.g === g && p.kind === k).map(p => p.s))];
  s = typeof s === 'string' && s ? s : $('#fs').value; $('#fs').innerHTML = S.map(x => `<option>${esc(x)}</option>`).join(''); if (S.includes(s)) $('#fs').value = s;
  shown = ALL.filter(p => p.kind === k && p.g === g && p.t === t && p.s === $('#fs').value);
  $('#libt').innerHTML = table(['الوحدة', 'الدرس', 'التنزيل', 'الحالة', ''], shown.map(p => `<tr class="${p.hidden ? 'off' : ''}">${td(p.u ? `${p.u}. ${p.unit.replace(/^\d+ – /, '')}` : '', p.l ? `${p.l}. ${p.title}` : p.title, D.cnt[p.id] || 0, (p.hidden ? 'مخفية' : 'متاحة') + (p.edited ? '، معدلة' : ''))}<td><button data-h="${p.id}">${p.hidden ? 'إظهار' : 'إخفاء'}</button><button data-e="${p.id}">تعديل أو استبدال</button></td></tr>`), 'لا خطط بهذا الاختيار.');
}
$('#flt').onchange = lib;
async function hide(ids, h) { try { say('جارٍ الحفظ…'); D.hidden = (await adm('hide', {ids, hidden: h})).hidden; const H = new Set(D.hidden); for (const p of ALL) p.hidden = H.has(p.id); draw(); say(h ? 'أُخفيت عن المعلمين.' : 'صارت متاحة للمعلمين.', 'good'); } catch (e) { say(e.message, 'bad'); } }
$('#hideAll').onclick = () => shown.length && hide(shown.map(p => p.id), true); $('#showAll').onclick = () => shown.length && hide(shown.map(p => p.id), false);
$('#libt').onclick = e => { const b = e.target.dataset; if (b.h) { const p = ALL.find(x => x.id === b.h); hide([p.id], !p.hidden); } if (b.e) { tab('edit'); edit(ALL.find(x => x.id === b.e)); } };
const F = $('#ef'), kindUI = () => F.querySelectorAll('[data-day]').forEach(x => { x.hidden = F.kind.value === 'term'; }); F.kind.onchange = kindUI;
function edit(p) { editing = p; F.reset(); $('#eh').textContent = p ? `تعديل: ${p.title}` : 'إضافة خطة جديدة'; $('#ex').hidden = !p; if (p) for (const k of ['kind', 'g', 's', 't', 'u', 'unit', 'l', 'title']) F[k].value = p[k] ?? ''; kindUI(); }
$('#ex').onclick = () => { edit(null); tab('lib'); };
const b64 = f => new Promise((y, n) => { const r = new FileReader(); r.onload = () => y(r.result.split(',')[1]); r.onerror = n; r.readAsDataURL(f); });
F.onsubmit = async e => {
  e.preventDefault(); const w = F.docx.files[0], q = F.pdf.files[0];
  if (!editing && !w) return say('اختر ملف Word للخطة.', 'bad'); if ((w && !/\.docx$/i.test(w.name)) || (q && !/\.pdf$/i.test(q.name))) return say('الملف الأول يجب أن يكون DOCX، والثاني PDF.', 'bad'); if ((w ? w.size : 0) + (q ? q.size : 0) > 20e6) return say('حجم الملفات أكبر من 20 ميغابايت.', 'bad');
  if (editing && !w && q && !(editing.x && editing.x.docx)) return say('أرفق ملف Word مع ملف PDF كي تتطابق النسختان.', 'bad');
  $('#es').disabled = true; say('جارٍ رفع الخطة…');
  try { const d = {id: editing ? editing.id : ''}; for (const k of ['kind', 'g', 's', 't', 'u', 'unit', 'l', 'title']) d[k] = F[k].value.trim(); if (w) d.docx = await b64(w); if (q) d.pdf = await b64(q); await adm('save', d); await open(); edit(null); say('حُفظت الخطة، وهي متاحة للمعلمين الآن.', 'good'); } catch (x) { say(x.message, 'bad'); }
  $('#es').disabled = false;
};
$('#yf').onsubmit = async e => { e.preventDefault(); try { D.years = (await adm('years', {years: latin(e.target.y.value).split(/[،,]/)})).years; e.target.y.value = D.years.join('، '); say('حُفظت الأعوام الدراسية.', 'good'); } catch (x) { say(x.message, 'bad'); } };
$('#pf').onsubmit = async e => { e.preventDefault(); const f = e.target, p = latin(f.pin.value); if (p !== latin(f.pin2.value)) return say('الرقمان غير متطابقين.', 'bad'); try { await adm('pin', {pin: p}); f.reset(); say('تغيّر الرقم السري.', 'good'); } catch (x) { say(x.message, 'bad'); } };
if (!window.ABU_API) $('#gmsg').textContent = 'اللوحة غير مربوطة بعد: ضع رابط قاعدة البيانات في ملف config.js.'; else if (tok) open().catch(e => { $('#gmsg').textContent = e.message; });
