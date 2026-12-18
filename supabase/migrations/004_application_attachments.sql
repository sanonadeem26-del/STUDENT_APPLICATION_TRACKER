begin;

insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'application-attachments',
  'application-attachments',
  false,
  10485760,
  array[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]::text[]
)
on conflict (id) do update set
  name = excluded.name,
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Accept only <application UUID>/<random file UUID>/<single filename> paths.
-- Return NULL for malformed paths so policies safely deny access rather than
-- raising a cast error while evaluating storage.objects rows.
create or replace function private.attachment_application_id(object_name text)
returns uuid
language sql
immutable
strict
set search_path = ''
as $$
  select case
    when object_name ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[^/]+$'
      then split_part(object_name, '/', 1)::uuid
    else null::uuid
  end;
$$;

revoke all on function private.attachment_application_id(text)
  from public, anon;
grant execute on function private.attachment_application_id(text)
  to authenticated;

create policy application_attachments_student_read
on storage.objects
for select to authenticated
using (
  bucket_id = 'application-attachments'
  and (select private.is_student())
  and exists (
    select 1
    from public.applications as a
    where a.id = (select private.attachment_application_id(name))
      and a.student_id = (select auth.uid())
  )
);

create policy application_attachments_teacher_read
on storage.objects
for select to authenticated
using (
  bucket_id = 'application-attachments'
  and (select private.is_teacher())
  and exists (
    select 1
    from public.applications as a
    where a.id = (select private.attachment_application_id(name))
      and a.teacher_id = (select auth.uid())
  )
);

create policy application_attachments_admin_read
on storage.objects
for select to authenticated
using (
  bucket_id = 'application-attachments'
  and (select private.is_admin())
  and exists (
    select 1
    from public.applications as a
    where a.id = (select private.attachment_application_id(name))
  )
);

create policy application_attachments_student_upload
on storage.objects
for insert to authenticated
with check (
  bucket_id = 'application-attachments'
  and (select private.is_student())
  and exists (
    select 1
    from public.applications as a
    where a.id = (select private.attachment_application_id(name))
      and a.student_id = (select auth.uid())
      and a.teacher_id is null
      and a.status = 'Pending'
  )
);

commit;
