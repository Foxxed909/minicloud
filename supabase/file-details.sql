begin;
create table if not exists public.minicloud_items (
  account uuid not null references auth.users(id) on delete cascade,
  object_id uuid not null,
  name text not null check (length(name) between 1 and 1024),
  folder text not null default '' check (length(folder) <= 256),
  digest text check (digest ~ '^[0-9a-f]{64}$'),
  starred boolean not null default false,
  trashed boolean not null default false,
  primary key(account, object_id)
);
alter table public.minicloud_items enable row level security;
revoke all on public.minicloud_items from public, anon, authenticated;
grant select, insert, update, delete on public.minicloud_items to authenticated;
drop policy if exists minicloud_private_details on public.minicloud_items;
create policy minicloud_private_details on public.minicloud_items for all to authenticated
using (account = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') = 'false')
with check (account = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') = 'false');
commit;
