-- Ejecutar en: Supabase Dashboard → SQL Editor → New query → Run

-- 1) Tabla de notas (Postgres)
create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  text text not null,
  image_path text,
  created_at timestamptz not null default now()
);

create index if not exists notes_user_id_created_at_idx
  on public.notes (user_id, created_at desc);

alter table public.notes enable row level security;

-- Tablas creadas por SQL no heredan siempre los GRANT del Table Editor.
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.notes to authenticated;

drop policy if exists "notes_select_own" on public.notes;
create policy "notes_select_own"
  on public.notes for select
  using (auth.uid() = user_id);

drop policy if exists "notes_insert_own" on public.notes;
create policy "notes_insert_own"
  on public.notes for insert
  with check (auth.uid() = user_id);

drop policy if exists "notes_update_own" on public.notes;
create policy "notes_update_own"
  on public.notes for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "notes_delete_own" on public.notes;
create policy "notes_delete_own"
  on public.notes for delete
  using (auth.uid() = user_id);

-- Opcional: Realtime (para que otras pestañas se actualicen solas)
do $$
begin
  alter publication supabase_realtime add table public.notes;
exception
  when duplicate_object then null;
end $$;

-- 2) Bucket de imágenes
insert into storage.buckets (id, name, public)
values ('note-images', 'note-images', true)
on conflict (id) do nothing;

-- 3) Storage: cada usuario solo toca su carpeta {uid}/...
drop policy if exists "note_images_select_own" on storage.objects;
create policy "note_images_select_own"
  on storage.objects for select
  using (
    bucket_id = 'note-images'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "note_images_insert_own" on storage.objects;
create policy "note_images_insert_own"
  on storage.objects for insert
  with check (
    bucket_id = 'note-images'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "note_images_delete_own" on storage.objects;
create policy "note_images_delete_own"
  on storage.objects for delete
  using (
    bucket_id = 'note-images'
    and auth.uid()::text = (storage.foldername(name))[1]
  );
