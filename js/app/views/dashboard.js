import { supabase } from "../../lib/supabase.js";
import { LEVEL_INFO } from "../../config.js";
import {
  date, escapeHtml, firstName, levelClass, money, percentage,
  relative, statusLabel, statusTone, time, todayISO,
} from "../../lib/format.js";
import { badge, emptyState, icon, statCard } from "../../lib/ui.js";
import { bars, donut, progressBar } from "../../lib/charts.js";

export default async function dashboard(root, ctx) {
  if (ctx.profile.role === "admin") return adminDashboard(root, ctx);
  if (ctx.profile.role === "teacher") return teacherDashboard(root, ctx);
  return studentDashboard(root, ctx);
}

// ---------------------------------------------------------------------------
// Alumno
// ---------------------------------------------------------------------------
async function studentDashboard(root, ctx) {
  const uid = ctx.profile.id;

  const { data: enrollments } = await supabase
    .from("enrollments")
    .select("*, group:groups(*, course:courses(*), teacher:profiles(full_name))")
    .eq("student_id", uid)
    .in("status", ["active", "pending"])
    .order("enrolled_at", { ascending: false });

  const active = enrollments?.find((item) => item.status === "active") ?? enrollments?.[0] ?? null;
  const groupId = active?.group?.id;
  const courseId = active?.group?.course_id;

  const [sessionsRes, attendanceRes, assignmentsRes, invoicesRes, notifsRes, progressRes] = await Promise.all([
    groupId
      ? supabase.from("group_sessions").select("*").eq("group_id", groupId).gte("session_date", todayISO()).order("session_date").order("start_time").limit(3)
      : Promise.resolve({ data: [] }),
    supabase.from("attendance").select("status").eq("student_id", uid),
    groupId
      ? supabase.from("assignments").select("id,title,due_at").eq("group_id", groupId).eq("is_published", true).order("due_at").limit(20)
      : Promise.resolve({ data: [] }),
    supabase.from("invoices").select("amount_cents,currency,status").eq("student_id", uid).eq("status", "open"),
    supabase.from("notifications").select("*").eq("user_id", uid).order("created_at", { ascending: false }).limit(4),
    supabase.from("lesson_progress").select("lesson_id").eq("student_id", uid),
  ]);

  const assignmentIds = (assignmentsRes.data ?? []).map((item) => item.id);
  const { data: submissions } = assignmentIds.length
    ? await supabase.from("submissions").select("assignment_id,status,grade").eq("student_id", uid).in("assignment_id", assignmentIds)
    : { data: [] };

  const submittedIds = new Set((submissions ?? []).filter((item) => item.status !== "returned").map((item) => item.assignment_id));
  const pendingAssignments = (assignmentsRes.data ?? []).filter((item) => !submittedIds.has(item.id));

  const attendance = attendanceRes.data ?? [];
  const attended = attendance.filter((item) => item.status === "present" || item.status === "late").length;
  const countable = attendance.filter((item) => item.status !== "excused").length;
  const attendancePct = percentage(attended, countable);

  const balance = (invoicesRes.data ?? []).reduce((sum, item) => sum + item.amount_cents, 0);
  const currency = invoicesRes.data?.[0]?.currency ?? "USD";

  let completedLessons = 0;
  let totalLessons = 0;
  if (courseId) {
    const { data: modules } = await supabase.from("modules").select("id").eq("course_id", courseId);
    const moduleIds = (modules ?? []).map((item) => item.id);
    if (moduleIds.length) {
      const { data: lessons } = await supabase.from("lessons").select("id").in("module_id", moduleIds);
      const lessonIds = new Set((lessons ?? []).map((item) => item.id));
      totalLessons = lessonIds.size;
      completedLessons = (progressRes.data ?? []).filter((item) => lessonIds.has(item.lesson_id)).length;
    }
  }
  const courseProgress = percentage(completedLessons, totalLessons);

  const level = active?.group?.course?.level ?? ctx.profile.level;
  const nextSession = sessionsRes.data?.[0] ?? null;

  root.innerHTML = `
    <section class="dash-hero">
      <div class="dash-hero-copy">
        <p class="eyebrow">${escapeHtml(date(new Date(), { long: true }))}</p>
        <h1>Hola, <em>${escapeHtml(firstName(ctx.profile.full_name))}.</em></h1>
        <p>${active
          ? `Continúas en <strong>${escapeHtml(active.group?.course?.title ?? "tu curso")}</strong> · ${escapeHtml(active.group?.name ?? "")}`
          : "Aún no tienes un curso activo. Explora el catálogo y empieza hoy."}</p>
        <div class="hero-actions">
          <a class="btn btn-primary" href="#/mis-cursos">${icon("book", 16)} Ir a mis cursos</a>
          <a class="btn btn-ghost" href="#/horario">${icon("calendar", 16)} Ver horario</a>
        </div>
      </div>
      <div class="dash-hero-level ${levelClass(level)}">
        <span>Tu nivel</span>
        <strong>${escapeHtml(level ?? "—")}</strong>
        <small>${escapeHtml(LEVEL_INFO[level]?.label ?? "Haz el test de nivel")}</small>
      </div>
    </section>

    <div class="grid-stats">
      ${statCard({ label: "Asistencia", value: `${attendancePct}%`, hint: `${attended} de ${countable} clases`, icon: "check-circle", tone: "ok" })}
      ${statCard({ label: "Tareas pendientes", value: pendingAssignments.length, hint: pendingAssignments.length ? "Revisa tus entregas" : "¡Todo al día!", icon: "clipboard", tone: "warn" })}
      ${statCard({ label: "Saldo pendiente", value: money(balance, currency), hint: balance ? "Tienes facturas abiertas" : "Sin pagos pendientes", icon: "card", tone: balance ? "danger" : "ok" })}
      ${statCard({ label: "Lecciones", value: `${completedLessons}/${totalLessons || "—"}`, hint: "Completadas en tu curso", icon: "book", tone: "brand" })}
    </div>

    <div class="grid-2">
      <article class="card next-class-card">
        <div class="card-head">
          <h2>Próxima clase</h2>
          <a class="link-btn" href="#/horario">Ver horario ${icon("arrow-right", 14)}</a>
        </div>
        ${nextSession ? `
          <div class="next-class">
            <div class="date-tile">
              <strong>${new Date(`${nextSession.session_date}T00:00:00`).getDate()}</strong>
              <span>${new Date(`${nextSession.session_date}T00:00:00`).toLocaleDateString("es", { month: "short" })}</span>
            </div>
            <div class="next-class-info">
              <h3>${escapeHtml(nextSession.topic ?? active?.group?.course?.title ?? "Clase")}</h3>
              <p>${icon("clock", 14)} ${time(nextSession.start_time)}${nextSession.end_time ? ` – ${time(nextSession.end_time)}` : ""}</p>
              <p class="muted">${escapeHtml(active?.group?.teacher?.full_name ?? "Tu profesor")} · ${escapeHtml(active?.group?.name ?? "")}</p>
            </div>
          </div>` : emptyState({ title: "Sin clases próximas", text: "Cuando tu grupo tenga sesiones programadas aparecerán aquí.", icon: "calendar" })}
      </article>

      <article class="card progress-card">
        <div class="card-head"><h2>Tu progreso</h2><span class="muted">${escapeHtml(active?.group?.course?.level ?? "")}</span></div>
        <div class="progress-body">
          ${donut(courseProgress, { sublabel: "del curso" })}
          <div class="progress-info">
            ${progressBar(attendancePct, { label: "Asistencia" })}
            ${progressBar(courseProgress, { label: "Lecciones" })}
            <p class="muted">${completedLessons} de ${totalLessons || 0} lecciones completadas.</p>
          </div>
        </div>
      </article>
    </div>

    <div class="grid-2">
      <article class="card">
        <div class="card-head">
          <h2>Tareas pendientes</h2>
          <a class="link-btn" href="#/tareas">Ver todas ${icon("arrow-right", 14)}</a>
        </div>
        ${pendingAssignments.length ? `
          <ul class="list-clean">
            ${pendingAssignments.slice(0, 4).map((item) => `
              <li class="list-row">
                <span class="list-icon">${icon("clipboard", 17)}</span>
                <span class="list-main"><strong>${escapeHtml(item.title)}</strong><small>Entrega: ${item.due_at ? relative(item.due_at) : "sin fecha"}</small></span>
                <a class="btn btn-xs btn-outline" href="#/tareas">Entregar</a>
              </li>`).join("")}
          </ul>` : emptyState({ title: "Sin tareas pendientes", text: "¡Estás al día! Las nuevas tareas aparecerán aquí.", icon: "check-circle" })}
      </article>

      <article class="card">
        <div class="card-head"><h2>Avisos recientes</h2><span class="muted">${icon("bell", 15)}</span></div>
        ${(notifsRes.data ?? []).length ? `
          <ul class="list-clean">
            ${notifsRes.data.map((item) => `
              <li class="list-row">
                <span class="list-icon">${icon("bell", 16)}</span>
                <span class="list-main"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.body ?? "")}</small></span>
                <span class="muted small">${relative(item.created_at)}</span>
              </li>`).join("")}
          </ul>` : emptyState({ title: "Sin avisos", text: "Te avisaremos de tareas, pagos y mensajes.", icon: "bell" })}
      </article>
    </div>`;
}

// ---------------------------------------------------------------------------
// Profesor
// ---------------------------------------------------------------------------
async function teacherDashboard(root, ctx) {
  const uid = ctx.profile.id;

  const { data: groups } = await supabase
    .from("groups")
    .select("id,name,status,course:courses(title,level)")
    .eq("teacher_id", uid)
    .order("created_at", { ascending: false });

  const groupIds = (groups ?? []).map((item) => item.id);
  const today = todayISO();

  const [todaySessions, assignmentsRes, activeEnrollmentsRes] = await Promise.all([
    groupIds.length
      ? supabase.from("group_sessions").select("*, group:groups(name)").in("group_id", groupIds).eq("session_date", today).order("start_time")
      : Promise.resolve({ data: [] }),
    groupIds.length
      ? supabase.from("assignments").select("id").in("group_id", groupIds)
      : Promise.resolve({ data: [] }),
    groupIds.length
      ? supabase.from("enrollments").select("group_id").in("group_id", groupIds).eq("status", "active")
      : Promise.resolve({ data: [] }),
  ]);

  const countByGroup = new Map();
  for (const row of activeEnrollmentsRes.data ?? []) {
    countByGroup.set(row.group_id, (countByGroup.get(row.group_id) ?? 0) + 1);
  }
  const studentCount = (activeEnrollmentsRes.data ?? []).length;

  const assignmentIds = (assignmentsRes.data ?? []).map((item) => item.id);
  const { count: pendingGrading } = assignmentIds.length
    ? await supabase.from("submissions").select("id", { count: "exact", head: true }).in("assignment_id", assignmentIds).eq("status", "submitted")
    : { count: 0 };

  root.innerHTML = `
    <section class="dash-hero dash-hero-teacher">
      <div class="dash-hero-copy">
        <p class="eyebrow">${escapeHtml(date(new Date(), { long: true }))}</p>
        <h1>Buen día, <em>${escapeHtml(firstName(ctx.profile.full_name))}.</em></h1>
        <p>Esto es lo que tienes hoy en el aula.</p>
        <div class="hero-actions">
          <a class="btn btn-primary" href="#/asistencia">${icon("check-circle", 16)} Tomar asistencia</a>
          <a class="btn btn-ghost" href="#/tareas">${icon("clipboard", 16)} Revisar tareas</a>
        </div>
      </div>
      <div class="dash-hero-level level-B1">
        <span>Por calificar</span>
        <strong>${pendingGrading ?? 0}</strong>
        <small>entregas pendientes</small>
      </div>
    </section>

    <div class="grid-stats">
      ${statCard({ label: "Grupos activos", value: (groups ?? []).filter((g) => g.status === "active").length, hint: `${(groups ?? []).length} grupos en total`, icon: "users", tone: "brand" })}
      ${statCard({ label: "Estudiantes", value: studentCount, hint: "En tus grupos", icon: "graduation", tone: "info" })}
      ${statCard({ label: "Clases hoy", value: (todaySessions.data ?? []).length, hint: today, icon: "calendar", tone: "ok" })}
      ${statCard({ label: "Por calificar", value: pendingGrading ?? 0, hint: "Entregas recibidas", icon: "clipboard", tone: "warn" })}
    </div>

    <div class="grid-2">
      <article class="card">
        <div class="card-head"><h2>Clases de hoy</h2><a class="link-btn" href="#/horario">Ver horario ${icon("arrow-right", 14)}</a></div>
        ${(todaySessions.data ?? []).length ? `
          <ul class="list-clean">
            ${todaySessions.data.map((item) => `
              <li class="list-row">
                <span class="list-icon">${icon("clock", 16)}</span>
                <span class="list-main"><strong>${escapeHtml(item.group?.name ?? "Clase")}</strong><small>${time(item.start_time)}${item.end_time ? ` – ${time(item.end_time)}` : ""} · ${escapeHtml(item.topic ?? "Sesión")}</small></span>
                <a class="btn btn-xs btn-outline" href="#/asistencia?session=${item.id}">Asistencia</a>
              </li>`).join("")}
          </ul>` : emptyState({ title: "Sin clases hoy", text: "Disfruta el día o revisa las tareas pendientes.", icon: "calendar" })}
      </article>

      <article class="card">
        <div class="card-head"><h2>Mis grupos</h2><a class="link-btn" href="#/mis-grupos">Ver todos ${icon("arrow-right", 14)}</a></div>
        ${(groups ?? []).length ? `
          <ul class="list-clean">
            ${(groups ?? []).slice(0, 5).map((group) => `
              <li class="list-row">
                <span class="level-chip level-${escapeHtml(group.course?.level ?? "A1")}">${escapeHtml(group.course?.level ?? "A1")}</span>
                <span class="list-main"><strong>${escapeHtml(group.name)}</strong><small>${escapeHtml(group.course?.title ?? "")} · ${countByGroup.get(group.id) ?? 0} estudiantes</small></span>
                ${badge(statusLabel(group.status), statusTone(group.status))}
              </li>`).join("")}
          </ul>` : emptyState({ title: "Sin grupos asignados", text: "El administrador te asignará grupos.", icon: "users" })}
      </article>
    </div>`;
}

// ---------------------------------------------------------------------------
// Administrador
// ---------------------------------------------------------------------------
async function adminDashboard(root, ctx) {
  let stats = null;
  const { data, error } = await supabase.rpc("admin_stats");
  if (!error && data) stats = data;

  const [recentRes, sessionsRes] = await Promise.all([
    supabase.from("enrollments")
      .select("id,status,enrolled_at, student:profiles(full_name,email), group:groups(name, course:courses(title,level))")
      .order("enrolled_at", { ascending: false })
      .limit(6),
    supabase.from("group_sessions")
      .select("id,session_date,start_time,topic, group:groups(name)")
      .gte("session_date", todayISO())
      .order("session_date")
      .limit(5),
  ]);

  if (!stats) {
    const [students, teachers, groups, pending, revenue, outstanding] = await Promise.all([
      supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "student"),
      supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "teacher"),
      supabase.from("groups").select("id", { count: "exact", head: true }).eq("status", "active"),
      supabase.from("enrollments").select("id", { count: "exact", head: true }).eq("status", "pending"),
      supabase.from("payments").select("amount_cents").eq("status", "succeeded"),
      supabase.from("invoices").select("amount_cents").eq("status", "open"),
    ]);
    stats = {
      students: students.count ?? 0,
      teachers: teachers.count ?? 0,
      groups_active: groups.count ?? 0,
      enrollments_pending: pending.count ?? 0,
      revenue_cents: (revenue.data ?? []).reduce((sum, item) => sum + item.amount_cents, 0),
      outstanding_cents: (outstanding.data ?? []).reduce((sum, item) => sum + item.amount_cents, 0),
      placement_leads: 0,
      revenue_by_month: [],
    };
  }

  const revenueSeries = (stats.revenue_by_month ?? []).map((item) => ({
    label: new Date(`${item.month}-01T00:00:00`).toLocaleDateString("es", { month: "short" }),
    value: item.total,
  }));

  root.innerHTML = `
    <section class="dash-hero dash-hero-admin">
      <div class="dash-hero-copy">
        <p class="eyebrow">Administración · ${escapeHtml(date(new Date(), { long: true }))}</p>
        <h1>Todo tu negocio, <em>en un panel.</em></h1>
        <p>Gestiona alumnos, cursos, pagos y el crecimiento de la academia.</p>
        <div class="hero-actions">
          <a class="btn btn-primary" href="#/admin/estudiantes">${icon("plus", 16)} Nuevo estudiante</a>
          <a class="btn btn-ghost" href="#/admin/pagos">${icon("card", 16)} Ver pagos</a>
        </div>
      </div>
      <div class="dash-hero-level level-C1">
        <span>Ingresos</span>
        <strong>${money(stats.revenue_cents)}</strong>
        <small>acumulados</small>
      </div>
    </section>

    <div class="grid-stats">
      ${statCard({ label: "Estudiantes", value: stats.students, hint: "Alumnos registrados", icon: "graduation", tone: "brand" })}
      ${statCard({ label: "Profesores", value: stats.teachers, hint: "Equipo docente", icon: "users", tone: "info" })}
      ${statCard({ label: "Grupos activos", value: stats.groups_active, hint: "Clases en curso", icon: "calendar", tone: "ok" })}
      ${statCard({ label: "Por cobrar", value: money(stats.outstanding_cents), hint: `${stats.enrollments_pending} inscripciones pendientes`, icon: "card", tone: "warn" })}
    </div>

    <div class="grid-2">
      <article class="card">
        <div class="card-head"><h2>Ingresos por mes</h2><span class="muted">Últimos 6 meses</span></div>
        ${revenueSeries.length
          ? bars(revenueSeries, { currency: "USD", height: 190 })
          : emptyState({ title: "Aún sin ingresos", text: "Cuando se registren pagos verás la evolución aquí.", icon: "chart" })}
      </article>

      <article class="card">
        <div class="card-head"><h2>Próximas sesiones</h2><a class="link-btn" href="#/admin/sesiones">Gestionar ${icon("arrow-right", 14)}</a></div>
        ${(sessionsRes.data ?? []).length ? `
          <ul class="list-clean">
            ${sessionsRes.data.map((item) => `
              <li class="list-row">
                <span class="date-mini"><strong>${new Date(`${item.session_date}T00:00:00`).getDate()}</strong><span>${new Date(`${item.session_date}T00:00:00`).toLocaleDateString("es", { month: "short" })}</span></span>
                <span class="list-main"><strong>${escapeHtml(item.group?.name ?? "Grupo")}</strong><small>${time(item.start_time)} · ${escapeHtml(item.topic ?? "Sesión")}</small></span>
              </li>`).join("")}
          </ul>` : emptyState({ title: "Sin sesiones próximas", text: "Programa las clases de tus grupos.", icon: "calendar" })}
      </article>
    </div>

    <article class="card">
      <div class="card-head"><h2>Inscripciones recientes</h2><a class="link-btn" href="#/admin/inscripciones">Ver todas ${icon("arrow-right", 14)}</a></div>
      ${(recentRes.data ?? []).length ? `
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Alumno</th><th>Grupo</th><th>Estado</th><th>Fecha</th></tr></thead>
            <tbody>
              ${recentRes.data.map((item) => `
                <tr>
                  <td data-label="Alumno"><strong>${escapeHtml(item.student?.full_name ?? "—")}</strong><br><small class="muted">${escapeHtml(item.student?.email ?? "")}</small></td>
                  <td data-label="Grupo">${escapeHtml(item.group?.course?.title ?? "—")}<br><small class="muted">${escapeHtml(item.group?.name ?? "")}</small></td>
                  <td data-label="Estado">${badge(statusLabel(item.status), statusTone(item.status))}</td>
                  <td data-label="Fecha">${date(item.enrolled_at)}</td>
                </tr>`).join("")}
            </tbody>
          </table>
        </div>` : emptyState({ title: "Sin inscripciones", text: "Las solicitudes de tus alumnos aparecerán aquí.", icon: "clipboard" })}
    </article>`;
}
