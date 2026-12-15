-- ============================================================================
-- LinguaBridge Academy · 002 · Funciones, triggers y RPCs
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Utilidades
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Helpers de autorización (security definer: evitan recursión en RLS)
-- ---------------------------------------------------------------------------
create or replace function public.current_role_name()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select role from public.profiles where id = auth.uid() and is_active),
    'anon'
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and is_active
  );
$$;

create or replace function public.can_view_profile(target uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select target = auth.uid()
    or public.is_admin()
    or exists (
      select 1
      from public.groups g
      where (g.teacher_id = auth.uid() and exists (
               select 1 from public.enrollments e
               where e.group_id = g.id and e.student_id = target
             ))
         or (g.teacher_id = target and exists (
               select 1 from public.enrollments e
               where e.group_id = g.id and e.student_id = auth.uid()
             ))
    );
$$;

create or replace function public.teaches_group(gid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin()
    or exists (
      select 1 from public.groups
      where id = gid and teacher_id = auth.uid()
    );
$$;

create or replace function public.is_group_member(gid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.enrollments
    where group_id = gid
      and student_id = auth.uid()
      and status in ('active', 'completed')
  );
$$;

create or replace function public.can_access_course(cid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin()
    or exists (
      select 1 from public.groups g
      where g.course_id = cid and g.teacher_id = auth.uid()
    )
    or exists (
      select 1
      from public.groups g
      join public.enrollments e on e.group_id = g.id
      where g.course_id = cid
        and e.student_id = auth.uid()
        and e.status in ('active', 'completed')
    );
$$;

-- ---------------------------------------------------------------------------
-- Alta automática de perfil al registrarse
-- El rol SIEMPRE nace como 'student': el metadata del cliente no es confiable.
-- Un admin lo eleva con la Edge Function create-user (service role).
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    'student'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Protección de campos sensibles del perfil
-- ---------------------------------------------------------------------------
create or replace function public.protect_profile_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- auth.uid() null = service role o proceso interno (sin restricción).
  if auth.uid() is not null and not public.is_admin() then
    new.role      := old.role;
    new.level     := old.level;
    new.is_active := old.is_active;
    new.email     := old.email;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_protect on public.profiles;
create trigger trg_profiles_protect
  before update on public.profiles
  for each row execute function public.protect_profile_fields();

-- updated_at en el resto de tablas
drop trigger if exists trg_courses_updated on public.courses;
create trigger trg_courses_updated before update on public.courses
  for each row execute function public.set_updated_at();

drop trigger if exists trg_groups_updated on public.groups;
create trigger trg_groups_updated before update on public.groups
  for each row execute function public.set_updated_at();

drop trigger if exists trg_assignments_updated on public.assignments;
create trigger trg_assignments_updated before update on public.assignments
  for each row execute function public.set_updated_at();

drop trigger if exists trg_settings_updated on public.settings;
create trigger trg_settings_updated before update on public.settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Control de cupo en inscripciones
-- ---------------------------------------------------------------------------
create or replace function public.check_group_capacity()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_capacity integer;
  v_status   text;
  v_count    integer;
begin
  if new.status not in ('pending', 'active') then
    return new;
  end if;

  select capacity, status into v_capacity, v_status
  from public.groups where id = new.group_id
  for update;

  if v_status is null or v_status not in ('open', 'active') then
    raise exception 'El grupo no está abierto para inscripciones';
  end if;

  select count(*) into v_count
  from public.enrollments
  where group_id = new.group_id
    and status in ('pending', 'active')
    and (new.id is null or id <> new.id);

  if v_count >= v_capacity then
    raise exception 'El grupo ha alcanzado su capacidad máxima';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enrollments_capacity on public.enrollments;
create trigger trg_enrollments_capacity
  before insert or update of status, group_id on public.enrollments
  for each row execute function public.check_group_capacity();

-- ---------------------------------------------------------------------------
-- Notificaciones automáticas
-- ---------------------------------------------------------------------------
create or replace function public.notify_message()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sender text;
begin
  select full_name into v_sender from public.profiles where id = new.sender_id;

  if new.recipient_id is not null then
    insert into public.notifications (user_id, title, body, type, link)
    values (
      new.recipient_id,
      'Nuevo mensaje de ' || coalesce(nullif(v_sender, ''), 'la academia'),
      left(new.body, 140),
      'message',
      '/app.html#/mensajes'
    );
  elsif new.group_id is not null then
    insert into public.notifications (user_id, title, body, type, link)
    select e.student_id, 'Nuevo mensaje en tu grupo', left(new.body, 140), 'message', '/app.html#/mensajes'
    from public.enrollments e
    where e.group_id = new.group_id
      and e.status in ('active', 'completed')
      and e.student_id <> new.sender_id;

    insert into public.notifications (user_id, title, body, type, link)
    select g.teacher_id, 'Nuevo mensaje en tu grupo', left(new.body, 140), 'message', '/app.html#/mensajes'
    from public.groups g
    where g.id = new.group_id
      and g.teacher_id is not null
      and g.teacher_id <> new.sender_id;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_messages_notify on public.messages;
create trigger trg_messages_notify
  after insert on public.messages
  for each row execute function public.notify_message();

create or replace function public.notify_submission_graded()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'graded'
     and (old.status is distinct from 'graded' or old.grade is distinct from new.grade) then
    insert into public.notifications (user_id, title, body, type, link)
    values (
      new.student_id,
      'Tu tarea fue calificada',
      'Nota: ' || coalesce(new.grade::text, '-') || ' · ' || coalesce(new.feedback, 'Revisa la retroalimentación.'),
      'grade',
      '/app.html#/tareas'
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_submissions_graded on public.submissions;
create trigger trg_submissions_graded
  after update on public.submissions
  for each row execute function public.notify_submission_graded();

create or replace function public.notify_enrollment_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.status is distinct from new.status then
    if new.status = 'active' then
      insert into public.notifications (user_id, title, body, type, link)
      values (new.student_id, '¡Inscripción aprobada!', 'Ya formas parte del grupo. Revisa tu horario y tus cursos.', 'enrollment', '/app.html#/mis-cursos');
    elsif new.status = 'completed' then
      insert into public.notifications (user_id, title, body, type, link)
      values (new.student_id, '¡Curso completado!', 'Felicidades. Solicita tu certificado en la sección Certificados.', 'enrollment', '/app.html#/certificados');
    elsif new.status = 'cancelled' then
      insert into public.notifications (user_id, title, body, type, link)
      values (new.student_id, 'Inscripción cancelada', 'Tu inscripción fue cancelada. Escríbenos si necesitas ayuda.', 'enrollment', '/app.html#/mensajes');
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enrollments_notify on public.enrollments;
create trigger trg_enrollments_notify
  after update on public.enrollments
  for each row execute function public.notify_enrollment_change();

create or replace function public.notify_assignment_published()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_published then
    insert into public.notifications (user_id, title, body, type, link)
    select e.student_id, 'Nueva tarea asignada', new.title, 'assignment', '/app.html#/tareas'
    from public.enrollments e
    where e.group_id = new.group_id and e.status = 'active';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_assignments_notify on public.assignments;
create trigger trg_assignments_notify
  after insert on public.assignments
  for each row execute function public.notify_assignment_published();

create or replace function public.notify_invoice_paid()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'paid' and old.status is distinct from 'paid' then
    insert into public.notifications (user_id, title, body, type, link)
    values (
      new.student_id,
      'Pago confirmado',
      'Recibimos tu pago de la factura ' || new.number || '. ¡Gracias!',
      'payment',
      '/app.html#/pagos'
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_invoices_paid on public.invoices;
create trigger trg_invoices_paid
  after update on public.invoices
  for each row execute function public.notify_invoice_paid();

-- ---------------------------------------------------------------------------
-- Test de nivel
-- ---------------------------------------------------------------------------
create or replace function public.get_placement_questions()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', q.id,
        'level', q.level,
        'skill', q.skill,
        'prompt', q.prompt,
        'options', q.options,
        'position', q.position
      )
      order by array_position(array['A1','A2','B1','B2','C1','C2'], q.level), q.position
    ),
    '[]'::jsonb
  )
  from public.placement_questions q
  where q.is_active;
$$;

create or replace function public.submit_placement_attempt(
  p_full_name text,
  p_email text,
  p_answers jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_q record;
  v_sel text;
  v_ok boolean;
  v_score integer := 0;
  v_total integer := 0;
  v_detail jsonb := '[]'::jsonb;
  v_levels text[] := array['A1','A2','B1','B2','C1','C2'];
  v_level text;
  v_recommended text := 'A1';
  v_correct integer;
  v_count integer;
  v_id uuid;
begin
  if p_email is null or p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Correo electrónico inválido';
  end if;

  if p_answers is null or jsonb_typeof(p_answers) <> 'array' then
    raise exception 'Respuestas inválidas';
  end if;

  if pg_column_size(p_answers) > 100000 then
    raise exception 'Respuestas demasiado grandes';
  end if;

  if exists (
    select 1 from public.placement_attempts
    where lower(email) = lower(trim(p_email))
      and finished_at > now() - interval '20 seconds'
  ) then
    raise exception 'Espera unos segundos antes de intentarlo de nuevo';
  end if;

  for v_q in
    select * from public.placement_questions
    where is_active
    order by array_position(v_levels, level), position, created_at
  loop
    v_total := v_total + 1;

    select elem ->> 'selected_key' into v_sel
    from jsonb_array_elements(p_answers) elem
    where elem ->> 'question_id' = v_q.id::text
    limit 1;

    v_ok := v_sel is not null and v_sel = v_q.correct_key;
    if v_ok then
      v_score := v_score + 1;
    end if;

    v_detail := v_detail || jsonb_build_object(
      'question_id', v_q.id,
      'level', v_q.level,
      'selected_key', v_sel,
      'is_correct', v_ok
    );
  end loop;

  -- Sube de nivel mientras acierte al menos 60 % en cada nivel.
  foreach v_level in array v_levels loop
    select
      count(*) filter (where (d ->> 'is_correct')::boolean),
      count(*)
    into v_correct, v_count
    from jsonb_array_elements(v_detail) d
    where d ->> 'level' = v_level;

    if v_count > 0 and (v_correct::numeric / v_count) >= 0.6 then
      v_recommended := v_level;
    else
      exit;
    end if;
  end loop;

  insert into public.placement_attempts
    (student_id, full_name, email, score, total, recommended_level, answers)
  values (
    auth.uid(),
    left(coalesce(nullif(trim(p_full_name), ''), 'Invitado'), 120),
    lower(trim(p_email)),
    v_score,
    v_total,
    v_recommended,
    v_detail
  )
  returning id into v_id;

  return jsonb_build_object(
    'attempt_id', v_id,
    'score', v_score,
    'total', v_total,
    'level', v_recommended
  );
end;
$$;

grant execute on function public.get_placement_questions() to anon, authenticated;
grant execute on function public.submit_placement_attempt(text, text, jsonb) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Verificación pública de certificados
-- ---------------------------------------------------------------------------
create or replace function public.verify_certificate(p_code text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select jsonb_build_object(
        'valid', not c.revoked,
        'student', p.full_name,
        'course', co.title,
        'level', c.level,
        'issued_at', c.issued_at,
        'code', c.code
      )
      from public.certificates c
      join public.profiles p on p.id = c.student_id
      left join public.courses co on co.id = c.course_id
      where upper(c.code) = upper(trim(p_code))
    ),
    jsonb_build_object('valid', false)
  );
$$;

grant execute on function public.verify_certificate(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Métricas del panel administrador
-- ---------------------------------------------------------------------------
create or replace function public.admin_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  if not public.is_admin() then
    raise exception 'No autorizado' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'students', (select count(*) from public.profiles where role = 'student'),
    'teachers', (select count(*) from public.profiles where role = 'teacher'),
    'groups_active', (select count(*) from public.groups where status = 'active'),
    'enrollments_pending', (select count(*) from public.enrollments where status = 'pending'),
    'revenue_cents', (select coalesce(sum(amount_cents), 0) from public.payments where status = 'succeeded'),
    'outstanding_cents', (select coalesce(sum(amount_cents), 0) from public.invoices where status = 'open'),
    'placement_leads', (select count(*) from public.placement_attempts),
    'revenue_by_month', (
      select coalesce(jsonb_agg(jsonb_build_object('month', t.month, 'total', t.total) order by t.month), '[]'::jsonb)
      from (
        select to_char(date_trunc('month', created_at), 'YYYY-MM') as month,
               sum(amount_cents) as total
        from public.payments
        where status = 'succeeded'
          and created_at >= now() - interval '6 months'
        group by 1
      ) t
    )
  ) into v;

  return v;
end;
$$;

revoke all on function public.admin_stats() from public;
grant execute on function public.admin_stats() to authenticated;
