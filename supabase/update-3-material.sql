-- =====================================================================
-- BSG Orga – Update 3: Bereich „Material“ (Ordner mit Songs, Demos,
-- Pressefotos, Dokumenten …) mit Papierkorb
-- Einmal komplett im Supabase SQL Editor ausführen (nach Update 2).
-- =====================================================================

-- Ordner (beliebig verschachtelt)
create table if not exists public.folders (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.folders (id) on delete cascade,
  name text not null,
  description text not null default '',
  icon text not null default '',
  position int not null default 100,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists folders_parent_id_idx on public.folders (parent_id);

-- Dateien. deleted_at gesetzt = im Papierkorb (wird nach 30 Tagen endgültig gelöscht)
create table if not exists public.files (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid not null references public.folders (id) on delete cascade,
  name text not null,
  path text not null unique,
  thumb_path text,
  mime_type text not null default '',
  size bigint not null default 0,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid references public.profiles (id) on delete set null
);
create index if not exists files_folder_id_idx on public.files (folder_id);
create index if not exists files_deleted_at_idx on public.files (deleted_at);

alter table public.folders enable row level security;
alter table public.files enable row level security;

do $$
declare t text;
begin
  foreach t in array array['folders', 'files'] loop
    execute format('drop policy if exists "%1$s_select" on public.%1$I', t);
    execute format('drop policy if exists "%1$s_insert" on public.%1$I', t);
    execute format('drop policy if exists "%1$s_update" on public.%1$I', t);
    execute format('drop policy if exists "%1$s_delete" on public.%1$I', t);
    execute format('create policy "%1$s_select" on public.%1$I for select to authenticated using (true)', t);
    execute format('create policy "%1$s_insert" on public.%1$I for insert to authenticated with check (true)', t);
    execute format('create policy "%1$s_update" on public.%1$I for update to authenticated using (true) with check (true)', t);
    execute format('create policy "%1$s_delete" on public.%1$I for delete to authenticated using (true)', t);
  end loop;
end $$;

-- Grundstruktur (nur anlegen, wenn es noch keine Hauptordner gibt)
insert into public.folders (name, description, icon, position)
select * from (values
  ('Songs', 'Fertige Songs, Masters & Instrumentals', 'music', 1),
  ('Demos', 'Ideen, Skizzen & Proberaum-Mitschnitte', 'mic', 2),
  ('Pressefotos', 'Bandfotos in voller Auflösung', 'camera', 3),
  ('Logos & Artwork', 'Logos, Cover, Grafiken für Social Media & Merch', 'palette', 4),
  ('Rider & Technik', 'Rider, Technical Rider, Stageplot, Input-Liste', 'sliders', 5),
  ('Verträge & Dokumente', 'Bandvertrag, Gig-Verträge, Travel Party, GEMA …', 'file', 6)
) as v(name, description, icon, position)
where not exists (select 1 from public.folders where parent_id is null);

-- Eigener privater Speicher, alle Dateitypen erlaubt.
-- Größe pro Datei: richtet sich nach dem Supabase-Tarif (gratis 50 MB, Pro einstellbar,
-- siehe README „Material“).
insert into storage.buckets (id, name, public)
values ('material', 'material', false)
on conflict (id) do nothing;

drop policy if exists "material_files_read" on storage.objects;
create policy "material_files_read" on storage.objects for select to authenticated
  using (bucket_id = 'material');
drop policy if exists "material_files_upload" on storage.objects;
create policy "material_files_upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'material');
drop policy if exists "material_files_delete" on storage.objects;
create policy "material_files_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'material');

grant select, insert, update, delete on all tables in schema public to authenticated;
