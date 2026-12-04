-- =====================================================================
-- BSG Orga – Datenbank-Setup für Supabase
-- Einmal komplett im Supabase SQL Editor ausführen (siehe README).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Profile (ein Eintrag pro Bandmitglied, wird beim Registrieren angelegt)
-- ---------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name)
  values (new.id, coalesce(nullif(trim(new.raw_user_meta_data ->> 'name'), ''), split_part(new.email, '@', 1)));
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Aufgaben + Kommentare
-- ---------------------------------------------------------------------
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  status text not null default 'open' check (status in ('open', 'in_progress', 'done')),
  assignee_id uuid references public.profiles (id) on delete set null,
  due_date date,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null default auth.uid(),
  body text not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Termine + Zu-/Absagen
-- ---------------------------------------------------------------------
create table public.events (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  type text not null default 'rehearsal' check (type in ('rehearsal', 'gig', 'deadline', 'other')),
  starts_at timestamptz not null,
  ends_at timestamptz,
  all_day boolean not null default false,
  location text not null default '',
  description text not null default '',
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.event_responses (
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  status text not null check (status in ('yes', 'maybe', 'no')),
  updated_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

-- ---------------------------------------------------------------------
-- Songs + Setlists
-- ---------------------------------------------------------------------
create table public.songs (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  artist text not null default '',
  status text not null default 'learning' check (status in ('idea', 'learning', 'ready')),
  song_key text not null default '',
  bpm int,
  duration_sec int,
  link text not null default '',
  notes text not null default '',
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.setlists (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  event_id uuid references public.events (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);

create table public.setlist_songs (
  id uuid primary key default gen_random_uuid(),
  setlist_id uuid not null references public.setlists (id) on delete cascade,
  song_id uuid not null references public.songs (id) on delete cascade,
  position int not null default 0
);

-- ---------------------------------------------------------------------
-- Notizen & Links
-- ---------------------------------------------------------------------
create table public.notes (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null default '',
  url text not null default '',
  category text not null default 'Allgemein',
  pinned boolean not null default false,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Benachrichtigungen (werden automatisch per Trigger erzeugt)
-- ---------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  type text not null,
  message text not null,
  link text not null default '',
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create index on public.tasks (assignee_id);
create index on public.task_comments (task_id);
create index on public.events (starts_at);
create index on public.setlist_songs (setlist_id, position);
create index on public.notifications (user_id, created_at desc);

-- ---------------------------------------------------------------------
-- updated_at automatisch setzen
-- ---------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger tasks_touch before update on public.tasks
  for each row execute function public.touch_updated_at();
create trigger notes_touch before update on public.notes
  for each row execute function public.touch_updated_at();
create trigger event_responses_touch before update on public.event_responses
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- Trigger für Benachrichtigungen
-- ---------------------------------------------------------------------

-- Aufgabe wurde jemandem zugeteilt
create or replace function public.notify_task_assigned()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.assignee_id is not null
     and new.assignee_id is distinct from auth.uid()
     and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id) then
    insert into notifications (user_id, actor_id, type, message, link)
    values (new.assignee_id, auth.uid(), 'task_assigned',
            'hat dir die Aufgabe „' || new.title || '“ zugeteilt', '/aufgaben/' || new.id);
  end if;
  return new;
end $$;

create trigger tasks_notify_assigned
  after insert or update of assignee_id on public.tasks
  for each row execute function public.notify_task_assigned();

-- Aufgabe wurde erledigt → Ersteller informieren
create or replace function public.notify_task_done()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'done' and old.status <> 'done'
     and new.created_by is not null and new.created_by is distinct from auth.uid() then
    insert into notifications (user_id, actor_id, type, message, link)
    values (new.created_by, auth.uid(), 'task_done',
            'hat „' || new.title || '“ erledigt', '/aufgaben/' || new.id);
  end if;
  return new;
end $$;

create trigger tasks_notify_done
  after update of status on public.tasks
  for each row execute function public.notify_task_done();

-- Neuer Kommentar → zuständige Person und Ersteller informieren
create or replace function public.notify_task_comment()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (user_id, actor_id, type, message, link)
  select distinct u, new.author_id, 'comment',
         'hat „' || t.title || '“ kommentiert', '/aufgaben/' || t.id
  from tasks t
  cross join lateral unnest(array[t.assignee_id, t.created_by]) as u
  where t.id = new.task_id and u is not null and u is distinct from new.author_id;
  return new;
end $$;

create trigger task_comments_notify
  after insert on public.task_comments
  for each row execute function public.notify_task_comment();

-- Neuer Termin → alle anderen informieren
create or replace function public.notify_event_created()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (user_id, actor_id, type, message, link)
  select p.id, auth.uid(), 'event_created',
         'hat einen neuen Termin angelegt: „' || new.title || '“', '/termine/' || new.id
  from profiles p
  where p.id is distinct from auth.uid();
  return new;
end $$;

create trigger events_notify_created
  after insert on public.events
  for each row execute function public.notify_event_created();

-- ---------------------------------------------------------------------
-- Zugriffsrechte (Row Level Security)
-- Alle eingeloggten Bandmitglieder sind gleichberechtigt.
-- ---------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.tasks enable row level security;
alter table public.task_comments enable row level security;
alter table public.events enable row level security;
alter table public.event_responses enable row level security;
alter table public.songs enable row level security;
alter table public.setlists enable row level security;
alter table public.setlist_songs enable row level security;
alter table public.notes enable row level security;
alter table public.notifications enable row level security;

-- Profile: alle lesen, nur das eigene ändern
create policy "profiles_select" on public.profiles for select to authenticated using (true);
create policy "profiles_update_own" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Gemeinsame Tabellen: alle Mitglieder dürfen alles
do $$
declare t text;
begin
  foreach t in array array['tasks', 'events', 'songs', 'setlists', 'setlist_songs', 'notes'] loop
    execute format('create policy "%1$s_select" on public.%1$I for select to authenticated using (true)', t);
    execute format('create policy "%1$s_insert" on public.%1$I for insert to authenticated with check (true)', t);
    execute format('create policy "%1$s_update" on public.%1$I for update to authenticated using (true) with check (true)', t);
    execute format('create policy "%1$s_delete" on public.%1$I for delete to authenticated using (true)', t);
  end loop;
end $$;

-- Kommentare: alle lesen/schreiben, nur eigene löschen
create policy "task_comments_select" on public.task_comments for select to authenticated using (true);
create policy "task_comments_insert" on public.task_comments for insert to authenticated
  with check (author_id = auth.uid());
create policy "task_comments_delete_own" on public.task_comments for delete to authenticated
  using (author_id = auth.uid());

-- Zu-/Absagen: alle lesen, nur die eigene Antwort setzen
create policy "event_responses_select" on public.event_responses for select to authenticated using (true);
create policy "event_responses_insert_own" on public.event_responses for insert to authenticated
  with check (user_id = auth.uid());
create policy "event_responses_update_own" on public.event_responses for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "event_responses_delete_own" on public.event_responses for delete to authenticated
  using (user_id = auth.uid());

-- Benachrichtigungen: nur die eigenen (angelegt werden sie von den Triggern)
create policy "notifications_select_own" on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy "notifications_update_own" on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "notifications_delete_own" on public.notifications for delete to authenticated
  using (user_id = auth.uid());

-- Tabellen für eingeloggte Mitglieder freigeben (neuere Supabase-Projekte machen das
-- nicht mehr automatisch). Was genau erlaubt ist, regeln die Policies oben.
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- Live-Updates für die Benachrichtigungs-Glocke
alter publication supabase_realtime add table public.notifications;
