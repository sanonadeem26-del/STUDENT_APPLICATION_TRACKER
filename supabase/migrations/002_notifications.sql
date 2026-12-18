begin;

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users(id) on delete cascade,
  application_id uuid not null references public.applications(id) on delete cascade,
  event_type text not null check (event_type in ('application_assigned', 'teacher_assigned', 'teacher_response')),
  title text not null,
  message text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  source_response_id uuid references public.responses(id) on delete cascade
);

create index notifications_recipient_created_idx
  on public.notifications(recipient_id, created_at desc);
create index notifications_unread_recipient_idx
  on public.notifications(recipient_id, created_at desc)
  where read_at is null;
create unique index notifications_response_once_idx
  on public.notifications(source_response_id)
  where source_response_id is not null;

alter table public.notifications enable row level security;
revoke all on public.notifications from public, anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

create policy notifications_select_own
on public.notifications for select to authenticated
using (recipient_id = (select auth.uid()));

create policy notifications_mark_own_read
on public.notifications for update to authenticated
using (recipient_id = (select auth.uid()))
with check (recipient_id = (select auth.uid()));

create or replace function private.notify_application_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.teacher_id is null or new.teacher_id is not distinct from old.teacher_id then
    return new;
  end if;

  insert into public.notifications (recipient_id, application_id, event_type, title, message)
  values
    (new.student_id, new.id, 'application_assigned', 'Application assigned',
     'Your ' || new.application_type || ' application has been assigned to a teacher.'),
    (new.teacher_id, new.id, 'teacher_assigned', 'New application assigned',
     'A ' || new.application_type || ' application has been assigned to you.');

  return new;
end;
$$;

revoke all on function private.notify_application_assignment() from public, anon, authenticated;

create trigger applications_notify_teacher_assignment
after update of teacher_id on public.applications
for each row
when (old.teacher_id is distinct from new.teacher_id and new.teacher_id is not null)
execute function private.notify_application_assignment();

create or replace function private.notify_student_teacher_response()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  application_row public.applications%rowtype;
  notification_message text;
begin
  select * into application_row
  from public.applications
  where id = new.application_id;

  if not found then
    return new;
  end if;

  notification_message := case application_row.status
    when 'Approved' then 'Your ' || application_row.application_type || ' application has been approved.'
    when 'Rejected' then 'Your ' || application_row.application_type || ' application has been rejected.'
    else 'Your teacher has responded to your ' || application_row.application_type || ' application.'
  end;

  insert into public.notifications (
    recipient_id, application_id, event_type, title, message, source_response_id
  ) values (
    application_row.student_id, application_row.id, 'teacher_response',
    case application_row.status
      when 'Approved' then 'Application approved'
      when 'Rejected' then 'Application rejected'
      else 'Teacher response'
    end,
    notification_message, new.id
  ) on conflict (source_response_id) where source_response_id is not null do nothing;

  return new;
end;
$$;

revoke all on function private.notify_student_teacher_response() from public, anon, authenticated;

create trigger responses_notify_student
after insert on public.responses
for each row execute function private.notify_student_teacher_response();

commit;
