import { supabase } from "../../lib/supabase.js";
import { escapeHtml, statusLabel, statusTone, time, todayISO, date } from "../../lib/format.js";
import { badge, emptyState, icon, pageHeader } from "../../lib/ui.js";

export default async function teacherGroups(root, ctx) {
  const uid = ctx.profile.id;

  const { data: groups, error } = await supabase
    .from("groups")
    .select("*, course:courses(title,level), enrollments(status, student:profiles(full_name,email,level))")
    .eq("teacher_id", uid)
    .order("created_at", { ascending: false });

  if (error) throw error;
  const rows = groups ?? [];
  const ids = rows.map((group) => group.id);

  const { data: sessions } = ids.length
    ? await supabase.from("group_sessions")
        .select("id,group_id,session_date,start_time,topic")
        .in("group_id", ids)
        .gte("session_date", todayISO())
        .order("session_date").order("start_time")
    : { data: [] };

  const nextByGroup = new Map();
  for (const session of sessions ?? []) {
    if (!nextByGroup.has(session.group_id)) nextByGroup.set(session.group_id, session);
  }

  root.innerHTML = `
    ${pageHeader("Mis grupos", "Tus clases, estudiantes y próximas sesiones.")}
    ${rows.length ? `
      <div class="grid-2">
        ${rows.map((group) => {
          const students = (group.enrollments ?? []).filter((item) => item.status === "active");
          const next = nextByGroup.get(group.id);
          return `
            <article class="card group-card level-${escapeHtml(group.course?.level ?? "A1")}">
              <header class="group-card-head">
                <div>
                  <span class="level-chip">${escapeHtml(group.course?.level ?? "A1")}</span>
                  <h2>${escapeHtml(group.name)}</h2>
                  <p class="muted">${escapeHtml(group.course?.title ?? "")}</p>
                </div>
                ${badge(statusLabel(group.status), statusTone(group.status))}
              </header>

              <div class="group-meta">
                <span>${icon("users", 14)} ${students.length} estudiantes</span>
                <span>${icon("calendar", 14)} ${escapeHtml(group.schedule_text ?? "Horario por definir")}</span>
                ${group.room ? `<span>${icon("home", 14)} ${escapeHtml(group.room)}</span>` : ""}
              </div>

              ${next ? `
                <div class="next-session-mini">
                  <span class="date-mini"><strong>${new Date(`${next.session_date}T00:00:00`).getDate()}</strong><span>${new Date(`${next.session_date}T00:00:00`).toLocaleDateString("es", { month: "short" })}</span></span>
                  <div><strong>Próxima clase</strong><small>${date(next.session_date)} · ${time(next.start_time)} · ${escapeHtml(next.topic ?? "Sesión")}</small></div>
                  <a class="btn btn-xs btn-outline" href="#/asistencia?session=${next.id}">Asistencia</a>
                </div>` : `<p class="muted small">${icon("calendar", 14)} Sin sesiones próximas.</p>`}

              <div class="group-actions">
                <a class="btn btn-sm btn-outline" href="#/tareas?group=${group.id}">${icon("clipboard", 14)} Tareas</a>
                <a class="btn btn-sm btn-outline" href="#/mensajes?group=${group.id}">${icon("chat", 14)} Mensajes</a>
              </div>

              <details class="group-students">
                <summary>Estudiantes del grupo <span>${students.length}</span>${icon("chevron-down", 15)}</summary>
                ${students.length ? `
                  <ul class="list-clean">
                    ${students.map((item) => `
                      <li class="list-row">
                        <span class="avatar avatar-sm">${escapeHtml((item.student?.full_name ?? "?").slice(0, 1))}</span>
                        <span class="list-main"><strong>${escapeHtml(item.student?.full_name ?? "Estudiante")}</strong><small>${escapeHtml(item.student?.email ?? "")}</small></span>
                        ${item.student?.level ? badge(item.student.level, "info") : ""}
                      </li>`).join("")}
                  </ul>` : `<p class="muted small">Sin estudiantes activos.</p>`}
              </details>
            </article>`;
        }).join("")}
      </div>` : emptyState({
        title: "Sin grupos asignados",
        text: "El administrador te asignará grupos y estudiantes.",
        icon: "users",
      })}`;
}
