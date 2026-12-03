(function(){
'use strict';
const CFG = window.OPROS_CONFIG || {};
const $ = id => document.getElementById(id);
const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {
  // тот же ключ сессии, что в приложении Zara: вошли там — здесь уже вошли
  auth:{persistSession:true, autoRefreshToken:true, detectSessionInUrl:false, storageKey:'zara-auth-v2'}
});
const Q = [['q_speed','Отвечает быстро'],['q_docs','Документы'],['q_move','Общежитие и встреча'],['q_clear','Объясняет понятно'],['q_overall','Доволен в целом']];
const SW = {no:'Не хочет менять', maybe:'Пока не знает', yes:'Хочет сменить'};
let rows = [], isAdmin = false;

const show = id => ['login','noAccess','report'].forEach(x => $(x).classList.toggle('hidden', x !== id));
function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function fmtDate(s){ return new Date(s).toLocaleString('ru-RU', {day:'2-digit', month:'2-digit', year:'numeric', hour:'2-digit', minute:'2-digit'}); }
function avg(list, k){ const v = list.map(r => r[k]).filter(x => x != null); return v.length ? v.reduce((a,b) => a + b, 0) / v.length : null; }
function f1(x){ return x == null ? '—' : x.toFixed(1).replace('.', ','); }
function nameOf(r){ return r.curator_name || 'Не указан'; }
function fail(msg){ $('err').textContent = msg; $('err').classList.remove('hidden'); }

async function start(){
  $('loading').classList.remove('hidden');
  const { data:{ session } } = await sb.auth.getSession();
  if (!session) { $('loading').classList.add('hidden'); show('login'); return; }
  const [{ data:prof }, { data:can }] = await Promise.all([
    sb.from('profiles').select('role').eq('id', session.user.id).maybeSingle(),
    sb.rpc('can_read_feedback')
  ]);
  isAdmin = prof && prof.role === 'admin';
  if (!can) { $('loading').classList.add('hidden'); show('noAccess'); return; }
  const { data, error } = await sb.from('curator_feedback')
    .select('id,curator_name,q_speed,q_docs,q_move,q_clear,q_overall,q_switch,improve,extra,created_at')
    .order('created_at', {ascending:false}).limit(2000);
  $('loading').classList.add('hidden');
  if (error) { fail('Не загрузилось: ' + error.message); return; }
  rows = data || [];
  const names = [...new Set(rows.map(nameOf))].sort((a,b) => a.localeCompare(b, 'ru'));
  $('fCurator').innerHTML = '<option value="">Все кураторы</option>' + names.map(n => '<option>' + esc(n) + '</option>').join('');
  show('report');
  $('viewers').classList.toggle('hidden', !isAdmin);
  if (isAdmin) loadViewers();
  render();
}

function filtered(){
  const c = $('fCurator').value, d = +$('fPeriod').value;
  const from = d ? Date.now() - d * 864e5 : 0;
  return rows.filter(r => (!c || nameOf(r) === c) && new Date(r.created_at).getTime() >= from);
}

function render(){
  const list = filtered();
  const yes = list.filter(r => r.q_switch === 'yes').length;
  const lowOverall = list.filter(r => r.q_overall <= 2).length;
  $('stats').innerHTML = [
    [list.length, 'ответов'],
    [f1(avg(list, 'q_overall')), 'доволен в целом, из 5'],
    [yes, 'хотят сменить куратора'],
    [lowOverall, 'оценок 1–2']
  ].map(([b, s]) => '<div class="stat"><b>' + b + '</b><span>' + s + '</span></div>').join('');

  const by = {};
  list.forEach(r => (by[nameOf(r)] = by[nameOf(r)] || []).push(r));
  const cur = Object.keys(by).sort((a,b) => (avg(by[a],'q_overall') || 0) - (avg(by[b],'q_overall') || 0));
  $('cur').innerHTML = cur.length ? cur.map(n => {
    const l = by[n], y = l.filter(r => r.q_switch === 'yes').length;
    return '<div class="cur-card"><div class="cur-head"><h3>' + esc(n) + '</h3><span>' + l.length + ' отв.' + (y ? ' · <b style="color:var(--pop-ink)">' + y + ' хотят сменить</b>' : '') + '</span></div>' +
      '<div class="bars">' + Q.map(([k, t]) => { const a = avg(l, k); return '<span>' + t + '</span><div class="bar"><i class="' + (a != null && a < 3 ? 'low' : '') + '" style="width:' + (a == null ? 0 : a / 5 * 100) + '%"></i></div><b>' + f1(a) + '</b>'; }).join('') + '</div></div>';
  }).join('') : '<p class="empty">Пока нет ответов.</p>';

  $('list').innerHTML = list.length ? list.map(r =>
    '<article class="ans"><div class="ans-top"><span><b>' + esc(nameOf(r)) + '</b> · ' + fmtDate(r.created_at) + '</span><span class="tag ' + r.q_switch + '">' + SW[r.q_switch] + '</span></div>' +
    '<div class="scores">' + Q.map(([k, t]) => '<span>' + t + ': <b>' + (r[k] == null ? 'не было' : r[k]) + '</b></span>').join('') + '</div>' +
    (r.improve ? '<p><small>Что делать лучше</small>' + esc(r.improve) + '</p>' : '') +
    (r.extra ? '<p><small>Заре</small>' + esc(r.extra) + '</p>' : '') +
    (isAdmin ? '<button class="del" data-id="' + r.id + '" type="button">Удалить ответ</button>' : '') +
    '</article>').join('') : '<p class="empty">Пока нет ответов. Отправьте студентам ссылку на опрос.</p>';
}

async function loadViewers(){
  const { data, error } = await sb.from('opros_viewers').select('user_id,email,created_at').order('created_at');
  if (error) { $('vList').innerHTML = '<p class="q-hint">Не загрузилось</p>'; return; }
  $('vList').innerHTML = (data && data.length ? data.map(v =>
    '<div class="ans-top" style="padding:8px 0;border-bottom:1px solid var(--line)"><span>' + esc(v.email) + '</span><button class="del" data-vid="' + v.user_id + '" type="button">Убрать доступ</button></div>').join('')
    : '<p class="q-hint" style="margin:0">Пока только вы.</p>');
}

$('vForm').addEventListener('submit', async e => {
  e.preventDefault();
  const em = $('vEmail').value.trim(); $('vErr').classList.add('hidden');
  const { data, error } = await sb.rpc('add_opros_viewer', {p_email: em});
  if (error || data !== 'ok') {
    $('vErr').textContent = data === 'no_user' ? 'Такой почты нет в приложении. Пусть человек сначала зарегистрируется в приложении Zara.' : 'Не получилось добавить.';
    $('vErr').classList.remove('hidden'); return;
  }
  $('vEmail').value = ''; loadViewers();
});
$('vList').addEventListener('click', async e => {
  const id = e.target.getAttribute('data-vid'); if (!id) return;
  if (!confirm('Убрать доступ к ответам?')) return;
  await sb.rpc('remove_opros_viewer', {p_user_id: id}); loadViewers();
});

$('list').addEventListener('click', async e => {
  const id = e.target.getAttribute('data-id'); if (!id) return;
  if (!confirm('Удалить этот ответ навсегда?')) return;
  const { error } = await sb.from('curator_feedback').delete().eq('id', id);
  if (error) { fail('Не удалилось: ' + error.message); return; }
  rows = rows.filter(r => String(r.id) !== id); render();
});

$('csvBtn').addEventListener('click', () => {
  const head = ['Дата','Куратор','Отвечает быстро','Документы','Общежитие и встреча','Объясняет понятно','Доволен в целом','Сменить куратора','Что делать лучше','Заре'];
  const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const lines = [head.map(q).join(';')].concat(filtered().map(r => [fmtDate(r.created_at), nameOf(r), r.q_speed, r.q_docs, r.q_move, r.q_clear, r.q_overall, SW[r.q_switch], r.improve, r.extra].map(q).join(';')));
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + lines.join('\n')], {type:'text/csv;charset=utf-8'}));
  a.download = 'opros-kuratory.csv'; a.click();
});

$('fCurator').addEventListener('change', render);
$('fPeriod').addEventListener('change', render);
$('loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  $('lErr').classList.add('hidden'); $('lBtn').disabled = true;
  const { error } = await sb.auth.signInWithPassword({email:$('lEmail').value.trim(), password:$('lPass').value});
  $('lBtn').disabled = false;
  if (error) { $('lErr').textContent = 'Неверная почта или пароль.'; $('lErr').classList.remove('hidden'); return; }
  start();
});
const out = async () => { await sb.auth.signOut(); location.reload(); };
$('outBtn').addEventListener('click', out);
$('outBtn2').addEventListener('click', out);

start().catch(() => { $('loading').classList.add('hidden'); fail('Нет связи с сервером. Обновите страницу.'); });
})();
