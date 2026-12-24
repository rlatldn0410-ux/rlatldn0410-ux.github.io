-- 간병인 회원·청구 신청 (care.html / care-admin.html). 여러 번 실행해도 안전합니다.
-- 표는 아무도 직접 읽을 수 없고, 아래 함수로만 씁니다. 관리자 = 업무툴 staff 표의 승인된 admin.

create table if not exists public.care_members (
  id uuid primary key references auth.users on delete cascade,
  email text not null, name text not null, birth text not null, phone text not null,
  agree text not null, -- 동의한 동의서 날짜
  status text not null default 'approved' check (status in ('pending', 'approved', 'blocked')), -- 가입하면 바로 이용, 관리자가 차단 가능
  created_at timestamptz not null default now(), decided_at timestamptz, decided_by uuid, mailed_at timestamptz
);
create table if not exists public.care_requests (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.care_members on delete cascade,
  data jsonb not null,
  status text not null default 'new' check (status in ('new', 'done', 'rejected')),
  reason text, pdf text,
  created_at timestamptz not null default now(), decided_at timestamptz, decided_by uuid,
  mailed_new_at timestamptz, mailed_pdf_at timestamptz
);
-- 승인제였던 때 가입한 회원도 바로 이용
alter table public.care_members alter column status set default 'approved';
update public.care_members set status = 'approved' where status = 'pending';
-- 담당 직원과 이체확인증(장마다 JPEG)
alter table public.care_requests add column if not exists staff_id text;
alter table public.care_requests add column if not exists staff_name text;
alter table public.care_requests add column if not exists files jsonb not null default '[]';
-- 직원이 대신 신청하면 member_id는 비우고 입력한 직원을 남깁니다
alter table public.care_requests alter column member_id drop not null;
alter table public.care_requests add column if not exists entered_by uuid;
create index if not exists care_requests_member on public.care_requests (member_id, created_at desc);
create table if not exists public.care_config (k text primary key, v text not null);
alter table public.care_members enable row level security;
alter table public.care_requests enable row level security;
alter table public.care_config enable row level security;
revoke all on public.care_members, public.care_requests, public.care_config from anon, authenticated;

-- 간병인 가입: 가입 정보의 kind가 care일 때만 동작. 기존 직원 가입에는 영향이 없습니다.
-- 이름이 zz_로 시작해 직원 명단 등록 뒤에 실행되고, 간병인이 직원 승인 대기에 섞이지 않게 뺍니다.
create or replace function public.care_on_signup() returns trigger language plpgsql security definer set search_path = '' as $$
declare m jsonb := new.raw_user_meta_data;
begin
  if coalesce(m ->> 'kind', '') <> 'care' then return new; end if;
  if coalesce(m ->> 'name', '') = '' or length(m ->> 'name') > 20 or coalesce(m ->> 'birth', '') !~ '^\d{8}$' or coalesce(m ->> 'phone', '') !~ '^[0-9-]{9,13}$'
    or coalesce(m ->> 'agree', '') !~ '^\d{4}-\d\d-\d\d$' then
    raise exception 'care_profile';
  end if;
  insert into public.care_members (id, email, name, birth, phone, agree) values (new.id, new.email, m ->> 'name', m ->> 'birth', m ->> 'phone', m ->> 'agree') on conflict (id) do nothing;
  if to_regclass('public.staff') is not null then
    execute 'delete from public.staff where id::text = $1 and status = ''pending''' using new.id::text;
  end if;
  return new;
end $$;
drop trigger if exists zz_care_on_signup on auth.users;
create trigger zz_care_on_signup after insert on auth.users for each row execute function public.care_on_signup();

create or replace function public.care_ready() returns boolean language sql stable set search_path = '' as $$ select true $$;

create or replace function public.care_need_admin() returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (select 1 from public.staff s where s.id::text = auth.uid()::text and s.status = 'approved' and s.role = 'admin') then
    raise exception 'not_admin' using errcode = '42501';
  end if;
end $$;

-- 업무툴 직원이면 admin/staff, 아니면 null
create or replace function public.care_role() returns text language sql stable security definer set search_path = '' as $$
  select case when s.role = 'admin' then 'admin' else 'staff' end from public.staff s where s.id::text = auth.uid()::text and s.status = 'approved'
$$;

/* ---------- 회원 ---------- */
drop function if exists public.care_contacts();
drop function if exists public.care_staff(); -- 담당자 이름 목록은 care-api.js에 있습니다
-- 업무툴에 같은 이름으로 등록된 승인 직원. 없거나 동명이인이 둘 이상이면 null (엉뚱한 사람에게 가지 않게)
create or replace function public.care_staff_id(p_name text) returns text language sql stable security definer set search_path = '' as $$
  select case when count(*) = 1 then min(s.id::text) end from public.staff s where s.status = 'approved' and regexp_replace(s.name, '\s', '', 'g') = p_name
$$;
create or replace function public.care_phone(p_id text) returns text language sql stable security definer set search_path = '' as $$
  select t from (select regexp_replace(coalesce(s.phone, ''), '\D', '', 'g') t from public.staff s where s.id::text = p_id and s.status = 'approved') q where t ~ '^01\d{8,9}$'
$$;
-- 그 신청이 내 담당인지. 신청 뒤에 업무툴에 등록된 담당자도 볼 수 있게 이름으로 한 번 더 찾습니다
create or replace function public.care_mine(p_staff_id text, p_staff_name text) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce(coalesce(p_staff_id, public.care_staff_id(p_staff_name)) = auth.uid()::text, false)
$$;

create or replace function public.care_me() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('name', name, 'birth', birth, 'phone', phone, 'status', status) from public.care_members where id = auth.uid()
$$;

-- 결과: 담당자 휴대폰(신청자 문자 앱에 넣을 번호). 등록되지 않았으면 null
drop function if exists public.care_submit(jsonb);
drop function if exists public.care_submit(jsonb, text, jsonb);
create or replace function public.care_submit(p jsonb, p_staff text, p_files jsonb) returns text language plpgsql security definer set search_path = '' as $$
declare m public.care_members; d jsonb; n int; today date := (now() at time zone 'Asia/Seoul')::date; prev date; cur date; f date; t date; who text; agent boolean;
begin
  select * into m from public.care_members where id = auth.uid() for update;
  agent := m.id is null and public.care_role() is not null; -- 업무툴 승인 직원이 대신 신청
  if not agent and (m.id is null or m.status <> 'approved') then raise exception 'not_member' using errcode = '42501'; end if;
  if (select count(*) from public.care_requests where member_id = m.id and created_at > now() - interval '1 day') >= 10 then raise exception 'too_many'; end if;
  if jsonb_typeof(p -> 'days') is distinct from 'array' or length(p::text) > 30000 then raise exception 'bad_data'; end if;
  n := jsonb_array_length(p -> 'days'); f := (p ->> 'from')::date; t := (p ->> 'to')::date;
  if coalesce(p ->> 'agree', '') !~ '^\d{4}-\d\d-\d\d$' then raise exception 'bad_data'; end if;
  if n < 1 or n > 92 or f is null or t is null or f > t or t > today
    or coalesce((p ->> 'fee')::numeric, 0) not between 1 and 10000000
    or coalesce(length(p ->> 'ptName'), 0) not between 1 and 20 or coalesce(length(p ->> 'hospital'), 0) not between 1 and 40
    or coalesce(p ->> 'ptBirth', '') !~ '^\d{8}$' or coalesce(p ->> 'sex', '') not in ('남', '여') or coalesce(length(p ->> 'relation'), 0) not between 1 and 20
    or p ->> 'jobFrom' is null or (p ->> 'jobFrom')::date > f
    or (nullif(p ->> 'jobTo', '') is not null and (p ->> 'jobTo')::date < t) then raise exception 'bad_data'; end if;
  for d in select * from jsonb_array_elements(p -> 'days') loop
    cur := (d ->> 'd')::date;
    if cur is null or cur < f or cur > t or (prev is not null and cur <= prev) or coalesce((d ->> 'h')::numeric, 0) <= 0 or (d ->> 'h')::numeric > 24
      or jsonb_typeof(d -> 't') is distinct from 'array' or jsonb_array_length(d -> 't') < 1 then raise exception 'bad_data'; end if;
    prev := cur;
  end loop;
  who := btrim(p_staff);
  if coalesce(length(who), 0) not between 2 and 20 then raise exception 'bad_staff'; end if;
  if jsonb_typeof(p_files) is distinct from 'array' or jsonb_array_length(p_files) > 10 or length(p_files::text) > 8500000
    or exists (select 1 from jsonb_array_elements(p_files) x where coalesce(x #>> '{}', '') !~ '^/9j/') then raise exception 'bad_files'; end if;
  -- 간병인 인적사항: 회원은 화면 입력이 아니라 가입한 회원정보를 쓰고, 직원이 대신 신청할 때만 입력값을 씁니다
  if agent then
    if coalesce(length(p ->> 'cgName'), 0) not between 1 and 20 or coalesce(p ->> 'cgBirth', '') !~ '^\d{8}$' or coalesce(p ->> 'cgTel', '') !~ '^[0-9-]{9,13}$' then raise exception 'bad_data'; end if;
  else p := p || jsonb_build_object('cgName', m.name, 'cgBirth', m.birth, 'cgTel', m.phone); end if;
  insert into public.care_requests (member_id, entered_by, staff_id, staff_name, files, data) values (m.id, auth.uid(), public.care_staff_id(who), who, p_files, p);
  return public.care_phone(public.care_staff_id(who));
end $$;

create or replace function public.care_my_requests() returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('at', created_at, 'ptName', data ->> 'ptName', 'from', data ->> 'from', 'to', data ->> 'to', 'status', status, 'reason', reason) order by created_at desc), '[]')
  from public.care_requests where member_id = auth.uid()
$$;

/* ---------- 관리자 ---------- */
-- 관리자는 전체, 직원은 자기가 담당이거나 직접 넣은 신청만 봅니다 (회원 명단·인감은 관리자만)
create or replace function public.care_admin_list() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r text := public.care_role(); boss boolean := r = 'admin';
begin
  if r is null then raise exception 'not_staff' using errcode = '42501'; end if;
  return jsonb_build_object('admin', boss,
    'members', case when boss then (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'email', email, 'name', name, 'birth', birth, 'phone', phone, 'status', status, 'at', created_at) order by created_at desc), '[]') from public.care_members) else '[]' end,
    'requests', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'data', data, 'status', status, 'reason', reason, 'at', created_at, 'done', decided_at, 'staff', staff_name, 'files', jsonb_array_length(files), 'pdf', pdf is not null) order by created_at desc), '[]')
      from (select * from public.care_requests where boss or entered_by = auth.uid() or public.care_mine(staff_id, staff_name) order by created_at desc limit 300) q),
    'seal', case when boss then (select v from public.care_config where k = 'seal') end);
end $$;

create or replace function public.care_files(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if public.care_role() is null then raise exception 'not_staff' using errcode = '42501'; end if;
  return (select files from public.care_requests where id = p_id and (public.care_role() = 'admin' or entered_by = auth.uid() or public.care_mine(staff_id, staff_name)));
end $$;
create or replace function public.care_pdf(p_id uuid) returns text language plpgsql stable security definer set search_path = '' as $$
begin
  if public.care_role() is null then raise exception 'not_staff' using errcode = '42501'; end if;
  return (select pdf from public.care_requests where id = p_id and (public.care_role() = 'admin' or entered_by = auth.uid() or public.care_mine(staff_id, staff_name)));
end $$;

create or replace function public.care_admin_contacts(p_names jsonb) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.care_need_admin();
  return (select jsonb_agg(jsonb_build_object('name', c.n, 'reg', public.care_staff_id(c.n) is not null, 'sms', public.care_phone(public.care_staff_id(c.n)) is not null) order by c.o) from jsonb_array_elements_text(p_names) with ordinality c(n, o));
end $$;

create or replace function public.care_admin_member(p_id uuid, p_status text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.care_need_admin();
  update public.care_members set status = p_status, decided_at = now(), decided_by = auth.uid() where id = p_id;
end $$;

create or replace function public.care_admin_seal(p_seal text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.care_need_admin();
  if p_seal !~ '^data:image/(png|jpeg);base64,' or length(p_seal) > 700000 then raise exception 'bad_seal'; end if;
  insert into public.care_config values ('seal', p_seal) on conflict (k) do update set v = excluded.v;
end $$;

-- 관리자가 내용을 확인하고 날인한 PDF를 저장 (이체확인증은 이 PDF 뒤쪽에 합쳐져 따로 남기지 않음) → 알림 대기
create or replace function public.care_admin_finish(p_id uuid, p_pdf text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.care_need_admin();
  if left(p_pdf, 7) <> 'JVBERi0' or length(p_pdf) > 14000000 then raise exception 'bad_pdf'; end if;
  update public.care_requests set status = 'done', pdf = p_pdf, files = '[]', reason = null, decided_at = now(), decided_by = auth.uid(), mailed_pdf_at = null where id = p_id and status = 'new';
  if not found then raise exception 'already'; end if;
end $$;

create or replace function public.care_admin_reject(p_id uuid, p_reason text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.care_need_admin();
  update public.care_requests set status = 'rejected', files = '[]', reason = left(p_reason, 200), decided_at = now(), decided_by = auth.uid() where id = p_id and status = 'new';
  if not found then raise exception 'already'; end if;
end $$;

create or replace function public.care_admin_delete(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.care_need_admin();
  delete from public.care_requests where id = p_id;
end $$;

/* ---------- 메일 (Google Apps Script가 연결번호로 가져감) ---------- */
insert into public.care_config values ('mail_token', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')) on conflict (k) do nothing;

create or replace function public.care_mail_check(p_token text) returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.care_config where k = 'mail_token' and v = p_token) then raise exception 'bad_token' using errcode = '42501'; end if;
end $$;

-- 보낼 메일을 한 번에 한 건씩 돌려줍니다. 없으면 null
create or replace function public.care_mail_next(p_token text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  perform public.care_mail_check(p_token);
  select jsonb_build_object('kind', 'done', 'id', q.id, 'data', q.data - 'days', 'count', jsonb_array_length(q.data -> 'days'), 'pdf', q.pdf, 'staff', q.staff_name) into r
    from public.care_requests q where q.status = 'done' and q.pdf is not null and q.mailed_pdf_at is null order by q.decided_at limit 1;
  if r is not null then return r; end if;
  select jsonb_build_object('kind', 'new', 'id', q.id, 'data', q.data - 'days', 'count', jsonb_array_length(q.data -> 'days'), 'files', jsonb_array_length(q.files), 'staff', q.staff_name) into r
    from public.care_requests q where q.status = 'new' and q.mailed_new_at is null order by q.created_at limit 1;
  if r is not null then return r; end if;
  select jsonb_build_object('kind', 'join', 'id', m.id, 'data', jsonb_build_object('name', m.name, 'birth', m.birth, 'phone', m.phone, 'email', m.email)) into r
    from public.care_members m where m.status = 'approved' and m.mailed_at is null order by m.created_at limit 1;
  return r;
end $$;

-- 발송 완료 표시. 날인된 PDF는 담당자가 내려받을 수 있게 90일 두었다가 서버에서 지웁니다 (메일에는 남음).
create or replace function public.care_mail_sent(p_token text, p_kind text, p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.care_mail_check(p_token);
  if p_kind = 'join' then update public.care_members set mailed_at = now() where id = p_id;
  elsif p_kind = 'new' then update public.care_requests set mailed_new_at = now() where id = p_id;
  elsif p_kind = 'done' then update public.care_requests set mailed_pdf_at = now() where id = p_id;
  end if;
  update public.care_requests set pdf = null where pdf is not null and mailed_pdf_at < now() - interval '90 days';
  delete from public.care_requests where created_at < now() - interval '3 years'; -- 동의서의 보관 기간
end $$;

/* ---------- 실행 권한 ---------- */
revoke execute on function public.care_on_signup(), public.care_need_admin(), public.care_mail_check(text), public.care_role(), public.care_admin_contacts(jsonb), public.care_staff_id(text), public.care_phone(text), public.care_mine(text, text), public.care_files(uuid), public.care_pdf(uuid),
  public.care_me(), public.care_submit(jsonb, text, jsonb), public.care_my_requests(), public.care_admin_list(), public.care_admin_member(uuid, text), public.care_admin_seal(text), public.care_admin_finish(uuid, text), public.care_admin_reject(uuid, text), public.care_admin_delete(uuid),
  public.care_mail_next(text), public.care_mail_sent(text, text, uuid), public.care_ready() from public, anon, authenticated;
grant execute on function public.care_ready(), public.care_mail_next(text), public.care_mail_sent(text, text, uuid) to anon, authenticated;
grant execute on function public.care_me(), public.care_admin_contacts(jsonb), public.care_files(uuid), public.care_pdf(uuid), public.care_submit(jsonb, text, jsonb), public.care_my_requests(), public.care_admin_list(), public.care_admin_member(uuid, text),
  public.care_admin_seal(text), public.care_admin_finish(uuid, text), public.care_admin_reject(uuid, text), public.care_admin_delete(uuid) to authenticated;
notify pgrst, 'reload schema';

-- 아래에 나오는 값을 복사해 care-mail/Code.gs의 TOKEN에 넣으세요 (다른 사람에게 보내지 마세요)
select v as "메일 연결번호" from public.care_config where k = 'mail_token';
