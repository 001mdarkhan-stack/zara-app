/* Zara: опрос качества. Общие данные (вопросы из ТЗ дословно) и связь с базой. */
(function(){
'use strict';
const CFG = window.QC_CONFIG || {};

function atobSafe(s){ try { return atob((s || '').replace(/-/g,'+').replace(/_/g,'/')); } catch(e){ return ''; } }
const badKey = /(service_role|sb_secret_)/.test(CFG.SUPABASE_ANON_KEY || '') ||
  /"role":"service_role"/.test(atobSafe((CFG.SUPABASE_ANON_KEY || '').split('.')[1]));

// Разделы и вопросы: текст вопросов дословно из ТЗ Zara.
const DEPTS = [
  {key:'sales', short:'Отдел продаж', title:'Отдел продаж', staff:true, staffWord:'менеджера',
   q:['Насколько вы довольны качеством консультации менеджера?',
      'Соответствуют ли получаемые услуги тому, что вам обещал менеджер?',
      'Что необходимо улучшить в работе менеджера?']},
  {key:'ops', short:'Операционный отдел', title:'Операционный отдел', staff:true, staffWord:'сотрудника',
   q:['Насколько оперативно сотрудник отвечает на ваши вопросы?',
      'Насколько вы довольны качеством сопровождения и соблюдением сроков?',
      'Что необходимо улучшить в работе сотрудника?']},
  {key:'curators', short:'Кураторы', title:'Кураторы', staff:true, staffWord:'куратора',
   q:['Насколько быстро куратор реагирует на ваши обращения?',
      'Насколько эффективно куратор помогает решать возникающие проблемы?',
      'Какой помощи или поддержки вам не хватает от куратора?']},
  {key:'teachers', short:'Преподаватели', title:'Преподаватели', staff:true, byBranch:true, staffWord:'преподавателя',
   q:['Насколько понятно преподаватель объясняет учебный материал?',
      'Насколько вы довольны качеством занятий и своим прогрессом в изучении словацкого языка?',
      'Что бы вы хотели изменить в работе преподавателя?']},
  {key:'study', short:'Организация обучения', title:'Организация учебного процесса', staff:true, byBranch:true, staffWord:'ответственного сотрудника',
   q:['Насколько вы довольны организацией занятий и условиями обучения?',
      'Насколько своевременно вы получаете важную информацию об учебном процессе?',
      'Что необходимо улучшить в организации обучения?']},
  {key:'marketing', short:'Маркетинг', title:'Отдел маркетинга', staff:false,
   q:['Насколько полезна для вас информация в наших социальных сетях?',
      'Насколько информация в рекламе соответствует действительности?',
      'Какую информацию или контент вы хотели бы видеть чаще?']},
  {key:'company', short:'Компания в целом', title:'Компания в целом', staff:false,
   q:['Насколько вы довольны сотрудничеством с нашей компанией?',
      'Насколько вероятно, что вы порекомендуете нашу компанию своим знакомым?',
      'Что бы вы хотели анонимно сообщить руководству?']}
];
const DEPT = Object.fromEntries(DEPTS.map(d => [d.key, d]));

// Какие разделы видит клиент. ТЗ: без языковых курсов нет преподавателей и организации обучения.
// Только курсы: без операционного отдела (сопровождение поступления). Поменять здесь, если Зара решит иначе.
const VISIBLE = {
  admission: ['sales','ops','curators','marketing','company'],
  courses:   ['sales','curators','teachers','study','marketing','company'],
  both:      ['sales','ops','curators','teachers','study','marketing','company']
};

const WHO = [['student','Студент / абитуриент'], ['parent','Родитель']];
const SERVICE = [['admission','Только сопровождение поступления'], ['courses','Только языковые курсы'], ['both','Языковые курсы + сопровождение поступления']];
const FORMAT = [['online','Онлайн'], ['trencin','Офлайн в Тренчине'], ['almaty','Офлайн в Алматы']];
const FORMAT_NONE = 'none';
const BRANCH = {all:'Все форматы', online:'Онлайн', trencin:'Тренчин', almaty:'Алматы'};
const SCALE = ['очень плохо','плохо','удовлетворительно','хорошо','отлично'];
const MONTHS = ['январь','февраль','март','апрель','май','июнь','июль','август','сентябрь','октябрь','ноябрь','декабрь'];

function monthLabel(ym){ const [y, m] = String(ym).split('-'); return MONTHS[+m - 1] + ' ' + y; }
function monthNow(){
  // как в базе: месяц по времени Алматы
  const p = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Almaty', year:'numeric', month:'2-digit'}).formatToParts(new Date());
  return p.find(x => x.type === 'year').value + '-' + p.find(x => x.type === 'month').value;
}

async function call(path, body, token){
  const r = await fetch(CFG.SUPABASE_URL + path, {
    method:'POST',
    headers:{'Content-Type':'application/json', apikey:CFG.SUPABASE_ANON_KEY, Authorization:'Bearer ' + (token || CFG.SUPABASE_ANON_KEY)},
    body: JSON.stringify(body || {})
  });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch(e){ j = t; }
  if (!r.ok) { const msg = (j && (j.message || j.error_description || j.msg || j.error)) || ('http ' + r.status); throw Object.assign(new Error(msg), {status:r.status, data:j}); }
  return j;
}
const rpc = (name, body, token) => call('/rest/v1/rpc/' + name, body, token);

// Вход руководства: свой ключ сессии, чтобы не мешать сессии приложения ученика.
const LS_AUTH = 'zara-qc-auth';
const auth = {
  async signIn(email, password){
    const s = await call('/auth/v1/token?grant_type=password', {email, password});
    localStorage.setItem(LS_AUTH, JSON.stringify({access_token:s.access_token, refresh_token:s.refresh_token, expires_at:s.expires_at || (Math.floor(Date.now()/1000) + (s.expires_in || 3600))}));
  },
  async token(){
    let s; try { s = JSON.parse(localStorage.getItem(LS_AUTH) || 'null'); } catch(e){ s = null; }
    if (!s || !s.access_token) return null;
    if (s.expires_at - 60 > Date.now() / 1000) return s.access_token;
    try {
      const n = await call('/auth/v1/token?grant_type=refresh_token', {refresh_token:s.refresh_token});
      localStorage.setItem(LS_AUTH, JSON.stringify({access_token:n.access_token, refresh_token:n.refresh_token, expires_at:n.expires_at || (Math.floor(Date.now()/1000) + (n.expires_in || 3600))}));
      return n.access_token;
    } catch(e) { localStorage.removeItem(LS_AUTH); return null; }
  },
  async signOut(){
    const t = await auth.token();
    localStorage.removeItem(LS_AUTH);
    if (t) { try { await call('/auth/v1/logout', {}, t); } catch(e){} }
  }
};

function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function el(tag, attrs, kids){
  const e = document.createElement(tag);
  for (const k in (attrs || {})) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'text') e.textContent = v; else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
  }
  (kids || []).forEach(c => c && e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c));
  return e;
}
function f1(x){ return x == null ? '' : Number(x).toFixed(1).replace('.', ','); }

window.QC = {CFG, badKey, DEPTS, DEPT, VISIBLE, WHO, SERVICE, FORMAT, FORMAT_NONE, BRANCH, SCALE, monthLabel, monthNow, rpc, auth, esc, el, f1};
})();
