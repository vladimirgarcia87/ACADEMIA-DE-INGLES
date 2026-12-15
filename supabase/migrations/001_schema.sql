-- ============================================================================
-- LinguaBridge Academy · 001 · Esquema base
-- Ejecutar en el SQL Editor de Supabase en orden: 001 → 002 → 003 → 004.
-- Escrito de forma defensiva (if not exists) para poder reaplicarse.
-- ============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 01. Perfiles (1:1 con auth.users)
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  full_name   text not null default '',
  phone       text,
  role        text not null default 'student'
                check (role in ('admin', 'teacher', 'student')),
  level       text check (level in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  avatar_url  text,
  bio         text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 02. Cursos
-- ---------------------------------------------------------------------------
create table if not exists public.courses (
  id             uuid primary key default gen_random_uuid(),
  slug           text not null unique,
  title          text not null,
  level          text not null check (level in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  subtitle       text,
  description    text,
  price_cents    integer not null default 0 check (price_cents >= 0),
  duration_weeks integer not null default 12 check (duration_weeks > 0),
  hours_per_week numeric(4, 1) not null default 4 check (hours_per_week > 0),
  cover_url      text,
  is_active      boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 03. Módulos
-- ---------------------------------------------------------------------------
create table if not exists public.modules (
  id          uuid primary key default gen_random_uuid(),
  course_id   uuid not null references public.courses (id) on delete cascade,
  title       text not null,
  description text,
  position    integer not null default 1 check (position > 0),
  created_at  timestamptz not null default now(),
  unique (course_id, position)
);

-- ---------------------------------------------------------------------------
-- 04. Lecciones
-- ---------------------------------------------------------------------------
create table if not exists public.lessons (
  id           uuid primary key default gen_random_uuid(),
  module_id    uuid not null references public.modules (id) on delete cascade,
  title        text not null,
  description  text,
  content      text,
  video_url    text,
  duration_min integer not null default 45 check (duration_min >= 0),
  position     integer not null default 1 check (position > 0),
  is_preview   boolean not null default false,
  created_at   timestamptz not null default now(),
  unique (module_id, position)
);

-- ---------------------------------------------------------------------------
-- 05. Materiales (Storage)
-- ---------------------------------------------------------------------------
create table if not exists public.materials (
  id         uuid primary key default gen_random_uuid(),
  course_id  uuid not null references public.courses (id) on delete cascade,
  lesson_id  uuid references public.lessons (id) on delete set null,
  title      text not null,
  type       text not null default 'pdf'
               check (type in ('pdf', 'video', 'audio', 'link', 'image')),
  file_url   text not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 06. Grupos / clases
-- ---------------------------------------------------------------------------
create table if not exists public.groups (
  id            uuid primary key default gen_random_uuid(),
  course_id     uuid not null references public.courses (id) on delete restrict,
  teacher_id    uuid references public.profiles (id) on delete set null,
  name          text not null,
  room          text,
  capacity      integer not null default 15 check (capacity between 1 and 100),
  start_date    date,
  end_date      date,
  schedule_text text,
  status        text not null default 'open'
                  check (status in ('draft', 'open', 'active', 'completed', 'cancelled')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (end_date is null or start_date is null or end_date >= start_date)
);

-- ---------------------------------------------------------------------------
-- 07. Sesiones de clase
-- ---------------------------------------------------------------------------
create table if not exists public.group_sessions (
  id           uuid primary key default gen_random_uuid(),
  group_id     uuid not null references public.groups (id) on delete cascade,
  session_date date not null,
  start_time   time not null,
  end_time     time,
  topic        text,
  status       text not null default 'scheduled'
                 check (status in ('scheduled', 'done', 'cancelled')),
  notes        text,
  created_at   timestamptz not null default now(),
  unique (group_id, session_date, start_time),
  check (end_time is null or end_time > start_time)
);

-- ---------------------------------------------------------------------------
-- 08. Inscripciones
-- ---------------------------------------------------------------------------
create table if not exists public.enrollments (
  id           uuid primary key default gen_random_uuid(),
  student_id   uuid not null references public.profiles (id) on delete cascade,
  group_id     uuid not null references public.groups (id) on delete cascade,
  status       text not null default 'pending'
                 check (status in ('pending', 'active', 'completed', 'cancelled', 'waitlist')),
  enrolled_at  timestamptz not null default now(),
  completed_at timestamptz,
  final_grade  numeric(5, 2) check (final_grade between 0 and 100),
  notes        text,
  unique (student_id, group_id)
);

-- ---------------------------------------------------------------------------
-- 09. Asistencia
-- ---------------------------------------------------------------------------
create table if not exists public.attendance (
  id         uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.group_sessions (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  status     text not null check (status in ('present', 'absent', 'late', 'excused')),
  notes      text,
  marked_by  uuid references public.profiles (id) on delete set null,
  marked_at  timestamptz not null default now(),
  unique (session_id, student_id)
);

-- ---------------------------------------------------------------------------
-- 10. Tareas
-- ---------------------------------------------------------------------------
create table if not exists public.assignments (
  id           uuid primary key default gen_random_uuid(),
  group_id     uuid not null references public.groups (id) on delete cascade,
  lesson_id    uuid references public.lessons (id) on delete set null,
  title        text not null,
  instructions text,
  due_at       timestamptz,
  max_points   numeric(6, 2) not null default 100 check (max_points > 0),
  is_published boolean not null default true,
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 11. Entregas
-- ---------------------------------------------------------------------------
create table if not exists public.submissions (
  id            uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments (id) on delete cascade,
  student_id    uuid not null references public.profiles (id) on delete cascade,
  content       text,
  file_url      text,
  submitted_at  timestamptz not null default now(),
  status        text not null default 'submitted'
                  check (status in ('submitted', 'graded', 'returned')),
  grade         numeric(6, 2),
  feedback      text,
  graded_by     uuid references public.profiles (id) on delete set null,
  graded_at     timestamptz,
  unique (assignment_id, student_id)
);

-- ---------------------------------------------------------------------------
-- 12. Preguntas del test de nivel
-- ---------------------------------------------------------------------------
create table if not exists public.placement_questions (
  id          uuid primary key default gen_random_uuid(),
  level       text not null check (level in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  skill       text not null default 'grammar'
                check (skill in ('grammar', 'vocabulary', 'reading', 'listening')),
  prompt      text not null,
  options     jsonb not null, -- [{ "key": "a", "text": "is" }, ...]
  correct_key text not null,
  position    integer not null default 0,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 13. Intentos del test de nivel (también funciona como leads)
-- ---------------------------------------------------------------------------
create table if not exists public.placement_attempts (
  id                uuid primary key default gen_random_uuid(),
  student_id        uuid references public.profiles (id) on delete set null,
  full_name         text,
  email             text,
  score             integer not null default 0,
  total             integer not null default 0,
  recommended_level text check (recommended_level in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  answers           jsonb not null default '[]'::jsonb,
  started_at        timestamptz not null default now(),
  finished_at       timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 14. Planes de pago
-- ---------------------------------------------------------------------------
create table if not exists public.plans (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  description     text,
  price_cents     integer not null default 0 check (price_cents >= 0),
  interval        text not null default 'monthly'
                    check (interval in ('monthly', 'course')),
  features        jsonb not null default '[]'::jsonb,
  stripe_price_id text,
  is_active       boolean not null default true,
  created_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 15. Facturas
-- ---------------------------------------------------------------------------
create sequence if not exists public.invoice_number_seq start with 1000;

create table if not exists public.invoices (
  id                   uuid primary key default gen_random_uuid(),
  number               text not null unique
                         default ('INV-' || to_char(now(), 'YYYYMM') || '-' ||
                                  lpad(nextval('public.invoice_number_seq')::text, 5, '0')),
  student_id           uuid not null references public.profiles (id) on delete cascade,
  enrollment_id        uuid references public.enrollments (id) on delete set null,
  plan_id              uuid references public.plans (id) on delete set null,
  description          text,
  amount_cents         integer not null check (amount_cents >= 0),
  currency             text not null default 'USD',
  status               text not null default 'open'
                         check (status in ('draft', 'open', 'paid', 'void', 'refunded')),
  due_date             date,
  issued_at            timestamptz not null default now(),
  paid_at              timestamptz,
  stripe_session_id    text,
  stripe_payment_intent text,
  created_by           uuid references public.profiles (id) on delete set null,
  created_at           timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 16. Pagos
-- ---------------------------------------------------------------------------
create table if not exists public.payments (
  id              uuid primary key default gen_random_uuid(),
  invoice_id      uuid not null references public.invoices (id) on delete cascade,
  amount_cents    integer not null check (amount_cents >= 0),
  method          text not null default 'stripe'
                    check (method in ('stripe', 'card', 'transfer', 'cash')),
  status          text not null default 'succeeded'
                    check (status in ('pending', 'succeeded', 'failed', 'refunded')),
  reference       text,
  stripe_event_id text unique,
  created_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 17. Certificados
-- ---------------------------------------------------------------------------
create table if not exists public.certificates (
  id            uuid primary key default gen_random_uuid(),
  student_id    uuid not null references public.profiles (id) on delete cascade,
  course_id     uuid references public.courses (id) on delete set null,
  enrollment_id uuid references public.enrollments (id) on delete set null,
  code          text not null unique
                  default ('LB-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
  level         text check (level in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')),
  issued_at     timestamptz not null default now(),
  pdf_url       text,
  revoked       boolean not null default false
);

-- ---------------------------------------------------------------------------
-- 18. Notificaciones
-- ---------------------------------------------------------------------------
create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  title      text not null,
  body       text,
  type       text not null default 'info',
  link       text,
  is_read    boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 19. Mensajes (chat de grupo o mensaje directo)
-- ---------------------------------------------------------------------------
create table if not exists public.messages (
  id           uuid primary key default gen_random_uuid(),
  group_id     uuid references public.groups (id) on delete cascade,
  sender_id    uuid not null references public.profiles (id) on delete cascade,
  recipient_id uuid references public.profiles (id) on delete cascade,
  body         text not null check (char_length(body) between 1 and 4000),
  created_at   timestamptz not null default now(),
  check (group_id is not null or recipient_id is not null)
);

-- ---------------------------------------------------------------------------
-- 20. Suscripciones push
-- ---------------------------------------------------------------------------
create table if not exists public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 21. Reseñas / testimonios
-- ---------------------------------------------------------------------------
create table if not exists public.reviews (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid references public.profiles (id) on delete set null,
  name        text not null,
  course_id   uuid references public.courses (id) on delete set null,
  rating      smallint not null check (rating between 1 and 5),
  comment     text,
  is_approved boolean not null default false,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 22. Progreso de lecciones
-- ---------------------------------------------------------------------------
create table if not exists public.lesson_progress (
  student_id   uuid not null references public.profiles (id) on delete cascade,
  lesson_id    uuid not null references public.lessons (id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (student_id, lesson_id)
);

-- ---------------------------------------------------------------------------
-- 23. Configuración de la academia (fila única)
-- ---------------------------------------------------------------------------
create table if not exists public.settings (
  id                    smallint primary key default 1 check (id = 1),
  academy_name          text not null default 'LinguaBridge Academy',
  tagline               text default 'Tu puente al inglés',
  email                 text,
  phone                 text,
  whatsapp              text,
  address               text,
  currency              text not null default 'USD',
  placement_test_enabled boolean not null default true,
  enrollment_open       boolean not null default true,
  updated_at            timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Índices
-- ---------------------------------------------------------------------------
create index if not exists profiles_role_idx          on public.profiles (role);
create index if not exists profiles_email_idx         on public.profiles (lower(email));
create index if not exists courses_level_idx          on public.courses (level) where is_active;
create index if not exists modules_course_idx         on public.modules (course_id);
create index if not exists lessons_module_idx         on public.lessons (module_id);
create index if not exists materials_course_idx       on public.materials (course_id);
create index if not exists groups_course_idx          on public.groups (course_id);
create index if not exists groups_teacher_idx         on public.groups (teacher_id);
create index if not exists groups_status_idx          on public.groups (status);
create index if not exists sessions_group_date_idx    on public.group_sessions (group_id, session_date desc);
create index if not exists enrollments_student_idx    on public.enrollments (student_id);
create index if not exists enrollments_group_idx      on public.enrollments (group_id);
create index if not exists enrollments_status_idx     on public.enrollments (status);
create index if not exists attendance_student_idx     on public.attendance (student_id);
create index if not exists attendance_session_idx     on public.attendance (session_id);
create index if not exists assignments_group_idx      on public.assignments (group_id);
create index if not exists submissions_student_idx    on public.submissions (student_id);
create index if not exists submissions_assignment_idx on public.submissions (assignment_id);
create index if not exists placement_attempts_email_idx on public.placement_attempts (lower(email));
create index if not exists placement_attempts_date_idx  on public.placement_attempts (finished_at desc);
create index if not exists invoices_student_idx       on public.invoices (student_id);
create index if not exists invoices_status_idx        on public.invoices (status);
create index if not exists payments_invoice_idx       on public.payments (invoice_id);
create index if not exists payments_date_idx          on public.payments (created_at desc);
create index if not exists certificates_student_idx   on public.certificates (student_id);
create index if not exists certificates_code_idx      on public.certificates (upper(code));
create index if not exists notifications_user_idx     on public.notifications (user_id, created_at desc);
create index if not exists notifications_unread_idx   on public.notifications (user_id) where not is_read;
create index if not exists messages_group_idx         on public.messages (group_id, created_at desc);
create index if not exists messages_recipient_idx     on public.messages (recipient_id, created_at desc);
create index if not exists reviews_approved_idx       on public.reviews (is_approved, created_at desc);
create index if not exists lesson_progress_student_idx on public.lesson_progress (student_id);

-- La secuencia de facturas la usa el rol authenticated al insertar (RLS sigue protegiendo).
grant usage, select on sequence public.invoice_number_seq to authenticated, service_role;
