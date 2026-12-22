-- =====================================================================
-- BSG Orga – Update 6: Push-Benachrichtigungen und dringende Terminanfragen
-- Einmal komplett im Supabase SQL Editor ausführen (nach Update 5).
-- Danach die Supabase-Funktion „send-push“ anlegen (siehe README, „Push einrichten“).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Einstellungen (bei Bedarf hier anpassen und Datei erneut ausführen)
-- ---------------------------------------------------------------------
insert into private.settings (key, value) values
  ('push_subject', 'mailto:orga@babashrimpgang.de'),  -- Kontakt für die Push-Dienste von Apple/Google
  ('reminder_urgent_hours', '2'),                     -- 🚨 Erinnerung, wenn nach 2 Std. noch keine Antwort da ist
  ('reminder_medium_hours', '24')                     -- ⚠️⏰ Erinnerung nach 24 Std.
on conflict (key) do nothing;

-- Geheimnis, mit dem die Datenbank sich bei der Supabase-Funktion ausweist (wird automatisch erzeugt)
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'push_secret') then
    perform vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'push_secret');
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Dringlichkeit von Terminen: normal, medium (⚠️⏰ bald antworten), urgent (🚨🚨🚨 sofort antworten)
-- ---------------------------------------------------------------------
alter table public.events add column if not exists priority text not null default 'normal';
alter table public.events drop constraint if exists events_priority_check;
alter table public.events add constraint events_priority_check check (priority in ('normal', 'medium', 'urgent'));
-- Seit wann die aktuelle Dringlichkeit gilt (für Erinnerungen)
alter table public.events add column if not exists priority_at timestamptz;

create or replace function public.events_priority_touch()
returns trigger language plpgsql as $$
begin
  if new.type = 'deadline' then new.priority := 'normal'; end if;  -- Deadlines haben keine Zu-/Absagen
  if tg_op = 'INSERT' or new.priority is distinct from old.priority then
    new.priority_at := case when new.priority = 'normal' then null else now() end;
  end if;
  return new;
end $$;
drop trigger if exists events_priority_touch on public.events;
create trigger events_priority_touch before insert or update on public.events
  for each row execute function public.events_priority_touch();

-- „Sa 14.01., 20:00 Uhr“
create or replace function private.event_when(p_starts timestamptz, p_all_day boolean) returns text
language sql stable set search_path = '' as $$
  select (array['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'])[extract(dow from p_starts at time zone 'Europe/Berlin')::int + 1]
    || ' ' || to_char(p_starts at time zone 'Europe/Berlin', 'DD.MM.')
    || case when p_all_day then '' else ', ' || to_char(p_starts at time zone 'Europe/Berlin', 'HH24:MI') || ' Uhr' end
$$;

create or replace function private.event_request_message(p_priority text, p_title text, p_starts timestamptz, p_all_day boolean)
returns text language sql stable set search_path = '' as $$
  select case p_priority
           when 'urgent' then 'braucht SOFORT deine Zu- oder Absage: „'
           else 'bittet bald um deine Zu- oder Absage: „' end
    || p_title || '“ (' || private.event_when(p_starts, p_all_day) || ')'
$$;

-- Neuer Termin → alle anderen informieren (dringende Termine als eigene Art)
create or replace function public.notify_event_created()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.priority in ('medium', 'urgent') then
    insert into notifications (user_id, actor_id, type, message, link)
    select p.id, auth.uid(), 'event_' || new.priority,
           private.event_request_message(new.priority, new.title, new.starts_at, new.all_day), '/termine/' || new.id
    from profiles p
    where p.id is distinct from auth.uid();
  else
    insert into notifications (user_id, actor_id, type, message, link)
    select p.id, auth.uid(), 'event_created',
           'hat einen neuen Termin angelegt: „' || new.title || '“', '/termine/' || new.id
    from profiles p
    where p.id is distinct from auth.uid();
  end if;
  return new;
end $$;

-- Termin wird nachträglich dringender gemacht → alle informieren, die noch nicht geantwortet haben
create or replace function public.notify_event_priority()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if array_position(array['normal', 'medium', 'urgent'], new.priority) > array_position(array['normal', 'medium', 'urgent'], old.priority)
     and new.starts_at > now() then
    insert into notifications (user_id, actor_id, type, message, link)
    select p.id, auth.uid(), 'event_' || new.priority,
           private.event_request_message(new.priority, new.title, new.starts_at, new.all_day), '/termine/' || new.id
    from profiles p
    where p.id is distinct from auth.uid()
      and not exists (select 1 from event_responses r where r.event_id = new.id and r.user_id = p.id);
  end if;
  return new;
end $$;
drop trigger if exists events_notify_priority on public.events;
create trigger events_notify_priority after update of priority on public.events
  for each row execute function public.notify_event_priority();

-- ---------------------------------------------------------------------
-- Geräte, die Push-Benachrichtigungen bekommen (eins pro Handy/Browser)
-- ---------------------------------------------------------------------
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  device text not null default '',
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
drop policy if exists "push_subscriptions_select_own" on public.push_subscriptions;
create policy "push_subscriptions_select_own" on public.push_subscriptions for select to authenticated using (user_id = auth.uid());
drop policy if exists "push_subscriptions_delete_own" on public.push_subscriptions;
create policy "push_subscriptions_delete_own" on public.push_subscriptions for delete to authenticated using (user_id = auth.uid());
grant select, delete on public.push_subscriptions to authenticated;
grant select, insert, update, delete on public.push_subscriptions to service_role;

-- Gerät anmelden (übernimmt das Gerät auch, wenn vorher jemand anderes darauf eingeloggt war)
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_device text default '')
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Nicht eingeloggt'; end if;
  delete from public.push_subscriptions where endpoint = p_endpoint;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, device)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(coalesce(p_device, ''), 200));
end $$;

create or replace function public.remove_push_subscription(p_endpoint text)
returns void language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid()
$$;

-- Öffentlicher Schlüssel für die Anmeldung am Gerät
create or replace function public.push_public_key() returns text
language sql stable security definer set search_path = '' as $$
  select private.setting('push_public_key')
$$;

revoke execute on function public.save_push_subscription(text, text, text, text) from public, anon;
revoke execute on function public.remove_push_subscription(text) from public, anon;
revoke execute on function public.push_public_key() from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;
grant execute on function public.remove_push_subscription(text) to authenticated;
grant execute on function public.push_public_key() to authenticated;

-- Nur für die Supabase-Funktion „send-push“: Schlüssel lesen und beim ersten Start anlegen
create or replace function public.push_config() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'public_key', private.setting('push_public_key'),
    'private_key', (select decrypted_secret from vault.decrypted_secrets where name = 'vapid_private_key'),
    'subject', private.setting('push_subject'),
    'secret', (select decrypted_secret from vault.decrypted_secrets where name = 'push_secret'))
$$;

create or replace function public.push_save_keys(p_public text, p_private text, p_url text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into private.settings (key, value) values ('push_function_url', p_url)
    on conflict (key) do update set value = excluded.value;
  if private.setting('push_public_key') is not null then return; end if;  -- vorhandene Schlüssel nie überschreiben
  if not exists (select 1 from vault.secrets where name = 'vapid_private_key') then
    perform vault.create_secret(p_private, 'vapid_private_key');
    insert into private.settings (key, value) values ('push_public_key', p_public);
  end if;
end $$;

revoke all on function public.push_config() from public, anon, authenticated;
revoke all on function public.push_save_keys(text, text, text) from public, anon, authenticated;
grant execute on function public.push_config() to service_role;
grant execute on function public.push_save_keys(text, text, text) to service_role;

-- ---------------------------------------------------------------------
-- Push-Einstellungen pro Mitglied (liegen bei den E-Mail-Einstellungen)
-- push_modes je Benachrichtigungsart: 'on' oder 'off'
-- ---------------------------------------------------------------------
alter table public.email_prefs add column if not exists push_modes jsonb not null
  default '{"mention":"on","task_assigned":"on","nudge":"on","comment":"off","task_done":"off","event_created":"on","event_medium":"on","event_urgent":"on"}';
alter table public.email_prefs add column if not exists last_push_test_at timestamptz;
alter table public.email_prefs add column if not exists last_push_test_request bigint;

-- Dringende Terminanfragen kommen standardmäßig auch sofort per Mail
update public.email_prefs set modes = modes || '{"event_medium":"instant"}' where not modes ? 'event_medium';
update public.email_prefs set modes = modes || '{"event_urgent":"instant"}' where not modes ? 'event_urgent';
alter table public.email_prefs alter column modes
  set default '{"mention":"instant","task_assigned":"instant","nudge":"instant","comment":"digest","task_done":"off","event_created":"digest","event_medium":"instant","event_urgent":"instant"}';

alter table public.notifications add column if not exists push_pending boolean not null default false;
alter table public.notifications add column if not exists pushed_at timestamptz;

-- Liegt gerade die Ruhezeit des Mitglieds an?
create or replace function private.is_quiet(p_user uuid, p_now timestamptz default now()) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  e record;
  h int := extract(hour from p_now at time zone 'Europe/Berlin')::int;
begin
  select quiet_enabled, quiet_start, quiet_end into e from public.email_prefs where user_id = p_user;
  if e is null or not e.quiet_enabled or e.quiet_start = e.quiet_end then return false; end if;
  return case when e.quiet_start > e.quiet_end then h >= e.quiet_start or h < e.quiet_end
              else h >= e.quiet_start and h < e.quiet_end end;
end $$;

-- ---------------------------------------------------------------------
-- Versand über die Supabase-Funktion „send-push“
-- ---------------------------------------------------------------------
create or replace function private.send_push(p_user uuid, p_payload jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  u text := private.setting('push_function_url');
  s text;
begin
  select decrypted_secret into s from vault.decrypted_secrets where name = 'push_secret';
  if u is null or s is null then return null; end if;
  return net.http_post(
    url := u,
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object('secret', s, 'user_id', p_user, 'payload', p_payload),
    timeout_milliseconds := 15000
  );
end $$;

-- Inhalt einer Push-Nachricht
create or replace function private.push_payload(p_actor uuid, p_type text, p_message text, p_link text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'title', case p_type
               when 'event_urgent' then '🚨🚨🚨 DRINGEND – sofort antworten!'
               when 'event_medium' then '⚠️⏰ Bitte bald antworten'
               when 'nudge' then '👋 Du wurdest angestupst'
               else 'BSG Orga' end,
    'body', coalesce((select name from public.profiles where id = p_actor), 'Jemand') || ' ' || p_message,
    'url', p_link,
    'level', case p_type when 'event_urgent' then 'urgent' when 'event_medium' then 'medium' else 'normal' end,
    'tag', p_type || ':' || p_link)
$$;

-- Bei jeder neuen Benachrichtigung: sofort pushen, oder bis zum Ende der Ruhezeit vormerken
create or replace function public.notifications_push()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  m jsonb;
  req bigint;
begin
  select push_modes into m from public.email_prefs where user_id = new.user_id;
  if coalesce(m ->> new.type, case when new.type in ('comment', 'task_done') then 'off' else 'on' end) <> 'on'
     or not exists (select 1 from public.push_subscriptions where user_id = new.user_id) then
    return new;
  end if;
  -- 🚨 ganz dringende Terminanfragen kommen auch in der Ruhezeit
  if new.type = 'event_urgent' or not private.is_quiet(new.user_id) then
    req := private.send_push(new.user_id, private.push_payload(new.actor_id, new.type, new.message, new.link));
    if req is not null then new.pushed_at := now(); end if;
  else
    new.push_pending := true;
  end if;
  return new;
end $$;
drop trigger if exists notifications_push on public.notifications;
create trigger notifications_push before insert on public.notifications
  for each row execute function public.notifications_push();

-- Vorgemerkte Pushes nach der Ruhezeit verschicken (gebündelt). Läuft jede Minute.
create or replace function private.process_pushes(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = '' as $$
declare
  u record;
  ids uuid[];
  n record;
  sent int := 0;
begin
  for u in select distinct user_id from public.notifications where push_pending loop
    if private.is_quiet(u.user_id, p_now) then continue; end if;

    select array_agg(id order by created_at) into ids
    from public.notifications
    where user_id = u.user_id and push_pending and not read and created_at > p_now - interval '18 hours';

    if ids is not null then
      if array_length(ids, 1) = 1 then
        select * into n from public.notifications where id = ids[1];
        perform private.send_push(u.user_id, private.push_payload(n.actor_id, n.type, n.message, n.link));
      else
        perform private.send_push(u.user_id, jsonb_build_object(
          'title', array_length(ids, 1) || ' neue Benachrichtigungen',
          'body', (select string_agg(coalesce(p.name, 'Jemand') || ' ' || x.message, E'\n' order by x.created_at desc)
                   from (select * from public.notifications where id = any (ids) order by created_at desc limit 4) x
                   left join public.profiles p on p.id = x.actor_id),
          'url', '/',
          'level', case when exists (select 1 from public.notifications where id = any (ids) and type = 'event_medium')
                        then 'medium' else 'normal' end,
          'tag', 'sammlung'));
      end if;
      sent := sent + 1;
    end if;

    update public.notifications
    set push_pending = false, pushed_at = case when id = any (coalesce(ids, '{}')) then p_now else pushed_at end
    where user_id = u.user_id and push_pending;
  end loop;
  return sent;
end $$;

-- ---------------------------------------------------------------------
-- Erinnerungen an dringende Terminanfragen, solange jemand nicht geantwortet hat
-- ---------------------------------------------------------------------
create table if not exists private.event_reminders (
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
alter table private.event_reminders enable row level security;

create or replace function private.process_event_reminders(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  sent int := 0;
begin
  for r in
    select e.id as event_id, e.priority, e.created_by, e.title, e.starts_at, e.all_day, p.id as user_id
    from public.events e
    cross join public.profiles p
    where e.priority in ('medium', 'urgent') and e.type <> 'deadline'
      and e.starts_at > p_now
      and e.priority_at <= p_now - make_interval(hours => coalesce(
            private.setting(case e.priority when 'urgent' then 'reminder_urgent_hours' else 'reminder_medium_hours' end), '24')::int)
      and p.id is distinct from e.created_by
      and not exists (select 1 from public.event_responses x where x.event_id = e.id and x.user_id = p.id)
      and not exists (select 1 from private.event_reminders x where x.event_id = e.id and x.user_id = p.id and x.sent_at >= e.priority_at)
  loop
    -- Erinnerungen warten bis nach der Ruhezeit
    if private.is_quiet(r.user_id, p_now) then continue; end if;
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (r.user_id, r.created_by, 'event_' || r.priority,
            'wartet noch auf deine Zu- oder Absage: „' || r.title || '“ (' || private.event_when(r.starts_at, r.all_day) || ')',
            '/termine/' || r.event_id);
    insert into private.event_reminders (event_id, user_id, sent_at) values (r.event_id, r.user_id, p_now)
      on conflict (event_id, user_id) do update set sent_at = excluded.sent_at;
    sent := sent + 1;
  end loop;
  return sent;
end $$;

-- ---------------------------------------------------------------------
-- E-Mails: 🚨 ganz dringende Terminanfragen kommen auch in der Ruhezeit und ohne Wartezeit,
-- dringende Mails bekommen Emojis im Betreff
-- ---------------------------------------------------------------------
create or replace function private.subject_prefix(p_type text) returns text
language sql immutable as $$
  select case p_type when 'event_urgent' then '🚨🚨🚨 DRINGEND: ' when 'event_medium' then '⚠️⏰ ' else '' end
$$;

create or replace function private.process_emails(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = '' as $$
declare
  u record;
  ids uuid[];
  local_ts timestamp;
  h int;
  quiet boolean;
  subj text;
  first_msg text;
  open_tasks int;
  sent int := 0;
begin
  for u in
    select e.*, au.email
    from public.email_prefs e
    join auth.users au on au.id = e.user_id
    where e.email_enabled and au.email is not null
  loop
    local_ts := p_now at time zone 'Europe/Berlin';
    h := extract(hour from local_ts)::int;
    quiet := private.is_quiet(u.user_id, p_now);

    -- Sofort-Mails (gebündelt, falls mehrere zusammenkommen)
    select array_agg(n.id order by n.created_at) into ids
    from public.notifications n
    where n.user_id = u.user_id and n.emailed_at is null
      and coalesce(u.modes ->> n.type, 'instant') = 'instant'
      and n.created_at > p_now - interval '3 days'
      and (not quiet or n.type = 'event_urgent')
      and (not u.only_unread or (not n.read and (n.type = 'event_urgent' or n.created_at <= p_now - interval '5 minutes')));

    if ids is not null then
      if array_length(ids, 1) = 1 then
        select private.subject_prefix(n.type) || coalesce(p.name, 'Jemand') || ' ' || n.message into first_msg
        from public.notifications n left join public.profiles p on p.id = n.actor_id where n.id = ids[1];
        subj := first_msg;
      else
        subj := case
                  when exists (select 1 from public.notifications where id = any (ids) and type = 'event_urgent') then private.subject_prefix('event_urgent')
                  when exists (select 1 from public.notifications where id = any (ids) and type = 'event_medium') then private.subject_prefix('event_medium')
                  else '' end
                || array_length(ids, 1) || ' neue Benachrichtigungen in BSG Orga';
      end if;
      perform private.send_email(u.email, subj,
        private.email_html(subj, private.items_html(ids), private.setting('app_url'), 'In BSG Orga öffnen'));
      update public.notifications set emailed_at = p_now where id = any (ids);
      sent := sent + 1;
    end if;

    -- Tagesüberblick zur gewählten Stunde
    if h = u.digest_hour and (u.last_digest_on is null or u.last_digest_on < local_ts::date) then
      select array_agg(n.id order by n.created_at) into ids
      from public.notifications n
      where n.user_id = u.user_id and n.emailed_at is null
        and coalesce(u.modes ->> n.type, 'instant') = 'digest'
        and n.created_at > p_now - interval '2 days'
        and (not u.only_unread or not n.read);

      if ids is not null then
        select count(*) into open_tasks from public.tasks where assignee_id = u.user_id and status <> 'done';
        perform private.send_email(u.email, 'Dein BSG-Tagesüberblick',
          private.email_html('Was heute los war',
            private.items_html(ids)
            || case when open_tasks > 0 then '<p style="margin:14px 0 0;color:#6e6a55">Du hast gerade <strong>' || open_tasks
               || ' offene Aufgabe' || case when open_tasks = 1 then '' else 'n' end || '</strong>.</p>' else '' end,
            private.setting('app_url'), 'In BSG Orga öffnen'));
        update public.notifications set emailed_at = p_now where id = any (ids);
        sent := sent + 1;
      end if;
      update public.email_prefs set last_digest_on = local_ts::date where user_id = u.user_id;
    end if;
  end loop;
  return sent;
end $$;

revoke all on all functions in schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Test-Push aus dem Profil und dessen Ergebnis
-- ---------------------------------------------------------------------
create or replace function public.send_test_push(p_level text default 'normal') returns int
language plpgsql security definer set search_path = '' as $$
declare
  e record;
  c int;
  req bigint;
begin
  select * into e from public.email_prefs where user_id = auth.uid();
  if e is null then raise exception 'Keine Einstellungen gefunden'; end if;
  if e.last_push_test_at > now() - interval '20 seconds' then raise exception 'Bitte warte kurz bis zum nächsten Test.'; end if;
  select count(*) into c from public.push_subscriptions where user_id = auth.uid();
  if c = 0 then raise exception 'Auf keinem Gerät sind Push-Benachrichtigungen aktiviert.'; end if;
  req := private.send_push(auth.uid(), case p_level
    when 'urgent' then jsonb_build_object('title', '🚨🚨🚨 DRINGEND – sofort antworten!',
      'body', 'Test: So sieht eine ganz dringende Terminanfrage aus.', 'url', '/profil', 'level', 'urgent', 'tag', 'test')
    when 'medium' then jsonb_build_object('title', '⚠️⏰ Bitte bald antworten',
      'body', 'Test: So sieht eine dringende Terminanfrage aus.', 'url', '/profil', 'level', 'medium', 'tag', 'test')
    else jsonb_build_object('title', 'Es klappt! 🦐',
      'body', 'So sehen Push-Benachrichtigungen von BSG Orga aus.', 'url', '/profil', 'level', 'normal', 'tag', 'test') end);
  if req is null then raise exception 'Push ist noch nicht fertig eingerichtet (Supabase-Funktion „send-push“ fehlt).'; end if;
  update public.email_prefs set last_push_test_at = now(), last_push_test_request = req where user_id = auth.uid();
  return c;
end $$;

create or replace function public.test_push_result() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  req bigint;
  r record;
begin
  select last_push_test_request into req from public.email_prefs where user_id = auth.uid();
  if req is null then return null; end if;
  select status_code, content, error_msg into r from net._http_response where id = req;
  if not found then return jsonb_build_object('pending', true); end if;
  return jsonb_build_object('status', r.status_code, 'content', left(r.content, 300), 'error', r.error_msg);
end $$;

revoke execute on function public.send_test_push(text) from public, anon;
revoke execute on function public.test_push_result() from public, anon;
grant execute on function public.send_test_push(text) to authenticated;
grant execute on function public.test_push_result() to authenticated;

-- ---------------------------------------------------------------------
-- Zeitplan: jede Minute Erinnerungen anlegen und vorgemerkte Pushes verschicken
-- ---------------------------------------------------------------------
select cron.unschedule(jobid) from cron.job where jobname = 'bsg-push';
select cron.schedule('bsg-push', '* * * * *', 'select private.process_event_reminders(); select private.process_pushes();');

grant select, insert, update, delete on public.events, public.email_prefs, public.notifications to authenticated;
