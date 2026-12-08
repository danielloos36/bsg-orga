-- =====================================================================
-- BSG Orga – Update 5: Projekte, Themen, Anstupsen, Kommentare bearbeiten, Reaktionen
-- Einmal komplett im Supabase SQL Editor ausführen (nach Update 4).
-- Fügt nur neue Tabellen und Spalten hinzu, bestehende Daten bleiben unverändert.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Projekte (z.B. „Session April“, „Album“, „Tour 2027“) mit untergeordneten Aufgaben
-- ---------------------------------------------------------------------
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  description text not null default '',
  color text not null default 'bordeaux',
  status text not null default 'active' check (status in ('active', 'done')),
  due_date date,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.projects enable row level security;
drop policy if exists "projects_all" on public.projects;
create policy "projects_all" on public.projects for all to authenticated using (true) with check (true);

drop trigger if exists projects_touch on public.projects;
create trigger projects_touch before update on public.projects
  for each row execute function public.touch_updated_at();

-- Jede Aufgabe kann zu einem Projekt gehören. Wird das Projekt gelöscht, bleiben die Aufgaben (ohne Projekt).
alter table public.tasks add column if not exists project_id uuid references public.projects (id) on delete set null;
create index if not exists tasks_project_idx on public.tasks (project_id);

-- ---------------------------------------------------------------------
-- Themen (z.B. Booking, Finanzen oder ein Projekt wie „Session April“)
-- default_assignee_id: wird automatisch zuständig, wenn man das Thema wählt
-- ---------------------------------------------------------------------
create table if not exists public.topics (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  color text not null default 'bordeaux',
  default_assignee_id uuid references public.profiles (id) on delete set null,
  position int not null default 0,
  created_by uuid references public.profiles (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index if not exists topics_name_idx on public.topics (lower(name));

create table if not exists public.task_topics (
  task_id uuid not null references public.tasks (id) on delete cascade,
  topic_id uuid not null references public.topics (id) on delete cascade,
  primary key (task_id, topic_id)
);
create index if not exists task_topics_topic_idx on public.task_topics (topic_id);

alter table public.topics enable row level security;
drop policy if exists "topics_all" on public.topics;
create policy "topics_all" on public.topics for all to authenticated using (true) with check (true);

alter table public.task_topics enable row level security;
drop policy if exists "task_topics_all" on public.task_topics;
create policy "task_topics_all" on public.task_topics for all to authenticated using (true) with check (true);

-- Ein paar Startthemen (nur wenn es noch keine gibt). Umbenennen/Löschen geht in der App.
insert into public.topics (name, color, position)
select v.name, v.color, v.pos
from (values ('Booking', 'bordeaux', 1), ('Finanzen', 'gruen', 2), ('Social Media', 'rosa', 3),
             ('Merch', 'gelb', 4), ('Technik', 'blau', 5)) as v(name, color, pos)
where not exists (select 1 from public.topics);

-- ---------------------------------------------------------------------
-- Kommentare nachträglich bearbeiten (nur eigene)
-- ---------------------------------------------------------------------
alter table public.task_comments add column if not exists edited_at timestamptz;
alter table public.event_comments add column if not exists edited_at timestamptz;

drop policy if exists "task_comments_update_own" on public.task_comments;
create policy "task_comments_update_own" on public.task_comments for update to authenticated
  using (author_id = auth.uid()) with check (author_id = auth.uid());
drop policy if exists "event_comments_update_own" on public.event_comments;
create policy "event_comments_update_own" on public.event_comments for update to authenticated
  using (author_id = auth.uid()) with check (author_id = auth.uid());

-- Wer beim Bearbeiten neu erwähnt wird, bekommt eine Benachrichtigung
create or replace function public.notify_comment_new_mentions()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_title text;
  v_link text;
begin
  if tg_table_name = 'task_comments' then
    select title, '/aufgaben/' || id into v_title, v_link from tasks where id = new.task_id;
  else
    select title, '/termine/' || id into v_title, v_link from events where id = new.event_id;
  end if;

  insert into notifications (user_id, actor_id, type, message, link)
  select distinct m, new.author_id, 'mention', 'hat dich bei „' || v_title || '“ erwähnt', v_link
  from unnest(new.mentions) as m
  where not (m = any (coalesce(old.mentions, '{}')))
    and m is distinct from new.author_id
    and exists (select 1 from profiles p where p.id = m);
  return new;
end $$;

drop trigger if exists task_comments_new_mentions on public.task_comments;
create trigger task_comments_new_mentions
  after update of mentions on public.task_comments
  for each row execute function public.notify_comment_new_mentions();

drop trigger if exists event_comments_new_mentions on public.event_comments;
create trigger event_comments_new_mentions
  after update of mentions on public.event_comments
  for each row execute function public.notify_comment_new_mentions();

-- ---------------------------------------------------------------------
-- Schnelle Reaktionen (Emoji) auf Kommentare
-- ---------------------------------------------------------------------
create table if not exists public.comment_reactions (
  id uuid primary key default gen_random_uuid(),
  task_comment_id uuid references public.task_comments (id) on delete cascade,
  event_comment_id uuid references public.event_comments (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade default auth.uid(),
  emoji text not null check (char_length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  check (num_nonnulls(task_comment_id, event_comment_id) = 1),
  unique (task_comment_id, user_id, emoji),
  unique (event_comment_id, user_id, emoji)
);
create index if not exists comment_reactions_task_idx on public.comment_reactions (task_comment_id);
create index if not exists comment_reactions_event_idx on public.comment_reactions (event_comment_id);

alter table public.comment_reactions enable row level security;
drop policy if exists "comment_reactions_select" on public.comment_reactions;
create policy "comment_reactions_select" on public.comment_reactions for select to authenticated using (true);
drop policy if exists "comment_reactions_insert_own" on public.comment_reactions;
create policy "comment_reactions_insert_own" on public.comment_reactions for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "comment_reactions_delete_own" on public.comment_reactions;
create policy "comment_reactions_delete_own" on public.comment_reactions for delete to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------------
-- Anstupsen: gezielt (und liebevoll) an eine Aufgabe oder einen Termin erinnern
-- Max. 1x pro Stunde pro Person und Aufgabe/Termin. Kommt als Benachrichtigung und
-- (je nach Einstellung, Standard: sofort) per E-Mail.
-- ---------------------------------------------------------------------
create or replace function public.nudge(p_user uuid, p_kind text, p_id uuid, p_note text default '')
returns void language plpgsql security definer set search_path = public as $$
declare
  v_title text;
  v_link text;
  v_note text := left(trim(coalesce(p_note, '')), 200);
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;
  if p_user = auth.uid() then raise exception 'Dich selbst kannst du nicht anstupsen 🙂'; end if;
  if not exists (select 1 from profiles where id = p_user) then raise exception 'Diese Person gibt es nicht'; end if;

  if p_kind = 'task' then
    select title, '/aufgaben/' || id into v_title, v_link from tasks where id = p_id;
  elsif p_kind = 'event' then
    select title, '/termine/' || id into v_title, v_link from events where id = p_id;
  end if;
  if v_title is null then raise exception 'Nicht gefunden'; end if;

  if exists (select 1 from notifications where user_id = p_user and actor_id = auth.uid() and type = 'nudge'
             and link = v_link and created_at > now() - interval '1 hour') then
    raise exception 'Du hast hier gerade schon angestupst. Probier es in einer Stunde nochmal 🙂';
  end if;

  insert into notifications (user_id, actor_id, type, message, link)
  values (p_user, auth.uid(), 'nudge',
          'stupst dich an wegen „' || v_title || '“ 👋' || case when v_note <> '' then ': ' || v_note else '' end,
          v_link);
end $$;

revoke execute on function public.nudge(uuid, text, uuid, text) from public, anon;
grant execute on function public.nudge(uuid, text, uuid, text) to authenticated;

-- Anstupsen kommt standardmäßig sofort per Mail (bestehende Einstellungen bleiben, nur der neue Eintrag kommt dazu)
update public.email_prefs set modes = modes || '{"nudge":"instant"}' where not modes ? 'nudge';
alter table public.email_prefs alter column modes
  set default '{"mention":"instant","task_assigned":"instant","nudge":"instant","comment":"digest","task_done":"off","event_created":"digest"}';

grant select, insert, update, delete on all tables in schema public to authenticated;
