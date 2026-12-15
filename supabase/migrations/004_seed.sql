-- ============================================================================
-- LinguaBridge Academy · 004 · Datos iniciales
-- Reaplicable: usa on conflict / where not exists.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Configuración
-- ---------------------------------------------------------------------------
insert into public.settings
  (id, academy_name, tagline, email, phone, whatsapp, address, currency)
values
  (1, 'LinguaBridge Academy', 'Tu puente al inglés', 'hola@linguabridge.academy',
   '+1 555 010 2030', '+1 555 010 2030', 'Av. Central 123, Ciudad', 'USD')
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Cursos A1 → C2
-- ---------------------------------------------------------------------------
insert into public.courses
  (slug, title, level, subtitle, description, price_cents, duration_weeks, hours_per_week)
values
  ('ingles-a1-starter', 'Inglés A1 · Starter', 'A1',
   'Desde cero, con bases sólidas',
   'Saludos, presente simple, vocabulario cotidiano y tus primeras conversaciones en inglés.',
   24900, 12, 4),
  ('ingles-a2-elementary', 'Inglés A2 · Elementary', 'A2',
   'Desenvuélvete en situaciones reales',
   'Pasado, futuro, comparativos y situaciones de viaje, trabajo y vida diaria.',
   26900, 12, 4),
  ('ingles-b1-intermediate', 'Inglés B1 · Intermediate', 'B1',
   'La independencia del idioma',
   'Condicionales, experiencias, opiniones y comprensión de textos auténticos.',
   28900, 12, 4),
  ('ingles-b2-upper', 'Inglés B2 · Upper Intermediate', 'B2',
   'Piensa y argumenta en inglés',
   'Debate, inglés académico y profesional, y fluidez para trabajar en inglés.',
   30900, 12, 4),
  ('ingles-c1-advanced', 'Inglés C1 · Advanced', 'C1',
   'Precisión y matices',
   'Presentaciones, escritura avanzada, registro formal e inglés de negocios.',
   32900, 12, 4),
  ('ingles-c2-mastery', 'Inglés C2 · Mastery', 'C2',
   'Comunicación casi nativa',
   'Estilo, registro, análisis crítico y comunicación experta en cualquier contexto.',
   34900, 12, 4)
on conflict (slug) do update set
  title = excluded.title,
  level = excluded.level,
  subtitle = excluded.subtitle,
  description = excluded.description,
  price_cents = excluded.price_cents,
  duration_weeks = excluded.duration_weeks,
  hours_per_week = excluded.hours_per_week;

-- ---------------------------------------------------------------------------
-- Módulos y lecciones (3 módulos × 4 lecciones por curso)
-- ---------------------------------------------------------------------------
do $$
declare
  c record;
  m integer;
  l integer;
  v_modules text[] := array['Foundations', 'Communication', 'Fluency'];
  v_lessons text[] := array['Grammar in context', 'Vocabulary builder', 'Listening lab', 'Speaking practice'];
begin
  for c in select id from public.courses loop
    for m in 1..3 loop
      insert into public.modules (course_id, title, description, position)
      values (
        c.id,
        'Module ' || m || ' · ' || v_modules[m],
        'Contenido progresivo del nivel para practicar, producir y consolidar.',
        m
      )
      on conflict (course_id, position) do update
        set title = excluded.title,
            description = excluded.description;

      for l in 1..4 loop
        insert into public.lessons (module_id, title, description, position, duration_min, is_preview)
        select
          md.id,
          v_lessons[l],
          'Lección guiada con ejercicios, práctica oral y material complementario.',
          l,
          45,
          (m = 1 and l = 1)
        from public.modules md
        where md.course_id = c.id and md.position = m
        on conflict (module_id, position) do update
          set title = excluded.title,
              description = excluded.description;
      end loop;
    end loop;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Planes
-- ---------------------------------------------------------------------------
insert into public.plans (name, description, price_cents, interval, features)
select * from (values
  ('Mensualidad', 'Acceso mensual a clases y plataforma.', 4900, 'monthly',
   '["4 clases en vivo por semana","Acceso a la plataforma","Materiales digitales","Chat con profesores"]'::jsonb),
  ('Curso completo', 'Un nivel completo con certificado.', 24900, 'course',
   '["Nivel completo A1-B2","Certificado incluido","Club de conversación","Soporte por WhatsApp"]'::jsonb),
  ('Intensivo', 'Avanza más rápido con más práctica.', 7900, 'monthly',
   '["8 clases por semana","Grupos pequeños","Tutorías 1:1","Preparación de exámenes"]'::jsonb)
) v
where not exists (select 1 from public.plans);

-- ---------------------------------------------------------------------------
-- Testimonios
-- ---------------------------------------------------------------------------
insert into public.reviews (name, rating, comment, is_approved)
select * from (values
  ('María G.', 5, 'Llegué sin saber nada y en un año ya sostengo conversaciones de trabajo. Los profesores son increíbles.', true),
  ('Carlos R.', 5, 'Las clases son dinámicas y el club de conversación me quitó el miedo a hablar. 100 % recomendado.', true),
  ('Ana P.', 4, 'Me prepararon para una entrevista en inglés y conseguí el puesto. El material es muy bueno.', true)
) v
where not exists (select 1 from public.reviews);

-- ---------------------------------------------------------------------------
-- Banco de preguntas del test de nivel (18: 3 por nivel)
-- ---------------------------------------------------------------------------
do $$
declare
  q record;
begin
  for q in
    select * from (values
      ('A1', 'grammar', 'She ___ a teacher.',
       '[{"key":"a","text":"are"},{"key":"b","text":"is"},{"key":"c","text":"am"},{"key":"d","text":"be"}]'::jsonb, 'b', 1),
      ('A1', 'grammar', '___ you like coffee?',
       '[{"key":"a","text":"Do"},{"key":"b","text":"Does"},{"key":"c","text":"Are"},{"key":"d","text":"Is"}]'::jsonb, 'a', 2),
      ('A1', 'vocabulary', 'This is my brother. ___ name is Tom.',
       '[{"key":"a","text":"Her"},{"key":"b","text":"Their"},{"key":"c","text":"His"},{"key":"d","text":"Its"}]'::jsonb, 'c', 3),

      ('A2', 'grammar', 'I ___ to the cinema yesterday.',
       '[{"key":"a","text":"go"},{"key":"b","text":"gone"},{"key":"c","text":"went"},{"key":"d","text":"going"}]'::jsonb, 'c', 1),
      ('A2', 'grammar', 'There isn''t ___ milk in the fridge.',
       '[{"key":"a","text":"some"},{"key":"b","text":"any"},{"key":"c","text":"many"},{"key":"d","text":"a"}]'::jsonb, 'b', 2),
      ('A2', 'grammar', 'She is ___ than her sister.',
       '[{"key":"a","text":"tall"},{"key":"b","text":"taller"},{"key":"c","text":"more tall"},{"key":"d","text":"tallest"}]'::jsonb, 'b', 3),

      ('B1', 'grammar', 'If it ___ tomorrow, we will stay home.',
       '[{"key":"a","text":"rains"},{"key":"b","text":"will rain"},{"key":"c","text":"rained"},{"key":"d","text":"is raining"}]'::jsonb, 'a', 1),
      ('B1', 'grammar', 'I have lived here ___ 2019.',
       '[{"key":"a","text":"for"},{"key":"b","text":"from"},{"key":"c","text":"since"},{"key":"d","text":"during"}]'::jsonb, 'c', 2),
      ('B1', 'grammar', 'The report ___ by the manager yesterday.',
       '[{"key":"a","text":"wrote"},{"key":"b","text":"was written"},{"key":"c","text":"is written"},{"key":"d","text":"has written"}]'::jsonb, 'b', 3),

      ('B2', 'grammar', 'She suggested ___ the meeting until Friday.',
       '[{"key":"a","text":"to postpone"},{"key":"b","text":"postponing"},{"key":"c","text":"postpone"},{"key":"d","text":"that postpone"}]'::jsonb, 'b', 1),
      ('B2', 'grammar', 'Hardly ___ when the phone rang.',
       '[{"key":"a","text":"I had arrived"},{"key":"b","text":"had I arrived"},{"key":"c","text":"I arrived"},{"key":"d","text":"did I arrived"}]'::jsonb, 'b', 2),
      ('B2', 'grammar', 'No sooner ___ the door than the alarm went off.',
       '[{"key":"a","text":"had I opened"},{"key":"b","text":"I had opened"},{"key":"c","text":"did I open"},{"key":"d","text":"I opened"}]'::jsonb, 'a', 3),

      ('C1', 'grammar', 'Had she known about the delay, she ___ differently.',
       '[{"key":"a","text":"would plan"},{"key":"b","text":"had planned"},{"key":"c","text":"would have planned"},{"key":"d","text":"will plan"}]'::jsonb, 'c', 1),
      ('C1', 'grammar', 'The committee ___ the proposal yet.',
       '[{"key":"a","text":"have not approved"},{"key":"b","text":"has not approved"},{"key":"c","text":"did not approved"},{"key":"d","text":"not approved"}]'::jsonb, 'b', 2),
      ('C1', 'vocabulary', '___ his efforts, the project failed.',
       '[{"key":"a","text":"Although"},{"key":"b","text":"However"},{"key":"c","text":"Despite"},{"key":"d","text":"Even though"}]'::jsonb, 'c', 3),

      ('C2', 'vocabulary', 'The findings are ___ with previous research.',
       '[{"key":"a","text":"consist"},{"key":"b","text":"consistent"},{"key":"c","text":"consistency"},{"key":"d","text":"consistently"}]'::jsonb, 'b', 1),
      ('C2', 'grammar', 'Rarely ___ such a compelling argument.',
       '[{"key":"a","text":"I have heard"},{"key":"b","text":"did I heard"},{"key":"c","text":"have I heard"},{"key":"d","text":"I heard"}]'::jsonb, 'c', 2),
      ('C2', 'vocabulary', 'The CEO was accused of ___ funds.',
       '[{"key":"a","text":"embezzle"},{"key":"b","text":"to embezzle"},{"key":"c","text":"embezzled"},{"key":"d","text":"embezzling"}]'::jsonb, 'd', 3)
    ) as t(level, skill, prompt, options, correct_key, position)
  loop
    if not exists (select 1 from public.placement_questions where prompt = q.prompt) then
      insert into public.placement_questions
        (level, skill, prompt, options, correct_key, position, is_active)
      values
        (q.level, q.skill, q.prompt, q.options, q.correct_key, q.position, true);
    end if;
  end loop;
end $$;
