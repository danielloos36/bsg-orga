-- =====================================================================
-- BSG Orga – Update 4: Benachrichtigungen per E-Mail
-- Einmal komplett im Supabase SQL Editor ausführen (nach Update 3).
-- Danach den Resend-API-Schlüssel hinterlegen (siehe README, „E-Mails“).
-- =====================================================================

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- Interne Funktionen liegen in einem eigenen Schema, das die App nicht aufrufen kann
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Einstellungen für den Versand (bei Bedarf hier anpassen und Datei erneut ausführen)
-- ---------------------------------------------------------------------
create table if not exists private.settings (key text primary key, value text not null);
-- Zusätzlich abgesichert: ohne Policies kommt niemand über die App an die Tabelle
alter table private.settings enable row level security;
insert into private.settings (key, value) values
  ('app_url', 'https://danielloos36.github.io/bsg-orga/'),
  ('email_from', 'BSG Orga <orga@babashrimpgang.de>')
on conflict (key) do nothing;

create or replace function private.setting(k text) returns text
language sql stable security definer set search_path = '' as $$
  select value from private.settings where key = k
$$;

-- ---------------------------------------------------------------------
-- E-Mail-Einstellungen pro Mitglied
-- mode je Benachrichtigungsart: 'instant' (sofort), 'digest' (Tagesüberblick), 'off' (nur in der App)
-- ---------------------------------------------------------------------
create table if not exists public.email_prefs (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  email_enabled boolean not null default true,
  modes jsonb not null default '{"mention":"instant","task_assigned":"instant","comment":"digest","task_done":"off","event_created":"digest"}',
  digest_hour int not null default 18 check (digest_hour between 0 and 23),
  only_unread boolean not null default true,
  quiet_enabled boolean not null default true,
  quiet_start int not null default 22 check (quiet_start between 0 and 23),
  quiet_end int not null default 8 check (quiet_end between 0 and 23),
  last_digest_on date,
  last_test_at timestamptz,
  last_test_request bigint,
  updated_at timestamptz not null default now()
);

alter table public.email_prefs enable row level security;
drop policy if exists "email_prefs_select_own" on public.email_prefs;
create policy "email_prefs_select_own" on public.email_prefs for select to authenticated using (user_id = auth.uid());
drop policy if exists "email_prefs_insert_own" on public.email_prefs;
create policy "email_prefs_insert_own" on public.email_prefs for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "email_prefs_update_own" on public.email_prefs;
create policy "email_prefs_update_own" on public.email_prefs for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Standard-Einstellungen für alle bestehenden und neuen Mitglieder
insert into public.email_prefs (user_id) select id from public.profiles on conflict do nothing;

create or replace function public.handle_new_profile_prefs()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into email_prefs (user_id) values (new.id) on conflict do nothing;
  return new;
end $$;
drop trigger if exists profiles_email_prefs on public.profiles;
create trigger profiles_email_prefs after insert on public.profiles
  for each row execute function public.handle_new_profile_prefs();

-- Merkt sich, wann eine Benachrichtigung per Mail verschickt wurde
alter table public.notifications add column if not exists emailed_at timestamptz;

-- ---------------------------------------------------------------------
-- Versand über Resend (https://resend.com)
-- ---------------------------------------------------------------------
create or replace function private.esc(t text) returns text
language sql immutable as $$
  select replace(replace(replace(coalesce(t, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;')
$$;

create or replace function private.send_email(p_to text, p_subject text, p_html text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  k text;
begin
  select decrypted_secret into k from vault.decrypted_secrets where name = 'resend_api_key';
  if k is null then
    raise warning 'BSG Orga: Kein Resend-Schlüssel hinterlegt (vault: resend_api_key).';
    return null;
  end if;
  return net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || k, 'Content-Type', 'application/json'),
    body := jsonb_build_object('from', private.setting('email_from'), 'to', jsonb_build_array(p_to),
                               'subject', p_subject, 'html', p_html)
  );
end $$;

-- Rahmen der E-Mail im BSG-Look
create or replace function private.email_html(p_title text, p_body text, p_button_link text, p_button_text text)
returns text language sql stable set search_path = '' as $$
  select '<!doctype html><html><body style="margin:0;background:#fbf7e6;font-family:Helvetica,Arial,sans-serif;color:#090c06">'
    || '<table width="100%" cellpadding="0" cellspacing="0" style="background:#fbf7e6;padding:24px 12px"><tr><td align="center">'
    || '<table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #e7e0c3;border-radius:14px;overflow:hidden">'
    || '<tr><td style="background:#67002d;padding:18px 22px;color:#dd9dbe;font-weight:900;font-size:20px;letter-spacing:1px">BSG ORGA</td></tr>'
    || '<tr><td style="padding:22px"><h1 style="margin:0 0 14px;font-size:19px">' || private.esc(p_title) || '</h1>'
    || p_body
    || '<p style="margin:22px 0 4px"><a href="' || p_button_link || '" style="display:inline-block;background:#67002d;color:#faf2bd;text-decoration:none;font-weight:700;padding:11px 18px;border-radius:10px">'
    || private.esc(p_button_text) || '</a></p></td></tr>'
    || '<tr><td style="padding:14px 22px;border-top:1px solid #e7e0c3;color:#6e6a55;font-size:12px">'
    || 'Du bekommst diese Mail, weil du in BSG Orga E-Mail-Benachrichtigungen aktiviert hast. '
    || 'Ändern kannst du das unter <a href="' || private.setting('app_url') || '#/profil" style="color:#67002d">Profil → Benachrichtigungen</a>.'
    || '</td></tr></table></td></tr></table></body></html>'
$$;

-- Liste von Benachrichtigungen als HTML
create or replace function private.items_html(p_ids uuid[]) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(string_agg(
    '<p style="margin:0 0 10px;padding:10px 12px;background:#f5f0da;border-radius:10px">'
    || '<a href="' || private.setting('app_url') || '#' || n.link || '" style="color:#090c06;text-decoration:none">'
    || '<strong>' || private.esc(coalesce(p.name, 'Jemand')) || '</strong> ' || private.esc(n.message) || '</a></p>',
    '' order by n.created_at), '')
  from public.notifications n
  left join public.profiles p on p.id = n.actor_id
  where n.id = any (p_ids)
$$;

-- Verschickt fällige Mails. Läuft alle 5 Minuten (siehe cron unten).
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
    quiet := u.quiet_enabled and u.quiet_start <> u.quiet_end and (
      case when u.quiet_start > u.quiet_end then h >= u.quiet_start or h < u.quiet_end
           else h >= u.quiet_start and h < u.quiet_end end);

    -- Sofort-Mails (gebündelt, falls mehrere zusammenkommen)
    if not quiet then
      select array_agg(n.id order by n.created_at) into ids
      from public.notifications n
      where n.user_id = u.user_id and n.emailed_at is null
        and coalesce(u.modes ->> n.type, 'instant') = 'instant'
        and n.created_at > p_now - interval '3 days'
        and (not u.only_unread or (not n.read and n.created_at <= p_now - interval '5 minutes'));

      if ids is not null then
        if array_length(ids, 1) = 1 then
          select coalesce(p.name, 'Jemand') || ' ' || n.message into first_msg
          from public.notifications n left join public.profiles p on p.id = n.actor_id where n.id = ids[1];
          subj := first_msg;
        else
          subj := array_length(ids, 1) || ' neue Benachrichtigungen in BSG Orga';
        end if;
        perform private.send_email(u.email, subj,
          private.email_html(subj, private.items_html(ids), private.setting('app_url'), 'In BSG Orga öffnen'));
        update public.notifications set emailed_at = p_now where id = any (ids);
        sent := sent + 1;
      end if;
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
-- Test-Mail aus dem Profil (max. 1 pro Minute) und deren Ergebnis
-- ---------------------------------------------------------------------
create or replace function public.send_test_email() returns text
language plpgsql security definer set search_path = '' as $$
declare
  e record;
  addr text;
  req bigint;
begin
  select * into e from public.email_prefs where user_id = auth.uid();
  if e is null then raise exception 'Keine Einstellungen gefunden'; end if;
  if e.last_test_at > now() - interval '1 minute' then raise exception 'Bitte warte eine Minute bis zur nächsten Test-Mail.'; end if;
  select email into addr from auth.users where id = auth.uid();
  req := private.send_email(addr, 'Test-Mail von BSG Orga',
    private.email_html('Es klappt! 🦐', '<p style="margin:0">Ab jetzt bekommst du Benachrichtigungen von BSG Orga per E-Mail – so, wie du es im Profil eingestellt hast.</p>',
      private.setting('app_url'), 'BSG Orga öffnen'));
  if req is null then raise exception 'Der E-Mail-Versand ist noch nicht eingerichtet (Resend-Schlüssel fehlt).'; end if;
  update public.email_prefs set last_test_at = now(), last_test_request = req where user_id = auth.uid();
  return addr;
end $$;

create or replace function public.test_email_result() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  req bigint;
  r record;
begin
  select last_test_request into req from public.email_prefs where user_id = auth.uid();
  if req is null then return null; end if;
  select status_code, content, error_msg into r from net._http_response where id = req;
  if not found then return jsonb_build_object('pending', true); end if;
  return jsonb_build_object('status', r.status_code, 'content', left(r.content, 300), 'error', r.error_msg);
end $$;

revoke execute on function public.send_test_email() from public, anon;
revoke execute on function public.test_email_result() from public, anon;
grant execute on function public.send_test_email() to authenticated;
grant execute on function public.test_email_result() to authenticated;

-- ---------------------------------------------------------------------
-- Zeitplan: alle 5 Minuten fällige Mails verschicken
-- ---------------------------------------------------------------------
select cron.unschedule(jobid) from cron.job where jobname = 'bsg-emails';
select cron.schedule('bsg-emails', '*/5 * * * *', 'select private.process_emails()');

grant select, insert, update, delete on all tables in schema public to authenticated;
