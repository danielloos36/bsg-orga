-- =====================================================================
-- BSG Orga – Update 2: Anhänge, Diskussion bei Terminen, @-Erwähnungen,
-- Aufgaben pro Termin, Checklisten in Kommentaren
-- Einmal komplett im Supabase SQL Editor ausführen (nach schema.sql).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Aufgaben einem Termin zuordnen („Wer macht was?“)
-- ---------------------------------------------------------------------
alter table public.tasks add column if not exists event_id uuid references public.events (id) on delete set null;
create index if not exists tasks_event_id_idx on public.tasks (event_id);

-- ---------------------------------------------------------------------
-- Erwähnungen in Kommentaren
-- ---------------------------------------------------------------------
alter table public.task_comments add column if not exists mentions uuid[] not null default '{}';

-- ---------------------------------------------------------------------
-- Diskussion bei Terminen
-- ---------------------------------------------------------------------
create table if not exists public.event_comments (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null default auth.uid(),
  body text not null,
  mentions uuid[] not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists event_comments_event_id_idx on public.event_comments (event_id);

alter table public.event_comments enable row level security;
drop policy if exists "event_comments_select" on public.event_comments;
create policy "event_comments_select" on public.event_comments for select to authenticated using (true);
drop policy if exists "event_comments_insert" on public.event_comments;
create policy "event_comments_insert" on public.event_comments for insert to authenticated
  with check (author_id = auth.uid());
drop policy if exists "event_comments_delete_own" on public.event_comments;
create policy "event_comments_delete_own" on public.event_comments for delete to authenticated
  using (author_id = auth.uid());

-- ---------------------------------------------------------------------
-- Anhänge (Fotos, PDFs) an Aufgaben, Notizen und Terminen
-- ---------------------------------------------------------------------
create table if not exists public.attachments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid references public.tasks (id) on delete cascade,
  note_id uuid references public.notes (id) on delete cascade,
  event_id uuid references public.events (id) on delete cascade,
  path text not null unique,
  name text not null,
  mime_type text not null default '',
  size int not null default 0,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  check (num_nonnulls(task_id, note_id, event_id) = 1)
);
create index if not exists attachments_task_id_idx on public.attachments (task_id);
create index if not exists attachments_note_id_idx on public.attachments (note_id);
create index if not exists attachments_event_id_idx on public.attachments (event_id);

alter table public.attachments enable row level security;
drop policy if exists "attachments_select" on public.attachments;
create policy "attachments_select" on public.attachments for select to authenticated using (true);
drop policy if exists "attachments_insert" on public.attachments;
create policy "attachments_insert" on public.attachments for insert to authenticated with check (true);
drop policy if exists "attachments_delete" on public.attachments;
create policy "attachments_delete" on public.attachments for delete to authenticated using (true);

-- Dateispeicher: privat, nur für eingeloggte Mitglieder, max. 50 MB, nur Bilder und PDFs
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('attachments', 'attachments', false, 52428800, array['image/*', 'application/pdf'])
on conflict (id) do nothing;

drop policy if exists "attachments_files_read" on storage.objects;
create policy "attachments_files_read" on storage.objects for select to authenticated
  using (bucket_id = 'attachments');
drop policy if exists "attachments_files_upload" on storage.objects;
create policy "attachments_files_upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'attachments');
drop policy if exists "attachments_files_delete" on storage.objects;
create policy "attachments_files_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'attachments');

-- ---------------------------------------------------------------------
-- Checklisten-Punkt in einem Kommentar abhaken („- [ ] …“ ↔ „- [x] …“).
-- Darf jedes Mitglied, ändert aber nur das Kästchen in genau dieser Zeile.
-- ---------------------------------------------------------------------
create or replace function public.toggle_checklist(p_table text, p_id uuid, p_line int)
returns text language plpgsql security definer set search_path = public as $$
declare
  b text;
  lines text[];
  l text;
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;
  if p_table = 'task_comments' then select body into b from task_comments where id = p_id;
  elsif p_table = 'event_comments' then select body into b from event_comments where id = p_id;
  else raise exception 'Ungültige Tabelle'; end if;
  if b is null then raise exception 'Kommentar nicht gefunden'; end if;

  lines := string_to_array(b, E'\n');
  l := lines[p_line + 1];
  if l ~ '^\s*[-*] \[ \]' then l := regexp_replace(l, '\[ \]', '[x]');
  elsif l ~ '^\s*[-*] \[[xX]\]' then l := regexp_replace(l, '\[[xX]\]', '[ ]');
  else raise exception 'Kein Checklisten-Punkt'; end if;
  lines[p_line + 1] := l;
  b := array_to_string(lines, E'\n');

  if p_table = 'task_comments' then update task_comments set body = b where id = p_id;
  else update event_comments set body = b where id = p_id; end if;
  return b;
end $$;

revoke execute on function public.toggle_checklist(text, uuid, int) from public, anon;
grant execute on function public.toggle_checklist(text, uuid, int) to authenticated;

-- ---------------------------------------------------------------------
-- Benachrichtigungen
-- ---------------------------------------------------------------------

-- Aufgaben-Kommentar: Erwähnte bekommen „hat dich erwähnt“,
-- zuständige Person und Ersteller „hat kommentiert“
create or replace function public.notify_task_comment()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (user_id, actor_id, type, message, link)
  select distinct m, new.author_id, 'mention',
         'hat dich bei „' || t.title || '“ erwähnt', '/aufgaben/' || t.id
  from tasks t
  cross join lateral unnest(new.mentions) as m
  where t.id = new.task_id and m is distinct from new.author_id
    and exists (select 1 from profiles p where p.id = m);

  insert into notifications (user_id, actor_id, type, message, link)
  select distinct u, new.author_id, 'comment',
         'hat „' || t.title || '“ kommentiert', '/aufgaben/' || t.id
  from tasks t
  cross join lateral unnest(array[t.assignee_id, t.created_by]) as u
  where t.id = new.task_id and u is not null and u is distinct from new.author_id
    and not (u = any (new.mentions));
  return new;
end $$;

-- Termin-Kommentar: Erwähnte bekommen „hat dich erwähnt“,
-- Ersteller des Termins und alle, die schon mitdiskutiert haben, „hat kommentiert“
create or replace function public.notify_event_comment()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  ev_title text;
begin
  select title into ev_title from events where id = new.event_id;

  insert into notifications (user_id, actor_id, type, message, link)
  select distinct m, new.author_id, 'mention',
         'hat dich bei „' || ev_title || '“ erwähnt', '/termine/' || new.event_id
  from unnest(new.mentions) as m
  where m is distinct from new.author_id
    and exists (select 1 from profiles p where p.id = m);

  insert into notifications (user_id, actor_id, type, message, link)
  select distinct u, new.author_id, 'comment',
         'hat „' || ev_title || '“ kommentiert', '/termine/' || new.event_id
  from (
    select created_by as u from events where id = new.event_id
    union
    select author_id from event_comments where event_id = new.event_id and id <> new.id
  ) beteiligte
  where u is not null and u is distinct from new.author_id
    and not (u = any (new.mentions));
  return new;
end $$;

drop trigger if exists event_comments_notify on public.event_comments;
create trigger event_comments_notify
  after insert on public.event_comments
  for each row execute function public.notify_event_comment();

-- Neue Tabellen für eingeloggte Mitglieder freigeben
grant select, insert, update, delete on all tables in schema public to authenticated;
