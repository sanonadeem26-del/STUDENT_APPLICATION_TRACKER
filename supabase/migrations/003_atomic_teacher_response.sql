begin;

-- Stop before changing anything if existing responses violate the intended
-- one-response-per-application rule. The exception reports every affected ID.
do $$
declare
  duplicates text;
begin
  select string_agg(
    format('%s (%s responses)', duplicate_rows.application_id, duplicate_rows.response_count),
    ', ' order by duplicate_rows.application_id
  )
  into duplicates
  from (
    select application_id, count(*) as response_count
    from public.responses
    group by application_id
    having count(*) > 1
  ) as duplicate_rows;

  if duplicates is not null then
    raise exception 'Cannot enforce one response per application. Resolve these duplicate application IDs first: %', duplicates;
  end if;
end;
$$;

create unique index responses_one_per_application_idx
  on public.responses(application_id);

-- Disallow the old two-request write path. Teacher status decisions and
-- response inserts are now submitted through the atomic RPC below.
revoke insert on public.responses from authenticated;
revoke insert (application_id, teacher_id, response_text, decision_text)
  on public.responses from authenticated;
revoke update on public.applications from authenticated;
revoke update (status) on public.applications from authenticated;
grant update (teacher_id) on public.applications to authenticated;

create or replace function private.update_response_notification_on_decision()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  response_id uuid;
  decision_title text;
  decision_message text;
begin
  if new.status not in ('Approved', 'Rejected')
     or new.status is not distinct from old.status then
    return new;
  end if;

  -- The unique application_id index makes this the exact response for this
  -- application; the trigger does not guess by timestamp.
  select r.id into response_id
  from public.responses as r
  where r.application_id = new.id;

  if response_id is null then
    raise exception 'A teacher response is required before an application decision';
  end if;

  if new.status = 'Approved' then
    decision_title := 'Application approved';
    decision_message := 'Your ' || new.application_type || ' application has been approved.';
  else
    decision_title := 'Application rejected';
    decision_message := 'Your ' || new.application_type || ' application has been rejected.';
  end if;

  update public.notifications as n
  set title = decision_title,
      message = decision_message
  where n.source_response_id = response_id
    and n.application_id = new.id
    and n.event_type = 'teacher_response';

  if not found then
    raise exception 'The notification for the teacher response could not be found';
  end if;

  return new;
end;
$$;

revoke all on function private.update_response_notification_on_decision()
  from public, anon, authenticated;

create trigger applications_update_response_notification
after update of status on public.applications
for each row
when (old.status is distinct from new.status)
execute function private.update_response_notification_on_decision();

create or replace function public.submit_teacher_application_response(
  p_application_id uuid,
  p_response_text text,
  p_decision text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_id uuid := (select auth.uid());
  application_row public.applications%rowtype;
begin
  if caller_id is null or not (select private.is_teacher()) then
    raise exception 'Only authenticated teachers may submit application decisions';
  end if;

  if p_decision is null or p_decision not in ('Approved', 'Rejected') then
    raise exception 'Decision must be Approved or Rejected';
  end if;

  if nullif(btrim(p_response_text), '') is null then
    raise exception 'A response is required';
  end if;

  select * into application_row
  from public.applications as a
  where a.id = p_application_id
  for update;

  if not found then
    raise exception 'Application not found';
  end if;

  if application_row.teacher_id is distinct from caller_id then
    raise exception 'This application is not assigned to you';
  end if;

  if application_row.status is distinct from 'Pending' then
    raise exception 'This application is no longer Pending';
  end if;

  insert into public.responses (
    application_id, teacher_id, response_text, decision_text
  ) values (
    application_row.id, caller_id, btrim(p_response_text), p_decision
  );

  update public.applications
  set status = p_decision
  where id = application_row.id;

  return p_decision;
end;
$$;

revoke all on function public.submit_teacher_application_response(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.submit_teacher_application_response(uuid, text, text)
  to authenticated;

commit;
