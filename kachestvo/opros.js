(function(){
'use strict';
const {badKey, DEPTS, DEPT, VISIBLE, WHO, SERVICE, FORMAT, FORMAT_NONE, SCALE, monthNow, rpc, el} = window.QC;
const main = document.getElementById('main');
const LS_DEV = 'zara-qc-device', LS_DONE = 'zara-qc-done', SS_PROFILE = 'zara-qc-profile';

if (badKey) { main.innerHTML = '<p class="err">Ошибка настройки: в qc-config.js секретный ключ. Нужен публичный (anon).</p>'; return; }

const ICON = {
  chev:'<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
  back:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg>',
  ok:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  lock:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>'
};

// ---------- устройство и «уже оценено в этом месяце» (локальная метка; в базе тоже проверяется)
function deviceId(){
  let d = localStorage.getItem(LS_DEV);
  if (!d || d.length < 16) {
    d = crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2,'0')).join('');
    localStorage.setItem(LS_DEV, d);
  }
  return d;
}
function doneMap(){
  let m; try { m = JSON.parse(localStorage.getItem(LS_DONE) || 'null'); } catch(e){ m = null; }
  if (!m || m.month !== monthNow()) m = {month: monthNow(), keys: []};
  return m;
}
function isDone(dept, key){ return doneMap().keys.includes(dept + ':' + key); }
function markDone(dept, key){ const m = doneMap(); if (!m.keys.includes(dept + ':' + key)) m.keys.push(dept + ':' + key); localStorage.setItem(LS_DONE, JSON.stringify(m)); }
function doneCount(dept){ return doneMap().keys.filter(k => k.startsWith(dept + ':') && k !== dept + ':no_contact').length; }

// ---------- состояние
let profile = {};
try { profile = JSON.parse(sessionStorage.getItem(SS_PROFILE) || '{}'); } catch(e){ profile = {}; }
let staff = null, staffErr = false;
async function loadStaff(force){
  if (staff && !force) return staff;
  try { const r = await rpc('qc_staff_list'); staff = Array.isArray(r) ? r : []; staffErr = false; }
  catch(e) { staff = []; staffErr = true; }
  return staff;
}
function staffFor(dept){
  const d = DEPT[dept];
  return (staff || []).filter(s => s.dept === dept && (!d.byBranch || s.branch === 'all' || s.branch === profile.format))
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}
const visible = () => VISIBLE[profile.service] || [];

// ---------- навигация (кнопка «назад» телефона тоже работает)
function go(screen, arg, replace){
  const st = {screen, arg};
  if (replace) history.replaceState(st, ''); else history.pushState(st, '');
  render(st);
}
window.addEventListener('popstate', e => render(e.state || {screen:'profile'}));
function render(st){
  const s = st.screen;
  if (s !== 'profile' && s !== 'appeal' && s !== 'appealDone' && !profile.service) return go('profile', null, true);
  ({profile:renderProfile, depts:renderDepts, dept:renderDept, sent:renderSent, appeal:renderAppeal, appealDone:renderAppealDone, final:renderFinal}[s] || renderProfile)(st.arg);
  window.scrollTo(0, 0);
  const h = main.querySelector('h1'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({preventScroll:true}); }
}

function head(step, title, lead){
  const box = el('div', {class:'step-head'});
  if (step) {
    box.appendChild(el('div', {class:'step-no', text:'Шаг ' + step + ' из 3'}));
    const pr = el('div', {class:'progress', role:'progressbar', 'aria-valuemin':'1', 'aria-valuemax':'3', 'aria-valuenow':String(step), 'aria-label':'Шаг ' + step + ' из 3'});
    pr.appendChild(el('i', {style:'width:' + Math.round(step / 3 * 100) + '%'}));
    box.appendChild(pr);
  }
  box.appendChild(el('h1', {class:'title', text:title}));
  if (lead) box.appendChild(el('p', {class:'lead', text:lead}));
  return box;
}
function radios(name, items, value, onPick){
  const g = el('div', {class:'opts', role:'radiogroup', 'aria-label':name});
  items.forEach(it => {
    const b = el('button', {type:'button', class:'opt' + (it.muted ? ' muted-opt' : ''), role:'radio', 'aria-checked':String(it.value === value), disabled:it.disabled || null, 'data-v':it.value},
      [el('span', {class:'dot'}), el('span', {}, [it.label, it.sub ? el('span', {class:'sub', text:it.sub}) : null])]);
    b.addEventListener('click', () => {
      g.querySelectorAll('.opt').forEach(x => x.setAttribute('aria-checked', String(x === b)));
      onPick(it.value);
    });
    g.appendChild(b);
  });
  return g;
}
function card(title, kids, id, sub){
  const c = el('section', {class:'card', id});
  const t = el('h2', {class:'q', id: id ? 't-' + id : null}, [title, sub ? el('small', {text:sub}) : null]);
  c.appendChild(t);
  (kids || []).forEach(k => k && c.appendChild(k));
  return c;
}
function errBox(){ return el('div', {class:'err hidden', role:'alert'}); }
function showErr(box, msg){ box.textContent = msg; box.classList.remove('hidden'); }
function netMsg(){ return navigator.onLine ? 'Не получилось отправить. Попробуйте ещё раз.' : 'Нет интернета. Проверьте связь и нажмите ещё раз.'; }

// ---------- шаг 1: о себе
function renderProfile(){
  main.replaceChildren();
  main.appendChild(head(1, 'Расскажите о себе'));
  main.appendChild(el('div', {class:'anon', html:ICON.lock + '<span>Опрос анонимный. Мы не спрашиваем имя, телефон и почту.</span>'}));
  const p = {...profile};
  const err = errBox();
  const cWho = card('Кто вы?', [radios('Кто вы?', WHO.map(([v, l]) => ({value:v, label:l})), p.who, v => { p.who = v; cWho.classList.remove('missing'); })], 'who');
  const fmtCard = card('В каком формате вы обучаетесь?', [radios('Формат обучения', FORMAT.map(([v, l]) => ({value:v, label:l})), p.format, v => { p.format = v; fmtCard.classList.remove('missing'); })], 'format');
  const cSrv = card('Какой услугой нашей компании вы пользуетесь?', [radios('Услуга', SERVICE.map(([v, l]) => ({value:v, label:l})), p.service, v => {
    p.service = v; cSrv.classList.remove('missing');
    if (v === 'admission') { p.format = FORMAT_NONE; fmtCard.classList.add('hidden'); }
    else { if (p.format === FORMAT_NONE) { p.format = undefined; fmtCard.querySelectorAll('.opt').forEach(x => x.setAttribute('aria-checked', 'false')); } fmtCard.classList.remove('hidden'); }
  })], 'service');
  if (p.service === 'admission' || !p.service) fmtCard.classList.toggle('hidden', p.service === 'admission');
  main.append(cWho, cSrv, fmtCard);
  const btn = el('button', {class:'btn btn-main', type:'button', text:'Продолжить'});
  btn.addEventListener('click', () => {
    const miss = [];
    if (!p.who) miss.push(cWho);
    if (!p.service) miss.push(cSrv);
    if (p.service && p.service !== 'admission' && !FORMAT.some(([v]) => v === p.format)) miss.push(fmtCard);
    main.querySelectorAll('.missing').forEach(x => x.classList.remove('missing'));
    if (miss.length) { miss.forEach(x => x.classList.add('missing')); showErr(err, 'Выберите ответ в подсвеченных вопросах.'); miss[0].scrollIntoView({behavior:'smooth', block:'center'}); return; }
    profile = {who:p.who, service:p.service, format:p.service === 'admission' ? FORMAT_NONE : p.format};
    sessionStorage.setItem(SS_PROFILE, JSON.stringify(profile));
    go('depts');
  });
  main.append(el('div', {class:'actions'}, [err, btn]));
  loadStaff();
}

// ---------- шаг 2: отделы
function renderDepts(){
  main.replaceChildren();
  main.appendChild(head(2, 'Выберите отдел'));
  const list = el('div', {class:'depts'});
  visible().forEach(key => {
    const d = DEPT[key], n = doneCount(key), nc = isDone(key, 'no_contact');
    const st = n ? 'Оценено' + (d.staff && n > 1 ? ': ' + n : '') : (nc ? 'Отмечено' : '');
    const b = el('button', {type:'button', class:'dept', 'data-dept':key, html:'<b></b>' + (st ? '<span class="st"></span>' : '') + ICON.chev});
    b.querySelector('b').textContent = d.short;
    if (st) b.querySelector('.st').textContent = st;
    b.addEventListener('click', () => go('dept', key));
    list.appendChild(b);
  });
  main.appendChild(list);
  main.appendChild(el('p', {class:'hint', text:'Выберите только те разделы, которые хотите оценить. Любой раздел можно пропустить.'}));
  const fin = el('button', {class:'btn btn-main', type:'button', text:'Завершить опрос', onclick:() => go('final')});
  const ap = el('button', {class:'btn btn-gold', type:'button', text:'Обращение к руководству', onclick:() => go('appeal')});
  const edit = el('button', {class:'btn btn-link', type:'button', text:'Изменить ответы о себе', onclick:() => go('profile')});
  main.appendChild(el('div', {class:'actions'}, [fin, ap, edit]));
}

// ---------- шаг 3: оценка отдела / сотрудника
function scaleBlock(qText, id, ans){
  const g = el('div', {class:'scale', role:'radiogroup', 'aria-labelledby':'t-' + id});
  let cant;
  for (let n = 1; n <= 5; n++) {
    const b = el('button', {type:'button', role:'radio', 'aria-checked':'false', 'aria-label':n + ', ' + SCALE[n - 1], text:String(n)});
    b.addEventListener('click', () => { ans[id] = n; g.querySelectorAll('button').forEach(x => x.setAttribute('aria-checked', String(x === b))); cant.setAttribute('aria-checked', 'false'); c.classList.remove('missing'); });
    g.appendChild(b);
  }
  cant = el('button', {type:'button', class:'cant', role:'radio', 'aria-checked':'false', text:'Не могу оценить'});
  cant.addEventListener('click', () => { ans[id] = null; g.querySelectorAll('button').forEach(x => x.setAttribute('aria-checked', 'false')); cant.setAttribute('aria-checked', 'true'); c.classList.remove('missing'); });
  const c = card(qText, [g, el('div', {class:'scale-ends'}, [el('span', {text:'1 очень плохо'}), el('span', {text:'5 отлично'})]), cant], id);
  return c;
}

async function renderDept(key){
  const d = DEPT[key];
  if (!d || !visible().includes(key)) return go('depts', null, true);
  main.replaceChildren();
  main.appendChild(head(3, d.title));
  const back = el('button', {class:'back', type:'button', html:ICON.back + 'К списку отделов', onclick:() => history.back()});
  main.insertBefore(back, main.firstChild);

  if (!d.staff && isDone(key, 'none')) {
    main.appendChild(el('div', {class:'card done'}, [el('div', {class:'ok', html:ICON.ok}), el('h2', {text:'Этот раздел вы уже оценили'}), el('p', {text:'Оценить его снова можно в следующем месяце.'})]));
    main.appendChild(el('div', {class:'actions'}, [el('button', {class:'btn btn-main', type:'button', text:'К списку отделов', onclick:() => go('depts')})]));
    return;
  }

  const ans = {};
  let mode = d.staff ? null : 'none', staffId = null;
  const err = errBox();
  const qCards = [scaleBlock(d.q[0], 'q1', ans), scaleBlock(d.q[1], 'q2', ans)];
  const ta = el('textarea', {id:'f-q3', maxlength:'1000', placeholder:'Необязательно', 'aria-labelledby':'t-q3'});
  const cnt = el('div', {class:'count', text:'0 / 1000'});
  ta.addEventListener('input', () => { cnt.textContent = ta.value.length + ' / 1000'; });
  qCards.push(card(d.q[2], [ta, cnt], 'q3', 'Можно не заполнять'));

  let who;
  if (d.staff) {
    who = card('Кого вы оцениваете?', [el('p', {class:'lead', text:'Загружаем список…'})], 'staff');
    main.appendChild(who);
  }
  qCards.forEach(c => main.appendChild(c));
  const send = el('button', {class:'btn btn-main', type:'button', text:'Отправить анонимно'});
  const skip = el('button', {class:'btn btn-ghost', type:'button', text:'Пропустить раздел', onclick:() => go('depts')});
  main.appendChild(el('div', {class:'actions'}, [err, send, skip]));
  main.appendChild(el('p', {class:'note', text:'Ответ анонимный: имя, телефон и аккаунт не сохраняются.'}));

  if (d.staff) {
    await loadStaff();
    const people = staffFor(key);
    const items = people.map(s => ({value:s.id, label:s.name, disabled:isDone(key, s.id), sub:isDone(key, s.id) ? 'Уже оценили в этом месяце' : null}));
    items.push({value:'unknown', label:'Не знаю имени сотрудника', muted:true, disabled:isDone(key, 'unknown'), sub:isDone(key, 'unknown') ? 'Уже отправили в этом месяце' : null});
    items.push({value:'no_contact', label:'Не взаимодействовал с данным отделом', muted:true, disabled:isDone(key, 'no_contact'), sub:isDone(key, 'no_contact') ? 'Уже отметили в этом месяце' : null});
    const kids = [radios('Кого вы оцениваете?', items, null, v => {
      who.classList.remove('missing');
      if (v === 'unknown' || v === 'no_contact') { mode = v; staffId = null; } else { mode = 'named'; staffId = v; }
      const nc = mode === 'no_contact';
      qCards.forEach(c => c.classList.toggle('hidden', nc));
      send.textContent = nc ? 'Отметить и вернуться' : 'Отправить анонимно';
    })];
    if (staffErr) kids.unshift(el('p', {class:'err', text:'Список сотрудников не загрузился. Можно выбрать «Не знаю имени сотрудника».'}));
    who.replaceChildren(el('h2', {class:'q', id:'t-staff', text:'Кого вы оцениваете?'}), ...kids);
  }

  send.addEventListener('click', async () => {
    err.classList.add('hidden');
    const miss = [];
    if (d.staff && !mode) miss.push(who);
    if (mode !== 'no_contact') ['q1', 'q2'].forEach((id, i) => { if (!(id in ans)) miss.push(qCards[i]); });
    main.querySelectorAll('.missing').forEach(x => x.classList.remove('missing'));
    if (miss.length) { miss.forEach(x => x.classList.add('missing')); showErr(err, 'Ответьте на подсвеченные вопросы. Если не знаете ответа, нажмите «Не могу оценить».'); miss[0].scrollIntoView({behavior:'smooth', block:'center'}); return; }
    if (mode !== 'no_contact' && ans.q1 == null && ans.q2 == null && !ta.value.trim()) { showErr(err, 'Поставьте хотя бы одну оценку или напишите комментарий. Или нажмите «Пропустить раздел».'); return; }
    send.disabled = true; const label = send.textContent; send.textContent = 'Отправляем…';
    const key2 = mode === 'named' ? staffId : mode;
    try {
      const res = await rpc('qc_submit', {p:{device:deviceId(), who:profile.who, service:profile.service, format:profile.format, dept:key,
        staff_mode:mode, staff_id:staffId, q1:ans.q1 ?? null, q2:ans.q2 ?? null, q3:ta.value.trim()}});
      if (res === 'ok' || res === 'already') { markDone(key, key2); go('sent', {dept:key, already:res === 'already', mode}, true); return; }
      throw new Error(res === 'limit' ? 'limit' : 'unknown');
    } catch(e) {
      if (/bad_staff/.test(e.message)) { staff = null; showErr(err, 'Этого сотрудника уже нет в списке. Обновите страницу и выберите заново.'); }
      else showErr(err, e.message === 'limit' ? 'Сейчас слишком много ответов. Попробуйте через час.' : netMsg());
      send.disabled = false; send.textContent = label;
    }
  });
}

function renderSent(a){
  a = a || {};
  const d = DEPT[a.dept];
  main.replaceChildren();
  const title = a.already ? 'Вы уже оценивали это в этом месяце' : (a.mode === 'no_contact' ? 'Отметили, спасибо' : 'Спасибо, оценка отправлена');
  const text = a.already ? 'Один ответ на сотрудника или раздел в месяц. Ваш прошлый ответ уже учтён.' : 'Ответ анонимный. Руководство видит только общие оценки и комментарии.';
  main.appendChild(el('section', {class:'card done', style:'margin-top:18px'}, [el('div', {class:'ok', html:ICON.ok}), el('h1', {class:'title', style:'font-size:21px;margin-top:0', text:title}), el('p', {text})]));
  const acts = el('div', {class:'actions'});
  if (d && d.staff && a.mode !== 'no_contact') {
    const left = staffFor(a.dept).filter(s => !isDone(a.dept, s.id)).length + (isDone(a.dept, 'unknown') ? 0 : 1);
    if (left > 0) acts.appendChild(el('button', {class:'btn btn-main', type:'button', text:'Оценить ещё одного сотрудника', onclick:() => go('dept', a.dept)}));
  }
  acts.appendChild(el('button', {class:'btn ' + (acts.children.length ? 'btn-ghost' : 'btn-main'), type:'button', text:'К списку отделов', onclick:() => go('depts')}));
  main.appendChild(acts);
}

// ---------- обращение к руководству (доступно всегда)
async function renderAppeal(){
  main.replaceChildren();
  const back = el('button', {class:'back', type:'button', html:ICON.back + 'Назад', onclick:() => history.length > 1 ? history.back() : go(profile.service ? 'depts' : 'profile')});
  main.appendChild(back);
  main.appendChild(head(0, 'Обращение к руководству', 'Опишите проблему или предложение. Руководство прочитает текст, но не узнает, кто вы.'));
  const err = errBox();
  const dSel = el('select', {id:'apDept'}, [el('option', {value:'', text:'Выберите отдел'}), ...DEPTS.map(d => el('option', {value:d.key, text:d.short})), el('option', {value:'other', text:'Другое'})]);
  const sSel = el('select', {id:'apStaff'});
  const sWrap = el('div', {class:'hidden'}, [el('label', {class:'lbl', for:'apStaff', text:'Имя сотрудника (при необходимости)'}), sSel]);
  const body = el('textarea', {id:'apBody', maxlength:'2000', placeholder:'Что случилось или что можно сделать лучше'});
  const cnt = el('div', {class:'count', text:'0 / 2000'});
  body.addEventListener('input', () => { cnt.textContent = body.value.length + ' / 2000'; });
  const fill = async () => {
    const k = dSel.value, d = DEPT[k];
    if (!d || !d.staff) { sWrap.classList.add('hidden'); sSel.replaceChildren(); return; }
    await loadStaff();
    const people = (staff || []).filter(s => s.dept === k).sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    sSel.replaceChildren(el('option', {value:'', text:'Не указывать'}), ...people.map(s => el('option', {value:s.id, text:s.name})));
    sWrap.classList.toggle('hidden', !people.length);
  };
  dSel.addEventListener('change', () => { dSel.classList.remove('missing'); fill(); });
  const c = el('section', {class:'card'}, [el('label', {class:'lbl', for:'apDept', text:'Отдел'}), dSel, sWrap,
    el('label', {class:'lbl', for:'apBody', text:'Описание проблемы или предложения'}), body, cnt]);
  main.appendChild(c);
  const send = el('button', {class:'btn btn-main', type:'button', text:'Отправить анонимно'});
  main.appendChild(el('div', {class:'actions'}, [err, send]));
  main.appendChild(el('p', {class:'note', text:'Не пишите своё имя и телефон, если хотите остаться анонимным.'}));
  send.addEventListener('click', async () => {
    err.classList.add('hidden');
    main.querySelectorAll('.missing').forEach(x => x.classList.remove('missing'));
    if (!dSel.value) { dSel.classList.add('missing'); showErr(err, 'Выберите отдел.'); return; }
    if (body.value.trim().length < 5) { body.classList.add('missing'); showErr(err, 'Опишите ситуацию хотя бы парой слов.'); return; }
    send.disabled = true; send.textContent = 'Отправляем…';
    try {
      const res = await rpc('qc_appeal', {p:{device:deviceId(), dept:dSel.value, staff_id:sSel.value || null, body:body.value.trim()}});
      if (res === 'ok') { go('appealDone', null, true); return; }
      throw new Error(res === 'limit' ? 'limit' : 'unknown');
    } catch(e) {
      showErr(err, e.message === 'limit' ? 'С этого телефона сегодня уже отправлено много обращений. Попробуйте завтра.' : netMsg());
      send.disabled = false; send.textContent = 'Отправить анонимно';
    }
  });
}
function renderAppealDone(){
  main.replaceChildren();
  main.appendChild(el('section', {class:'card done', style:'margin-top:18px'}, [el('div', {class:'ok', html:ICON.ok}),
    el('h1', {class:'title', style:'font-size:21px;margin-top:0', text:'Обращение отправлено руководству'}), el('p', {text:'Спасибо, что написали. Руководство прочитает его лично.'})]));
  main.appendChild(el('div', {class:'actions'}, [el('button', {class:'btn btn-main', type:'button', text:profile.service ? 'Вернуться к опросу' : 'Перейти к опросу', onclick:() => go(profile.service ? 'depts' : 'profile')})]));
}
function renderFinal(){
  main.replaceChildren();
  main.appendChild(el('section', {class:'card done', style:'margin-top:18px'}, [el('div', {class:'ok', html:ICON.ok}),
    el('h1', {class:'title', style:'font-size:21px;margin-top:0', text:'Спасибо за ответы!'}), el('p', {text:'Каждая оценка помогает нам работать лучше. Опрос можно пройти снова в следующем месяце.'})]));
  main.appendChild(el('div', {class:'actions'}, [
    el('button', {class:'btn btn-gold', type:'button', text:'Обращение к руководству', onclick:() => go('appeal')}),
    el('button', {class:'btn btn-ghost', type:'button', text:'Вернуться к отделам', onclick:() => go('depts')})]));
}

// ошибка «ответьте на вопросы» пропадает, как только всё подсвеченное исправлено
main.addEventListener('click', e => {
  if (!e.target.closest('.opt, .scale button, .cant')) return;
  setTimeout(() => { if (!main.querySelector('.missing')) main.querySelectorAll('.err[role="alert"]').forEach(x => x.classList.add('hidden')); }, 0);
});
document.getElementById('topAppeal').addEventListener('click', () => go('appeal'));
go(profile.service ? 'depts' : 'profile', null, true);
})();
