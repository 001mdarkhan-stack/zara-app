(function(){
'use strict';
const CFG = window.OPROS_CONFIG || {};
const $ = id => document.getElementById(id);
const LS_DEV = 'zara-opros-device', LS_LAST = 'zara-opros-last';
const DAY = 24 * 3600 * 1000;

if (/(service_role|sb_secret_)/.test(CFG.SUPABASE_ANON_KEY || '') || /"role":"service_role"/.test(atobSafe((CFG.SUPABASE_ANON_KEY || '').split('.')[1]))) {
  document.body.innerHTML = '<p style="padding:24px">Ошибка настройки: в config.js секретный ключ. Нужен публичный (anon).</p>';
  return;
}
function atobSafe(s){ try { return atob((s || '').replace(/-/g,'+').replace(/_/g,'/')); } catch(e){ return ''; } }

const QUESTIONS = [
  {id:'q_speed',   title:'Куратор отвечает быстро?',                  lo:'Жду ответа днями',    hi:'Отвечает сразу'},
  {id:'q_docs',    title:'Помог с документами?',                      lo:'Разбирался сам',      hi:'Всё сделали вместе', skip:'Пока не было'},
  {id:'q_move',    title:'Помог с общежитием и встречей в Словакии?', lo:'Ничем не помог',      hi:'Всё организовал',    skip:'Пока не было'},
  {id:'q_clear',   title:'Объясняет понятно?',                        lo:'Ничего не понятно',   hi:'Всё ясно с первого раза'},
  {id:'q_overall', title:'Насколько вы довольны куратором?',          lo:'Совсем не доволен',   hi:'Очень доволен'},
  {id:'q_switch',  title:'Хотите сменить куратора?', choices:[['no','Нет, всё хорошо'],['maybe','Пока не знаю'],['yes','Да, хочу другого']]},
  {id:'improve',   title:'Что куратору стоит делать лучше?', text:true, ph:'Например: отвечать вечером, заранее напоминать про сроки'},
  {id:'extra',     title:'Что ещё хотите сказать Заре?', text:true, optional:true, ph:'Необязательно'}
];
const answers = {};

function rpc(name, body){
  return fetch(CFG.SUPABASE_URL + '/rest/v1/rpc/' + name, {
    method:'POST',
    headers:{'Content-Type':'application/json', apikey:CFG.SUPABASE_ANON_KEY, Authorization:'Bearer ' + CFG.SUPABASE_ANON_KEY},
    body: JSON.stringify(body || {})
  }).then(async r => { const t = await r.text(); let j; try { j = JSON.parse(t); } catch(e){ j = t; } if (!r.ok) throw Object.assign(new Error('http ' + r.status), {data:j}); return j; });
}

function deviceId(){
  let d = localStorage.getItem(LS_DEV);
  if (!d || d.length < 16) {
    d = (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2,'0')).join(''));
    localStorage.setItem(LS_DEV, d);
  }
  return d;
}

function el(tag, attrs, kids){
  const e = document.createElement(tag);
  for (const k in (attrs || {})) { if (k === 'text') e.textContent = attrs[k]; else if (k.startsWith('on')) e.addEventListener(k.slice(2), attrs[k]); else e.setAttribute(k, attrs[k]); }
  (kids || []).forEach(c => c && e.appendChild(c));
  return e;
}
function press(group, btn){ group.querySelectorAll('[aria-pressed]').forEach(b => b.setAttribute('aria-pressed', b === btn ? 'true' : 'false')); }

function renderQuestions(){
  const box = $('questions');
  QUESTIONS.forEach((q, i) => {
    const card = el('section', {class:'card', id:'c-' + q.id});
    card.appendChild(el('div', {class:'q-num', text:'ВОПРОС ' + (i + 2)}));
    card.appendChild(el('h2', {class:'q-title', id:'t-' + q.id, text:q.title}));
    if (q.choices) {
      const g = el('div', {class:'choices', role:'group', 'aria-labelledby':'t-' + q.id});
      q.choices.forEach(([v, label]) => {
        const b = el('button', {type:'button', class:'choice', 'aria-pressed':'false'}, [el('span', {class:'dot'}), el('span', {text:label})]);
        b.addEventListener('click', () => { answers[q.id] = v; press(g, b); card.classList.remove('missing'); });
        g.appendChild(b);
      });
      card.appendChild(g);
    } else if (q.text) {
      const ta = el('textarea', {id:'f-' + q.id, maxlength:'1000', placeholder:q.ph, 'aria-labelledby':'t-' + q.id});
      const cnt = el('div', {class:'count', text:'0 / 1000'});
      ta.addEventListener('input', () => { answers[q.id] = ta.value; cnt.textContent = ta.value.length + ' / 1000'; if (ta.value.trim()) card.classList.remove('missing'); });
      card.appendChild(ta); card.appendChild(cnt);
    } else {
      const g = el('div', {class:'scale', role:'group', 'aria-labelledby':'t-' + q.id});
      let skipBtn;
      for (let n = 1; n <= 5; n++) {
        const b = el('button', {type:'button', 'aria-pressed':'false', 'aria-label':n + ' из 5', text:String(n)});
        b.addEventListener('click', () => { answers[q.id] = n; press(g, b); if (skipBtn) skipBtn.setAttribute('aria-pressed','false'); card.classList.remove('missing'); });
        g.appendChild(b);
      }
      card.appendChild(g);
      card.appendChild(el('div', {class:'scale-ends'}, [el('span', {text:'1 — ' + q.lo}), el('span', {text:'5 — ' + q.hi})]));
      if (q.skip) {
        skipBtn = el('button', {type:'button', class:'chip', 'aria-pressed':'false', text:q.skip});
        skipBtn.addEventListener('click', () => { answers[q.id] = null; press(g, null); skipBtn.setAttribute('aria-pressed','true'); card.classList.remove('missing'); });
        card.appendChild(el('div', {class:'chip-row'}, [skipBtn]));
      }
    }
    box.appendChild(card);
  });
}

async function loadCurators(){
  const box = $('curators');
  let list = [];
  try { list = await rpc('feedback_curators'); if (!Array.isArray(list)) list = []; } catch(e) { list = []; }
  const other = $('curatorOther');
  const add = (key, name) => {
    const b = el('button', {type:'button', class:'chip', 'aria-pressed':'false', text:name});
    b.addEventListener('click', () => {
      answers.curator = key; press(box, b); $('c-curator').classList.remove('missing');
      other.classList.toggle('hidden', key !== '');
      if (key === '') other.focus();
    });
    box.appendChild(b);
  };
  list.forEach(c => add(c.key, c.name));
  add('', list.length ? 'Другой / не помню' : 'Написать имя');
}

function setWhatsApp(){
  const num = String(CFG.ZARA_WHATSAPP || '').replace(/\D/g, '');
  if (num.length < 10) return;
  $('waBtn').href = 'https://wa.me/' + num + '?text=' + encodeURIComponent(CFG.ZARA_WHATSAPP_TEXT || '');
  $('waBox').classList.remove('hidden');
}

function showDone(title, text){
  $('form').classList.add('hidden');
  $('done').classList.remove('hidden');
  if (title) $('doneTitle').textContent = title;
  if (text) $('doneText').textContent = text;
  window.scrollTo({top:0, behavior:'smooth'});
}

function validate(){
  const miss = [];
  if (!('curator' in answers)) miss.push('c-curator');
  QUESTIONS.forEach(q => {
    if (q.optional) return;
    if (q.text) { if (!(answers[q.id] || '').trim()) miss.push('c-' + q.id); return; }
    if (!(q.id in answers)) miss.push('c-' + q.id);
  });
  document.querySelectorAll('.missing').forEach(c => c.classList.remove('missing'));
  miss.forEach(id => $(id).classList.add('missing'));
  return miss;
}

async function submit(ev){
  ev.preventDefault();
  const err = $('err'); err.classList.add('hidden');
  const miss = validate();
  if (miss.length) {
    const n = miss.length, w = (n % 10 === 1 && n % 100 !== 11) ? 'вопрос' : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)) ? 'вопроса' : 'вопросов';
    err.textContent = n === 1 ? 'Ответьте ещё на 1 вопрос: он подсвечен.' : 'Ответьте ещё на ' + n + ' ' + w + ': они подсвечены.';
    err.classList.remove('hidden');
    $(miss[0]).scrollIntoView({behavior:'smooth', block:'center'});
    return;
  }
  const btn = $('send'); btn.disabled = true; btn.textContent = 'Отправляем…';
  const payload = {
    device: deviceId(),
    curator: answers.curator,
    curator_name: answers.curator === '' ? $('curatorOther').value.trim() : '',
    q_speed: answers.q_speed, q_docs: answers.q_docs, q_move: answers.q_move,
    q_clear: answers.q_clear, q_overall: answers.q_overall, q_switch: answers.q_switch,
    improve: (answers.improve || '').trim(), extra: (answers.extra || '').trim()
  };
  try {
    const res = await rpc('submit_curator_feedback', {p: payload});
    if (res === 'ok') { localStorage.setItem(LS_LAST, String(Date.now())); showDone(); return; }
    if (res === 'already') { localStorage.setItem(LS_LAST, String(Date.now())); showDone('Вы уже ответили сегодня', 'С одного телефона можно ответить раз в сутки. Спасибо, ваш ответ уже у Зары.'); return; }
    if (res === 'limit') throw new Error('limit');
    throw new Error('unknown');
  } catch(e) {
    err.textContent = e.message === 'limit'
      ? 'Сейчас слишком много ответов. Попробуйте через час.'
      : (navigator.onLine ? 'Не получилось отправить. Попробуйте ещё раз.' : 'Нет интернета. Проверьте связь и нажмите ещё раз.');
    err.classList.remove('hidden');
    btn.disabled = false; btn.textContent = 'Отправить анонимно';
  }
}

renderQuestions();
setWhatsApp();
const last = +localStorage.getItem(LS_LAST) || 0;
if (Date.now() - last < DAY) {
  showDone('Вы уже ответили сегодня', 'С одного телефона можно ответить раз в сутки. Спасибо, ваш ответ уже у Зары.');
}
loadCurators();
$('form').addEventListener('submit', submit);
})();
