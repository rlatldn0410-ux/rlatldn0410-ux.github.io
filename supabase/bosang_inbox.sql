-- 보상관리 청구서 전달함 (PC → 내 휴대폰). 여러 번 실행해도 안전합니다.
create table if not exists public.bosang_inbox (
  uid uuid not null default auth.uid() references auth.users on delete cascade,
  box text not null,
  name text not null,
  part int not null default 0,
  parts int not null default 1,
  v text not null default '',
  body text not null,
  updated_at timestamptz not null default now(),
  primary key (uid, box, name, part)
);
alter table public.bosang_inbox enable row level security;
grant select, insert, update, delete on public.bosang_inbox to authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'bosang_inbox' and policyname = 'bosang_inbox_own') then
    create policy bosang_inbox_own on public.bosang_inbox for all to authenticated
      using (uid = (select auth.uid())) with check (uid = (select auth.uid()));
  end if;
end $$;
create or replace function public.bosang_inbox_touch() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create or replace trigger bosang_inbox_touch before insert or update on public.bosang_inbox
  for each row execute function public.bosang_inbox_touch();
notify pgrst, 'reload schema';
