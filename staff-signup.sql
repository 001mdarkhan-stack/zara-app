-- =====================================================================
-- Zara — самостоятельная регистрация сотрудников (миграция 27.11, поверх schema.sql и amo.sql).
-- Только добавляет: таблица staff_requests, триггер на новых пользователей, 4 функции.
-- Существующие таблицы, политики и данные не меняются. Повторный запуск безопасен.
--
-- Как работает:
--   1) человек жмёт «Регистрация» (имя, email, пароль) → в auth.users новый пользователь;
--   2) триггер кладёт заявку в staff_requests (status = pending). Профиля (роли) у него нет,
--      значит RLS не пускает ни к ученикам, ни к документам — он видит только экран ожидания;
--   3) админ в консоли: «Одобрить как куратора» (+ выбрать пользователя amo) или «Отклонить».
--      Одобрение создаёт профиль curator, подтверждает почту, связывает amo_users
--      и сразу назначает куратором учеников, у которых он ответственный в amo.
-- =====================================================================

create table if not exists public.staff_requests (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  email       text not null default '',
  name        text not null default '',
  status      text not null default 'pending' check (status in ('pending','approved','rejected')),
  amo_user_id bigint,
  created_at  timestamptz not null default now(),
  decided_at  timestamptz,
  decided_by  uuid
);
alter table public.staff_requests enable row level security;
revoke all on public.staff_requests from anon, authenticated;
grant select on public.staff_requests to authenticated;          -- писать можно только через функции ниже
drop policy if exists staff_requests_select on public.staff_requests;
create policy staff_requests_select on public.staff_requests for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- Триггер: каждый новый НЕ анонимный пользователь → заявка pending.
create or replace function public.on_auth_user_created() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(new.is_anonymous, false) or new.email is null then
    return new;
  end if;
  begin
    insert into public.staff_requests (user_id, email, name)
    values (new.id, lower(new.email), left(btrim(coalesce(new.raw_user_meta_data->>'name', '')), 120))
    on conflict (user_id) do nothing;
  exception when others then null;  -- регистрация не должна падать из-за заявки
  end;
  return new;
end $$;
drop trigger if exists zara_on_auth_user_created on auth.users;
create trigger zara_on_auth_user_created after insert on auth.users
  for each row execute function public.on_auth_user_created();

-- Подстраховка: вошёл email-пользователь без роли и без заявки (создан раньше) → создать заявку себе.
create or replace function public.request_staff_access(p_name text default '') returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_anon boolean;
  v_status text;
begin
  if v_uid is null then raise exception 'forbidden'; end if;
  select u.email, coalesce(u.is_anonymous, false) into v_email, v_anon from auth.users u where u.id = v_uid;
  if v_anon or v_email is null then raise exception 'forbidden'; end if;
  if exists (select 1 from public.profiles p where p.id = v_uid) then return 'has_role'; end if;
  insert into public.staff_requests (user_id, email, name)
  values (v_uid, lower(v_email), left(btrim(coalesce(p_name, '')), 120))
  on conflict (user_id) do update set name = case when btrim(coalesce(p_name,'')) = '' then public.staff_requests.name else excluded.name end
  returning status into v_status;
  return v_status;
end $$;

-- Админ: одобрить как куратора.
create or replace function public.approve_staff_request(p_user_id uuid, p_amo_user_id bigint default null, p_name text default '') returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  r public.staff_requests;
  v_name text;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select * into r from public.staff_requests where user_id = p_user_id for update;
  if r.user_id is null then raise exception 'request_not_found'; end if;
  if p_amo_user_id is not null and not exists (select 1 from public.amo_users a where a.amo_user_id = p_amo_user_id) then
    raise exception 'amo_user_not_found';
  end if;
  v_name := coalesce(nullif(btrim(p_name), ''), nullif(r.name, ''), split_part(r.email, '@', 1));
  -- админа понижать нельзя; ученика (анонимного) сюда не попасть — заявки только у email-пользователей
  insert into public.profiles as p (id, role, name) values (p_user_id, 'curator', v_name)
  on conflict (id) do update set role = case when p.role = 'admin' then 'admin' else 'curator' end, name = excluded.name;
  -- одобрение админом = подтверждение почты (письма на чужие адреса Supabase без своего SMTP не шлёт)
  update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = p_user_id;
  if p_amo_user_id is not null then
    update public.amo_users set profile_id = p_user_id where amo_user_id = p_amo_user_id;
    update public.students set curator_id = p_user_id where amo_responsible_id = p_amo_user_id;
  end if;
  update public.staff_requests set status = 'approved', amo_user_id = p_amo_user_id, name = v_name,
    decided_at = now(), decided_by = auth.uid() where user_id = p_user_id;
  return p_user_id;
end $$;

-- Админ: отклонить. Пользователь остаётся без роли и ничего не видит; данные не удаляются.
create or replace function public.reject_staff_request(p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if exists (select 1 from public.profiles p where p.id = p_user_id) then raise exception 'already_staff'; end if;
  update public.staff_requests set status = 'rejected', decided_at = now(), decided_by = auth.uid() where user_id = p_user_id;
  if not found then raise exception 'request_not_found'; end if;
end $$;

revoke execute on function public.on_auth_user_created()                    from public, anon, authenticated;
revoke execute on function public.request_staff_access(text)                from public, anon;
revoke execute on function public.approve_staff_request(uuid, bigint, text) from public, anon;
revoke execute on function public.reject_staff_request(uuid)                from public, anon;
grant  execute on function public.request_staff_access(text)                to authenticated;
grant  execute on function public.approve_staff_request(uuid, bigint, text) to authenticated;
grant  execute on function public.reject_staff_request(uuid)                to authenticated;

-- Уже зарегистрированные email-пользователи без роли → заявки (чтобы админ их увидел).
insert into public.staff_requests (user_id, email, name)
select u.id, lower(u.email), left(btrim(coalesce(u.raw_user_meta_data->>'name', '')), 120)
from auth.users u
where not coalesce(u.is_anonymous, false) and u.email is not null
  and not exists (select 1 from public.profiles p where p.id = u.id)
on conflict (user_id) do nothing;
