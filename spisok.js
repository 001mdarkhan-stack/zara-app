/* Zara: список учеников (вместо Excel), карточка ученика, выгрузка в Excel. Работает внутри app.js: см. ZaraSpisok(api). */
window.ZaraSpisok = api => {
'use strict';
const {ctx, state, esc, ic, $, toast, errText, plural, daysLeft, parseDate, normPhone, DOCS, AGENCY_DOCS} = api;

/* ---------------------------------------------------------------- справочники */
const COLS = [['passport','Паспорт'],['parent_passport','Паспорт родителя'],['cv','CV'],['grades','Оценки'],['grades_tr','Перевод оценок'],['diploma','Аттестат'],['diploma_tr','Перевод аттестата'],['poa','Довере­нность'],['nostrification','Ностри­фикация']];
const name = k => (COLS.find(c => c[0] === k) || [k, (DOCS[k]||{}).n || k])[1].replace(/­/g, '');
const FORMATS = {'':'Не указан', none:'Без курса', online:'Онлайн', online_year:'Онлайн, год', online_half:'Онлайн, полгода', offline:'Очный', offline_year:'Очный, год', offline_half:'Очный, полгода',
  almaty:'Очный в Алматы', almaty_year:'Очный в Алматы, год', almaty_half:'Очный в Алматы, полгода', med_online:'Медицинский онлайн'};
const FORMATS_SK = {online:'online kurzy', online_year:'ročne online kurzy', online_half:'polročne online kurzy', offline:'offline kurzy', offline_year:'ročne offline kurzy', offline_half:'polročne offline kurzy',
  almaty:'offline kurzy Almaty', almaty_year:'ročne offline kurzy Almaty', almaty_half:'polročne offline kurzy Almaty', med_online:'online med kurzy'};
const LIFE = {'':'Не указан', kz:'В Казахстане', in_sk:'В Словакии', not_arrived:'Не приехал', next_year:'В вуз в следующем году', uni_only:'Только поступление'};
const LIFE_SK = {kz:'v Kazachstane', in_sk:'Je na SK', not_arrived:'neprišiel', next_year:'buduci rok na VS', uni_only:'iba VŠ'};
const APP = {draft:'Готовим', submitted:'Подали', accepted:'Приняли', rejected:'Отказ'};
const APP_SK = {submitted:'podana', accepted:'prijaty', rejected:'neprijaty'};
const HEAD = ['por.cislo','Meno','osobne udaje','Datum narodenia','Cislo pasu','Skola','Login','Pas','Pas rodica','CV','Znamky','Znamky prekl.','vysvedcenie','vysved/prek','Splnko','nostrifikacia','uhrada','online kurz','offline kurzy','Poznámky'];
const PWD = /(парол\S*|порол\S*|hesl\S*|passw\S*|\bpass\b|\bpwd\b)\s*[:=\-–]*\s*\S+/i;
const SOON = 30; // дней до срока подачи

const F = {q:'', chip:'', nodoc:'', life:'', cohort:'', curator:'', sort:'no', more:false};
const picked = new Set(); let allYears = false;
const mob = matchMedia('(max-width:940px)');
const admin = () => ctx.role === 'admin';
const find = id => ctx.students.find(s => s.id === id);
const stat = (st, k) => (st.docs[k] || {}).status || '';
const opts = (o, v) => Object.entries(o).map(([k, l]) => `<option value="${esc(k)}"${k === (v||'') ? ' selected' : ''}>${esc(l)}</option>`).join('');
const curators = () => ctx.staff.filter(p => p.role === 'curator' || p.role === 'admin');
const curOpts = v => `<option value="">Не назначен</option>` + curators().map(p => `<option value="${esc(p.id)}"${p.id === v ? ' selected' : ''}>${esc(p.name || 'без имени')}</option>`).join('');
const curYear = () => { const d = new Date(), y = d.getMonth() >= 6 ? d.getFullYear() : d.getFullYear() - 1; return `${y}/${String(y+1).slice(2)}`; };
const years = () => { const y = new Set(ctx.students.map(s => s.cohort).filter(Boolean)); y.add(curYear()); const n = +curYear().slice(0,4) + 1; y.add(`${n}/${String(n+1).slice(2)}`); return [...y].sort(); };
const dShort = d => { const x = parseDate(d); return x ? x.toLocaleDateString('ru-RU', {day:'2-digit', month:'2-digit', year:'numeric'}) : ''; };

/* ---------------------------------------------------------------- фильтры */
const hot = st => st.apps.filter(a => a.status === 'draft' && a.deadline && daysLeft(a.deadline) <= SOON).sort((a,b) => a.deadline < b.deadline ? -1 : 1)[0];
const CHIPS = {
  check:['Проверить', st => st.staff.needs_check], nocur:['Без куратора', st => !st.curator_id],
  nodiploma:['Нет аттестата', st => stat(st,'diploma') !== 'accepted'], unpaid:['Не оплатил', st => !st.paid],
  insk:['В Словакии', st => st.life_status === 'in_sk'], soon:['Срок подачи близко', st => !!hot(st)]};
function base(){
  const q = F.q.trim().toLowerCase(), qd = q.replace(/\D/g,'');
  return ctx.students.filter(st => (!F.cohort || (F.cohort === '-' ? !st.cohort : st.cohort === F.cohort)) && (!F.life || st.life_status === F.life) && (!F.curator || (st.curator_id||'-') === F.curator)
    && (!F.nodoc || stat(st, F.nodoc) !== 'accepted')
    && (!q || st.full_name.toLowerCase().includes(q) || (st.email||'').toLowerCase().includes(q) || (qd.length >= 3 && normPhone(st.phone).includes(qd[0] === '8' && qd.length > 5 ? '7' + qd.slice(1) : qd))
      || st.apps.some(a => (a.university + ' ' + a.program).toLowerCase().includes(q)) || (st.staff.notes||'').toLowerCase().includes(q)));
}
function rows(){
  const r = base().filter(st => !F.chip || CHIPS[F.chip][1](st)), far = '9999';
  const by = {no:(a,b) => (a.xls_no||1e9) - (b.xls_no||1e9), name:() => 0, deadline:(a,b) => { const d = s => s.apps.filter(x => x.status==='draft' && x.deadline).map(x => x.deadline).sort()[0] || far; return d(a) < d(b) ? -1 : d(a) > d(b) ? 1 : 0; }}[F.sort];
  return r.sort((a,b) => by(a,b) || a.full_name.localeCompare(b.full_name, 'ru'));
}
const active = () => F.nodoc || F.life || F.cohort || F.curator;

/* ---------------------------------------------------------------- разметка списка */
const DOCV = {accepted:['yes', '✓', 'есть'], missing:['no', '–', 'нет'], review:['rev', ic('clock','sm'), 'на проверке'], returned:['bad', '!', 'вернули']};
function docBtn(st, k, lbl){
  const v = DOCV[stat(st,k)] || ['none', '', 'не отмечено'];
  return `<button type="button" class="dc dc-${v[0]}" data-doccell="${esc(st.id)}|${k}" data-key="${esc(st.id)}:${k}" aria-label="${esc(st.full_name)}, ${esc(name(k))}: ${v[2]}" title="${esc(name(k))}: ${v[2]}">${lbl ? `<span>${esc(name(k))}</span>` : ''}<i>${v[1]}</i></button>`;
}
const paidBtn = (st, lbl) => `<button type="button" class="dc dc-${st.paid ? 'yes' : 'none'}" data-paid="${esc(st.id)}" data-key="${esc(st.id)}:paid" aria-label="${esc(st.full_name)}, оплата: ${st.paid ? 'есть' : 'нет'}" title="Оплата: ${st.paid ? 'есть' : 'нет'}">${lbl ? '<span>Оплата</span>' : ''}<i>${st.paid ? '✓' : ''}</i></button>`;
const sel = (st, f, o, l) => `<select class="cellsel" data-save="students|${esc(st.id)}|${f}" data-key="${esc(st.id)}:${f}" aria-label="${esc(l)}: ${esc(st.full_name)}">${o}</select>`;
const pick = st => `<label class="pk"><input type="checkbox" data-pick="${esc(st.id)}" data-key="${esc(st.id)}:pick"${picked.has(st.id) ? ' checked' : ''} aria-label="Выбрать: ${esc(st.full_name)}"></label>`;
function appsBrief(st){
  if (!st.apps.length) return '<span class="dim">Добавить вуз</span>';
  return st.apps.slice(0,2).map(a => { const d = a.deadline && a.status === 'draft' ? daysLeft(a.deadline) : null;
    return `<span class="ap"><span>${esc(a.university || a.program || 'Вуз не указан')}</span>${a.deadline && a.status === 'draft' ? ` <em class="${d < 0 ? 'late' : d <= SOON ? 'soon' : ''}">${d < 0 ? 'срок прошёл' : 'до ' + dShort(a.deadline).slice(0,5)}</em>` : a.status !== 'draft' ? ` <em class="aps-${a.status}">${APP[a.status].toLowerCase()}</em>` : ''}</span>`; }).join('') + (st.apps.length > 2 ? `<span class="dim">ещё ${st.apps.length-2}</span>` : '');
}
const mark = st => st.staff.needs_check ? `<span class="flag" title="Проверить">${ic('alert','sm')}проверить</span>` : '';
const okDocs = st => COLS.filter(c => stat(st,c[0]) === 'accepted').length;
function table(list){
  const a = admin();
  return `<div class="tw" id="tw" tabindex="-1"><table class="lt"><thead><tr>${a ? `<th class="c-pk"><label class="pk"><input type="checkbox" id="pickAll" aria-label="Выбрать всех в списке"${list.length && list.every(s => picked.has(s.id)) ? ' checked' : ''}></label></th>` : ''}<th class="c-no">№</th><th class="c-nm">Имя</th>
    ${COLS.map(c => `<th class="c-d">${c[1]}</th>`).join('')}<th class="c-d">Оплата</th><th>Курс</th><th>Статус</th><th>Вуз и срок</th>${a ? '<th>Куратор</th>' : ''}<th>Заметка</th></tr></thead><tbody>
    ${list.map(st => `<tr data-row="${esc(st.id)}"${state.card === st.id ? ' class="cur"' : ''}>${a ? `<td class="c-pk">${pick(st)}</td>` : ''}<td class="c-no">${st.xls_no || ''}</td>
      <td class="c-nm"><button type="button" class="nm" data-card="${esc(st.id)}" data-key="${esc(st.id)}:nm"><b>${esc(st.full_name)}</b><small>${esc(st.phone || 'нет телефона')}</small>${mark(st)}</button></td>
      ${COLS.map(c => `<td class="c-d">${docBtn(st, c[0])}</td>`).join('')}<td class="c-d">${paidBtn(st)}</td>
      <td>${sel(st,'course_format',opts(FORMATS,st.course_format),'Курс')}</td><td>${sel(st,'life_status',opts(LIFE,st.life_status),'Статус')}</td>
      <td class="c-ap"><button type="button" class="apb" data-card="${esc(st.id)}" data-sec="apps" data-key="${esc(st.id)}:apps" aria-label="Вузы: ${esc(st.full_name)}">${appsBrief(st)}</button></td>
      ${a ? `<td>${sel(st,'curator_id',curOpts(st.curator_id),'Куратор')}</td>` : ''}
      <td class="c-nt"><textarea rows="1" class="cellnote" data-save="staff|${esc(st.id)}|notes" data-key="${esc(st.id)}:notes" aria-label="Заметка: ${esc(st.full_name)}" placeholder="Заметка">${esc(st.staff.notes)}</textarea></td></tr>`).join('')}</tbody></table></div>`;
}
const openCards = new Set();
function cards(list){
  return `<div class="mlist">${list.map(st => `<details class="mc" data-mc="${esc(st.id)}"${openCards.has(st.id) ? ' open' : ''}><summary>${admin() ? pick(st) : ''}<span class="mc-h"><b>${st.xls_no ? st.xls_no + '. ' : ''}${esc(st.full_name)}</b>
      <small>Документы ${okDocs(st)} из ${COLS.length}, ${st.paid ? 'оплачено' : 'не оплачено'}${st.life_status ? ', ' + esc(LIFE[st.life_status]) : ''}</small>${hot(st) ? `<small class="late">Подача: ${esc(hot(st).university || 'вуз')}, ${daysLeft(hot(st).deadline) < 0 ? 'срок прошёл' : 'до ' + dShort(hot(st).deadline)}</small>` : ''}${mark(st)}</span>${ic('chev','chev')}</summary>
      <div class="mc-b"><div class="dgrid">${COLS.map(c => docBtn(st, c[0], true)).join('')}${paidBtn(st, true)}</div>
      <div class="grid2"><div><span class="lbl">Курс</span>${sel(st,'course_format',opts(FORMATS,st.course_format),'Курс')}</div><div><span class="lbl">Статус</span>${sel(st,'life_status',opts(LIFE,st.life_status),'Статус')}</div></div>
      ${admin() ? `<span class="lbl">Куратор</span>${sel(st,'curator_id',curOpts(st.curator_id),'Куратор')}` : ''}
      <button type="button" class="btn line" data-card="${esc(st.id)}">Открыть карточку</button></div></details>`).join('')}</div>`;
}
function body(){
  const list = rows();
  for (const id of [...picked]) if (!find(id)) picked.delete(id);
  if (!ctx.students.length) return `<div class="emptyc"><span class="eb">${ic('user')}</span><b>Учеников пока нет</b><span>Нажмите «Добавить ученика», чтобы начать список.</span></div>`;
  if (!list.length) return `<div class="emptyc"><span class="eb">${ic('user')}</span><b>Никого не нашли</b><span>Измените поиск или уберите фильтры.</span><button class="btn line" type="button" data-clear="1">Показать всех</button></div>`;
  return mob.matches ? cards(list) : table(list);
}
function chips(){
  const b = base();
  return Object.entries(CHIPS).map(([k,[l,f]]) => { const n = b.filter(f).length; if ((k === 'check' && !n && F.chip !== k) || (k === 'nocur' && (!admin() || (!n && F.chip !== k)))) return '';
    return `<button type="button" class="fc${k === 'check' || k === 'nocur' ? ' warn' : ''}" data-chip="${k}" aria-pressed="${F.chip === k}">${l} <b>${n}</b></button>`; }).join('');
}
const bulk = () => !admin() || !picked.size ? '' : `<div class="bulk" role="region" aria-label="Назначить куратора"><b>Выбрано: ${picked.size}</b><select id="bulkCur" aria-label="Куратор для выбранных"><option value="">Кого назначить?</option>${curators().map(p => `<option value="${esc(p.id)}">${esc(p.name || 'без имени')}</option>`).join('')}</select><button type="button" class="mini" id="bulkGo">Назначить куратора</button><button type="button" class="mini line" id="bulkNo">Снять выбор</button></div>`;
function html(){
  const n = rows().length;
  return `<div class="lh"><div><h2 class="sc">Список учеников</h2><p class="sv" id="sv" role="status" aria-live="polite">${svText}</p></div>
      <div class="lh-a"><button type="button" class="mini line" id="xls">${ic('doc','sm')}<span>Скачать Excel<b id="xlsN"> (${n})</b></span></button><button type="button" class="mini" id="newSt">Добавить ученика</button></div></div>
    <div class="lf"><input class="field" type="search" id="lq" data-key="lq" aria-label="Поиск" placeholder="Имя, телефон, почта, вуз" value="${esc(F.q)}">
      <button type="button" class="mini line lf-t" id="lmore" aria-expanded="${F.more}">Фильтры${active() ? ': включены' : ''}</button>
      <div class="lf-s${F.more ? ' open' : ''}"><select data-flt="nodoc" data-key="f1" aria-label="Нет документа"><option value="">Любые документы</option>${COLS.map(c => `<option value="${c[0]}"${F.nodoc===c[0]?' selected':''}>Нет: ${esc(name(c[0]).toLowerCase() === 'cv' ? 'CV' : name(c[0]).toLowerCase())}</option>`).join('')}</select>
        <select data-flt="life" data-key="f2" aria-label="Статус">${opts(Object.assign({}, LIFE, {'':'Любой статус'}), F.life)}</select>
        <select data-flt="cohort" data-key="f3" aria-label="Учебный год"><option value="">Все годы</option>${years().map(y => `<option${F.cohort===y?' selected':''}>${y}</option>`).join('')}<option value="-"${F.cohort==='-'?' selected':''}>Год не указан</option></select>
        ${admin() ? `<select data-flt="curator" data-key="f4" aria-label="Куратор"><option value="">Все кураторы</option>${curators().map(p => `<option value="${esc(p.id)}"${F.curator===p.id?' selected':''}>${esc(p.name||'без имени')}</option>`).join('')}<option value="-"${F.curator==='-'?' selected':''}>Не назначен</option></select>` : ''}
        <select data-flt="sort" data-key="f5" aria-label="Порядок"><option value="no">По номеру</option><option value="name"${F.sort==='name'?' selected':''}>По имени</option><option value="deadline"${F.sort==='deadline'?' selected':''}>По сроку подачи</option></select></div></div>
    <div class="fcs" id="fcs">${chips()}</div><div id="bulkBox">${bulk()}</div><div id="lb">${body()}</div>`;
}
// Перерисовать только список, сохранив место прокрутки и фокус.
function redraw(){
  const lb = $('lb'); if (!lb) return;
  const tw = $('tw'), pos = tw ? [tw.scrollLeft, tw.scrollTop] : null, key = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.key : null, inLb = lb.contains(document.activeElement);
  lb.innerHTML = body(); $('fcs').innerHTML = chips(); $('bulkBox').innerHTML = bulk(); $('xlsN').textContent = ` (${rows().length})`;
  if (pos && $('tw')) $('tw').scrollTo(pos[0], pos[1]);
  if (inLb && key){ const el = [...lb.querySelectorAll('[data-key]')].find(e => e.dataset.key === key); if (el) el.focus({preventScroll:true}); }
}
// Во время ввода не перерисовываем: данные с сервера подождут, пока человек выйдет из поля.
const typing = () => { const a = document.activeElement; return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'checkbox' && (a.closest('#console') || a.closest('#card')) && a.id !== 'lq'); };

/* ---------------------------------------------------------------- карточка */
const fld = (lbl, save, v, o = {}) => { const id = 'c_' + save.replace(/[^a-z0-9]/gi, '_'); return `<div class="${o.cls||''}"><label class="lbl" for="${id}">${lbl}</label><input class="field" id="${id}" data-save="${esc(save)}" data-key="${esc('c:'+save)}" type="${o.type||'text'}" value="${esc(v||'')}" ${o.attr||''} autocomplete="off"><p class="fe" id="${id}_e" hidden></p></div>`; };
function appForm(st, a, i){
  const p = `app|${st.id}|${a.id}|`;
  return `<div class="appf"><div class="appf-h"><b>Вуз ${i+1}</b><button type="button" class="lnk" data-delapp="${esc(a.id)}">Убрать</button></div>
    ${fld('Вуз', p+'university', a.university, {attr:'list="unis" maxlength="160"'})}${fld('Специальность', p+'program', a.program, {attr:'maxlength="200"'})}
    <div class="grid2">${fld('Срок подачи', p+'deadline', a.deadline, {type:'date'})}<div><label class="lbl" for="as_${esc(a.id)}">Статус</label><select id="as_${esc(a.id)}" data-save="${esc(p)}status" data-key="${esc('c:'+p)}status">${opts(APP, a.status)}</select></div></div>
    ${fld('Логин на портале вуза', p+'portal_login', a.portal_login, {attr:'maxlength="120" autocapitalize="off" spellcheck="false"'})}<p class="note tight">Только логин. Пароли здесь не храним.</p></div>`;
}
function docRow(st, k){
  const d = st.docs[k] || {}, s = d.status || '', v = DOCV[s] || ['none','','не отмечено'], id = esc(st.id + '|' + k);
  return `<div class="cdoc"><div class="cdoc-n"><b>${esc(name(k))}</b><small class="t-${v[0]}">${v[2]}${d.reason ? ': ' + esc(d.reason) : ''}</small></div><div class="cdoc-a">
    ${s === 'review' ? `<button type="button" class="mini" data-cacc="${id}">Принять</button><button type="button" class="mini line" data-cret="${id}">Вернуть</button>` : `<div class="yn" role="group" aria-label="${esc(name(k))}"><button type="button" data-setdoc="${id}|accepted" data-key="c:${k}:1" aria-pressed="${s==='accepted'}">Есть</button><button type="button" data-setdoc="${id}|missing" data-key="c:${k}:0" aria-pressed="${s==='missing'}">Нет</button></div>`}
    ${d.file_path ? `<button type="button" class="mini line" data-view="${id}" aria-label="Открыть файл: ${esc(name(k))}">Файл</button>` : `<button type="button" class="icb" data-cup="${id}" aria-label="Загрузить файл: ${esc(name(k))}" title="Загрузить файл">${ic('upload')}</button>`}</div></div>`;
}
function cardHtml(){
  const st = find(state.card); if (!st) return '';
  const s = `students|${st.id}|`, p = `private|${st.id}|`, pr = st.priv, other = Object.keys(st.docs).filter(k => !COLS.some(c => c[0] === k) && DOCS[k]);
  return `<div class="cd-h"><button type="button" class="iconbtn" id="cardX" aria-label="Закрыть карточку">${ic('back')}</button><div class="cd-t"><b>${st.xls_no ? st.xls_no + '. ' : ''}${esc(st.full_name)}</b><small id="sv2" role="status">${svText}</small></div></div>
  <div class="cd-b">
    ${st.staff.needs_check ? `<div class="chk">${ic('alert')}<div><b>Проверить</b>${esc(st.staff.check_note).split('\n').map(x => `<p>${x}</p>`).join('')}<button type="button" class="mini" data-checked="${esc(st.id)}">Проверено, убрать пометку</button></div></div>` : ''}
    <div class="cd-act"><button type="button" class="mini line" data-open="${esc(st.id)}">Кабинет ученика</button><button type="button" class="mini line" data-invite="${esc(st.id)}">Ссылка ученику</button>${api.AMO_ON && st.amo_lead_id ? `<a class="mini line" href="${esc(api.amoLeadUrl(st.amo_lead_id))}" target="_blank" rel="noopener">Сделка в amo</a>` : ''}</div>
    ${ctx.lastInvite && ctx.lastInvite.sid === st.id ? api.inviteCard() : ''}
    <h3>Личные данные</h3>
    ${fld('Имя и фамилия', s+'full_name', st.full_name, {attr:'maxlength="120"'})}
    <div class="grid2">${fld('Телефон', s+'phone', st.phone, {type:'tel', attr:'inputmode="tel"'})}${fld('Почта', s+'email', st.email, {type:'email', attr:'inputmode="email"'})}</div>
    ${pr ? `<div class="grid2">${fld('Дата рождения', p+'birth_date', pr.birth_date, {type:'date'})}${fld('Номер паспорта', p+'passport_no', pr.passport_no, {attr:'maxlength="40" autocapitalize="characters"'})}</div>
    <div class="grid2 ad">${fld('Адрес', p+'address', pr.address, {attr:'maxlength="300"'})}${fld('Индекс', p+'zip', pr.zip, {attr:'inputmode="numeric" maxlength="12"'})}</div>` : `<p class="hint">Загружаем паспорт и адрес…</p>`}
    <h3>Учёба</h3>
    <div class="grid2"><div><label class="lbl" for="c_f">Курс</label><select id="c_f" data-save="${s}course_format" data-key="c:f">${opts(FORMATS, st.course_format)}</select></div><div><label class="lbl" for="c_l">Статус</label><select id="c_l" data-save="${s}life_status" data-key="c:l">${opts(LIFE, st.life_status)}</select></div>
      <div><label class="lbl" for="c_y">Учебный год</label><select id="c_y" data-save="${s}cohort" data-key="c:y"><option value="">Не указан</option>${years().map(y => `<option${y===st.cohort?' selected':''}>${y}</option>`).join('')}</select></div>
      <div><span class="lbl">Оплата</span><div class="yn wide" role="group" aria-label="Оплата"><button type="button" data-setpaid="1" data-key="c:paid:1" aria-pressed="${st.paid}">Есть</button><button type="button" data-setpaid="0" data-key="c:paid:0" aria-pressed="${!st.paid}">Нет</button></div></div></div>
    ${admin() ? `<label class="lbl" for="c_c">Куратор</label><select id="c_c" data-save="${s}curator_id" data-key="c:c">${curOpts(st.curator_id)}</select>` : ''}
    <h3 id="sec-apps">Подача в вузы</h3>${st.apps.map((a,i) => appForm(st,a,i)).join('') || '<p class="hint">Вузов пока нет.</p>'}<button type="button" class="btn line" id="addApp">Добавить вуз</button>
    <h3>Документы</h3><div class="cdocs">${COLS.map(c => docRow(st,c[0])).join('')}${other.map(k => docRow(st,k)).join('')}</div>
    <h3>Заметки</h3><p class="hint">Видят только сотрудники. Пароли сюда не пишите.</p><textarea class="field" rows="5" data-save="staff|${esc(st.id)}|notes" data-key="c:notes" aria-label="Заметки">${esc(st.staff.notes)}</textarea><p class="fe" hidden></p>
    <datalist id="unis">${[...new Set([...api.uniNames, ...ctx.students.flatMap(x => x.apps.map(a => a.university))].filter(Boolean))].map(u => `<option value="${esc(u)}">`).join('')}</datalist>
  </div>`;
}
function newHtml(){
  return `<div class="cd-h"><button type="button" class="iconbtn" id="cardX" aria-label="Закрыть">${ic('back')}</button><div class="cd-t"><b>Новый ученик</b><small>Обязательно только имя</small></div></div>
  <div class="cd-b"><form id="newForm" class="form"><label class="lbl" for="nName">Имя и фамилия</label><input class="field" id="nName" data-key="nName" required minlength="2" maxlength="120" autocomplete="off">
    <label class="lbl" for="nPhone">Телефон</label><input class="field" id="nPhone" data-key="nPhone" type="tel" inputmode="tel" autocomplete="off">
    ${admin() ? `<label class="lbl" for="nCur">Куратор</label><select id="nCur" data-key="nCur">${curOpts('')}</select>` : ''}
    <p class="fe" id="nErr" role="alert" hidden></p><button class="btn" type="submit">Добавить</button></form><p class="note">Ссылка ученику не отправляется. Выдать её можно потом, в карточке.</p></div>`;
}
let back = null;
function drawCard(){
  const c = $('card'); if (!c) return;
  if (!state.card || !api.isStaff() || state.view !== 'list' || state.peek){ c.hidden = true; document.body.classList.remove('carded'); return; }
  const b = c.querySelector('.cd-b'), top = b && c.dataset.id === state.card ? b.scrollTop : 0, key = c.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  c.innerHTML = state.card === 'new' ? newHtml() : cardHtml(); c.dataset.id = state.card; c.hidden = !c.innerHTML; document.body.classList.toggle('carded', !c.hidden);
  const nb = c.querySelector('.cd-b'); if (nb) nb.scrollTop = top;
  if (key){ const el = [...c.querySelectorAll('[data-key]')].find(e => e.dataset.key === key); if (el) el.focus({preventScroll:true}); }
}
async function openCard(id, section){
  if (!state.card) back = document.activeElement && document.activeElement.dataset.key;
  if (typing()) document.activeElement.blur();
  state.card = id; drawCard(); markRow();
  const f = id === 'new' ? $('nName') : $('cardX'); if (f) f.focus();
  if (id === 'new') return;
  const st = find(id);
  if (section && $('sec-'+section)) $('sec-'+section).scrollIntoView({block:'start'});
  if (st){ try{ await (chain[id] || 0); const m = await api.store().loadPrivate([id]); const s2 = find(id); if (s2 && !chainBusy(id)) s2.priv = m[id] || {}; if (state.card === id && !typing()) drawCard(); }catch(e){ toast(errText(e), 4200); } }
}
function closeCard(){ state.card = null; drawCard(); markRow(); if (back){ const el = [...document.querySelectorAll('#lb [data-key]')].find(e => e.dataset.key === back); if (el) el.focus(); back = null; } }
function markRow(){ document.querySelectorAll('#lb tr[data-row]').forEach(r => r.classList.toggle('cur', r.dataset.row === state.card)); }

/* ---------------------------------------------------------------- сохранение: сразу на экране, по очереди на сервер */
let svText = 'Изменения сохраняются сами'; const chain = {}, busyN = {}; const chainBusy = id => busyN[id] > 0;
function sv(t){ svText = t; ['sv','sv2'].forEach(i => { if ($(i)) $(i).textContent = t; }); }
function save(sid, apply, undo, send){
  apply(); busyN[sid] = (busyN[sid]||0) + 1; ctx.saving = (ctx.saving||0) + 1; ctx.seq = (ctx.seq||0) + 1; sv('Сохраняем…');
  const run = (chain[sid] || Promise.resolve()).then(send).then(() => true, e => { undo(); toast('Не сохранилось. ' + errText(e), 5000); return false; })
    .then(ok => { ctx.saving--; busyN[sid]--; if (!ctx.saving) sv(ok ? 'Сохранено' : 'Последнее изменение не сохранилось'); if (!ok){ if (typing()) ctx.deferred = true; else { redraw(); drawCard(); } } return ok; });
  chain[sid] = run; return run;
}
const cellOf = k => [...document.querySelectorAll('#lb [data-key]')].find(e => e.dataset.key === k);
function setDoc(sid, k, v){
  const st = find(sid), old = st.docs[k];
  if (old && old.status === v) return;
  if (v === 'missing' && old && old.status === 'accepted' && old.file_path && !confirm(`К документу «${name(k)}» приложен файл. Отметить, что документа нет? Файл останется.`)) return;
  save(sid, () => { st.docs[k] = Object.assign({}, old, {status:v, reason:null}); }, () => { if (old) st.docs[k] = old; else delete st.docs[k]; }, () => api.store().setDoc(sid, k, v));
  refreshRow(st, `${sid}:${k}`);
}
function setPaid(sid, v){ const st = find(sid), old = st.paid; if (old === v) return; save(sid, () => { st.paid = v; }, () => { st.paid = old; }, () => api.store().patchStudent(sid, {paid:v})); refreshRow(st, `${sid}:paid`); }
// Точечно обновляем клетку, чтобы строка не «убежала» из-под руки при включённом фильтре.
function refreshRow(st, key){
  const el = cellOf(key), k = key.split(':')[1];
  if (el && !mob.matches){ const f = document.activeElement === el; el.outerHTML = k === 'paid' ? paidBtn(st) : docBtn(st, k); if (f) cellOf(key).focus({preventScroll:true}); }
  else { const y = scrollY; redraw(); scrollTo(0, y); }
  $('fcs').innerHTML = chips(); if (state.card === st.id) drawCard();
}
function showErr(el, msg){ const p = el.parentElement.querySelector('.fe') || (el.nextElementSibling && el.nextElementSibling.classList.contains('fe') ? el.nextElementSibling : null); el.setAttribute('aria-invalid', msg ? 'true' : 'false'); if (p){ p.hidden = !msg; p.textContent = msg || ''; if (p.id) el.setAttribute('aria-describedby', p.id); } else if (msg) toast(msg, 5000); }
function check(f, v){
  if (f === 'full_name' && v.length < 2) return 'Укажите имя и фамилию.';
  if (f === 'email' && v && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return 'Похоже, в почте опечатка. Пример: name@mail.com';
  if (f === 'phone' && v && normPhone(v).length < 10) return 'В номере не хватает цифр.';
  if (f === 'birth_date' && v && (v < '1950-01-01' || v > new Date().toISOString().slice(0,10))) return 'Проверьте год рождения.';
  if (f === 'deadline' && v && (v < '2020-01-01' || v > '2100-01-01')) return 'Проверьте год в сроке подачи.';
  if (f === 'portal_login' && /\s/.test(v)) return 'В логине не должно быть пробелов. Пароль сюда не пишите.';
  if ((f === 'notes' || f === 'portal_login') && PWD.test(v)) return 'Похоже, здесь пароль. Уберите его: пароли в приложении не храним.';
  return '';
}
function onChange(t){
  if (t.dataset.flt){ F[t.dataset.flt] = t.value; redraw(); $('lmore').textContent = 'Фильтры' + (active() ? ': включены' : ''); return true; }
  if (t.dataset.pick){ t.checked ? picked.add(t.dataset.pick) : picked.delete(t.dataset.pick); $('bulkBox').innerHTML = bulk(); const a = $('pickAll'); if (a) a.checked = rows().every(s => picked.has(s.id)); return true; }
  if (t.id === 'pickAll'){ rows().forEach(s => t.checked ? picked.add(s.id) : picked.delete(s.id)); redraw(); return true; }
  if (!t.dataset.save) return false;
  const p = t.dataset.save.split('|'), [tb, sid] = p, f = p[p.length-1], st = find(sid); if (!st) return true;
  let v = t.tagName === 'SELECT' ? t.value : t.value.trim(); if (f === 'full_name') v = v.replace(/\s+/g,' ');
  const msg = t.validity && t.validity.badInput ? 'Дата введена не полностью.' : check(f, v); showErr(t, msg); if (msg) return true;
  if (f === 'phone' && v) v = '+' + normPhone(v);
  if (t.tagName !== 'SELECT' && t.type !== 'date') t.value = v;
  const send = f === 'birth_date' || f === 'deadline' || f === 'curator_id' ? v || null : v;
  const o = tb === 'students' ? st : tb === 'private' ? st.priv : tb === 'staff' ? st.staff : st.apps.find(a => a.id === p[2]); if (!o) return true;
  const old = o[f]; if ((old||'') === v) return true;
  const S = api.store(), fn = {students:() => S.patchStudent(sid, {[f]:send}), private:() => S.patchPrivate(sid, {[f]:send}), staff:() => S.patchStaff(sid, {[f]:send}), app:() => S.patchApp(sid, p[2], {[f]:send})}[tb];
  save(sid, () => { o[f] = send == null ? (f === 'curator_id' ? null : '') : send; if (f === 'full_name') st.short = v.split(' ')[0]; if (f === 'curator_id') st.curator_name = (ctx.staff.find(x => x.id === v)||{}).name || ''; }, () => { o[f] = old; }, fn)
    .then(ok => { if (ok && f === 'cohort' && !st.xls_no) api.reload(); });
  if (t.closest('#card')) redraw(); else { $('fcs').innerHTML = chips(); if (state.card === sid) drawCard(); }
  return true;
}
function onInput(t){ if (t.id !== 'lq') return false; F.q = t.value; redraw(); return true; }
async function onClick(t, act){
  const q = s => t.closest(s); let b;
  if ((b = q('[data-view-tab]'))){ state.view = b.dataset.viewTab; state.peek = false; api.render(); return true; }
  if (q('.pk')){ return true; }
  if ((b = q('[data-doccell]'))){ const [sid,k] = b.dataset.doccell.split('|'), s = stat(find(sid),k); if (s === 'review' || s === 'returned') openCard(sid); else setDoc(sid, k, s === 'accepted' ? 'missing' : 'accepted'); return true; }
  if ((b = q('[data-paid]'))){ setPaid(b.dataset.paid, !find(b.dataset.paid).paid); return true; }
  if ((b = q('[data-setpaid]'))){ setPaid(state.card, b.dataset.setpaid === '1'); return true; }
  if ((b = q('[data-setdoc]'))){ const [sid,k,v] = b.dataset.setdoc.split('|'); setDoc(sid, k, v); return true; }
  if ((b = q('[data-card]'))){ openCard(b.dataset.card, b.dataset.sec); return true; }
  if (q('#cardX')){ closeCard(); return true; }
  if (q('#newSt')){ openCard('new'); return true; }
  if ((b = q('[data-chip]'))){ F.chip = F.chip === b.dataset.chip ? '' : b.dataset.chip; redraw(); return true; }
  if (q('[data-clear]')){ Object.assign(F, {q:'', chip:'', nodoc:'', life:'', cohort:'', curator:''}); api.render(); return true; }
  if ((b = q('#lmore'))){ F.more = !F.more; b.setAttribute('aria-expanded', F.more); document.querySelector('.lf-s').classList.toggle('open', F.more); return true; }
  if (q('#bulkNo')){ picked.clear(); redraw(); return true; }
  if ((b = q('#bulkGo'))){ const c = $('bulkCur').value, ids = [...picked]; if (!c){ toast('Выберите куратора'); $('bulkCur').focus(); return true; }
    const nm = (ctx.staff.find(x => x.id === c)||{}).name; act(b, async () => { const n = await api.store().assign(ids, c); picked.clear(); await api.refresh(); toast(`${nm}: ${plural(n,'ученик','ученика','учеников')}`); }); return true; }
  if ((b = q('#xls'))){ act(b, exportXls); return true; }
  if ((b = q('#addApp'))){ const sid = state.card; act(b, async () => { const a = await api.store().addApp(sid); find(sid).apps.push(a); redraw(); drawCard(); const all = document.querySelectorAll('#card .appf'), i = all[all.length-1].querySelector('input'); i.focus(); }); return true; }
  if ((b = q('[data-delapp]'))){ const sid = state.card, st = find(sid), a = st.apps.find(x => x.id === b.dataset.delapp); if (!a || ((a.university || a.program || a.portal_login) && !confirm(`Убрать «${a.university || a.program || 'вуз'}» у ученика? Вернуть нельзя.`))) return true;
    act(b, async () => { await (chain[sid] || 0); await api.store().delApp(sid, a.id); st.apps = st.apps.filter(x => x !== a); redraw(); drawCard(); }); return true; }
  if ((b = q('[data-checked]'))){ const st = find(b.dataset.checked), o = Object.assign({}, st.staff); save(st.id, () => { st.staff.needs_check = false; }, () => { Object.assign(st.staff, o); }, () => api.store().patchStaff(st.id, {needs_check:false})); drawCard(); redraw(); return true; }
  if ((b = q('[data-cacc]'))){ const [sid,k] = b.dataset.cacc.split('|'); act(b, async () => { await api.store().review(sid, k, true); await api.refresh(); toast(`${name(k)}: принято`); }); return true; }
  if ((b = q('[data-cret]'))){ const [sid,k] = b.dataset.cret.split('|'), r = prompt('Что исправить? Ученик увидит этот текст.'); if (!r || !r.trim()) return true; act(b, async () => { await api.store().review(sid, k, false, r.trim()); await api.refresh(); toast(`${name(k)}: вернули ученику`); }); return true; }
  if ((b = q('[data-cup]'))){ const [sid,k] = b.dataset.cup.split('|'), file = await api.pickFile(); if (!file) return true;
    act(b, async () => { toast('Загружаем файл…', 15000); await api.upload(sid, k, file); await api.store().setDoc(sid, k, 'accepted'); await api.refresh(); toast(`${name(k)}: файл загружен`); }); return true; }
  return false;
}
function onSubmit(f, act){
  if (f.id !== 'newForm') return false;
  const nm = $('nName').value.trim().replace(/\s+/g,' '), ph = $('nPhone').value.trim(), e = check('full_name', nm) || check('phone', ph); $('nErr').hidden = !e; $('nErr').textContent = e; if (e) return true;
  const same = ctx.students.find(s => (ph && normPhone(s.phone).slice(-10) === normPhone(ph).slice(-10)) || s.full_name.toLowerCase() === nm.toLowerCase());
  if (same && !confirm(`Похожий ученик уже есть: ${same.full_name}. Всё равно добавить?`)) return true;
  document.activeElement.blur();
  act(f.querySelector('[type=submit]'), async () => { const id = await api.store().createStudent({full_name:nm, phone:ph ? '+' + normPhone(ph) : '', curator_id: admin() ? $('nCur').value || null : ctx.me.id, cohort:curYear()});
    Object.assign(F, {q:'', chip:'', nodoc:'', life:'', cohort:'', curator:''}); await api.refresh(); api.render(); openCard(id); toast('Ученик добавлен'); }); return true;
}
function onKey(e){
  if (e.key === 'Escape' && state.card && !$('card').hidden){ if (typing()) document.activeElement.blur(); closeCard(); return; }
  const t = e.target, td = t.closest && t.closest('.lt td'); if (!td) return;
  const d = {ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowDown:[0,1],ArrowUp:[0,-1]}[e.key]; if (!d || (t.tagName === 'SELECT' && d[1]) || t.tagName === 'TEXTAREA') { if (e.key === 'Enter' && t.classList.contains('cellnote') && !e.shiftKey){ e.preventDefault(); t.blur(); } return; }
  let c = td, i = td.cellIndex, r = td.parentElement;
  if (d[1]){ r = d[1] > 0 ? r.nextElementSibling : r.previousElementSibling; c = r && r.cells[i]; } else { do c = d[0] > 0 ? c.nextElementSibling : c.previousElementSibling; while (c && !c.querySelector('button,select,textarea,input')); }
  const el = c && c.querySelector('button,select,textarea,input'); if (el){ e.preventDefault(); el.focus(); el.scrollIntoView({block:'nearest', inline:'nearest'}); }
}

/* ---------------------------------------------------------------- выгрузка в Excel: 1 строка = 1 ученик, колонки как в таблице кураторов */
function xlsRow(st){
  const p = st.priv || {}, f = st.course_format, an = k => ({accepted:'a', missing:'n', review:'n', returned:'n'}[stat(st,k)] || ''), apps = st.apps.slice();
  const on = /^(online|med)/.test(f), off = /^(offline|almaty)/.test(f);
  const contacts = [p.address && 'Adresa: ' + p.address, p.zip && 'PSČ: ' + p.zip, st.phone && 'T.Č.: ' + st.phone, st.email && 'Mail: ' + st.email].filter(Boolean).join('\n');
  const school = apps.map(a => [[a.university, a.program].filter(Boolean).join(' - '), a.deadline && 'do ' + dShort(a.deadline), APP_SK[a.status]].filter(Boolean).join(' ')).filter(Boolean).join('\n');
  const note = [FORMATS_SK[f], LIFE_SK[st.life_status], st.staff.notes].filter(Boolean).join('\n');
  return [st.xls_no || '', st.full_name, contacts, p.birth_date ? {date:p.birth_date} : '', p.passport_no || '', school, apps.map(a => a.portal_login).filter(Boolean).join('\n'),
    ...COLS.map(c => an(c[0])), st.paid ? 'a' : '', f ? (on ? 'a' : 'n') : '', f ? (off ? 'a' : 'n') : '', note];
}
async function exportXls(){
  const list = rows(); if (!list.length){ toast('В списке никого нет'); return; }
  await Promise.all(Object.values(chain));
  const m = await api.store().loadPrivate(list.map(s => s.id)); list.forEach(s => { s.priv = m[s.id] || {}; });
  const bytes = window.ZaraXlsx.make({sheet:'Hárok1', head:HEAD, widths:[9,26,38,15,15,44,26,6,10,6,9,12,12,12,9,13,8,9,10,46], rows:list.map(xlsRow)});
  const ys = [...new Set(list.map(s => s.cohort))], a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  a.download = 'nasi_studenti' + (ys.length === 1 && ys[0] ? '_' + ys[0].slice(2).replace('/','_') : '') + '.xlsx';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); toast(`Скачали: ${plural(list.length,'ученик','ученика','учеников')}`);
}

mob.addEventListener('change', () => { if (api.isStaff() && state.view === 'list') redraw(); });
document.addEventListener('toggle', e => { const m = e.target.dataset && e.target.dataset.mc; if (m) e.target.open ? openCards.add(m) : openCards.delete(m); }, true);
document.addEventListener('keydown', onKey);
addEventListener('beforeunload', e => { if (ctx.saving) e.preventDefault(); });
return {html, redraw, drawCard, closeCard, typing, onChange, onInput, onClick, onSubmit, AGENCY_DOCS};
};
