(function(){
'use strict';
const {badKey, DEPTS, DEPT, SERVICE, BRANCH, monthLabel, monthNow, rpc, auth, esc, el, f1} = window.QC;
const $ = id => document.getElementById(id);
if (badKey) { $('loading').textContent = 'Ошибка настройки: в qc-config.js секретный ключ. Нужен публичный (anon).'; return; }

const SCREENS = ['loading', 'login', 'noAccess', 'app'];
const show = id => { SCREENS.forEach(x => $(x).classList.toggle('hidden', x !== id)); $('logout').classList.toggle('hidden', !(id === 'app' || id === 'noAccess')); };
let staffAll = [], tab = 'stats', onlyLow = false;

async function api(name, body){
  const t = await auth.token();
  if (!t) { show('login'); throw new Error('no_session'); }
  try { return await rpc(name, body, t); }
  catch(e) {
    if (e.status === 401) { await auth.signOut(); show('login'); }
    else if (/forbidden/.test(e.message)) show('noAccess');
    throw e;
  }
}
function fail(e){ if (e && /no_session|forbidden/.test(e.message)) return; $('err').textContent = 'Не загрузилось. Проверьте интернет и обновите страницу.'; $('err').classList.remove('hidden'); }

// ---------- вход
$('loginForm').addEventListener('submit', async ev => {
  ev.preventDefault();
  const err = $('lErr'), btn = $('lBtn'); err.classList.add('hidden');
  const email = $('lEmail').value.trim(), pass = $('lPass').value;
  if (!email || !pass) { err.textContent = 'Введите почту и пароль.'; err.classList.remove('hidden'); return; }
  btn.disabled = true; btn.textContent = 'Входим…';
  try { await auth.signIn(email, pass); $('lPass').value = ''; await start(); }
  catch(e) { err.textContent = e.status === 400 ? 'Неверная почта или пароль.' : 'Не получилось войти. Проверьте интернет.'; err.classList.remove('hidden'); }
  btn.disabled = false; btn.textContent = 'Войти';
});
const out = async () => { await auth.signOut(); show('login'); };
$('logout').addEventListener('click', out);
$('naOut').addEventListener('click', out);

// ---------- фильтры
function addMonths(ym, n){ const [y, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0'); }
function fillFilters(){
  const now = monthNow();
  const per = [['last3', '3 месяца'], ['m:' + now, 'Этот месяц'], ['last12', '12 месяцев'], ['all', 'Всё время']];
  for (let i = 1; i <= 11; i++) { const m = addMonths(now, -i); per.push(['m:' + m, monthLabel(m)]); }
  $('fPeriod').replaceChildren(...per.map(([v, l]) => el('option', {value:v, text:l[0].toUpperCase() + l.slice(1)})));
  $('fDept').replaceChildren(el('option', {value:'', text:'Все отделы'}), ...DEPTS.map(d => el('option', {value:d.key, text:d.short})));
  $('fService').replaceChildren(el('option', {value:'', text:'Все услуги'}), ...SERVICE.map(([v, l]) => el('option', {value:v, text:l})));
  $('fFormat').replaceChildren(...[['', 'Все форматы'], ['online', 'Онлайн'], ['offline', 'Офлайн'], ['none', 'Не посещает курсы']].map(([v, l]) => el('option', {value:v, text:l})));
  $('fBranch').replaceChildren(...[['', 'Все филиалы'], ['trencin', 'Тренчин'], ['almaty', 'Алматы']].map(([v, l]) => el('option', {value:v, text:l})));
  fillStaffFilter();
}
function fillStaffFilter(){
  const d = $('fDept').value, cur = $('fStaff').value;
  const list = staffAll.filter(s => !d || s.dept === d);
  $('fStaff').replaceChildren(el('option', {value:'', text:'Все сотрудники'}),
    ...list.map(s => el('option', {value:s.id, text:s.name + (d ? '' : ' · ' + DEPT[s.dept].short) + (s.active ? '' : ' (выключен)')})));
  if (list.some(s => s.id === cur)) $('fStaff').value = cur;
}
function filters(){
  const per = $('fPeriod').value, now = monthNow();
  let from = '', to = '';
  if (per.startsWith('m:')) from = to = per.slice(2);
  else if (per === 'last3') from = addMonths(now, -2);
  else if (per === 'last12') from = addMonths(now, -11);
  return {from, to, dept:$('fDept').value, staff:$('fStaff').value, service:$('fService').value, format:$('fFormat').value, branch:$('fBranch').value};
}
function countFilters(){
  const f = filters(), n = ['dept', 'staff', 'service', 'format', 'branch'].filter(k => f[k]).length;
  $('fCount').textContent = n ? String(n) : '';
}
['fPeriod', 'fDept', 'fStaff', 'fService', 'fFormat', 'fBranch'].forEach(id => $(id).addEventListener('change', () => {
  if (id === 'fDept') fillStaffFilter();
  countFilters(); load();
}));
$('fReset').addEventListener('click', () => { ['fDept', 'fStaff', 'fService', 'fFormat', 'fBranch'].forEach(id => { $(id).value = ''; }); $('fPeriod').value = 'last3'; fillStaffFilter(); countFilters(); load(); });

// ---------- вкладки
document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => {
  tab = b.dataset.tab;
  document.querySelectorAll('.tabs button').forEach(x => x.setAttribute('aria-selected', String(x === b)));
  ['stats', 'feedback', 'appeals', 'staff'].forEach(t => $('tab-' + t).classList.toggle('hidden', t !== tab));
  $('filters').classList.toggle('hidden', tab === 'staff');
  $('filters').classList.toggle('disabled-filters', tab === 'appeals');
  load();
}));

function scoreClass(a){ return a == null ? '' : a < 3 ? 'bad' : a < 4 ? 'mid' : ''; }
function barRow(title, x, min, extra){
  const r = el('div', {class:'bar-row'});
  const top = el('div', {class:'bar-top'});
  top.appendChild(el('span', {}, [title, ...(extra || [])]));
  top.appendChild(x.enough ? el('b', {text:f1(x.avg)}) : el('span', {class:'few', text:'мало данных'}));
  r.appendChild(top);
  const bar = el('div', {class:'bar'}); bar.appendChild(el('i', {class:scoreClass(x.avg), style:'width:' + (x.enough ? x.avg / 5 * 100 : 0) + '%'}));
  r.appendChild(bar);
  r.appendChild(el('div', {class:'meta', text:x.enough ? (x.n + ' отз.' + (x.low ? ' · низких оценок: ' + x.low : '')) : 'меньше ' + min + ' ответов, цифры скрыты'}));
  return r;
}

// ---------- Оценки
async function loadStats(){
  const box = $('tab-stats');
  const d = await api('qc_dashboard', {p:filters()});
  box.replaceChildren();
  const k = el('div', {class:'kpis'});
  const kpi = (label, val, cls) => el('div', {class:'kpi ' + (cls || '')}, [el('span', {text:label}), val]);
  k.appendChild(kpi('Общая оценка', d.enough ? el('b', {html:esc(f1(d.avg)) + ' <small>/ 5</small>'}) : el('b', {class:'few', text:'мало данных'})));
  k.appendChild(kpi('Отзывов', d.enough ? el('b', {text:String(d.n)}) : el('b', {class:'few', text:'меньше ' + d.min})));
  k.appendChild(kpi('Низкие оценки 1 и 2', d.enough ? el('b', {text:String(d.low)}) : el('b', {class:'few', text:'мало данных'}), (d.enough && d.low ? 'low ' : '') + 'kpi-wide'));
  box.appendChild(k);
  if (!d.enough) box.appendChild(el('div', {class:'lowdata', text:'По этим фильтрам меньше ' + d.min + ' ответов. Цифры скрыты, чтобы нельзя было догадаться, кто отвечал. Расширьте период или уберите фильтр.'}));

  const two = el('div', {class:'two'});
  const left = el('div'), right = el('div');
  left.appendChild(el('h2', {class:'sec', text:'Оценки отделов'}));
  left.appendChild(el('p', {class:'sec-note', text:'Средняя по двум вопросам каждого раздела, из 5.'}));
  const bars = el('div', {class:'bars'});
  d.depts.filter(x => !$('fDept').value || x.dept === $('fDept').value).forEach(x => bars.appendChild(barRow(DEPT[x.dept].short, x, d.min)));
  left.appendChild(bars);

  right.appendChild(el('h2', {class:'sec', text:'Сотрудники'}));
  right.appendChild(el('p', {class:'sec-note', text:'Оценка видна, когда о сотруднике 5 и больше ответов.'}));
  if (d.staff.length) {
    const sb = el('div', {class:'bars'});
    d.staff.slice().sort((a, b) => (a.enough ? a.avg : 9) - (b.enough ? b.avg : 9)).forEach(s => {
      const tags = [' '];
      if (s.is_demo) tags.push(el('span', {class:'tag demo', text:'ДЕМО'}));
      if (s.enough && s.low) tags.push(' ', el('span', {class:'tag low', text:'1–2: ' + s.low}));
      if (!s.active) tags.push(' ', el('span', {class:'tag off', text:'выключен'}));
      const row = barRow(s.name, s, d.min, tags);
      row.querySelector('.meta').prepend(DEPT[s.dept].short + ' · ');
      sb.appendChild(row);
    });
    right.appendChild(sb);
  } else right.appendChild(el('p', {class:'empty', text:'Пока нет оценок сотрудников по этим фильтрам.'}));
  two.append(left, right);
  box.appendChild(two);

  box.appendChild(el('h2', {class:'sec', text:'Динамика по месяцам'}));
  if (d.months.length) {
    const ch = el('div', {class:'chart'}), cols = el('div', {class:'cols', role:'img', 'aria-label':'Средняя оценка по месяцам'});
    d.months.forEach(m => {
      const c = el('div', {class:'col'});
      c.appendChild(el('span', {class:'v', text:m.enough ? f1(m.avg) : ''}));
      c.appendChild(el('div', {class:'c' + (m.enough ? '' : ' few'), style:m.enough ? 'height:' + Math.max(8, m.avg / 5 * 120) + 'px' : null, title:m.enough ? '' : 'мало данных'}));
      const [y, mm] = m.month.split('-');
      c.appendChild(el('span', {class:'m', html:esc(monthLabel(m.month).slice(0, 3)) + '<br>' + esc(y.slice(2))}));
      cols.appendChild(c);
    });
    ch.appendChild(cols);
    if (d.months.some(m => !m.enough)) ch.appendChild(el('p', {class:'sec-note', style:'margin:8px 2px 0', text:'Штриховка: в месяце меньше ' + d.min + ' ответов, оценка скрыта.'}));
    box.appendChild(ch);
  } else box.appendChild(el('p', {class:'empty', text:'Пока нет ответов за этот период.'}));
}

// ---------- Отзывы (комментарии и низкие оценки)
async function loadFeedback(){
  const box = $('tab-feedback');
  const r = await api('qc_feedback', {p:filters()});
  box.replaceChildren();
  if (!r.enough) { box.appendChild(el('div', {class:'lowdata', text:'По этим фильтрам меньше ' + r.min + ' ответов. Комментарии скрыты, чтобы нельзя было догадаться, кто отвечал. Расширьте период или уберите фильтр.'})); return; }
  const tg = el('label', {class:'toggle-low'}, [el('input', {type:'checkbox', id:'onlyLow', checked:onlyLow || null}), 'Только низкие оценки (1 и 2)']);
  tg.querySelector('input').addEventListener('change', e => { onlyLow = e.target.checked; loadFeedback().catch(fail); });
  box.appendChild(tg);
  const items = r.items.filter(i => !onlyLow || i.low);
  box.appendChild(el('p', {class:'sec-note', text:'Показан только месяц ответа, без даты и времени. Низкие оценки отмечены красным.'}));
  if (!items.length) { box.appendChild(el('p', {class:'empty', text:onlyLow ? 'Низких оценок нет.' : 'Комментариев пока нет.'})); return; }
  const list = el('div', {class:'items'});
  items.forEach(i => {
    const d = DEPT[i.dept];
    const it = el('article', {class:'item' + (i.low ? ' is-low' : '')});
    const top = el('div', {class:'it-top'}, [el('b', {text:d.short})]);
    if (i.staff !== null && i.staff !== undefined) top.appendChild(el('span', {text:i.staff || 'имя не указано'}));
    top.appendChild(el('span', {text:monthLabel(i.month)}));
    if (i.low) top.appendChild(el('span', {class:'tag low', text:'Низкая оценка'}));
    it.appendChild(top);
    const sc = el('div', {class:'sc'});
    [['q1', 0], ['q2', 1]].forEach(([k, n]) => sc.appendChild(el('span', {class:i[k] != null && i[k] <= 2 ? 'bad' : '', title:d.q[n], text:'Вопрос ' + (n + 1) + ': ' + (i[k] == null ? 'не может оценить' : i[k])})));
    it.appendChild(sc);
    if (i.text) it.appendChild(el('p', {}, [el('span', {class:'qtext', text:d.q[2]}), i.text]));
    list.appendChild(it);
  });
  box.appendChild(list);
}

// ---------- Обращения
async function loadAppeals(){
  const box = $('tab-appeals');
  const f = filters();
  const r = await api('qc_appeals_list', {p:{from:f.from, to:f.to, dept:f.dept, staff:f.staff}});
  box.replaceChildren();
  box.appendChild(el('p', {class:'sec-note', style:'margin-top:14px', text:'Анонимные обращения к руководству. Видно только месяц. Фильтры услуги, формата и филиала здесь не действуют.'}));
  if (!r.length) { box.appendChild(el('p', {class:'empty', text:'Обращений нет.'})); return; }
  const list = el('div', {class:'items'});
  r.forEach(a => {
    const it = el('article', {class:'item'});
    const top = el('div', {class:'it-top'}, [el('b', {text:a.dept === 'other' ? 'Другое' : DEPT[a.dept].short})]);
    if (a.staff) top.appendChild(el('span', {text:a.staff}));
    top.appendChild(el('span', {text:monthLabel(a.month)}));
    it.appendChild(top);
    it.appendChild(el('p', {text:a.body}));
    list.appendChild(it);
  });
  box.appendChild(list);
}

// ---------- Сотрудники
function branchSelect(val, id){
  return el('select', {id, 'aria-label':'Формат и филиал'}, Object.entries(BRANCH).map(([v, l]) => el('option', {value:v, text:l, selected:v === val || null})));
}
async function saveStaff(p, btn){
  if (btn) btn.disabled = true;
  try { await api('qc_staff_save', {p}); staffAll = await api('qc_staff_all', {}); fillStaffFilter(); renderStaff(); }
  catch(e) { fail(e); if (btn) btn.disabled = false; }
}
async function loadStaff(){ staffAll = await api('qc_staff_all', {}); fillStaffFilter(); renderStaff(); }
function renderStaff(){
  const box = $('tab-staff');
  box.replaceChildren();
  if (staffAll.some(s => s.is_demo && s.active)) box.appendChild(el('div', {class:'lowdata', text:'В списке есть демо-сотрудники с пометкой ДЕМО. Перед рассылкой опроса замените их: нажмите «Изменить» и впишите настоящее имя или выключите запись.'}));
  // добавление
  const addDept = el('select', {id:'nDept', 'aria-label':'Отдел'}, DEPTS.filter(d => d.staff).map(d => el('option', {value:d.key, text:d.short})));
  const addName = el('input', {type:'text', id:'nName', maxlength:'80', placeholder:'Имя сотрудника', 'aria-label':'Имя сотрудника'});
  const addBr = branchSelect('all', 'nBranch');
  const brWrap = el('label', {class:'hidden', style:'display:grid;gap:4px;font-size:13px;font-weight:700;color:var(--muted)'}, ['Формат и филиал', addBr]);
  const syncBr = () => brWrap.classList.toggle('hidden', !DEPT[addDept.value].byBranch);
  addDept.addEventListener('change', syncBr); syncBr();
  const addErr = el('div', {class:'err hidden', role:'alert'});
  const addBtn = el('button', {class:'btn btn-main', type:'button', text:'Добавить сотрудника'});
  addBtn.addEventListener('click', async () => {
    addErr.classList.add('hidden');
    if (!addName.value.trim()) { addErr.textContent = 'Впишите имя.'; addErr.classList.remove('hidden'); return; }
    await saveStaff({dept:addDept.value, name:addName.value.trim(), branch:DEPT[addDept.value].byBranch ? addBr.value : 'all', active:true}, addBtn);
  });
  box.appendChild(el('section', {class:'card staff-add'}, [el('h2', {class:'q', style:'margin:0', text:'Добавить сотрудника'}), addDept, addName, brWrap, addErr, addBtn,
    el('p', {class:'sec-note', style:'margin:0', text:'Выключенный сотрудник пропадает из опроса, его прошлые оценки сохраняются.'})]));

  DEPTS.filter(d => d.staff).forEach(d => {
    const list = staffAll.filter(s => s.dept === d.key);
    const g = el('section', {class:'st-group'}, [el('h3', {text:d.short + ' (' + list.filter(s => s.active).length + ')'})]);
    if (!list.length) g.appendChild(el('p', {class:'empty', style:'padding:14px', text:'Пока никого. В опросе будут только «Не знаю имени» и «Не взаимодействовал».'}));
    list.forEach(s => {
      const row = el('div', {class:'st-row' + (s.active ? '' : ' off'), 'data-id':s.id});
      const nm = el('span', {class:'nm', text:s.name});
      if (s.is_demo) nm.append(' ', el('span', {class:'tag demo', text:'ДЕМО'}));
      row.appendChild(nm);
      if (d.byBranch) row.appendChild(el('span', {class:'br', text:BRANCH[s.branch]}));
      const acts = el('div', {class:'acts'});
      const edit = el('button', {type:'button', class:'mini', text:'Изменить'});
      const tog = el('button', {type:'button', class:'mini ' + (s.active ? 'warn' : 'pri'), text:s.active ? 'Выключить' : 'Включить'});
      tog.addEventListener('click', () => saveStaff({id:s.id, dept:s.dept, name:s.name, branch:s.branch, active:!s.active}, tog));
      edit.addEventListener('click', () => {
        const inp = el('input', {type:'text', maxlength:'80', value:s.name, 'aria-label':'Имя сотрудника'});
        const br = branchSelect(s.branch);
        const dep = el('select', {'aria-label':'Отдел'}, DEPTS.filter(x => x.staff).map(x => el('option', {value:x.key, text:x.short, selected:x.key === s.dept || null})));
        const save = el('button', {type:'button', class:'mini pri', text:'Сохранить'});
        const cancel = el('button', {type:'button', class:'mini', text:'Отмена', onclick:renderStaff});
        save.addEventListener('click', () => { if (!inp.value.trim()) { inp.classList.add('missing'); return; } saveStaff({id:s.id, dept:dep.value, name:inp.value.trim(), branch:DEPT[dep.value].byBranch ? br.value : 'all', active:s.active}, save); });
        row.replaceChildren(el('div', {class:'st-edit'}, [inp, el('div', {class:'row2'}, [dep, br]), el('div', {class:'acts'}, [save, cancel])]));
        inp.focus();
      });
      acts.append(edit, tog);
      row.appendChild(acts);
      g.appendChild(row);
    });
    box.appendChild(g);
  });
}

let seq = 0;
async function load(){
  const my = ++seq;
  $('err').classList.add('hidden');
  try {
    if (tab === 'stats') await loadStats();
    else if (tab === 'feedback') await loadFeedback();
    else if (tab === 'appeals') await loadAppeals();
    else await loadStaff();
  } catch(e) { if (my === seq) fail(e); }
}

async function start(){
  show('loading');
  const t = await auth.token();
  if (!t) { show('login'); return; }
  let can = false;
  try { can = await rpc('qc_is_manager', {}, t); }
  catch(e) { if (e.status === 401) { await auth.signOut(); show('login'); return; } }
  if (can !== true) { show('noAccess'); return; }
  show('app');
  try { staffAll = await api('qc_staff_all', {}); } catch(e) { staffAll = []; }
  fillFilters(); countFilters();
  if (window.matchMedia('(max-width:759px)').matches) $('filters').open = false;
  load();
}
start();
})();
