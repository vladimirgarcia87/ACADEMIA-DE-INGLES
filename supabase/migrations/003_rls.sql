-- ============================================================================
-- LinguaBridge Academy · 003 · RLS, Storage y Realtime
-- Regla de oro: el cliente solo puede hacer lo que la política permite.
-- Los Edge Functions usan service_role (omite RLS) y validan el rol antes.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Grants base
-- ---------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant select on public.courses, public.modules, public.lessons, public.plans,
  public.reviews, public.settings to anon;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.profiles           enable row level security;
alter table public.courses            enable row level security;
alter table public.modules            enable row level security;
alter table public.lessons            enable row level security;
alter table public.materials          enable row level security;
alter table public.groups             enable row level security;
alter table public.group_sessions     enable row level security;
alter table public.enrollments        enable row level security;
alter table public.attendance         enable row level security;
alter table public.assignments        enable row level security;
alter table public.submissions        enable row level security;
alter table public.placement_questions enable row level security;
alter table public.placement_attempts enable row level security;
alter table public.plans              enable row level security;
alter table public.invoices           enable row level security;
alter table public.payments           enable row level security;
alter table public.certificates       enable row level security;
alter table public.notifications      enable row level security;
alter table public.messages           enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.reviews            enable row level security;
alter table public.lesson_progress    enable row level security;
alter table public.settings           enable row level security;

-- ------------------------------- profiles ---------------------------------
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated using (public.can_view_profile(id));

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

drop policy if exists profiles_admin_delete on public.profiles;
create policy profiles_admin_delete on public.profiles
  for delete to authenticated using (public.is_admin());

-- ------------------------------- courses ----------------------------------
drop policy if exists courses_public_read on public.courses;
create policy courses_public_read on public.courses
  for select to anon, authenticated using (is_active or public.is_admin());

drop policy if exists courses_admin_write on public.courses;
create policy courses_admin_write on public.courses
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ------------------------------- modules ----------------------------------
drop policy if exists modules_read on public.modules;
create policy modules_read on public.modules
  for select to anon, authenticated
  using (exists (
    select 1 from public.courses c
    where c.id = course_id and (c.is_active or public.is_admin())
  ));

drop policy if exists modules_admin_write on public.modules;
create policy modules_admin_write on public.modules
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ------------------------------- lessons ----------------------------------
drop policy if exists lessons_read on public.lessons;
create policy lessons_read on public.lessons
  for select to anon, authenticated
  using (exists (
    select 1 from public.modules m
    join public.courses c on c.id = m.course_id
    where m.id = module_id and (c.is_active or public.is_admin())
  ));

drop policy if exists lessons_admin_write on public.lessons;
create policy lessons_admin_write on public.lessons
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ------------------------------- materials --------------------------------
drop policy if exists materials_read on public.materials;
create policy materials_read on public.materials
  for select to authenticated
  using (public.is_admin() or public.can_access_course(course_id));

drop policy if exists materials_admin_write on public.materials;
create policy materials_admin_write on public.materials
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ------------------------------- groups -----------------------------------
drop policy if exists groups_select on public.groups;
create policy groups_select on public.groups
  for select to authenticated
  using (
    public.is_admin()
    or teacher_id = auth.uid()
    or status in ('open', 'active')
    or exists (select 1 from public.enrollments e where e.group_id = groups.id and e.student_id = auth.uid())
  );

drop policy if exists groups_admin_write on public.groups;
create policy groups_admin_write on public.groups
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- --------------------------- group_sessions -------------------------------
drop policy if exists sessions_select on public.group_sessions;
create policy sessions_select on public.group_sessions
  for select to authenticated
  using (public.is_admin() or public.teaches_group(group_id) or public.is_group_member(group_id));

drop policy if exists sessions_staff_write on public.group_sessions;
create policy sessions_staff_write on public.group_sessions
  for all to authenticated
  using (public.teaches_group(group_id)) with check (public.teaches_group(group_id));

-- ------------------------------ enrollments -------------------------------
drop policy if exists enrollments_select on public.enrollments;
create policy enrollments_select on public.enrollments
  for select to authenticated
  using (student_id = auth.uid() or public.is_admin() or public.teaches_group(group_id));

drop policy if exists enrollments_student_insert on public.enrollments;
create policy enrollments_student_insert on public.enrollments
  for insert to authenticated
  with check (
    student_id = auth.uid()
    and status = 'pending'
    and exists (select 1 from public.groups g where g.id = group_id and g.status = 'open')
  );

drop policy if exists enrollments_admin_insert on public.enrollments;
create policy enrollments_admin_insert on public.enrollments
  for insert to authenticated with check (public.is_admin());

drop policy if exists enrollments_admin_update on public.enrollments;
create policy enrollments_admin_update on public.enrollments
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists enrollments_student_update on public.enrollments;
create policy enrollments_student_update on public.enrollments
  for update to authenticated
  using (student_id = auth.uid() and status = 'pending')
  with check (student_id = auth.uid() and status in ('pending', 'cancelled'));

drop policy if exists enrollments_delete on public.enrollments;
create policy enrollments_delete on public.enrollments
  for delete to authenticated
  using (public.is_admin() or (student_id = auth.uid() and status = 'pending'));

-- ------------------------------- attendance -------------------------------
drop policy if exists attendance_select on public.attendance;
create policy attendance_select on public.attendance
  for select to authenticated
  using (
    public.is_admin()
    or student_id = auth.uid()
    or exists (select 1 from public.group_sessions s where s.id = session_id and public.teaches_group(s.group_id))
  );

drop policy if exists attendance_staff_insert on public.attendance;
create policy attendance_staff_insert on public.attendance
  for insert to authenticated
  with check (
    marked_by = auth.uid()
    and exists (select 1 from public.group_sessions s where s.id = session_id and public.teaches_group(s.group_id))
  );

drop policy if exists attendance_staff_update on public.attendance;
create policy attendance_staff_update on public.attendance
  for update to authenticated
  using (exists (select 1 from public.group_sessions s where s.id = session_id and public.teaches_group(s.group_id)))
  with check (exists (select 1 from public.group_sessions s where s.id = session_id and public.teaches_group(s.group_id)));

drop policy if exists attendance_staff_delete on public.attendance;
create policy attendance_staff_delete on public.attendance
  for delete to authenticated
  using (exists (select 1 from public.group_sessions s where s.id = session_id and public.teaches_group(s.group_id)));

-- ------------------------------ assignments -------------------------------
drop policy if exists assignments_select on public.assignments;
create policy assignments_select on public.assignments
  for select to authenticated
  using (
    public.is_admin()
    or exists (select 1 from public.groups g where g.id = group_id and g.teacher_id = auth.uid())
    or (is_published and public.is_group_member(group_id))
  );

drop policy if exists assignments_staff_write on public.assignments;
create policy assignments_staff_write on public.assignments
  for all to authenticated
  using (public.teaches_group(group_id)) with check (public.teaches_group(group_id));

-- ------------------------------ submissions -------------------------------
drop policy if exists submissions_select on public.submissions;
create policy submissions_select on public.submissions
  for select to authenticated
  using (
    student_id = auth.uid()
    or public.is_admin()
    or exists (select 1 from public.assignments a where a.id = assignment_id and public.teaches_group(a.group_id))
  );

drop policy if exists submissions_student_insert on public.submissions;
create policy submissions_student_insert on public.submissions
  for insert to authenticated
  with check (
    student_id = auth.uid()
    and exists (
      select 1 from public.assignments a
      where a.id = assignment_id and a.is_published and public.is_group_member(a.group_id)
    )
  );

drop policy if exists submissions_student_update on public.submissions;
create policy submissions_student_update on public.submissions
  for update to authenticated
  using (student_id = auth.uid() and status <> 'graded')
  with check (student_id = auth.uid() and status = 'submitted' and grade is null and graded_by is null);

drop policy if exists submissions_staff_update on public.submissions;
create policy submissions_staff_update on public.submissions
  for update to authenticated
  using (exists (select 1 from public.assignments a where a.id = assignment_id and public.teaches_group(a.group_id)))
  with check (exists (select 1 from public.assignments a where a.id = assignment_id and public.teaches_group(a.group_id)));

drop policy if exists submissions_delete on public.submissions;
create policy submissions_delete on public.submissions
  for delete to authenticated
  using (
    public.is_admin()
    or (student_id = auth.uid() and status <> 'graded')
    or exists (select 1 from public.assignments a where a.id = assignment_id and public.teaches_group(a.group_id))
  );

-- -------------------------- placement_questions ---------------------------
drop policy if exists placement_questions_admin on public.placement_questions;
create policy placement_questions_admin on public.placement_questions
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- --------------------------- placement_attempts ---------------------------
drop policy if exists placement_attempts_select on public.placement_attempts;
create policy placement_attempts_select on public.placement_attempts
  for select to authenticated using (student_id = auth.uid() or public.is_admin());

drop policy if exists placement_attempts_admin_delete on public.placement_attempts;
create policy placement_attempts_admin_delete on public.placement_attempts
  for delete to authenticated using (public.is_admin());

-- -------------------------------- plans -----------------------------------
drop policy if exists plans_public_read on public.plans;
create policy plans_public_read on public.plans
  for select to anon, authenticated using (is_active or public.is_admin());

drop policy if exists plans_admin_write on public.plans;
create policy plans_admin_write on public.plans
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ------------------------------- invoices ---------------------------------
drop policy if exists invoices_select on public.invoices;
create policy invoices_select on public.invoices
  for select to authenticated using (student_id = auth.uid() or public.is_admin());

drop policy if exists invoices_admin_write on public.invoices;
create policy invoices_admin_write on public.invoices
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ------------------------------- payments ---------------------------------
drop policy if exists payments_select on public.payments;
create policy payments_select on public.payments
  for select to authenticated
  using (public.is_admin() or exists (
    select 1 from public.invoices i where i.id = invoice_id and i.student_id = auth.uid()
  ));

drop policy if exists payments_admin_write on public.payments;
create policy payments_admin_write on public.payments
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ----------------------------- certificates -------------------------------
drop policy if exists certificates_select on public.certificates;
create policy certificates_select on public.certificates
  for select to authenticated using (student_id = auth.uid() or public.is_admin());

drop policy if exists certificates_admin_write on public.certificates;
create policy certificates_admin_write on public.certificates
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---------------------------- notifications -------------------------------
drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications
  for select to authenticated using (user_id = auth.uid());

drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists notifications_delete on public.notifications;
create policy notifications_delete on public.notifications
  for delete to authenticated using (user_id = auth.uid());

drop policy if exists notifications_admin_insert on public.notifications;
create policy notifications_admin_insert on public.notifications
  for insert to authenticated with check (public.is_admin());

-- ------------------------------- messages ---------------------------------
drop policy if exists messages_select on public.messages;
create policy messages_select on public.messages
  for select to authenticated
  using (
    sender_id = auth.uid()
    or recipient_id = auth.uid()
    or public.is_admin()
    or (group_id is not null and (public.is_group_member(group_id) or public.teaches_group(group_id)))
  );

drop policy if exists messages_insert on public.messages;
create policy messages_insert on public.messages
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and (
      (recipient_id is not null and public.can_view_profile(recipient_id))
      or (group_id is not null and (public.is_group_member(group_id) or public.teaches_group(group_id)))
    )
  );

drop policy if exists messages_delete on public.messages;
create policy messages_delete on public.messages
  for delete to authenticated using (sender_id = auth.uid() or public.is_admin());

-- --------------------------- push_subscriptions ---------------------------
drop policy if exists push_own on public.push_subscriptions;
create policy push_own on public.push_subscriptions
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- -------------------------------- reviews ---------------------------------
drop policy if exists reviews_public_read on public.reviews;
create policy reviews_public_read on public.reviews
  for select to anon, authenticated
  using (
    is_approved
    or (auth.uid() is not null and (student_id = auth.uid() or public.is_admin()))
  );

drop policy if exists reviews_student_insert on public.reviews;
create policy reviews_student_insert on public.reviews
  for insert to authenticated
  with check (student_id = auth.uid() and not is_approved);

drop policy if exists reviews_admin_write on public.reviews;
create policy reviews_admin_write on public.reviews
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists reviews_delete on public.reviews;
create policy reviews_delete on public.reviews
  for delete to authenticated using (public.is_admin() or student_id = auth.uid());

-- ---------------------------- lesson_progress -----------------------------
drop policy if exists lesson_progress_select on public.lesson_progress;
create policy lesson_progress_select on public.lesson_progress
  for select to authenticated
  using (
    student_id = auth.uid()
    or public.is_admin()
    or exists (
      select 1 from public.enrollments e
      join public.groups g on g.id = e.group_id
      where e.student_id = lesson_progress.student_id and g.teacher_id = auth.uid()
    )
  );

drop policy if exists lesson_progress_insert on public.lesson_progress;
create policy lesson_progress_insert on public.lesson_progress
  for insert to authenticated
  with check (
    student_id = auth.uid()
    and exists (
      select 1 from public.lessons l
      join public.modules m on m.id = l.module_id
      where l.id = lesson_progress.lesson_id
        and public.can_access_course(m.course_id)
    )
  );

drop policy if exists lesson_progress_update on public.lesson_progress;
create policy lesson_progress_update on public.lesson_progress
  for update to authenticated
  using (student_id = auth.uid())
  with check (
    student_id = auth.uid()
    and exists (
      select 1 from public.lessons l
      join public.modules m on m.id = l.module_id
      where l.id = lesson_progress.lesson_id
        and public.can_access_course(m.course_id)
    )
  );

drop policy if exists lesson_progress_delete on public.lesson_progress;
create policy lesson_progress_delete on public.lesson_progress
  for delete to authenticated using (student_id = auth.uid());

-- -------------------------------- settings --------------------------------
drop policy if exists settings_public_read on public.settings;
create policy settings_public_read on public.settings
  for select to anon, authenticated using (true);

drop policy if exists settings_admin_update on public.settings;
create policy settings_admin_update on public.settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- ============================================================================
-- Storage
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 2097152, array['image/png','image/jpeg','image/webp','image/svg+xml']),
  ('materials', 'materials', false, 52428800, null),
  ('certificates', 'certificates', false, 10485760, array['application/pdf'])
on conflict (id) do nothing;

-- Avatares: lectura pública, escritura en la carpeta del propio usuario.
drop policy if exists "avatars public read" on storage.objects;
create policy "avatars public read" on storage.objects
  for select to anon, authenticated using (bucket_id = 'avatars');

drop policy if exists "avatars own insert" on storage.objects;
create policy "avatars own insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "avatars own update" on storage.objects;
create policy "avatars own update" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "avatars own delete" on storage.objects;
create policy "avatars own delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- Materiales: ruta {course_id}/archivo → solo miembros del curso o staff.
drop policy if exists "materials members read" on storage.objects;
create policy "materials members read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'materials'
    and (
      public.is_admin()
      or public.can_access_course(
        case
          when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            then ((storage.foldername(name))[1])::uuid
          else null
        end
      )
    )
  );

drop policy if exists "materials admin insert" on storage.objects;
create policy "materials admin insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'materials' and public.is_admin());

drop policy if exists "materials admin update" on storage.objects;
create policy "materials admin update" on storage.objects
  for update to authenticated
  using (bucket_id = 'materials' and public.is_admin())
  with check (bucket_id = 'materials' and public.is_admin());

drop policy if exists "materials admin delete" on storage.objects;
create policy "materials admin delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'materials' and public.is_admin());

-- Certificados: ruta {student_id}/archivo.
drop policy if exists "certificates own read" on storage.objects;
create policy "certificates own read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'certificates'
    and (public.is_admin() or (storage.foldername(name))[1] = auth.uid()::text)
  );

drop policy if exists "certificates admin insert" on storage.objects;
create policy "certificates admin insert" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'certificates' and public.is_admin());

drop policy if exists "certificates admin update" on storage.objects;
create policy "certificates admin update" on storage.objects
  for update to authenticated
  using (bucket_id = 'certificates' and public.is_admin())
  with check (bucket_id = 'certificates' and public.is_admin());

drop policy if exists "certificates admin delete" on storage.objects;
create policy "certificates admin delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'certificates' and public.is_admin());

-- ============================================================================
-- Realtime (chat, notificaciones, asistencia y sesiones en vivo)
-- ============================================================================
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'messages') then
      execute 'alter publication supabase_realtime add table public.messages';
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications') then
      execute 'alter publication supabase_realtime add table public.notifications';
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'group_sessions') then
      execute 'alter publication supabase_realtime add table public.group_sessions';
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'attendance') then
      execute 'alter publication supabase_realtime add table public.attendance';
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'submissions') then
      execute 'alter publication supabase_realtime add table public.submissions';
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'enrollments') then
      execute 'alter publication supabase_realtime add table public.enrollments';
    end if;
  end if;
end $$;
