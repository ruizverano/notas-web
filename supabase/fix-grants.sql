-- Reparación completa para 403 en /rest/v1/notes
-- SQL Editor → pegar → Run query

create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  text text not null,
  image_path text,
  created_at timestamptz not null default now()
);

create index if not exists notes_user_id_created_at_idx
  on public.notes (user_id, created_at desc);

grant usage on schema public to postgres, anon, authenticated, service_role;
grant select, insert, update, delete on table public.notes to anon, authenticated, service_role;

alter table public.notes enable row level security;

drop policy if exists "notes_select_own" on public.notes;
create policy "notes_select_own"
  on public.notes for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "notes_insert_own" on public.notes;
create policy "notes_insert_own"
  on public.notes for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "notes_update_own" on public.notes;
create policy "notes_update_own"
  on public.notes for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "notes_delete_own" on public.notes;
create policy "notes_delete_own"
  on public.notes for delete
  to authenticated
  using (auth.uid() = user_id);

-- Refresca la caché de la API
notify pgrst, 'reload schema';

-- Verificación: debes ver 4 políticas
select policyname, cmd, roles
from pg_policies
where schemaname = 'public' and tablename = 'notes';
