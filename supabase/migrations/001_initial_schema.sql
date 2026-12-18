-- Student Application Tracker: initial three-role schema and access policies.
-- Run only on a new/empty Supabase project after reviewing this migration.

begin;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create table public.students (
  id uuid primary key references auth.users(id) on delete cascade,
  student_number text not null unique,
  full_name text not null,
  department text,
  semester smallint,
  created_at timestamptz not null default now()
);

create table public.teachers (
  id uuid primary key references auth.users(id) on delete cascade,
  teacher_number text not null unique,
  full_name text not null,
  department text,
  created_at timestamptz not null default now()
);

create table public.admins (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  created_at timestamptz not null default now()
);

create table public.applications (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null
    references public.students(id) on delete cascade,
  teacher_id uuid
    references public.teachers(id) on delete set null,
  application_type text not null,
  subject text not null,
  description text not null,
  urgency text not null default 'Normal',
  status text not null default 'Pending'
    check (status in ('Pending', 'Approved', 'Rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.responses (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null
    references public.applications(id) on delete cascade,
  teacher_id uuid not null
    references public.teachers(id) on delete restrict,
  response_text text,
  decision_text text,
  created_at timestamptz not null default now()
);

-- A single private row arbitrates role assignment for each Auth user. Its
-- primary key is enforced by PostgreSQL's unique index, which correctly
-- serializes concurrent transactions even when their READ COMMITTED query
-- snapshots cannot see one another's uncommitted rows.
create table private.user_role_registry (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('student', 'teacher', 'admin'))
);

alter table private.user_role_registry enable row level security;
revoke all on table private.user_role_registry
  from public, anon, authenticated, service_role;

-- Roles are represented by profile rows, not user-editable auth metadata.
-- These helpers read only the caller's own role and bypass profile-table RLS,
-- avoiding recursive policies when role membership is checked from a policy.
create or replace function private.is_student()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.students as s where s.id = (select auth.uid())
  );
$$;

create or replace function private.is_teacher()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.teachers as t where t.id = (select auth.uid())
  );
$$;

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admins as a where a.id = (select auth.uid())
  );
$$;

revoke all on function private.is_student() from public, anon;
revoke all on function private.is_teacher() from public, anon;
revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_student() to authenticated;
grant execute on function private.is_teacher() to authenticated;
grant execute on function private.is_admin() to authenticated;

-- Profile insertion claims the registry row in the same transaction. The
-- primary key rejects a second role, including a concurrent signup/provision.
create or replace function private.claim_profile_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into private.user_role_registry (user_id, role)
  values (new.id, tg_argv[0]);
  return new;
end;
$$;

create or replace function private.release_profile_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from private.user_role_registry
  where user_id = old.id
    and role = tg_argv[0];
  return old;
end;
$$;

revoke all on function private.claim_profile_role() from public, anon, authenticated, service_role;
revoke all on function private.release_profile_role() from public, anon, authenticated, service_role;

create trigger students_enforce_one_profile_role
before insert on public.students
for each row execute function private.claim_profile_role('student');

create trigger students_release_profile_role
before delete on public.students
for each row execute function private.release_profile_role('student');

create trigger teachers_enforce_one_profile_role
before insert on public.teachers
for each row execute function private.claim_profile_role('teacher');

create trigger teachers_release_profile_role
before delete on public.teachers
for each row execute function private.release_profile_role('teacher');

create trigger admins_enforce_one_profile_role
before insert on public.admins
for each row execute function private.claim_profile_role('admin');

create trigger admins_release_profile_role
before delete on public.admins
for each row execute function private.release_profile_role('admin');

create index applications_student_id_idx
  on public.applications(student_id);
create index applications_teacher_id_idx
  on public.applications(teacher_id);
create index applications_status_idx
  on public.applications(status);
create index applications_created_at_idx
  on public.applications(created_at desc);
create index responses_application_id_idx
  on public.responses(application_id);
create index responses_teacher_id_idx
  on public.responses(teacher_id);

create or replace function public.set_application_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke all on function public.set_application_updated_at() from public, anon, authenticated;

create trigger applications_set_updated_at
before update on public.applications
for each row
execute function public.set_application_updated_at();

-- Remove broad/default API grants, then grant only the operations that the
-- policies below further restrict by role and row.
revoke all on table
  public.students,
  public.teachers,
  public.admins,
  public.applications,
  public.responses
from public, anon, authenticated;

grant select, insert on public.students to authenticated;
grant update (full_name, department, semester)
  on public.students to authenticated;

grant select on public.teachers, public.admins to authenticated;

grant select on public.applications to authenticated;
grant insert (
  student_id, application_type, subject, description, urgency
) on public.applications to authenticated;
grant update (teacher_id, status) on public.applications to authenticated;

grant select on public.responses to authenticated;
grant insert (application_id, teacher_id, response_text, decision_text)
  on public.responses to authenticated;

alter table public.students enable row level security;
alter table public.teachers enable row level security;
alter table public.admins enable row level security;
alter table public.applications enable row level security;
alter table public.responses enable row level security;

-- Students manage only their own profile. Teachers can see a student's
-- profile only when assigned one of that student's applications. Admins
-- may see student profiles to manage application distribution.
create policy students_select_self_or_work_related
on public.students
for select to authenticated
using (
  id = (select auth.uid())
  or (select private.is_admin())
  or (
    (select private.is_teacher())
    and exists (
      select 1
      from public.applications as a
      where a.student_id = students.id
        and a.teacher_id = (select auth.uid())
    )
  )
);

create policy students_insert_self_as_student
on public.students
for insert to authenticated
with check (
  id = (select auth.uid())
  and not (select private.is_teacher())
  and not (select private.is_admin())
);

create policy students_update_self_as_student
on public.students
for update to authenticated
using (
  id = (select auth.uid())
  and (select private.is_student())
  and not (select private.is_teacher())
  and not (select private.is_admin())
)
with check (
  id = (select auth.uid())
  and not (select private.is_teacher())
  and not (select private.is_admin())
);

create policy teachers_select_self_or_admin
on public.teachers
for select to authenticated
using (
  (id = (select auth.uid()) and (select private.is_teacher()))
  or (select private.is_admin())
);

create policy admins_select_self
on public.admins
for select to authenticated
using (id = (select auth.uid()) and (select private.is_admin()));

-- Students create only their own unassigned Pending applications. Teachers
-- see only work assigned to them. Admins can see every application.
create policy applications_select_by_role
on public.applications
for select to authenticated
using (
  (student_id = (select auth.uid()) and (select private.is_student()))
  or (teacher_id = (select auth.uid()) and (select private.is_teacher()))
  or (select private.is_admin())
);

create policy applications_insert_student_pending_unassigned
on public.applications
for insert to authenticated
with check (
  student_id = (select auth.uid())
  and (select private.is_student())
  and teacher_id is null
  and status = 'Pending'
);

-- Column grants allow admins to update teacher_id only. This policy allows
-- assignment/reassignment but cannot grant status-column permission.
create policy applications_admin_assign_teacher
on public.applications
for update to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

-- Column grants allow teachers to update status only. A teacher can decide
-- only an application assigned to them while it is Pending.
create policy applications_teacher_decide_assigned_pending
on public.applications
for update to authenticated
using (
  teacher_id = (select auth.uid())
  and (select private.is_teacher())
  and status = 'Pending'
)
with check (
  teacher_id = (select auth.uid())
  and status in ('Approved', 'Rejected')
  and (select private.is_teacher())
);

-- PostgreSQL grants are assigned to the shared `authenticated` database role,
-- not separately to application roles. The trigger enforces the per-user
-- column boundary that grants alone cannot express: admins may change only
-- teacher_id; teachers may change only status. updated_at is left to its
-- separate timestamp trigger below.
create or replace function private.enforce_application_update_columns()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  caller_is_admin boolean := (select private.is_admin());
  caller_is_teacher boolean := (select private.is_teacher());
begin
  if caller_is_admin and caller_is_teacher then
    raise exception 'An account cannot act as both admin and teacher';
  elsif caller_is_admin then
    if new.id is distinct from old.id
       or new.student_id is distinct from old.student_id
       or new.application_type is distinct from old.application_type
       or new.subject is distinct from old.subject
       or new.description is distinct from old.description
       or new.urgency is distinct from old.urgency
       or new.status is distinct from old.status
       or new.created_at is distinct from old.created_at then
      raise exception 'Admins may only change an application assignment';
    end if;
  elsif caller_is_teacher then
    if new.id is distinct from old.id
       or new.student_id is distinct from old.student_id
       or new.teacher_id is distinct from old.teacher_id
       or new.application_type is distinct from old.application_type
       or new.subject is distinct from old.subject
       or new.description is distinct from old.description
       or new.urgency is distinct from old.urgency
       or new.created_at is distinct from old.created_at then
      raise exception 'Teachers may only change application status';
    end if;
  else
    raise exception 'Only admins and teachers may update applications';
  end if;

  return new;
end;
$$;

revoke all on function private.enforce_application_update_columns()
  from public, anon, authenticated;

create trigger applications_00_enforce_update_columns
before update on public.applications
for each row
execute function private.enforce_application_update_columns();

-- Students see their own responses; assigned teachers see responses for
-- their assigned applications. Admins are intentionally not granted response
-- access because the requirements do not give them a response-review role.
create policy responses_select_application_participant
on public.responses
for select to authenticated
using (
  exists (
    select 1
    from public.applications as a
    where a.id = responses.application_id
      and (
        (a.student_id = (select auth.uid()) and (select private.is_student()))
        or (a.teacher_id = (select auth.uid()) and (select private.is_teacher()))
      )
  )
);

create policy responses_insert_assigned_teacher
on public.responses
for insert to authenticated
with check (
  teacher_id = (select auth.uid())
  and (select private.is_teacher())
  and exists (
    select 1
    from public.applications as a
    where a.id = responses.application_id
      and a.teacher_id = (select auth.uid())
      and a.status = 'Pending'
  )
);

-- Lock the application row while a response is inserted. The policy check
-- blocks ordinary inserts for non-Pending applications; this trigger also
-- closes the race where another transaction decides the application while a
-- response insert is waiting. The final status/assignment is rechecked after
-- acquiring the row lock.
create or replace function private.enforce_response_for_pending_assignment()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  assigned_teacher_id uuid;
  current_status text;
begin
  if not (select private.is_teacher())
     or new.teacher_id is distinct from (select auth.uid()) then
    raise exception 'Only the assigned teacher may respond';
  end if;

  select a.teacher_id, a.status
    into assigned_teacher_id, current_status
  from public.applications as a
  where a.id = new.application_id
  for update;

  if not found
     or assigned_teacher_id is distinct from (select auth.uid())
     or current_status is distinct from 'Pending' then
    raise exception 'Responses require an application assigned to you with Pending status';
  end if;

  return new;
end;
$$;

revoke all on function private.enforce_response_for_pending_assignment()
  from public, anon, authenticated;

create trigger responses_00_require_pending_assignment
before insert on public.responses
for each row
execute function private.enforce_response_for_pending_assignment();

-- Teacher and admin profiles are created only through these privileged
-- provisioning functions. First create/invite the Auth user administratively,
-- then call the appropriate function from a trusted server or SQL editor.
create or replace function public.provision_teacher(
  p_user_id uuid,
  p_teacher_number text,
  p_full_name text,
  p_department text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null
     or nullif(btrim(p_teacher_number), '') is null
     or nullif(btrim(p_full_name), '') is null then
    raise exception 'User ID, teacher number, and full name are required';
  end if;

  if not exists (select 1 from auth.users as u where u.id = p_user_id) then
    raise exception 'The Supabase Auth user does not exist';
  end if;

  -- The profile INSERT trigger claims the private registry primary key. That
  -- constraint is the concurrency-safe role exclusivity check.
  insert into public.teachers (id, teacher_number, full_name, department)
  values (p_user_id, btrim(p_teacher_number), btrim(p_full_name), p_department);

  return p_user_id;
end;
$$;

create or replace function public.provision_admin(
  p_user_id uuid,
  p_full_name text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null or nullif(btrim(p_full_name), '') is null then
    raise exception 'User ID and full name are required';
  end if;

  if not exists (select 1 from auth.users as u where u.id = p_user_id) then
    raise exception 'The Supabase Auth user does not exist';
  end if;

  -- The profile INSERT trigger claims the private registry primary key. That
  -- constraint is the concurrency-safe role exclusivity check.
  insert into public.admins (id, full_name)
  values (p_user_id, btrim(p_full_name));

  return p_user_id;
end;
$$;

revoke all on function public.provision_teacher(uuid, text, text, text)
  from public, anon, authenticated;
revoke all on function public.provision_admin(uuid, text)
  from public, anon, authenticated;
grant execute on function public.provision_teacher(uuid, text, text, text)
  to service_role;
grant execute on function public.provision_admin(uuid, text)
  to service_role;

commit;
