/* Zara — кабинет ученика v2.
 * Статика + Supabase JS v2 (CDN). Роль определяется входом:
 *   куратор/админ — email + пароль; ученик — личная ссылка #invite=КОД (анонимный вход + claim_invite).
 * Режим ?demo=1 работает без сервера на localStorage (берёт старые данные демо zara-app-v1).
 */
(() => {
'use strict';

const CFG = window.ZARA_CONFIG || {};
const SB_JS = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js';
const DEMO = ['1','student','curator','admin'].includes(new URLSearchParams(location.search).get('demo'));
const MAX_FILE = 10 * 1024 * 1024;

/* ------------------------------------------------------------------ справочники */
// st — статусы этапов старого демо, нужны только для переноса данных zara-app-v1.
const TRACKS = {
  base:{name:'Поступление в университет', chip:'Базовый тариф', course:false,
    stages:[
      {t:'Договор подписан', st:'done'},
      {t:'Пакет документов', derive:'docs'},
      {t:'Апостиль и перевод', s:'оформляется в Алматы', st:'locked'},
      {t:'Нострификация аттестата', s:'делает агентство', st:'locked'},
      {t:'Подача в вузы', st:'locked'},
      {t:'Ответ вуза и приглашение', s:'срок зависит от вуза', st:'locked'},
      {t:'Виза и сборы', st:'locked'},
      {t:'Переезд и адаптация', s:'2 месяца сопровождения включены', st:'locked'}],
    docs:['passport','photo','diploma','birth','police','medical','motivation','consent','apostille']},
  course_almaty:{name:'Курс + поступление, Алматы', chip:'Курс + поступление, Алматы', course:true,
    stages:[
      {t:'Договор подписан', st:'done'},
      {t:'Пакет документов', derive:'docs'},
      {t:'Курс словацкого', s:'8 месяцев, группа в Алматы', st:'progress'},
      {t:'Экзамен на уровень B2', s:'6 июня', st:'locked'},
      {t:'Нострификация аттестата', s:'делает агентство', st:'locked'},
      {t:'Подача в вузы', st:'locked'},
      {t:'Виза и сборы', st:'locked'},
      {t:'Переезд и адаптация', s:'2 месяца сопровождения включены', st:'locked'}],
    docs:['passport','photo','diploma','birth','police','medical','motivation','consent','apostille']},
  med_trencin:{name:'Медицина, Тренчин', chip:'Медицина, Тренчин, очно', course:true,
    stages:[
      {t:'Договор подписан', st:'done'},
      {t:'Документы, включая медицинские', derive:'docs'},
      {t:'Курс в Тренчине', s:'словацкий, биология, химия', st:'progress'},
      {t:'Пробный экзамен', s:'20 марта', st:'locked'},
      {t:'Вступительный экзамен в вуз', s:'6 июня, Univerzita Komenského', st:'locked'},
      {t:'Результат и подача документов', st:'locked'},
      {t:'Приглашение и виза', st:'locked'},
      {t:'Переезд и адаптация', s:'2 месяца сопровождения включены', st:'locked'}],
    docs:['passport','photo','diploma','birth','police','medical','motivation','consent','apostille','biochem','vacc','fluoro']}
};
const DOCS = {
  passport:{n:'Загранпаспорт', req:['Разворот с фото целиком, все четыре угла в кадре','Без бликов на ламинате','PDF или JPG, до 10 МБ']},
  photo:{n:'Фото 3,5 × 4,5', req:['Белый фон, без головного убора','Лицо занимает 70–80% кадра','JPG или PNG']},
  diploma:{n:'Аттестат', req:['Обе стороны, включая приложение с оценками','Печать школы читается','PDF одним файлом']},
  apostille:{n:'Апостиль на аттестат', req:['Апостиль попадает в кадр целиком','Виден номер и дата выдачи','Ставится в Министерстве образования РК']},
  birth:{n:'Свидетельство о рождении', req:['Скан целиком, без обрезанных краёв','PDF или JPG']},
  police:{n:'Справка о несудимости', req:['Действительна 3 месяца с даты выдачи','Скан цветной']},
  medical:{n:'Медицинская справка', req:['Форма 086-У','Печать и подпись врача читаются']},
  motivation:{n:'Мотивационное письмо', req:['На словацком или английском','Одна страница','PDF']},
  consent:{n:'Согласие родителей', req:['Обязательно, если на дату подачи нет 18 лет','Нотариально заверенное']},
  biochem:{n:'Оценки по биологии и химии', req:['За 10 и 11 класс','Заверены школой']},
  vacc:{n:'Сертификат о вакцинации', req:['Полный список прививок','Печать поликлиники']},
  fluoro:{n:'Заключение флюорографии', req:['Не старше 12 месяцев','С описанием врача']},
  // документы из таблицы кураторов: у ученика появляются, только когда куратор их отметил
  parent_passport:{n:'Паспорт родителя', req:['Разворот с фото целиком','Без бликов','PDF или JPG, до 10 МБ']},
  cv:{n:'CV (резюме)', req:['На словацком или английском','PDF']},
  grades:{n:'Табель с оценками', req:['Печать школы читается','PDF одним файлом']},
  poa:{n:'Доверенность', req:['Нотариально заверенная','Скан целиком']},
  grades_tr:{n:'Перевод оценок', req:['Делает агентство']},
  diploma_tr:{n:'Перевод аттестата', req:['Делает агентство']},
  nostrification:{n:'Нострификация', req:['Делает агентство']}
};
const EXTRA_DOCS = ['parent_passport','cv','grades','poa'], AGENCY_DOCS = ['grades_tr','diploma_tr','nostrification'];
const REASONS = [
  'Апостиль обрезан по нижнему краю, не видно номер и дату. Пересканируйте весь лист целиком',
  'Скан нечитаемый: блики по центру страницы. Снимите при рассеянном свете',
  'Не хватает второй страницы с оценками. Загрузите документ полностью'
];
const FEED = window.ZARA_FEED || {unis:[], articles:[], useful:{}};
// Вузы — из ленты (тексты сайта Zara). Ключ = students.university.
const UNI = Object.fromEntries((FEED.unis||[]).map(u => [u.id, {n:u.short||u.name, city:u.city}]));
const ADAPT_DEFAULT = [
  {t:'Заселение в общежитие', s:'куратор встретит и заселит', st:'todo'},
  {t:'Регистрация в полиции', s:'три рабочих дня с даты въезда', st:'todo'},
  {t:'Медицинская страховка', s:'оформляет агентство', st:'todo'},
  {t:'Банковский счёт', s:'нужен для стипендии', st:'todo'},
  {t:'Транспортная карта и ISIC', s:'после регистрации', st:'todo'}
];
const NUMCLASS = {done:'done',student:'now',bad:'bad',progress:'now',agency:'',locked:'',external:''};
const ROWCLASS = {student:' on',bad:' warn',progress:' on'};
const STLABEL = {done:'Готово',student:'Ждём ученика',agency:'Ждём агентство',progress:'Идёт',bad:'Вернули документ',locked:'Ещё не начат',external:'Ждём третью сторону'};
const STAGE_STATUSES = ['progress','student','agency','external','done'];
const DOCSTATE = {accepted:{c:'done',l:'принято'},review:{c:'',l:'на проверке'},returned:{c:'bad',l:'вернули на переделку'},missing:{c:'now',l:'ждём файл'}};
const ROLE_LABEL = {admin:'админ', curator:'куратор', student:'ученик'};
const TABS = [['home','Главная'],['unis','Вузы'],['path','Мой путь'],['me','Профиль']];
const TAB_ICO = {
  home:'<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>',
  unis:'<path d="M2 9 12 4l10 5-10 5L2 9Z"/><path d="M6 11v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5"/><path d="M22 9v6"/>',
  path:'<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h8.5a3.5 3.5 0 0 0 0-7h-9a3.5 3.5 0 0 1 0-7H16"/>',
  me:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>'
};
const tabIco = k => `<svg class="tabico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TAB_ICO[k]}</svg>`;
const TAB_OF = {home:'home', article:'home', news:'home', useful:'home', unis:'unis', unidetail:'unis', path:'path', docs:'path', doc:'path', uni:'path', lessons:'path', adapt:'path', me:'me'};
const PATH_SUB = [['path','Этапы'],['docs','Документы'],['uni','Мой вуз'],['lessons','Словацкий']];

/* ------------------------------------------------------------------ утилиты */
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function toast(msg, ms){ const t=$('toast'); t.textContent=msg; t.hidden=false; clearTimeout(t._h); t._h=setTimeout(()=>{ t.hidden=true; }, ms||2800); }
function plural(n, a, b, c){ const m10=n%10, m100=n%100; return n+' '+(m10===1&&m100!==11?a:(m10>=2&&m10<=4&&(m100<12||m100>14)?b:c)); }
function parseDate(d){ if(!d) return null; const [y,m,dd]=String(d).slice(0,10).split('-').map(Number); return new Date(y, m-1, dd); }
function fmtDate(d){ const x=parseDate(d); return x ? x.toLocaleDateString('ru-RU',{day:'numeric',month:'long'}) : ''; }
function daysLeft(d){ const x=parseDate(d); if(!x) return null; const t=new Date(); t.setHours(0,0,0,0); return Math.round((x-t)/864e5); }
function fmtWhen(iso){ if(!iso) return ''; const d=new Date(iso); if(isNaN(d)) return ''; return d.toLocaleString('ru-RU',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}); }
function isoDay(offset){ const d=new Date(); d.setDate(d.getDate()+offset); return d.toISOString().slice(0,10); }
function shortName(full){ return String(full||'').trim().split(/\s+/)[0] || 'Ученик'; }
function normPhone(p){ let d=String(p||'').replace(/\D/g,''); if(d.length===11 && d[0]==='8') d='7'+d.slice(1); if(d.length===10 && d[0]==='7') d='7'+d; return d; }
function randomCode(n){ const a='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789', b=new Uint8Array(n); crypto.getRandomValues(b); return Array.from(b, x=>a[x%a.length]).join(''); }
function inviteLink(code){ return location.origin + location.pathname.replace(/[^/]*$/, '') + 'index.html#invite=' + encodeURIComponent(code); }
function waLink(phone, name, link){
  const text = `Здравствуйте, ${shortName(name)}! Это Zara Agency. Ваш личный кабинет: ${link}\nОткройте ссылку на телефоне, пароль не нужен. Ссылка одноразовая: после первого входа кабинет запомнит вас.`;
  const p = normPhone(phone);
  return 'https://wa.me/' + p + '?text=' + encodeURIComponent(text);
}
async function copyText(s){
  try{ await navigator.clipboard.writeText(s); return true; }catch(e){
    const ta=document.createElement('textarea'); ta.value=s; ta.setAttribute('readonly',''); ta.style.position='fixed'; ta.style.opacity='0';
    document.body.appendChild(ta); ta.select(); let ok=false; try{ ok=document.execCommand('copy'); }catch(_){} ta.remove(); return ok;
  }
}
function loadScript(src){ return new Promise((res, rej) => { if(window.supabase && window.supabase.createClient) return res(); const s=document.createElement('script'); s.src=src; s.async=true; s.onload=()=>res(); s.onerror=()=>rej(new Error('script')); document.head.appendChild(s); }); }
function errText(e){
  const m = String((e && (e.message || e.error_description)) || e || '');
  if (/invite_invalid/.test(m)) return 'Ссылка уже использована или устарела. Попросите куратора прислать новую.';
  if (/staff_account/.test(m)) return 'Это аккаунт сотрудника, к ученику его не привязать.';
  if (/already_accepted/.test(m)) return 'Документ уже принят, менять его не нужно.';
  if (/return_reason_required/.test(m)) return 'Напишите, что исправить.';
  if (/user_not_found/.test(m)) return 'Сотрудник с таким email не найден. Сначала он должен сам зарегистрироваться: кнопка «Регистрация для сотрудников» на экране входа.';
  if (/forbidden|row-level security|permission denied/i.test(m)) return 'У вас нет доступа к этому действию.';
  if (/Invalid login credentials/i.test(m)) return 'Неверный email или пароль.';
  if (/Email not confirmed/i.test(m)) return 'Админ ещё не подтвердил вашу заявку. Когда подтвердит, войдите с этим email и паролем.';
  if (/already registered|already been registered|user_already_exists/i.test(m)) return 'Этот email уже зарегистрирован. Войдите с ним. Забыли пароль? Напишите админу.';
  if (/Password should be|weak_password|at least \d+ characters/i.test(m)) return 'Пароль слишком простой: нужно не меньше 8 символов, буквы и цифры.';
  if (/not authorized|sending (confirmation|email)|smtp|email rate limit/i.test(m)) return 'Не получилось отправить письмо. Напишите админу, он подтвердит вас вручную.';
  if (/Unable to validate email|invalid format|email_address_invalid/i.test(m)) return 'Проверьте email: похоже, в нём опечатка.';
  if (/request_not_found/.test(m)) return 'Заявка не найдена. Возможно, её уже обработали. Обновите страницу.';
  if (/already_staff/.test(m)) return 'Этот человек уже в команде.';
  if (/amo_user_not_found/.test(m)) return 'Такого сотрудника нет в amo. Выберите другого.';
  if (/anonymous/i.test(m) && /disabled|not enabled/i.test(m)) return 'Вход по ссылке выключен в настройках сервера. Напишите куратору.';
  if (/student_staff|student_private|applications|course_format|life_status|cohort|xls_no/.test(m) && /column|schema cache|relation|does not exist/i.test(m)) return 'Сервер ещё не обновлён под новый список. Напишите админу.';
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Нет связи с сервером. Проверьте интернет.';
  if (/mime type|not supported/i.test(m)) return 'Такой файл не подойдёт. Нужен PDF, JPG или PNG.';
  if (/exceeded the maximum|too large|Payload too large/i.test(m)) return 'Файл больше 10 МБ. Выберите файл поменьше.';
  if (/[а-яё]/i.test(m)) return m;
  if (m) console.warn('Zara:', m);
  return 'Что-то пошло не так. Попробуйте ещё раз.';
}

/* ------------------------------------------------------------------ сжатие фото */
function loadImg(file){ return new Promise((res, rej) => { const u=URL.createObjectURL(file), i=new Image(); i.onload=()=>{ URL.revokeObjectURL(u); res(i); }; i.onerror=e=>{ URL.revokeObjectURL(u); rej(e); }; i.src=u; }); }
async function compressImage(file, max){
  max = max || 1600;
  if (!/^image\/(jpeg|jpg|png|webp|heic|heif)$/i.test(file.type)) return file;
  try{
    const img = await loadImg(file);
    const w = img.naturalWidth, h = img.naturalHeight; if(!w || !h) return file;
    const k = Math.min(1, max / Math.max(w, h));
    if (k === 1 && file.type === 'image/jpeg' && file.size < 1.5e6) return file;
    const c = document.createElement('canvas'); c.width = Math.round(w*k); c.height = Math.round(h*k);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
    if (!blob || (blob.size >= file.size && file.type === 'image/jpeg')) return file;
    return new File([blob], (file.name || 'photo').replace(/\.[^.]+$/, '') + '.jpg', {type:'image/jpeg'});
  }catch(e){ return file; }
}

/* ------------------------------------------------------------------ модель */
// Нормализованный ученик: {id, full_name, short, phone, curator_id, curator_name, stage, stage_status, university, program,
//   docs_deadline, extra, activated, docs:{type:{id,status,reason,file_path,updated_at}}}
const ctx = { role:null, me:null, students:[], staff:[], lastInvite:null, amoStatuses:[], requests:[], amoUsers:[] };
// amoCRM: воронка кураторов «Операционный отдел». Этапы берутся из amo_statuses (их меняют кураторы в amo).
const AMO = {domain:'slovakschoolzara.amocrm.ru', pipeline:11233474, skip:[88121754, 143], won:142, lost:143};
const amoLeadUrl = id => `https://${AMO.domain}/leads/detail/${encodeURIComponent(id)}`;
const isDocsStage = name => /документ/i.test(String(name||''));
// Путь из amo: только если у ученика есть сделка, она в воронке и этапы уже загружены.
function amoPath(st){
  if (!st.amo_lead_id || st.amo_left_at || !ctx.amoStatuses.length) return null;
  const list = ctx.amoStatuses.filter(s => Number(s.pipeline_id) === AMO.pipeline && !AMO.skip.includes(Number(s.status_id)))
    .sort((a,b) => a.sort - b.sort);
  if (!list.length) return null;
  const cur = ctx.amoStatuses.find(s => Number(s.status_id) === Number(st.amo_status_id));
  return {list, cur:cur || null, curId:Number(st.amo_status_id), curSort: cur ? cur.sort : -Infinity};
}
const state = { screen:'home', doc:null, uni:null, art:null, sid:null, peek:false, view:'list', card:null };

const track = st => TRACKS[st.program] || TRACKS.base;
const docList = st => track(st).docs.concat(EXTRA_DOCS.filter(k => st.docs[k] && !track(st).docs.includes(k)),
  AGENCY_DOCS.filter(k => st.docs[k] && st.docs[k].status !== 'missing'));   // то, что делает агентство, ученику как долг не показываем
const dstat = (st, k) => (st.docs[k] && st.docs[k].status) || 'missing';
function counts(st){
  const all = docList(st), s = k => dstat(st, k);
  return {total:all.length, ok:all.filter(k=>s(k)==='accepted').length, review:all.filter(k=>s(k)==='review').length,
    bad:all.filter(k=>s(k)==='returned').length, todo:all.filter(k=>s(k)==='missing').length};
}
function docsStage(st, o){
  const c = counts(st);
  o.st = c.ok===c.total ? 'done' : (c.bad ? 'bad' : (c.todo ? 'student' : 'agency'));
  o.s = c.ok===c.total ? 'все документы приняты' : c.bad ? 'документ вернули на переделку' : c.todo ? `принято ${c.ok} из ${c.total}` : 'куратор проверяет загруженное';
  return o;
}
function stages(st){
  const ap = amoPath(st);
  if (ap){
    const won = ap.curId === AMO.won;
    return ap.list.map(s => {
      const id = Number(s.status_id), o = {t: id === AMO.won ? 'Готово' : s.name, amo:true, cur: id === ap.curId};
      if (isDocsStage(s.name)){ o.derive = 'docs'; return docsStage(st, o); }
      if (won || s.sort < ap.curSort) o.st = 'done';
      else if (id === ap.curId) o.st = 'progress';
      else o.st = 'locked';
      return o;
    });
  }
  return track(st).stages.map((s, i) => {
    const o = {t:s.t, s:s.s, derive:s.derive};
    if (s.derive === 'docs') docsStage(st, o);
    else if (i < st.stage) o.st = 'done';
    else if (i === st.stage) o.st = st.stage_status || 'progress';
    else o.st = 'locked';
    return o;
  });
}
function firstTodo(st){ const all=docList(st); return all.find(k=>dstat(st,k)==='returned') || all.find(k=>dstat(st,k)==='missing') || null; }
const S = () => ctx.students.find(s => s.id === state.sid) || ctx.students[0] || null;
const isStaff = () => ctx.role === 'curator' || ctx.role === 'admin';
function deadlineText(st){
  if (!st.docs_deadline) return '';
  const d = daysLeft(st.docs_deadline);
  return `Сдать до ${fmtDate(st.docs_deadline)}, ` + (d > 0 ? 'осталось ' + plural(d,'день','дня','дней') : d === 0 ? 'сегодня последний день' : 'срок прошёл');
}

/* ------------------------------------------------------------------ иконки и общие детали (редизайн 27.11) */
const IC = {
  chev:'<path d="m9 6 6 6-6 6"/>', back:'<path d="m15 6-6 6 6 6"/>', check:'<path d="m5 12.5 4.5 4.5L19 7"/>',
  lock:'<rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  alert:'<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5"/><path d="M12 16.5h.01"/>',
  doc:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/>',
  upload:'<path d="M12 15V4"/><path d="m7 9 5-5 5 5"/><path d="M5 20h14"/>',
  camera:'<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13.5" r="3.5"/>',
  eye:'<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  pin:'<path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12Z"/><circle cx="12" cy="9" r="2.5"/>',
  star:'<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z"/>',
  lang:'<path d="M4 5h9"/><path d="M8.5 3v2"/><path d="M11 5c-1 4-3.5 7-7 9"/><path d="M6 9c1.2 2 3 3.6 5 4.5"/><path d="m13 21 4-9 4 9"/><path d="M14.5 18h5"/>',
  passport:'<rect x="5" y="3" width="14" height="18" rx="2"/><circle cx="12" cy="10" r="3"/><path d="M9 16.5h6"/>',
  work:'<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/><path d="M3 12.5h18"/>',
  chat:'<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z"/>',
  gear:'<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9 7 7M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/>',
  cal:'<rect x="3" y="5" width="18" height="16" rx="2.5"/><path d="M3 10h18"/><path d="M8 3v4M16 3v4"/>',
  fire:'<path d="M12 22c4 0 7-2.7 7-6.6 0-3.9-3-6.4-4.4-9.4-.9 2-2 3-3.6 3.6C11 6.6 10 4.4 8 2.5 8 7 5 9.6 5 15.4 5 19.3 8 22 12 22Z"/>',
  plane:'<path d="M10.5 13.5 3 11l18-8-8 18-2.5-7.5Z"/>',
  user:'<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-7 8-7s8 3 8 7"/>',
  book:'<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2V5Z"/><path d="M4 19a2 2 0 0 1 2-2h13"/>',
  photo:'<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="m21 16-5-5-9 8"/>'
};
const ic = (k, cls) => `<svg class="ic ${cls||''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k]||TAB_ICO[k]||''}</svg>`;
const initials = n => String(n||'').trim().split(/\s+/).slice(0,2).map(w => w[0]||'').join('').toUpperCase() || 'Z';
function ring(pct, cls){
  const p = Math.max(0, Math.min(100, pct||0));
  return `<span class="ring ${cls||''}" role="img" aria-label="${p}%"><svg viewBox="0 0 36 36" aria-hidden="true"><circle class="rb" cx="18" cy="18" r="15.5"/><circle class="rf" cx="18" cy="18" r="15.5" pathLength="100" stroke-dasharray="${p} 100"/></svg><b>${p}<small>%</small></b></span>`;
}
const backBtn = (to, label) => `<button class="back" data-go="${to}">${ic('back')}<span>${esc(label)}</span></button>`;
const sec = (title, more) => `<div class="sec"><h3>${esc(title)}</h3>${more||''}</div>`;
const emptyBox = (icon, title, text, extra) => `<div class="emptyc"><span class="eb">${ic(icon)}</span><b>${esc(title)}</b><span>${text}</span>${extra||''}</div>`;
// статус этапа → кружок на таймлайне
function stDot(s, i){
  if (s.st === 'done') return ic('check');
  if (s.st === 'bad') return ic('alert');
  if (s.st === 'locked') return ic('lock', 'sm');
  if (s.st === 'agency' || s.st === 'external') return ic('clock', 'sm');
  return String(i + 1);
}
// статус документа → цветная плашка
const DOCPILL = {accepted:['ok','check','Принято'], review:['rev','clock','На проверке'], returned:['bad','alert','Переделать'], missing:['wait','upload','Ждём файл']};
const docPill = s => { const p = DOCPILL[s] || DOCPILL.missing; return `<span class="pill p-${p[0]}">${ic(p[1])}${p[2]}</span>`; };

/* ------------------------------------------------------------------ экраны ученика */
function scPath(st){
  const c=counts(st), ss=stages(st), pct=Math.round(c.ok/c.total*100), todo=firstTodo(st), x=st.extra||{};
  const badKey = docList(st).find(k=>dstat(st,k)==='returned');
  let turn;
  if (badKey){
    turn=`<div class="turn"><div class="eyebrow">${ic('alert')}Вернули на переделку</div><h3>${esc(DOCS[badKey].n)}</h3><p>${esc(st.docs[badKey].reason||'')}</p>
      <button class="btn" data-go="doc" data-doc="${badKey}">${ic('upload')}Загрузить новую версию</button></div>`;
  } else if (todo){
    turn=`<div class="turn"><div class="eyebrow">${ic('upload')}Ваш ход</div><h3>${esc(DOCS[todo].n)}</h3><p>${esc(deadlineText(st) || 'Куратор проверит за два рабочих дня')}</p>
      <button class="btn" data-go="doc" data-doc="${todo}">${ic('upload')}Загрузить файл</button></div>`;
  } else if (c.review){
    turn=`<div class="turn calm"><div class="eyebrow">${ic('clock')}Ход куратора</div><h3>Проверяем ${plural(c.review,'документ','документа','документов')}</h3><p>Обычно два рабочих дня. От вас ничего не нужно</p></div>`;
  } else {
    turn=`<div class="turn quiet"><div class="eyebrow">${ic('check')}Без изменений</div><h3>Все документы приняты</h3><p>${esc(x.checked ? x.checked+'. ' : '')}Следующий шаг за агентством</p></div>`;
  }
  return `<div class="hero"><div class="hero-row">${ring(pct,'lg')}<div class="hero-tx"><div class="who">${esc(st.short)}, поток ${esc(x.cohort||'2027')}</div>
      <b class="h-t">${c.ok<c.total?'Собираем документы':'Документы собраны'}</b>
      <p class="cap">${c.ok<c.total?`принято ${c.ok} из ${c.total}, осталось ${c.total-c.ok}`:'куратор принял все'}</p></div></div>
      <span class="track">${ic('unis')}${esc(track(st).chip)}</span></div>
    ${installHint()}${turn}
    ${sec('Путь в вуз', `<span class="cnt">${ss.filter(s=>s.st==='done').length} из ${ss.length}</span>`)}
    <div class="tl">${ss.map((s,i)=>{
      const go = s.derive==='docs' ? 'data-go="docs"' : (i===ss.length-1&&!s.amo ? 'data-go="adapt"' : '');
      const stat = ['locked','agency','external'].includes(s.st) && !go;
      return `<button class="tl-item st-${s.st}${stat?' static':''}" ${go}>
        <span class="tl-dot">${stDot(s,i)}</span>
        <span class="rt"><b>${esc(s.t)}</b><span class="tl-s">${esc(s.s||STLABEL[s.st])}</span></span>${go?ic('chev','chev'):''}
      </button>`;}).join('')}</div>`;
}
function scDocs(st){
  const all=docList(st), c=counts(st), pct=Math.round(c.ok/c.total*100); let i=0;
  const group=(title,keys)=>keys.length?`${sec(title, `<span class="cnt">${keys.length}</span>`)}<div class="list">${keys.map(k=>{
    const s=dstat(st,k); i++;
    return `<button class="drow d-${s}" data-go="doc" data-doc="${k}"><span class="dic">${ic('doc')}</span>
      <span class="rt"><b>${esc(DOCS[k].n)}</b>${docPill(s)}</span>${ic('chev','chev')}</button>`;}).join('')}</div>`:'';
  const by = s => all.filter(k=>dstat(st,k)===s);
  return `<h2 class="sc">Документы</h2>
    <div class="docsum"><div class="ds-top"><div><b class="ds-n">${c.ok}<span> из ${c.total}</span></b><span class="ds-l">принято куратором</span></div>${ring(pct,'md')}</div>
      <div class="segbar" aria-hidden="true">${all.map(k=>`<i class="s-${dstat(st,k)}"></i>`).join('')}</div>
      <div class="legend">${c.bad?`<span><i class="s-returned"></i>переделать ${c.bad}</span>`:''}${c.todo?`<span><i class="s-missing"></i>ждём ${c.todo}</span>`:''}${c.review?`<span><i class="s-review"></i>на проверке ${c.review}</span>`:''}<span><i class="s-accepted"></i>принято ${c.ok}</span></div>
      ${st.docs_deadline?`<p class="ds-dl">${ic('cal')}${esc(deadlineText(st))}</p>`:''}</div>
    ${group('Вернули на переделку',by('returned'))}${group('Ждём от вас',by('missing'))}
    ${group('На проверке',by('review'))}${group('Принято',by('accepted'))}`;
}
function scDoc(st){
  const k=state.doc, d=DOCS[k], s=dstat(st,k), rec=st.docs[k]||{};
  const dl = st.docs_deadline ? deadlineText(st).replace(/^Дедлайн /,'До ') : 'Ждём файл';
  const chip={accepted:`<span class="pill p-ok">${ic('check')}Куратор принял</span>`,review:`<span class="pill p-rev">${ic('clock')}На проверке</span>`,
    returned:`<span class="pill p-bad">${ic('alert')}Вернули на переделку</span>`,missing:`<span class="pill p-wait">${ic('cal')}${esc(dl)}</span>`}[s];
  const reason=s==='returned'?`<div class="turn"><div class="eyebrow">${ic('alert')}Что не так</div><h3 style="font-size:17px;line-height:1.35">${esc(rec.reason||'')}</h3><p>Куратор${st.curator_name?' '+esc(st.curator_name):''}</p></div>`:'';
  const todo = s==='missing'||s==='returned';
  const sample='';
  const reqs=todo?`<div class="checks">${d.req.map(r=>`<div class="ck">${ic('check')}<span>${esc(r)}</span></div>`).join('')}</div>`:'';
  const act=s==='missing'?`<button class="btn" data-upload="${k}">${ic('upload')}Загрузить файл</button><button class="btn line" data-upload="${k}" data-cam="1">${ic('camera')}Сфотографировать</button>`
    :s==='returned'?`<button class="btn" data-upload="${k}">${ic('upload')}Загрузить новую версию</button><button class="btn line" data-upload="${k}" data-cam="1">${ic('camera')}Сфотографировать</button>`
    :s==='review'?`<button class="btn" disabled>${ic('clock')}Файл у куратора</button>`:'';
  const view = (rec.file_path || (DEMO && demoFiles[st.id+'|'+k])) && (s==='review'||s==='accepted') ? `<button class="btn line" data-view="${esc(st.id+'|'+k)}">${ic('eye')}Открыть загруженный файл</button>` : '';
  const note=s==='returned'?'Предыдущая версия сохраняется у куратора.':s==='review'?'Куратор проверит за два рабочих дня.'
    :s==='accepted'?'Документ принят. Менять его больше не нужно.':'Куратор проверит за два рабочих дня. Если что-то не так, вернёт и напишет, что поправить.';
  return `${backBtn('docs','Документы')}<div class="dochead"><span class="dic big d-${s}">${ic('doc')}</span><div><h2 class="sc">${esc(d.n)}</h2>${chip}</div></div>${reason}${sample}${reqs}<div class="acts">${act}${view}</div><p class="note">${note}</p>`;
}
function scUni(st){
  const u=(FEED.unis||[]).find(x=>x.id===st.university), x=st.extra||{};
  if (!u) return `<h2 class="sc">Мой вуз</h2>
    ${emptyBox('cap','Вуз ещё не выбран','Куратор подберёт вуз вместе с вами. А пока посмотрите вузы Словакии.', `<button class="btn line" data-go="unis">Смотреть вузы</button>`)}`;
  return `<h2 class="sc">${esc(u.short||u.name)}</h2><p class="sub">${ic('pin','sm')}${esc(u.city||'')}</p>
    <div class="turn calm"><div class="eyebrow">${ic('doc')}Подача в вуз</div><h3>${esc(x.uni_app||'Документы в вуз ещё не подали')}</h3><p>${esc(x.uni_note||'Куратор обновит статус здесь')}${x.checked?', '+esc(x.checked):''}</p></div>
    ${uniCard(u, true)}`;
}
function scLessons(st){
  const g=(st.extra||{}).group, x=st.extra||{};
  if (!track(st).course) return `<h2 class="sc">Словацкий</h2>${emptyBox('lang','Курс не входит в ваш тариф','Хотите добавить курс? Напишите куратору, он подключит группу.')}`;
  if (!g) return `<h2 class="sc">Словацкий</h2>${emptyBox('lang','Группа ещё не назначена','Курс входит в тариф. Как только куратор добавит вас в группу, здесь появятся преподаватель и расписание.')}`;
  const lessons = Array.isArray(x.lessons) ? x.lessons : [];
  return `<h2 class="sc">Словацкий</h2><p class="sub">Группа ${esc(g.n)}${g.teacher?', '+esc(g.teacher):''}</p>
    <div class="grid2"><div class="stat"><span class="ti t-brand">${ic('lang')}</span><div class="n">${esc(g.lvl||'-')}</div><div class="l">Уровень сейчас</div></div><div class="stat"><span class="ti t-pop">${ic('fire')}</span><div class="n">${esc(g.streak!=null?g.streak:'-')}</div><div class="l">Дней подряд</div></div></div>
    ${x.next?`<div class="turn calm"><div class="eyebrow">${ic('cal')}${esc(x.next.when||'')}</div><h3>${esc(x.next.title||'')}</h3><p>${esc(x.next.note||g.fmt||'')}</p></div>`:''}
    ${sec(x.month||'Расписание', g.att?`<span class="cnt">посещено ${esc(g.att)}</span>`:'')}
    ${lessons.length?`<div class="list">${lessons.map(l=>`<div class="row static"><span class="datebox"><b>${esc(l[0])}</b><span>${esc(l[1])}</span></span><span class="rt"><b>${esc(l[2])}</b><span>${esc(l[3])}</span></span></div>`).join('')}</div>`
      :emptyBox('cal','Расписание появится здесь','Куратор добавит занятия группы.')}`;
}
function scAdapt(st){
  const x=st.extra||{};
  if (!x.arrived) return `${backBtn('path','Путь')}<h2 class="sc">Адаптация в Словакии</h2>
    ${emptyBox('plane','Откроется после приезда','Два месяца сопровождения включены в тариф. Список дел появится, когда куратор отметит дату въезда.')}`;
  const list = Array.isArray(x.adapt) ? x.adapt : ADAPT_DEFAULT;
  const al = x.adapt_alert || {title:'Регистрация в полиции по делам иностранцев', text:'Три рабочих дня с даты въезда. Куратор поможет записаться'};
  const city = (UNI[st.university]||{}).city;
  return `${backBtn('path','Путь')}<h2 class="sc">Адаптация в Словакии</h2><p class="sub">${esc(x.support_note||'Сопровождение включено, два месяца')}</p>
    <div class="turn"><div class="eyebrow">${ic('alert')}Срочно</div><h3>${esc(al.title)}</h3><p>${esc(al.text)}</p></div>
    ${sec('Первые недели')}
    <div class="tl">${list.map((a,i)=>{ const s = a.st==='done'?'done':a.st==='now'?'bad':'locked';
      return `<div class="tl-item static st-${s}"><span class="tl-dot">${s==='done'?ic('check'):s==='bad'?ic('alert'):i+1}</span><span class="rt"><b>${esc(a.t)}</b><span class="tl-s">${esc(a.s)}</span></span></div>`;}).join('')}</div>
    <div class="group"><div class="mrow static"><span class="mi t-brand">${ic('chat')}</span><span class="rt"><b>Куратор${city?' в '+esc(city==='Банска-Бистрица'?'Банска-Бистрице':city==='Братислава'?'Братиславе':city):''}</b><span>отвечает до 20:00 по местному времени</span></span></div></div>`;
}

/* ------------------------------------------------------------------ лента: главная, вузы, статьи, профиль */
const FREE = () => ((FEED.useful||{}).free||{}).d || '';
function uniPh(u, cls){
  const p = (u.photos||[])[0];
  return p ? `<img class="ph ${cls||''}" src="${esc(p)}" alt="" loading="lazy">`
    : `<div class="ph ph-none ${cls||''}" aria-hidden="true"><span>${esc((u.short||u.name).split(' ').filter(w=>w.length>3).map(w=>w[0]).slice(0,3).join(''))}</span></div>`;
}
function uniCard(u, wide){
  return `<button class="ucard${wide?' wide':''}" data-go="unidetail" data-uni="${esc(u.id)}">${uniPh(u)}<span class="ushade"></span>
    <span class="ub"><i class="free">${ic('star')}Бесплатно на словацком</i><b>${esc(u.short||u.name)}</b><span>${ic('pin')}${esc(u.city||'')}</span></span></button>`;
}
function artCard(a){
  return `<button class="acard" data-go="article" data-art="${esc(a.id)}"><img src="${esc(a.img)}" alt="" loading="lazy">
    <span class="at"><small>${esc(a.date)}</small><b>${esc(a.title)}</b></span>${ic('chev','chev')}</button>`;
}
function curStage(st){ const ss = stages(st); return ss.find(s => s.cur) || ss[Math.min(st.stage||0, ss.length-1)] || {t:''}; }
function scHome(st){
  const c = counts(st), cur = curStage(st), arts = (FEED.articles||[]), pct = Math.round(c.ok/c.total*100), total = stages(st).length;
  const tiles = [['Бесплатно','учёба в госвузах на словацком','star','mint'],['B1–B2','нужный уровень словацкого','lang','brand'],['30–60 дней','рассмотрение ВНЖ','passport','amber'],['20 ч','работы в неделю во время учёбы','work','pop']];
  return `<div class="greet"><div><p class="hello">Привет, ${esc(st.short)}</p><h2 class="sc big">Учёба в Словакии</h2></div>
      <button class="avatar" data-go="me" aria-label="Профиль">${esc(initials(st.full_name))}</button></div>
    <button class="stagecard" data-go="path">
      <span class="sc-top"><span>Мой этап: ${Math.max(1,(st.stage||0)+1)} из ${total}</span>${ic('chev')}</span>
      <span class="sc-main">${ring(pct)}<span class="sc-tx"><b>${esc(cur.t)}</b><span>Документы: принято ${c.ok} из ${c.total}</span></span></span>
      ${c.bad?`<span class="sc-alert">${ic('alert')}${plural(c.bad,'документ','документа','документов')} вернули на переделку</span>`:''}
    </button>
    ${installHint()}
    ${sec('Вузы Словакии', `<button class="more" data-go="unis">Все</button>`)}
    <div class="hscroll">${(FEED.unis||[]).map(u => uniCard(u)).join('')}</div>
    ${sec('Полезное', `<button class="more" data-go="useful">Подробнее</button>`)}
    <div class="tiles">${tiles.map(([n,l,i,t]) => `<button class="tile" data-go="useful"><span class="ti t-${t}">${ic(i)}</span><b>${esc(n)}</b><span>${esc(l)}</span></button>`).join('')}</div>
    ${sec('Новости и статьи', arts.length>6?`<button class="more" data-go="news">Все (${arts.length})</button>`:'')}
    <div class="alist">${arts.slice(0,6).map(artCard).join('')}</div>
    ${arts.length>6?`<button class="btn line" data-go="news">${ic('book')}Все статьи (${arts.length})</button>`:''}`;
}
function scNews(){ return `${backBtn('home','Главная')}<h2 class="sc">Статьи</h2><div class="alist">${(FEED.articles||[]).map(artCard).join('')}</div>`; }
function scArticle(){
  const a = (FEED.articles||[]).find(x => x.id === state.art); if (!a) return scNews();
  return `<div class="media"><img class="hero-img" src="${esc(a.img)}" alt=""><button class="fab-back" data-go="home" aria-label="Назад">${ic('back')}</button></div>
    <span class="pill p-wait">${ic('cal')}${esc(a.date)}</span>
    <h2 class="sc art-t">${esc(a.title)}</h2><div class="art">${a.html}</div>`;
}
function scUseful(){
  const u = FEED.useful || {};
  const card = (o, i, t) => o ? `<div class="icard"><span class="ti t-${t}">${ic(i)}</span><div><b>${esc(o.t)}</b><span class="cd">${esc(o.d)}</span></div></div>` : '';
  return `${backBtn('home','Главная')}<h2 class="sc">Полезное</h2>
    ${card(u.free,'star','mint')}${card(u.visa,'passport','amber')}${card(u.work,'work','pop')}
    ${sec('Вопросы и ответы')}
    <div class="faq">${(u.faq||[]).map(([q,a]) => `<details><summary><span>${esc(q)}</span>${ic('chev','chev')}</summary><p>${esc(a)}</p></details>`).join('')}</div>`;
}
function scUnis(){ return `<h2 class="sc big">Вузы</h2><p class="sub">${esc(FREE())}</p><div class="ulist">${(FEED.unis||[]).map(u => uniCard(u, true)).join('')}</div>`; }
function scUniDetail(st){
  const u = (FEED.unis||[]).find(x => x.id === state.uni); if (!u) return scUnis();
  const mine = st && st.university === u.id, n = (u.photos||[]).length;
  const ph = n ? `<div class="hscroll gal">${u.photos.map(p => `<img src="${esc(p)}" alt="" loading="lazy">`).join('')}</div>${n>1?`<span class="gcount">${ic('photo')}${n} фото</span>`:''}` : uniPh(u, 'hero-ph');
  return `<div class="media">${ph}<button class="fab-back" data-go="unis" aria-label="Назад к вузам">${ic('back')}</button></div>
    <div class="chips"><span class="pill p-ok">${ic('star')}Бесплатно на словацком (B1–B2)</span>${mine?`<span class="pill p-wait">${ic('check')}Мой вуз</span>`:''}</div>
    <h2 class="sc">${esc(u.name)}</h2><p class="sub">${ic('pin','sm')}${esc(u.city||'')}</p>
    ${u.lead?`<p class="lead">${esc(u.lead)}</p>`:''}${u.about?`<p class="sub">${esc(u.about)}</p>`:''}
    ${(u.facts||[]).length?`<div class="facts">${u.facts.map(f => `<div class="fact"><b>${esc(f.n)}</b><span class="l">${esc(f.t)}</span><span class="d">${esc(f.d)}</span></div>`).join('')}</div>`:''}
    ${(u.faculties||[]).length?`${sec(u.faculties_title||'Направления')}<div class="list">${u.faculties.map((f,i) => `<div class="row static"><span class="num">${i+1}</span><span class="rt"><b>${esc(f.t)}</b><span>${esc(f.d)}</span></span></div>`).join('')}</div>`:''}
    ${(u.cards||[]).length?`<div class="icards">${u.cards.map(c => `<div class="icard"><span class="ti t-brand">${ic('check')}</span><div><b>${esc(c.t)}</b><span class="cd">${esc(c.d)}</span></div></div>`).join('')}</div>`:''}
    ${u.zara?`<div class="turn calm"><div class="eyebrow">${ic('star')}Zara в этом вузе</div><h3>${esc(u.zara.t)}</h3><p>${esc(u.zara.d)}</p></div>`:''}
    ${u.html?`${sec('Из обзора Zara')}<div class="art">${u.html}</div>`:''}`;
}
function scMe(st){
  const x = st.extra || {};
  return `<h2 class="sc big">Профиль</h2>
    <div class="pcard"><span class="avatar lg">${esc(initials(st.full_name))}</span><div class="pc-tx"><b>${esc(st.full_name)}</b><span>Поток ${esc(x.cohort||'2027')}</span></div>
      <span class="track">${ic('unis')}${esc(track(st).chip)}</span></div>
    ${installHint()}
    <div class="group">
      <div class="mrow static"><span class="mi t-brand">${ic('user')}</span><span class="rt"><b>Ваш куратор${st.curator_name?': '+esc(st.curator_name):''}</b><span>Ведёт ваши документы и поступление</span></span></div>
    </div>
    <div class="group">
      <button class="mrow" data-go="path"><span class="mi t-mint">${ic('path')}</span><span class="rt"><b>Мой путь</b><span>Этапы, документы, вуз</span></span>${ic('chev','chev')}</button>
      <button class="mrow" data-go="useful"><span class="mi t-amber">${ic('chat')}</span><span class="rt"><b>Вопросы и ответы</b><span>Учёба, ВНЖ, работа</span></span>${ic('chev','chev')}</button>
      <button class="mrow" type="button" id="openSettings2"><span class="mi">${ic('gear')}</span><span class="rt"><b>Настройки и выход</b><span>Выход из кабинета</span></span>${ic('chev','chev')}</button>
    </div>`;
}
function subnav(){ return `<div class="seg">${PATH_SUB.map(([k,l]) => `<button data-go="${k}" aria-pressed="${state.screen===k||(state.screen==='doc'&&k==='docs')||(state.screen==='adapt'&&k==='path')}">${l}</button>`).join('')}</div>`; }

/* ------------------------------------------------------------------ установка PWA */
let deferredPrompt = null;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function installHint(){
  if (standalone() || ctx.role !== 'student') return '';
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (deferredPrompt) return `<div class="install">${ic('upload')}<span>Установить приложение на телефон</span><button class="mini" data-install="1">Установить</button></div>`;
  if (ios) return `<div class="install">${ic('upload')}<span>Чтобы установить, нажмите «Поделиться» ⬆︎, затем «На экран „Домой“»</span></div>`;
  return '';
}

/* ------------------------------------------------------------------ отрисовка */
function renderPhone(){
  const st = S();
  if (!st){
    $('screen').innerHTML = `<h2 class="sc">Учеников пока нет</h2><p class="sub">Добавьте первого ученика в список. Здесь появится кабинет, каким его видит ученик.</p>`;
    $('tabs').innerHTML = ''; return;
  }
  if (state.screen==='doc' && (!state.doc || !docList(st).includes(state.doc))) state.screen='docs';
  const body = {home:scHome,news:scNews,article:scArticle,useful:scUseful,unis:scUnis,unidetail:scUniDetail,me:scMe,
    path:scPath,docs:scDocs,doc:scDoc,uni:scUni,lessons:scLessons,adapt:scAdapt}[state.screen] || scHome;
  $('screen').innerHTML = (TAB_OF[state.screen]==='path' ? subnav() : '') + body(st);
  const scr = $('screen'); // мягкое появление при смене экрана (не при обновлении данных)
  if (scr.dataset.last !== state.screen){ scr.dataset.last = state.screen; scr.classList.remove('enter'); void scr.offsetWidth; scr.classList.add('enter'); }
  $('tabs').innerHTML = TABS.map(([k,l])=>{
    const on = (TAB_OF[state.screen]||'home') === k;
    return `<button type="button" data-go="${k}" aria-pressed="${on}">${tabIco(k)}<span>${l}</span></button>`;}).join('');
}

// Сохраняем введённое в формах консоли между перерисовками (реалтайм перерисовывает экран).
function keepInputs(el){
  const m = {}; el.querySelectorAll('[data-k]').forEach(i => { m[i.dataset.k] = i.value; });
  const a = document.activeElement; m.__focus = a && el.contains(a) && a.dataset ? a.dataset.k : null; return m;
}
function restoreInputs(el, m){
  el.querySelectorAll('[data-k]').forEach(i => { if (m[i.dataset.k] != null) i.value = m[i.dataset.k]; });
  if (m.__focus){ const f = el.querySelector(`[data-k="${m.__focus}"]`); if (f) f.focus(); }
}

function renderConsole(){
  const el = $('console');
  if (!isStaff()){
    el.innerHTML = DEMO ? `<div class="panel"><h3>Как пользоваться демо</h3>
      <p class="hint">Открыт кабинет ученика: ${esc((S()||{}).full_name||'')}. Загрузите документ слева, затем откройте меню справа вверху и войдите как «Куратор»: документ появится в очереди проверки. Примите его или верните с причиной, ученик увидит это у себя. Данные хранятся только в этом браузере.</p></div>` : '';
    return;
  }
  const admin = ctx.role === 'admin';
  const waiting = ctx.students.reduce((n, st) => n + docList(st).filter(k => dstat(st,k)==='review').length, 0) + (admin ? ctx.requests.length : 0);
  const tabs = `<nav class="vtabs" aria-label="Разделы"><button type="button" data-view-tab="list" aria-pressed="${state.view==='list'}">Список учеников</button><button type="button" data-view-tab="work" aria-pressed="${state.view!=='list'}">Проверка и этапы${waiting?` <b>${waiting}</b>`:''}</button></nav>`;
  if (state.view === 'list'){ const y = $('tw') ? [$('tw').scrollLeft, $('tw').scrollTop] : null, q = document.activeElement && document.activeElement.id === 'lq' ? document.activeElement.selectionStart : null;
    el.innerHTML = tabs + spisok.html(); if (y && $('tw')) $('tw').scrollTo(y[0], y[1]); if (q != null){ $('lq').focus(); $('lq').setSelectionRange(q, q); } return; }
  const kept = keepInputs(el);
  const staffName = id => (ctx.staff.find(p => p.id === id) || {}).name || '';

  const queue = [];
  ctx.students.forEach(st => docList(st).forEach(k => { if (dstat(st,k)==='review') queue.push({st, k, at:st.docs[k].updated_at||''}); }));
  queue.sort((a,b) => String(a.at).localeCompare(String(b.at)));
  const qhtml = queue.length ? queue.map(({st,k}) => { const key = esc(st.id+'|'+k); return `<div class="q"><div><b style="font-size:15px;font-weight:600">${esc(DOCS[k].n)}</b>
      <small style="display:block;font-size:12.5px;color:var(--muted);margin-top:2px">${esc(st.full_name)}${st.docs[k].updated_at?', '+esc(fmtWhen(st.docs[k].updated_at)):''}</small></div>
      <div class="q-act"><button class="mini line" data-view="${key}">Файл</button>
        <select data-reason="${key}" data-k="r:${key}" aria-label="Причина возврата">${REASONS.map((r,i)=>`<option value="${i}">${esc(r.slice(0,40))}…</option>`).join('')}<option value="custom">Своя причина…</option></select>
        <button class="mini warn" data-reject="${key}">Вернуть</button><button class="mini" data-accept="${key}">Принять</button></div></div>`; }).join('')
    : `<p class="empty">Очередь пуста. Когда ученик загрузит документ, он появится здесь.</p>`;

  const curators = ctx.staff.filter(p => p.role==='curator' || p.role==='admin');
  const addForm = `<div class="panel" id="addPanel"><h3>Новый ученик</h3><p class="hint">Добавьте ученика и отправьте ему личную ссылку. Пароль не нужен, ссылка одноразовая.</p>
    <form id="addForm" class="form" autocomplete="off">
      <label class="lbl" for="fName">Имя и фамилия</label><input class="field" id="fName" data-k="fName" required minlength="2" maxlength="120" placeholder="Айсулу Нурланова">
      <label class="lbl" for="fPhone">Телефон с WhatsApp</label><input class="field" id="fPhone" data-k="fPhone" type="tel" inputmode="tel" placeholder="+7 701 000 00 00">
      <div class="grid2 tight">
        <div><label class="lbl" for="fProgram">Тариф</label><select id="fProgram" data-k="fProgram">${Object.entries(TRACKS).map(([k,t])=>`<option value="${k}">${esc(t.name)}</option>`).join('')}</select></div>
        <div><label class="lbl" for="fUni">Вуз</label><select id="fUni" data-k="fUni"><option value="">Ещё не выбран</option>${Object.entries(UNI).map(([k,u])=>`<option value="${k}">${esc(u.n)}</option>`).join('')}</select></div>
      </div>
      ${admin && curators.length ? `<label class="lbl" for="fCurator">Куратор</label><select id="fCurator" data-k="fCurator">${curators.map(p=>`<option value="${esc(p.id)}"${p.id===ctx.me.id?' selected':''}>${esc(p.name||'без имени')}, ${ROLE_LABEL[p.role]}</option>`).join('')}</select>` : ''}
      <button class="btn" type="submit">Добавить и получить ссылку</button>
    </form>${inviteCard()}</div>`;

  const rows = ctx.students.map(st => {
    const tr = track(st), c = counts(st), ss = stages(st), ap = amoPath(st);
    const lead = st.amo_lead_id ? `<a class="mini line" href="${esc(amoLeadUrl(st.amo_lead_id))}" target="_blank" rel="noopener">Сделка в amo</a>` : '';
    let mid, statusSel;
    if (ap){
      const cs = ss.find(s => s.cur), name = ap.curId === AMO.lost ? 'Закрыто в amo' : ap.curId === AMO.won ? 'Готово' : (ap.cur ? ap.cur.name : 'этап не найден');
      mid = `<div><span class="chip brand">${esc(name)}</span><small>из amo, меняется в сделке${st.amo_synced_at?', обновлено '+esc(fmtWhen(st.amo_synced_at)):''}</small></div>`;
      statusSel = cs && cs.derive==='docs' ? `<span class="chip ${c.bad?'pop':c.todo?'brand':''}">${esc(cs.s)}</span>` : '';
    } else {
      const cur = ss[Math.min(st.stage, ss.length-1)];
      const stageSel = `<select data-stage="${esc(st.id)}" aria-label="Этап">${tr.stages.map((s,i)=>`<option value="${i}"${i===st.stage?' selected':''}>${i+1}. ${esc(s.t)}</option>`).join('')}</select>`;
      statusSel = cur.derive==='docs' ? `<span class="chip ${c.bad?'pop':c.todo?'brand':''}">${esc(cur.s)}</span>`
        : `<select data-status="${esc(st.id)}" aria-label="Статус этапа">${STAGE_STATUSES.map(v=>`<option value="${v}"${st.stage_status===v?' selected':''}>${STLABEL[v]}</option>`).join('')}</select>`;
      mid = `<div>${stageSel}<small>${st.amo_lead_id&&st.amo_left_at?'сделка ушла из воронки кураторов, ':''}${cur.derive==='docs'?'документы считаются автоматически':'статус этапа справа'}</small></div>`;
    }
    return `<div class="srow"><div><b>${esc(st.full_name)}</b><small>${esc(ap?'amo, Операционный отдел':tr.name)}, документы ${c.ok} из ${c.total}${st.phone?', '+esc(st.phone):''}${admin&&st.curator_id?', '+esc(staffName(st.curator_id)):''}</small>
        <small>${st.activated?'<span class="dot ok"></span>вошёл по ссылке':'<span class="dot"></span>ещё не входил'}</small></div>
      ${mid}
      <div class="q-act">${statusSel}${lead}<button class="mini line" data-open="${esc(st.id)}">Открыть</button><button class="mini line" data-invite="${esc(st.id)}">Ссылка</button></div></div>`;
  }).join('') || `<p class="empty">Пока никого. Добавьте ученика выше.</p>`;

  const team = admin ? `<div class="panel"><h3>Команда</h3><p class="hint">Новые кураторы регистрируются сами: кнопка «Регистрация для сотрудников» на экране входа. Их заявки появятся вверху этой страницы. В форме ниже можно сменить роль тому, кто уже зарегистрирован, например сделать админом.</p>
    ${ctx.staff.map(p=>`<div class="q"><div><b style="font-size:15px;font-weight:600">${esc(p.name||'без имени')}</b><small style="display:block;font-size:12.5px;color:var(--muted)">${ROLE_LABEL[p.role]||p.role}</small></div></div>`).join('')}
    <form id="staffForm" class="form" autocomplete="off">
      <label class="lbl" for="tEmail">Email сотрудника</label><input class="field" id="tEmail" data-k="tEmail" type="email" required placeholder="curator@zara.kz">
      <div class="grid2 tight">
        <div><label class="lbl" for="tName">Имя</label><input class="field" id="tName" data-k="tName" placeholder="Мохизода"></div>
        <div><label class="lbl" for="tRole">Роль</label><select id="tRole" data-k="tRole"><option value="curator">Куратор</option><option value="admin">Админ</option></select></div>
      </div>
      <button class="btn line" type="submit">Назначить роль</button>
    </form></div>` : '';

  const freeAmo = ctx.amoUsers.filter(a => !a.profile_id && a.amo_user_id !== 14173202);
  const reqs = admin && ctx.requests.length ? `<div class="panel req-panel"><h3>Новые сотрудники (${ctx.requests.length})</h3>
    <p class="hint">Зарегистрировались сами и ждут доступа. Одобряйте только тех, кого знаете. Выберите, кто это в amo: его ученики из amo сразу появятся у него.</p>
    ${ctx.requests.map(r => { const k = esc(r.user_id); return `<div class="q req"><div style="min-width:0"><b style="font-size:15px;font-weight:600">${esc(r.name||'Без имени')}</b>
      <small style="display:block;font-size:12.5px;color:var(--muted);word-break:break-all">${esc(r.email)}, ${esc(fmtWhen(r.created_at))}</small></div>
      <div class="q-act"><select data-amofor="${k}" data-k="amo:${k}" aria-label="Пользователь amo"><option value="">Кто это в amo? (можно не выбирать)</option>${freeAmo.map(a=>`<option value="${esc(a.amo_user_id)}">${esc(a.name)}, amo ${esc(a.amo_user_id)}</option>`).join('')}</select>
        <button class="mini line" data-reject-staff="${k}">Отклонить</button><button class="mini" data-approve-staff="${k}">Одобрить как куратора</button></div></div>`; }).join('')}</div>` : '';

  el.innerHTML = `${tabs}${reqs}<div class="panel"><h3>Очередь проверки${queue.length?` (${queue.length})`:''}</h3>
      <p class="hint">Всё, что загрузили ученики. Причину возврата ученик увидит слово в слово.</p>${qhtml}</div>
    ${addForm}
    <div class="panel"><h3>Ученики (${ctx.students.length})</h3><p class="hint">Если у ученика есть сделка в amo, меняйте этап там (воронка «Операционный отдел»), здесь он обновится сам. У остальных меняйте этап прямо в строке. Кнопка «Ссылка» выдаёт новую ссылку, если ученик потерял вход.</p>
      ${admin && !DEMO ? `<div class="q-act" style="margin-bottom:8px"><button class="mini line" data-amosync="1">Обновить из amo</button></div>` : ''}${rows}</div>
    ${team}`;
  restoreInputs(el, kept);
}
function inviteCard(){
  const v = ctx.lastInvite; if (!v) return '';
  const phoneOk = normPhone(v.phone).length >= 10;
  return `<div class="invite" id="inviteCard"><b>Ссылка для: ${esc(v.name)}</b><code class="link">${esc(v.link)}</code>
    <div class="q-act"><button class="mini" type="button" data-copy="${esc(v.link)}">Скопировать ссылку</button>
      ${phoneOk?`<a class="mini wa" href="${esc(waLink(v.phone, v.name, v.link))}" target="_blank" rel="noopener">Отправить в WhatsApp</a>`:'<span class="chip">Нет телефона. Отправьте ссылку вручную</span>'}</div>
    <p class="note">Ссылка одноразовая, действует ${plural(Number(CFG.INVITE_DAYS)||30,'день','дня','дней')}. Первый, кто её откроет, получит доступ к кабинету. Отправляйте только ученику.</p></div>`;
}

function render(){
  if (isStaff() && spisok.typing()){ ctx.deferred = true; return; }   // человек вводит текст: обновим, когда выйдет из поля
  ctx.deferred = false;
  if (state.sid == null || !ctx.students.some(s => s.id === state.sid)) state.sid = ctx.students[0] ? ctx.students[0].id : null;
  document.body.className = [isStaff() ? 'curator' : 'student', state.peek && isStaff() ? 'peek' : '', isStaff() && state.view==='list' && !state.peek ? 'wide' : '', DEMO ? 'demo' : ''].filter(Boolean).join(' ');
  $('brandSub').textContent = isStaff() ? (ctx.role==='admin' ? 'кабинет админа' : 'кабинет куратора') : 'кабинет ученика';
  $('demoChip').hidden = !DEMO;
  $('backBtn').hidden = !(isStaff() && state.peek);
  $('openSettings').hidden = false;
  $('gate').hidden = true;
  renderPhone(); renderConsole(); spisok.drawCard();
}

/* ------------------------------------------------------------------ экраны входа / ошибок */
function gate(kind, msg){
  state.card = null; if ($('card')) $('card').hidden = true;
  document.body.className = 'gated' + (DEMO ? ' demo' : '');
  $('brandSub').textContent = 'кабинет ученика';
  $('backBtn').hidden = true;
  $('openSettings').hidden = true;
  const g = $('gate'); g.hidden = false;
  const demoLink = location.pathname + '?demo=1';
  const box = (title, text, extra) => `<div class="panel"><h3>${title}</h3><p class="hint">${text}</p>${extra||''}</div>`;
  // Вставить ссылку внутри установленного приложения (на iPhone у приложения с экрана «Домой» своё хранилище, не как у Safari).
  const paste = `<div class="panel" style="margin-top:14px"><h3>Есть ссылка от куратора?</h3><p class="hint">Вставьте её сюда, и откроется ваш кабинет. Удобно, если приложение уже на экране «Домой».</p>
    <form id="inviteForm" class="form" autocomplete="off"><input class="field" id="iCode" placeholder="https://…#invite=…" required>
    <button class="btn line" type="submit">Открыть кабинет</button></form></div>`;
  if (kind === 'loading') g.innerHTML = box('Загружаем…', esc(msg || 'Подключаемся к серверу'));
  else if (kind === 'setup') g.innerHTML = box('Приложение ещё не подключено к базе', 'Заполните SUPABASE_URL и SUPABASE_ANON_KEY в config.js. Инструкция: README-НАСТРОЙКА.md.',
      `<a class="btn" href="${esc(demoLink)}" style="text-align:center;text-decoration:none">Открыть демо без сервера</a>`);
  else if (kind === 'login') g.innerHTML = box('Вход для кураторов', 'Ученикам пароль не нужен: откройте личную ссылку, которую прислал куратор.',
      `<form id="loginForm" class="form"><label class="lbl" for="lEmail">Email</label><input class="field" id="lEmail" type="email" autocomplete="username" inputmode="email" required>
        <label class="lbl" for="lPass">Пароль</label><input class="field" id="lPass" type="password" autocomplete="current-password" required>
        <button class="btn" type="submit">Войти</button></form>${msg?`<p class="note bad" role="alert">${esc(msg)}</p>`:''}
        <div class="or"><span>Первый раз здесь?</span></div>
        <button class="btn line" type="button" data-gate="signup">Регистрация для сотрудников</button>`) + paste;
  else if (kind === 'signup') g.innerHTML = box('Регистрация сотрудника', 'Для кураторов и команды Zara. После регистрации админ откроет вам доступ. До этого кабинет пустой.',
      `<form id="signupForm" class="form" autocomplete="on"><label class="lbl" for="sName">Имя и фамилия</label><input class="field" id="sName" autocomplete="name" required minlength="2" maxlength="120" placeholder="Айгерим Касымова">
        <label class="lbl" for="sEmail">Рабочий email</label><input class="field" id="sEmail" type="email" inputmode="email" autocomplete="username" required placeholder="name@zara.kz">
        <label class="lbl" for="sPass">Придумайте пароль</label><input class="field" id="sPass" type="password" autocomplete="new-password" required minlength="8" aria-describedby="sPassHint">
        <p class="note" id="sPassHint" style="margin-top:6px">Не меньше 8 символов, буквы и цифры. Запишите его: он понадобится для входа.</p>
        <button class="btn" type="submit">Зарегистрироваться</button></form>${msg?`<p class="note bad" role="alert">${esc(msg)}</p>`:''}
        <button class="btn line" type="button" data-gate="login">У меня уже есть аккаунт</button>`);
  else if (kind === 'signupDone') g.innerHTML = box('Заявка отправлена', `Аккаунт <b>${esc(msg||'')}</b> создан. Админ проверит заявку и откроет доступ, обычно в течение рабочего дня.`,
      `<ol class="steps"><li>Дождитесь, пока админ вас подтвердит. Заявку он увидит у себя.</li><li>Если на почту придёт письмо от Supabase, нажмите ссылку в нём.</li><li>Войдите с этим email и паролем, и откроются ваши ученики.</li></ol>
        <button class="btn" type="button" data-gate="login">Перейти ко входу</button>`);
  else if (kind === 'pending') g.innerHTML = box('Ждём подтверждения от админа', `${msg&&msg.name?esc(msg.name)+', з':'З'}аявка на доступ отправлена${msg&&msg.email?' с почты <b>'+esc(msg.email)+'</b>':''}. Как только админ её одобрит, здесь появятся ваши ученики.`,
      `<div class="wait"><span class="pulse" aria-hidden="true"></span>Заявка на проверке</div>
        <button class="btn" type="button" id="recheck">Проверить снова</button><button class="btn line" type="button" id="logout">Выйти</button>`);
  else if (kind === 'rejected') g.innerHTML = box('Доступ не подтверждён', `Админ отклонил заявку${msg&&msg.email?' для <b>'+esc(msg.email)+'</b>':''}. Если это ошибка, напишите админу Zara.`,
      `<button class="btn line" type="button" id="logout">Выйти</button>`);
  else if (kind === 'invite') g.innerHTML = box('Ссылка не сработала', esc(msg), `<p class="note">Если кабинет уже был открыт на этом телефоне, просто откройте приложение без ссылки.</p>`) + paste;
  else if (kind === 'unbound') g.innerHTML = box('Доступ по этой ссылке закрыт', 'Куратор выдал новую ссылку, или эта уже не действует. Попросите у куратора новую: откроется ваш кабинет со всеми документами.') + paste;
  else if (kind === 'offline') g.innerHTML = box('Нет интернета', 'Приложение открылось, но связи с сервером нет. Проверьте Wi-Fi или мобильный интернет и нажмите «Обновить».',
      `<button class="btn" type="button" onclick="location.reload()">Обновить</button>`);
  else g.innerHTML = box('Ошибка', esc(msg || 'Что-то пошло не так'), `<button class="btn" type="button" onclick="location.reload()">Обновить</button>`);
}

/* ------------------------------------------------------------------ лист настроек (⋯) */
function openSheet(){
  let h = `<h3>${DEMO ? 'Демо-режим' : 'Профиль'}</h3>`;
  if (DEMO){
    h += `<p>Это демо без сервера: данные хранятся только в этом браузере.</p>
      <label for="demoAs">Войти как</label><select id="demoAs"><option value="admin"${ctx.role==='admin'?' selected':''}>Админ</option><option value="curator"${ctx.role==='curator'?' selected':''}>Куратор</option><option value="pending"${demo.data.as==='pending'?' selected':''}>Новый сотрудник (ждёт подтверждения)</option>
      ${demo.data.students.map(s=>`<option value="${esc(s.id)}"${!isStaff()&&state.sid===s.id?' selected':''}>Ученик: ${esc(s.full_name)}</option>`).join('')}</select>`;
  } else if (ctx.me){
    h += `<p>${esc(ctx.me.name || '')}${ctx.me.name?', ':''}${ROLE_LABEL[ctx.role] || 'без роли'}</p>`;
  }
  if (isStaff() && ctx.students.length){
    h += `<label for="who">Чей кабинет открыть</label><select id="who">${ctx.students.map(s=>`<option value="${esc(s.id)}"${s.id===state.sid?' selected':''}>${esc(s.full_name)}, ${esc(track(s).chip)}</option>`).join('')}</select>`;
  }
  if (DEMO) h += `<button class="btn line" type="button" id="reset">Сбросить демо-данные</button>`;
  else if (ctx.me || ctx.role) h += `<button class="btn line" type="button" id="logout">Выйти</button>`;
  if (!DEMO && ctx.role === 'student') h += `<p class="note">Если выйти, войти снова можно будет только по новой ссылке от куратора.</p>`;
  h += `<button class="btn" type="button" id="closeSettings">Готово</button>`;
  $('sheet').innerHTML = h; sheet(true);
}
function sheet(open){ $('sheet').hidden = !open; $('sheetBg').hidden = !open; }

/* ================================================================== ДЕМО-хранилище */
const DEMO_OLD_KEY = 'zara-app-v1', DEMO_KEY = 'zara-app-v3-demo';
const demoFiles = {}; // studentId|type → objectURL (только в этой вкладке)
const V1MAP = {accepted:'accepted', in_review:'review', rejected:'returned', not:'missing'};
function v1Seed(){
  return [
    {id:1, name:'Айсулу Нурланова', track:'course_almaty', uni:'mb', arrived:false,
     group:{n:'B-4', fmt:'Алматы, время алматинское', teacher:'Мария Голубова', att:'12 из 14', lvl:'A2', streak:12},
     docs:{passport:'accepted',photo:'accepted',diploma:'accepted',birth:'accepted',police:'accepted',medical:'accepted',motivation:'accepted',consent:'not',apostille:'not'},
     checked:'проверено 6 марта', stageOverride:{}},
    {id:2, name:'Алишер Жумабаев', track:'med_trencin', uni:'uk', arrived:false,
     group:{n:'MED-1', fmt:'Тренчин, время братиславское', teacher:'Zuzana Kováčová', att:'21 из 22', lvl:'B1', streak:31},
     docs:{passport:'accepted',photo:'accepted',diploma:'accepted',birth:'accepted',police:'accepted',medical:'accepted',motivation:'accepted',consent:'accepted',apostille:'accepted',biochem:'rejected',vacc:'accepted',fluoro:'in_review'},
     rejectNote:{biochem:REASONS[2]}, checked:'проверено вчера', stageOverride:{}},
    {id:3, name:'Дана Сериккызы', track:'base', uni:'mb', arrived:true, group:null,
     docs:{passport:'accepted',photo:'accepted',diploma:'accepted',birth:'accepted',police:'accepted',medical:'accepted',motivation:'accepted',consent:'accepted',apostille:'accepted'},
     checked:'проверено 3 дня назад', stageOverride:{}}
  ];
}
const DEMO_UNI_APP = {mb:['Документы подали 3 марта','Ждём ответ до конца апреля'], uk:['Подача откроется после экзамена','Регистрация на экзамен до 30 апреля']};
const DEMO_LESSONS = [
  ['11','вт','Číslovky: числительные и даты','18:00-19:30'],
  ['14','пт','Predložky: предлоги места','18:00-19:30'],
  ['18','вт','Разговорная практика: в общежитии','18:00-19:30'],
  ['21','пт','Budúci čas: будущее время','18:00-19:30'],
  ['25','вт','Контрольная за март','18:00-20:00']
];
// Перенос старых данных демо (zara-app-v1) в новую модель.
function fromV1(o){
  const tr = TRACKS[o.track] || TRACKS.base, docs = {};
  Object.entries(o.docs || {}).forEach(([k, v]) => { docs[k] = {id:null, status:V1MAP[v] || 'missing', reason:(o.rejectNote||{})[k] || null, file_path:null, updated_at:null}; });
  let stage = tr.stages.length - 1, status = 'done';
  for (let i = 0; i < tr.stages.length; i++){
    const s = tr.stages[i]; if (s.derive) continue;
    const st = (o.stageOverride || {})[i] || s.st;
    if (st !== 'done'){ stage = i; status = st === 'locked' ? 'agency' : (STAGE_STATUSES.includes(st) ? st : 'progress'); break; }
  }
  const app = DEMO_UNI_APP[o.uni] || [];
  const extra = {cohort:'2027', checked:o.checked || '', uni_app:app[0], uni_note:app[1], arrived:!!o.arrived};
  if (o.group){ extra.group = o.group; extra.lessons = DEMO_LESSONS; extra.month = 'Март';
    extra.next = {when:'Завтра, 18:00', title:'Minulý čas: прошедшее время', note:o.group.fmt + ', с собой тетрадь, стр. 44-51'}; }
  if (o.arrived){
    extra.adapt = [
      {t:'Заселение в общежитие', s:'комната 314', st:'done'},
      {t:'Регистрация в полиции', s:'три рабочих дня с даты въезда', st:'now'},
      {t:'Медицинская страховка', s:'оформляет агентство', st:'done'},
      {t:'Банковский счёт', s:'нужен для стипендии', st:'todo'},
      {t:'Транспортная карта и ISIC', s:'после регистрации', st:'todo'}];
    extra.adapt_alert = {title:'Регистрация в полиции по делам иностранцев', text:'Три рабочих дня с даты въезда. Куратор записал вас на 12 сентября, 10:20'};
    extra.support_note = 'Сопровождение включено, осталось 47 дней';
  }
  return {id:'demo-'+o.id, full_name:o.name, short:shortName(o.name), phone:'', curator_id:'demo-curator', curator_name:'Мохизода',
    stage, stage_status:status, university:o.uni || '', program:TRACKS[o.track] ? o.track : 'base',
    docs_deadline: docs.consent && docs.consent.status==='missing' ? isoDay(6) : null, extra, activated:true, docs,
    email:'', cohort:'2026/27', course_format:{course_almaty:'almaty_year', med_trencin:'offline_year'}[o.track] || 'none', life_status:o.arrived ? 'in_sk' : 'kz', paid:o.id !== 1, xls_no:o.id,
    apps:[{id:'a'+o.id, university:(UNI[o.uni]||{}).n || '', program:'', deadline:isoDay(o.id * 12), status:o.arrived ? 'accepted' : 'draft', portal_login:''}], staff:blankStaff(), priv:{}};
}
// Вымышленные ученики для просмотра списка.
function demoList(){
  const D = (a, n) => Object.fromEntries([...a.split(' ').filter(Boolean).map(k => [k,'accepted']), ...(n||'').split(' ').filter(Boolean).map(k => [k,'missing'])].map(([k, status]) => [k, {id:null, status, reason:null, file_path:null, updated_at:null}]));
  const full = 'passport parent_passport cv grades grades_tr diploma diploma_tr poa nostrification';
  return [
    ['Testova Amina','offline_half','in_sk',true,D(full),[['TUKE','Aplikovaná informatika',20,'submitted','amina.test']],'demo-curator',''],
    ['Primerov Daniyar','online_year','',false,D('passport'),[['Trenčín','Politologia',12,'draft','']],'demo-curator','Старт курса 2.11'],
    ['Obraztsova Kamila','online_year','',false,D('passport'),[],'demo-curator',''],
    ['Probnyi Timur','almaty_half','',true,D('passport parent_passport','diploma'),[['UPJŠ','Zubné lekárstvo',-3,'draft',''],['SZU','Zubné lekárstvo',40,'draft','']],'demo-curator-2',''],
    ['Vymyshlenova Dana','med_online','',false,D('','passport'),[],'demo-curator-2',''],
    ['Uslovnyi Alan','online','not_arrived',false,D('passport'),[],'demo-curator',''],
    ['Maketova Aliya','offline_year','in_sk',true,D(full),[['UKF v Nitre','Manažment kultúry a turizmu',60,'accepted','aliya.test']],'demo-curator',''],
    ['Shablonov Arsen','','',false,D('passport'),[],null,'','Номер 38 в Excel стоит у нескольких учеников'],
    ['Demkina Saule','none','uni_only',false,D('passport cv'),[['UMB','',25,'draft','']],null,'','Такой же телефон уже есть в приложении у: Вымышленный Ученик. Это один человек или разные?'],
    ['Fiktivnyi Ruslan','online_half','next_year',false,D('passport'),[],null,'']
  ].map(([name, fmt, life, paid, docs, apps, cur, notes, chk], i) => Object.assign(fromV1({id:100+i, name, track:'base', docs:{}}), {phone:'+7700000' + String(1000+i), email:`test${i+1}@example.com`, curator_id:cur, curator_name:'', docs, stage:1, stage_status:'progress', activated:false,
    course_format:fmt, life_status:life, paid, xls_no:4+i, university:'', apps:apps.map(([university, program, d, status, portal_login], j) => ({id:`x${i}${j}`, university, program, deadline:isoDay(d), status, portal_login})),
    staff:{notes, needs_check:!!chk, check_note:chk||''}, priv:{birth_date:'2008-0' + (i%9+1) + '-15', passport_no:'TEST000' + i, address:'Адрес вымышленный, ' + (i+1), zip:'000000'}}));
}
const demo = {
  data: null,
  load(){
    const forceAs = (new URLSearchParams(location.search).get('demo')==='student') ? 'demo-1' : (new URLSearchParams(location.search).get('demo')==='curator' ? 'curator' : new URLSearchParams(location.search).get('demo')==='admin' ? 'admin' : null);
    try{ const d = JSON.parse(localStorage.getItem(DEMO_KEY)); if (d && Array.isArray(d.students)){ if (forceAs){ d.as = forceAs; } this.data = d; if (forceAs) this.save(); return d; } }catch(e){}
    let v1 = null; try{ const o = JSON.parse(localStorage.getItem(DEMO_OLD_KEY)); if (o && Array.isArray(o.students)) v1 = o.students; }catch(e){}
    this.data = {students:(v1 || v1Seed()).map(fromV1).concat(demoList()), as:forceAs || 'demo-1'};
    this.save(); return this.data;
  },
  save(){ try{ localStorage.setItem(DEMO_KEY, JSON.stringify(this.data)); }catch(e){} },
  reset(){ try{ localStorage.removeItem(DEMO_KEY); }catch(e){} this.data = {students:v1Seed().map(fromV1).concat(demoList()), as:'curator'}; this.save(); },
  apply(){
    const d = this.data;
    ctx.requests = []; ctx.amoUsers = [];
    if (d.as === 'admin'){ ctx.role = 'admin'; ctx.me = {id:'demo-admin', name:'Админ (демо)', role:'admin'}; ctx.students = d.students;
      ctx.requests = (d.requests || DEMO_REQUESTS).slice(); ctx.amoUsers = DEMO_AMO_USERS; ctx.staff = [ctx.me, {id:'demo-curator', name:'Мохизода', role:'curator'}, {id:'demo-curator-2', name:'Куратор Вторая', role:'curator'}]; return; }
    if (d.as === 'curator'){ ctx.role = 'curator'; ctx.me = {id:'demo-curator', name:'Мохизода', role:'curator'}; ctx.students = d.students.filter(s => s.curator_id === 'demo-curator'); }
    else { const s = d.students.find(x => x.id === d.as) || d.students[0]; ctx.role = 'student'; ctx.me = {id:'demo-student', name:s.full_name, role:'student'}; ctx.students = [s]; state.sid = s.id; }
    ctx.staff = [ctx.role==='curator' ? ctx.me : {id:'demo-curator', name:'Мохизода', role:'curator'}];
  },
  find(id){ return this.data.students.find(s => s.id === id); },
  async submitDoc(sid, type, file){
    const st = this.find(sid); demoFiles[sid+'|'+type] = URL.createObjectURL(file);
    st.docs[type] = {id:null, status:'review', reason:null, file_path:'demo/'+type, updated_at:new Date().toISOString()}; this.save();
  },
  async review(sid, type, ok, reason){ const st = this.find(sid); st.docs[type] = Object.assign({}, st.docs[type], {status:ok?'accepted':'returned', reason:ok?null:reason, updated_at:new Date().toISOString()}); this.save(); },
  async setStage(sid, stage, status){ const st = this.find(sid); st.stage = stage; st.stage_status = status; this.save(); },
  async addStudent(f){
    const s = {id:'demo-'+Date.now(), full_name:f.full_name, short:shortName(f.full_name), phone:f.phone, curator_id:'demo-curator', curator_name:'Мохизода',
      stage:1, stage_status:'progress', university:f.university, program:f.program, docs_deadline:null, extra:{cohort:'2027'}, activated:false, docs:{}, email:'', cohort:'2026/27', course_format:'', life_status:'', paid:false, xls_no:this.nextNo(), apps:[], staff:blankStaff(), priv:{}};
    this.data.students.push(s); this.save(); return {student:s, code:randomCode(16)};
  },
  async newInvite(){ return randomCode(16); },
  nextNo(){ return Math.max(0, ...this.data.students.map(s => s.xls_no || 0)) + 1; },
  async patchStudent(sid, v){ Object.assign(this.find(sid), v); this.save(); }, async patchPrivate(sid, v){ const s = this.find(sid); s.priv = Object.assign({}, s.priv, v); this.save(); }, async patchStaff(sid, v){ Object.assign(this.find(sid).staff, v); this.save(); },
  async setDoc(sid, type, status){ const s = this.find(sid); s.docs[type] = Object.assign({id:null, file_path:null}, s.docs[type], {status, reason:null, updated_at:new Date().toISOString()}); this.save(); },
  async assign(ids, c){ ids.forEach(i => { this.find(i).curator_id = c; }); this.save(); return ids.length; },
  async loadPrivate(ids){ return Object.fromEntries(ids.map(i => [i, this.find(i).priv || {}])); },
  async addApp(){ return {id:randomCode(8), university:'', program:'', deadline:null, status:'draft', portal_login:''}; }, async patchApp(){ this.save(); }, async delApp(){ setTimeout(() => this.save(), 0); },
  async createStudent(f){ const s = Object.assign(fromV1({id:Date.now(), name:f.full_name, track:'base', docs:{}}), {phone:f.phone, curator_id:f.curator_id, cohort:f.cohort, stage:1, stage_status:'progress', course_format:'', life_status:'', paid:false, xls_no:this.nextNo(), apps:[], activated:false}); this.data.students.push(s); this.save(); return s.id; },
  async fileUrl(sid, type){ return demoFiles[sid+'|'+type] || null; },
  async grantStaff(){ throw new Error('В демо команда не настраивается'); },
  async approveStaff(uid){ this.data.requests = (this.data.requests || DEMO_REQUESTS).filter(r => r.user_id !== uid); this.save(); },
  async rejectStaff(uid){ return this.approveStaff(uid); }
};
const DEMO_REQUESTS = [
  {user_id:'demo-req-1', name:'Дания Серикова', email:'dania@example.com', created_at:new Date(Date.now()-3*36e5).toISOString()},
  {user_id:'demo-req-2', name:'Ролан Абенов', email:'rolan@example.com', created_at:new Date(Date.now()-26*36e5).toISOString()}];
const DEMO_AMO_USERS = [{amo_user_id:14198850, name:'Кира'}, {amo_user_id:14277674, name:'Ролан'}, {amo_user_id:14277678, name:'Дания'}];

/* ================================================================== Supabase-хранилище */
let sb = null, channel = null, reloadTimer = null, lastReload = 0;
function configured(){
  const u = String(CFG.SUPABASE_URL||''), k = String(CFG.SUPABASE_ANON_KEY||'');
  return /^https:\/\/.+/.test(u) && !/YOUR-/.test(u) && k.length > 20 && !/YOUR-/.test(k);
}
// Защита от ошибки: секретный ключ в клиенте.
function keyProblem(){
  const k = String(CFG.SUPABASE_ANON_KEY||'');
  if (/^sb_secret_/.test(k)) return 'В config.js указан СЕКРЕТНЫЙ ключ (sb_secret_…). Уберите его и поставьте publishable/anon ключ. Секретный ключ после этого лучше перевыпустить.';
  if (/^eyJ/.test(k)){
    try{ const b = k.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'); const p = JSON.parse(atob(b + '==='.slice((b.length + 3) % 4))); if (p.role === 'service_role') return 'В config.js указан ключ service_role. Уберите его, поставьте anon ключ и перевыпустите service_role в Supabase.'; }catch(e){}
  }
  return null;
}
const blankStaff = () => ({notes:'', needs_check:false, check_note:''});
// Supabase отдаёт не больше 1000 строк за раз: забираем частями.
async function allRows(mk){ const out = []; for (let i = 0;; i += 1000){ const r = await mk().range(i, i + 999); if (r.error) throw r.error; out.push(...r.data); if (r.data.length < 1000) return out; } }
function normLive(s, docs, curatorName){
  const d = {};
  docs.filter(x => x.student_id === s.id).forEach(x => { d[x.type] = {id:x.id, status:x.status, reason:x.return_reason, file_path:x.file_path, updated_at:x.updated_at}; });
  return {id:s.id, full_name:s.full_name, short:shortName(s.full_name), phone:s.phone||'', curator_id:s.curator_id, curator_name:curatorName||'',
    stage:Number(s.stage)||0, stage_status:s.stage_status||'progress', university:s.university||'', program:s.program||'base',
    docs_deadline:s.docs_deadline, extra:s.extra||{}, activated:!!s.auth_user_id, docs:d, email:s.email||'', cohort:s.cohort||'', course_format:s.course_format||'', life_status:s.life_status||'', paid:!!s.paid, xls_no:s.xls_no||null, apps:[], staff:blankStaff(),
    amo_lead_id:s.amo_lead_id||null, amo_status_id:s.amo_status_id||null, amo_responsible_id:s.amo_responsible_id||null,
    amo_pipeline_id:s.amo_pipeline_id||null, amo_left_at:s.amo_left_at||null, amo_synced_at:s.amo_synced_at||null};
}
function must(r){ if (r.error) throw r.error; if (!r.data || !r.data.length) throw new Error('forbidden'); return r.data; }
const live = {
  async load(){
    const {data:{session}} = await sb.auth.getSession();
    if (!session) return {state:'login'};
    const uid = session.user.id;
    const pr = await sb.from('profiles').select('id,role,name').eq('id', uid).maybeSingle(); if (pr.error) throw pr.error;
    const prof = pr.data;
    if (!prof){
      if (session.user.is_anonymous) return {state:'unbound'};
      // Сотрудник без роли: заявка ждёт админа (или отклонена).
      const meta = session.user.user_metadata || {};
      let rq = await sb.from('staff_requests').select('status,name,email').eq('user_id', uid).maybeSingle();
      let status = rq.data ? rq.data.status : null;
      if (!status){ const r2 = await sb.rpc('request_staff_access', {p_name: meta.name || ''}); status = r2.error ? 'pending' : r2.data; }
      return {state: status === 'rejected' ? 'rejected' : 'pending', email: session.user.email, name: (rq.data && rq.data.name) || meta.name || ''};
    }
    const sq = () => { let sq = sb.from('students').select('id,full_name,phone,curator_id,stage,stage_status,university,program,docs_deadline,extra,auth_user_id,created_at,amo_lead_id,amo_status_id,amo_responsible_id,amo_pipeline_id,amo_left_at,amo_synced_at,email,cohort,course_format,life_status,paid,xls_no').order('created_at', {ascending:true}).order('id');
    return prof.role === 'student' ? sq.eq('auth_user_id', uid) : sq; };
    const studs = await allRows(sq);
    if (prof.role === 'student' && !studs.length) return {state:'unbound'};
    const docs = await allRows(() => { const dq = sb.from('documents').select('id,student_id,type,status,return_reason,file_path,updated_at').order('id'); return prof.role === 'student' ? dq.eq('student_id', studs[0].id) : dq; });
    let apps = [], staffRows = [];
    if (prof.role !== 'student') [apps, staffRows] = await Promise.all([
      allRows(() => sb.from('applications').select('id,student_id,university,program,deadline,status,portal_login').order('created_at').order('id')),
      allRows(() => sb.from('student_staff').select('student_id,notes,needs_check,check_note').order('student_id'))]);
    // Этапы amo: если миграция amo.sql ещё не выполнена — просто работаем без них.
    const ar = await sb.from('amo_statuses').select('pipeline_id,status_id,name,sort,color,is_final').eq('pipeline_id', AMO.pipeline).order('sort');
    const amoStatuses = ar.error ? [] : (ar.data || []);
    let staff = [], curatorName = '';
    if (prof.role !== 'student'){
      const r = await sb.from('profiles').select('id,name,role').in('role', ['admin','curator']).order('name'); staff = r.data || [];
    }
    let requests = [], amoUsers = [];
    if (prof.role === 'admin'){
      const q = await sb.from('staff_requests').select('user_id,email,name,status,created_at').eq('status', 'pending').order('created_at');
      requests = q.error ? [] : (q.data || []);
      const a = await sb.from('amo_users').select('amo_user_id,name,profile_id').order('name');
      amoUsers = a.error ? [] : (a.data || []);
    } else if (studs[0] && studs[0].curator_id){
      const r = await sb.from('profiles').select('id,name').eq('id', studs[0].curator_id).maybeSingle(); curatorName = (r.data && r.data.name) || '';
    }
    return {state:'ok', me:prof, amoStatuses, requests, amoUsers, staff,
      students:studs.map(s => Object.assign(normLive(s, docs, curatorName || (staff.find(p => p.id === s.curator_id)||{}).name), {
        apps:apps.filter(a => a.student_id === s.id), staff:staffRows.find(x => x.student_id === s.id) || blankStaff()}))};
  },
  async submitDoc(sid, type, file){
    const ext = file.type === 'application/pdf' ? 'pdf' : file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : /hei[cf]/.test(file.type) ? 'heic' : 'jpg';
    const path = `${sid}/${type}-${Date.now()}.${ext}`;
    const up = await sb.storage.from('docs').upload(path, file, {contentType:file.type || 'application/octet-stream', upsert:false, cacheControl:'3600'});
    if (up.error) throw up.error;
    const r = await sb.rpc('submit_document', {p_student_id:sid, p_type:type, p_file_path:path});
    if (r.error) throw r.error;
  },
  async review(sid, type, ok, reason){
    const r = await sb.from('documents').update({status: ok ? 'accepted' : 'returned', return_reason: ok ? null : reason}).eq('student_id', sid).eq('type', type).select('id');
    if (r.error) throw r.error; if (!r.data || !r.data.length) throw new Error('forbidden');
    // Примечание в сделку amo (не мешает работе, если amo недоступен)
    const st = ctx.students.find(s => s.id === sid);
    if (st && st.amo_lead_id) sb.functions.invoke('amo-sync', {body:{mode:'note', student_id:sid, doc_type:type, doc_name:(DOCS[type]||{}).n || type}}).catch(() => {});
  },
  async amoSync(){
    const r = await sb.functions.invoke('amo-sync', {body:{mode:'full'}});
    if (r.error) throw r.error; if (!r.data || !r.data.ok) throw new Error((r.data && r.data.error) || 'amo');
    return r.data;
  },
  async setStage(sid, stage, status){
    const r = await sb.from('students').update({stage, stage_status:status}).eq('id', sid).select('id');
    if (r.error) throw r.error; if (!r.data || !r.data.length) throw new Error('forbidden');
  },
  async addStudent(f){
    const row = {full_name:f.full_name, phone:f.phone, program:f.program, university:f.university, curator_id:f.curator_id || ctx.me.id};
    const r = await sb.from('students').insert(row).select('id').single(); if (r.error) throw r.error;
    const code = await this.newInvite(r.data.id);
    return {student:{id:r.data.id, full_name:f.full_name, phone:f.phone}, code};
  },
  async newInvite(sid){
    const r = await sb.rpc('create_invite', {p_student_id:sid, p_days:Number(CFG.INVITE_DAYS) || 30}); if (r.error) throw r.error; return r.data;
  },
  async fileUrl(sid, type){
    const st = ctx.students.find(s => s.id === sid), p = st && st.docs[type] && st.docs[type].file_path; if (!p) return null;
    const r = await sb.storage.from('docs').createSignedUrl(p, 600); if (r.error) throw r.error; return r.data.signedUrl;
  },
  // ---- список учеников: каждое поле сохраняется отдельно, чужие правки в других полях не затираются
  async patchStudent(sid, v){ return must(await sb.from('students').update(v).eq('id', sid).select('id')); },
  async assign(ids, curator){ let n = 0; for (let i = 0; i < ids.length; i += 50){ const r = await sb.from('students').update({curator_id:curator}).in('id', ids.slice(i, i + 50)).select('id'); n += must(r).length; } return n; },
  async upsertRow(table, key, v){   // строка может ещё не существовать: сначала правим, если нет, то создаём
    for (let i = 0; i < 2; i++){
      let q = sb.from(table).update(v); Object.entries(key).forEach(([k, x]) => { q = q.eq(k, x); });
      const u = await q.select(Object.keys(key)[0]); if (u.error) throw u.error; if (u.data.length) return;
      const c = await sb.from(table).insert(Object.assign({}, key, v)); if (!c.error) return; if (c.error.code !== '23505') throw c.error;
    }
    throw new Error('forbidden');
  },
  patchPrivate(sid, v){ return this.upsertRow('student_private', {student_id:sid}, v); },
  patchStaff(sid, v){ return this.upsertRow('student_staff', {student_id:sid}, v); },
  setDoc(sid, type, status){ return this.upsertRow('documents', {student_id:sid, type}, {status, return_reason:null}); },
  async loadPrivate(ids){ const m = {}; for (let i = 0; i < ids.length; i += 50){ const r = await sb.from('student_private').select('student_id,birth_date,passport_no,address,zip').in('student_id', ids.slice(i, i + 50)); if (r.error) throw r.error; r.data.forEach(x => { m[x.student_id] = x; }); } return m; },
  async addApp(sid){ const r = await sb.from('applications').insert({student_id:sid}).select('id,student_id,university,program,deadline,status,portal_login').single(); if (r.error) throw r.error; return r.data; },
  async patchApp(sid, id, v){ return must(await sb.from('applications').update(v).eq('id', id).select('id')); },
  async delApp(sid, id){ return must(await sb.from('applications').delete().eq('id', id).select('id')); },
  async createStudent(f){ const r = await sb.from('students').insert(f).select('id').single(); if (r.error) throw r.error; return r.data.id; },
  async grantStaff(email, role, name){ const r = await sb.rpc('set_staff_role', {p_email:email, p_role:role, p_name:name}); if (r.error) throw r.error; },
  async approveStaff(uid, amo){ const r = await sb.rpc('approve_staff_request', {p_user_id:uid, p_amo_user_id:amo || null, p_name:''}); if (r.error) throw r.error; },
  async rejectStaff(uid){ const r = await sb.rpc('reject_staff_request', {p_user_id:uid}); if (r.error) throw r.error; }
};
const store = () => DEMO ? demo : live;
const spisok = window.ZaraSpisok({ctx, state, esc, ic, $, toast, errText, plural, daysLeft, parseDate, normPhone, DOCS, AGENCY_DOCS, amoLeadUrl, inviteCard, isStaff, store, render, refresh,
  reload:() => scheduleReload(0), pickFile, uniNames:(FEED.unis||[]).map(u => u.short || u.name),
  upload:async (sid, k, file) => { const f = await compressImage(file, 1600); if (f.size > MAX_FILE) throw new Error('too large'); await store().submitDoc(sid, k, f); }});

async function refresh(){
  if (DEMO){
    if (demo.data.as === 'pending'){ ctx.role = null; gate('pending', {name:'Дания Серикова', email:'dania@example.com'}); $('openSettings').hidden = false; return; }
    demo.apply(); render(); return; }
  let res; const seq = ctx.seq;
  if (ctx.saving) return scheduleReload(600);
  try{ res = await live.load(); }catch(e){
    const off = !navigator.onLine || /Failed to fetch|NetworkError|network/i.test(String(e && e.message || e));
    if (!ctx.role) gate(off ? 'offline' : 'error', errText(e)); else toast(errText(e)); return; }
  if (ctx.saving || ctx.seq !== seq) return scheduleReload(600);   // пока грузили, человек что-то поменял
  lastReload = Date.now();
  if (res.state !== 'ok'){
    unsubscribe(); ctx.role = null; ctx.me = null; ctx.students = [];
    if (ctx.inviteError){ gate('invite', ctx.inviteError); ctx.inviteError = null; return; }
    if (res.state === 'login') gate('login');
    else if (res.state === 'pending' || res.state === 'rejected'){ ctx.me = {name:res.name, email:res.email}; gate(res.state, res); }
    else gate('unbound');
    return;
  }
  if (ctx.inviteError){ toast('Ссылка уже использована. Открыли ваш кабинет', 4000); ctx.inviteError = null; }
  const first = !ctx.role;
  ctx.role = res.me.role; ctx.me = res.me; const was = new Map(ctx.students.map(s => [s.id, s.priv])); ctx.students = res.students; ctx.students.forEach(s => { if (was.get(s.id)) s.priv = was.get(s.id); }); ctx.staff = res.staff; ctx.amoStatuses = res.amoStatuses || [];
  ctx.requests = res.requests || []; ctx.amoUsers = res.amoUsers || [];
  if (ctx.role === 'student') state.sid = ctx.students[0].id;
  render();
  if (first) subscribe();
}
function scheduleReload(ms){ clearTimeout(reloadTimer); reloadTimer = setTimeout(refresh, ms == null ? 400 : ms); }
function subscribe(){
  if (DEMO || !sb || channel) return;
  try{
    channel = sb.channel('zara-db')
      .on('postgres_changes', {event:'*', schema:'public', table:'documents'}, () => scheduleReload())
      .on('postgres_changes', {event:'*', schema:'public', table:'students'}, () => scheduleReload())
      .on('postgres_changes', {event:'*', schema:'public', table:'amo_statuses'}, () => scheduleReload())
      .on('postgres_changes', {event:'*', schema:'public', table:'applications'}, () => scheduleReload())
      .on('postgres_changes', {event:'*', schema:'public', table:'student_staff'}, () => scheduleReload())
      .subscribe();
  }catch(e){ channel = null; }
}
function unsubscribe(){ if (channel && sb){ try{ sb.removeChannel(channel); }catch(e){} } channel = null; }

async function bootLive(){
  if (!configured()) return gate('setup');
  const bad = keyProblem(); if (bad) return gate('error', bad);
  gate('loading');
  try{ await loadScript(SB_JS); }catch(e){ return gate('error', 'Приложение не загрузилось. Проверьте интернет и обновите страницу.'); }
  sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {
    auth:{persistSession:true, autoRefreshToken:true, detectSessionInUrl:false, storageKey:'zara-auth-v2'}
  });
  const m = location.hash.match(/invite=([A-Za-z0-9_-]{10,})/);
  if (m) await claimInvite(decodeURIComponent(m[1]));
  else if (/access_token|error_description|type=signup/.test(location.hash)){
    // Ссылка из письма подтверждения: токены из адреса не берём, просто просим войти.
    const confirmed = /type=signup|access_token/.test(location.hash) && !/error/.test(location.hash);
    history.replaceState(null, '', location.pathname + location.search);
    if (confirmed) setTimeout(() => toast('Почта подтверждена. Войдите со своим email и паролем', 5000), 600);
  }
  await refresh();
  sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT'){ unsubscribe(); ctx.role = null; ctx.me = null; ctx.students = []; gate('login'); } });
}
async function claimInvite(code){
  history.replaceState(null, '', location.pathname + location.search);
  let {data:{session}} = await sb.auth.getSession();
  if (session && !session.user.is_anonymous){
    if (!confirm('Вы вошли как сотрудник. Выйти и открыть кабинет ученика по этой ссылке?')) return;
    await sb.auth.signOut(); session = null;
  }
  gate('loading', 'Открываем ваш кабинет…');
  if (!session){
    const r = await sb.auth.signInAnonymously();
    if (r.error){ ctx.inviteError = errText(r.error); return; }
  }
  const r = await sb.rpc('claim_invite', {p_code:code});
  if (r.error) ctx.inviteError = errText(r.error);
}

/* ------------------------------------------------------------------ действия */
let busy = false;
async function act(btn, fn){
  if (busy) return; busy = true; if (btn) btn.disabled = true;
  try{ await fn(); }catch(e){ toast(errText(e), 4200); }
  finally{ busy = false; if (btn && btn.isConnected) btn.disabled = false; }
}
function pickFile(cam){
  return new Promise(res => {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*,application/pdf';
    if (cam) inp.capture = 'environment';
    inp.onchange = () => res(inp.files && inp.files[0] || null); inp.click();
  });
}
function showInvite(name, phone, code, sid){
  ctx.lastInvite = {name, phone, sid, link:inviteLink(code)};
  state.peek = false; render();
  const c = $('inviteCard'); if (c) c.scrollIntoView({behavior:'smooth', block:'center'});
}

document.addEventListener('click', async e => {
  const t = e.target;
  if (isStaff() && await spisok.onClick(t, act)) return;
  if (t.closest('#openSettings') || t.closest('#openSettings2')){ openSheet(); return; }
  if (t.closest('#closeSettings') || t.closest('#sheetBg')){ sheet(false); return; }
  if (t.closest('#backBtn')){ state.peek = false; state.view = 'list'; render(); scrollTo(0,0); return; }
  if (t.closest('#logout')){
    if (DEMO){ demo.data.as = 'curator'; demo.save(); sheet(false); refresh(); return; }
    if (ctx.role === 'student' && !confirm('Выйти? Войти снова можно будет только по новой ссылке от куратора.')) return;
    sheet(false); unsubscribe(); if (sb) await sb.auth.signOut(); ctx.role = null; ctx.me = null; gate('login'); return;
  }
  const gt = t.closest('[data-gate]');
  if (gt && !DEMO){ gate(gt.dataset.gate); const f = document.querySelector('#gate input'); if (f) f.focus(); return; }
  if (t.closest('#recheck')){ act(t.closest('#recheck'), async () => { await refresh(); if (!ctx.role) toast('Админ пока не подтвердил заявку'); }); return; }
  const aps = t.closest('[data-approve-staff]');
  if (aps){
    const uid = aps.dataset.approveStaff, r = ctx.requests.find(x => x.user_id === uid); if (!r) return;
    const sel = Array.from(document.querySelectorAll('[data-amofor]')).find(x => x.dataset.amofor === uid);
    const amo = sel && sel.value ? Number(sel.value) : null, amoName = amo ? (ctx.amoUsers.find(a => a.amo_user_id === amo) || {}).name : '';
    if (!confirm(`Дать доступ куратора: ${r.name || r.email}?${amoName ? `\nВ amo это: ${amoName}.` : '\nБез связи с amo. Учеников назначите вручную.'}`)) return;
    act(aps, async () => { await store().approveStaff(uid, amo); await refresh(); toast(`${r.name || r.email}: теперь куратор`); });
    return;
  }
  const rjs = t.closest('[data-reject-staff]');
  if (rjs){
    const uid = rjs.dataset.rejectStaff, r = ctx.requests.find(x => x.user_id === uid); if (!r) return;
    if (!confirm(`Отклонить заявку ${r.name || r.email}? Доступа у него не будет.`)) return;
    act(rjs, async () => { await store().rejectStaff(uid); await refresh(); toast('Заявка отклонена'); });
    return;
  }
  if (t.closest('#reset')){ demo.reset(); state.screen = 'path'; state.peek = false; ctx.lastInvite = null; sheet(false); refresh(); toast('Демо-данные сброшены'); return; }
  const ins = t.closest('[data-install]');
  if (ins && deferredPrompt){ deferredPrompt.prompt(); deferredPrompt.userChoice.finally(() => { deferredPrompt = null; render(); }); return; }
  const go = t.closest('[data-go]');
  if (go){ const k = go.dataset.go; if (k === 'doc'){ state.doc = go.dataset.doc; state.screen = 'doc'; }
    else { if (go.dataset.uni) state.uni = go.dataset.uni; if (go.dataset.art) state.art = go.dataset.art; state.screen = k; } render(); scrollTo(0,0); $('screen').scrollTop = 0; return; }

  const up = t.closest('[data-upload]');
  if (up){
    const k = up.dataset.upload, st = S(); if (!st) return;
    const file = await pickFile(!!up.dataset.cam); if (!file) return;
    act(up, async () => {
      toast('Отправляем файл…', 15000);
      const f = await compressImage(file, 1600);
      if (f.size > MAX_FILE) throw new Error('too large');
      await store().submitDoc(st.id, k, f);
      state.screen = 'docs'; await refresh(); toast('Файл отправлен куратору');
    });
    return;
  }
  const vw = t.closest('[data-view]');
  if (vw){
    const [sid, k] = vw.dataset.view.split('|');
    if (busy) return;
    const w = DEMO ? null : window.open('', '_blank'); // открываем окно сразу, иначе iOS блокирует
    act(vw, async () => {
      const url = await store().fileUrl(sid, k);
      if (!url){ if (w) w.close(); toast(DEMO ? 'В демо открываются только файлы, загруженные в этой вкладке' : 'Файл не найден'); return; }
      if (w) w.location.href = url; else window.open(url, '_blank');
    });
    return;
  }
  const ac = t.closest('[data-accept]');
  if (ac){ const [sid, k] = ac.dataset.accept.split('|');
    act(ac, async () => { await store().review(sid, k, true); await refresh(); toast(`${DOCS[k].n}: принято`); }); return; }
  const rj = t.closest('[data-reject]');
  if (rj){
    const key = rj.dataset.reject, [sid, k] = key.split('|');
    const sel = Array.from(document.querySelectorAll('[data-reason]')).find(x => x.dataset.reason === key);
    let reason = sel && sel.value !== 'custom' ? REASONS[Number(sel.value)] : prompt('Что исправить? Ученик увидит этот текст.');
    if (!reason || !reason.trim()) return;
    act(rj, async () => { await store().review(sid, k, false, reason.trim()); await refresh(); toast(`${DOCS[k].n}: вернули ученику`); });
    return;
  }
  const op = t.closest('[data-open]');
  if (op){ state.sid = op.dataset.open; state.screen = 'path'; state.view = 'work'; state.card = null; state.peek = true; render(); scrollTo(0,0); return; }
  const inv = t.closest('[data-invite]');
  if (inv){
    const st = ctx.students.find(s => s.id === inv.dataset.invite); if (!st) return;
    if (!confirm(`Выдать новую ссылку для ${st.full_name}? Старая ссылка и текущий вход ученика перестанут работать.`)) return;
    act(inv, async () => { const code = await store().newInvite(st.id); if (!DEMO) await refresh(); showInvite(st.full_name, st.phone, code, st.id); });
    return;
  }
  const as = t.closest('[data-amosync]');
  if (as && !DEMO){
    act(as, async () => { toast('Обновляем из amo…', 20000); const d = await live.amoSync(); await refresh();
      toast(`amo: сделок ${d.leads||0}, новых ${d.created||0}, привязано ${d.linked||0}, обновлено ${(d.updated||0)+(d.left||0)}`, 5000); });
    return;
  }
  const cp = t.closest('[data-copy]');
  if (cp){ const ok = await copyText(cp.dataset.copy); toast(ok ? 'Ссылка скопирована' : 'Не получилось скопировать. Выделите ссылку и скопируйте сами'); return; }
});

document.addEventListener('input', e => { if (isStaff()) spisok.onInput(e.target); });
document.addEventListener('focusout', () => setTimeout(() => { if (ctx.deferred && isStaff() && !spisok.typing()) render(); }, 150));
document.addEventListener('change', e => {
  const t = e.target;
  if (isStaff() && spisok.onChange(t)) return;
  if (t.id === 'who'){ state.sid = t.value; state.screen = 'path'; state.view = 'work'; state.card = null; state.peek = true; render(); sheet(false); return; }
  if (t.id === 'demoAs'){ demo.data.as = t.value; demo.save(); state.screen = t.value.startsWith('demo-') ? 'home' : 'path'; state.peek = false; sheet(false); refresh(); scrollTo(0,0); return; }
  const sg = t.closest('[data-stage]');
  if (sg){ const st = ctx.students.find(s => s.id === sg.dataset.stage); if (!st) return;
    act(sg, async () => { await store().setStage(st.id, Number(sg.value), 'progress'); await refresh(); toast(`${st.short}: этап обновлён`); }); return; }
  const ss = t.closest('[data-status]');
  if (ss){ const st = ctx.students.find(s => s.id === ss.dataset.status); if (!st) return;
    act(ss, async () => { await store().setStage(st.id, st.stage, ss.value); await refresh(); toast(`${st.short}: статус обновлён`); }); return; }
});

document.addEventListener('submit', e => {
  const f = e.target; e.preventDefault();
  const btn = f.querySelector('[type=submit]');
  if (isStaff() && spisok.onSubmit(f, act)) return;
  if (f.id === 'loginForm'){
    act(btn, async () => {
      const r = await sb.auth.signInWithPassword({email:$('lEmail').value.trim(), password:$('lPass').value});
      if (r.error) return gate('login', errText(r.error));
      await refresh();
    });
  } else if (f.id === 'signupForm'){
    const name = $('sName').value.trim().replace(/\s+/g,' '), email = $('sEmail').value.trim().toLowerCase(), pass = $('sPass').value;
    if (name.length < 2){ toast('Укажите имя и фамилию'); return; }
    if (pass.length < 8 || !/\d/.test(pass) || !/[A-Za-zА-Яа-яЁё]/.test(pass)){ gate('signup', 'Пароль: не меньше 8 символов, буквы и цифры.'); $('sName').value = name; $('sEmail').value = email; return; }
    act(btn, async () => {
      const r = await sb.auth.signUp({email, password:pass, options:{data:{name}, emailRedirectTo: location.origin + location.pathname}});
      if (r.error){ gate('signup', errText(r.error)); $('sName').value = name; $('sEmail').value = email; return; }
      // Supabase не говорит, что email уже занят (защита от перебора): у такого «пользователя» нет identities.
      if (r.data.user && Array.isArray(r.data.user.identities) && !r.data.user.identities.length){ gate('login', 'Этот email уже зарегистрирован. Войдите с ним.'); return; }
      if (r.data.session) await refresh(); else gate('signupDone', email);
    });
  } else if (f.id === 'inviteForm'){
    const raw = $('iCode').value.trim(), m = raw.match(/invite=([A-Za-z0-9_-]{10,})/) || raw.match(/^([A-Za-z0-9_-]{10,})$/);
    if (!m){ toast('Это не похоже на ссылку для входа. Скопируйте её целиком из сообщения куратора.', 4000); return; }
    act(btn, async () => { await claimInvite(m[1]); await refresh(); });
  } else if (f.id === 'addForm'){
    const data = {full_name:$('fName').value.trim().replace(/\s+/g,' '), phone:$('fPhone').value.trim(), program:$('fProgram').value, university:$('fUni').value,
      curator_id: $('fCurator') ? $('fCurator').value : null};
    if (data.full_name.length < 2){ toast('Укажите имя ученика'); return; }
    act(btn, async () => {
      const r = await store().addStudent(data);
      $('fName').value = ''; $('fPhone').value = '';
      await refresh(); showInvite(data.full_name, data.phone, r.code); toast('Ученик добавлен, ссылка готова');
    });
  } else if (f.id === 'staffForm'){
    act(btn, async () => { await store().grantStaff($('tEmail').value.trim(), $('tRole').value, $('tName').value.trim()); $('tEmail').value = ''; $('tName').value = ''; await refresh(); toast('Роль назначена'); });
  }
});

// Обновление при возврате в приложение (подстраховка к реалтайму).
function onFocus(){ if (!DEMO && ctx.role && Date.now() - lastReload > 5000) scheduleReload(0); }
addEventListener('focus', onFocus);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') onFocus(); });
addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; if (ctx.role) render(); });
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  // Новая версия приложения: тихо перезагружаем страницу один раз, если пользователь ничего не вводит.
  const hadSW = !!navigator.serviceWorker.controller; let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadSW || reloaded) return;
    const typing = document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if (typing){ toast('Приложение обновилось. Новая версия откроется при следующем запуске', 4000); return; }
    reloaded = true; location.reload();
  });
  navigator.serviceWorker.register('sw.js').then(r => r.update()).catch(() => {});
}

/* ------------------------------------------------------------------ старт */
if (DEMO){ demo.load(); refresh(); }
else bootLive().catch(e => gate('error', errText(e)));
})();
