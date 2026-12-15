import { supabase } from "../../lib/supabase.js";
import { date, escapeHtml, initials, percentage, statusLabel, statusTone, time } from "../../lib/format.js";
import { badge, emptyState, icon, pageHeader, toast } from "../../lib/ui.js";
import { donut } from "../../lib/charts.js";

const STATUSES = [
  { key: "present", short: "Presente" },
  { key: "late", short: "Tardanza" },
  { key: "absent", short: "Ausente" },
  { key: "excused", short: "Justificado" },
];

export default async function attendance(root, ctx) {
  if (ctx.profile.role === "student") return studentAttendance(root, ctx);
  return staffAttendance(root, ctx);
}

async function staffAttendance(root, ctx) {
  const uid = ctx.profile.id;
  const { data: sessions, error } = await supabase
    .from("group_sessions")
    .select("id,group_id,session_date,start_time,end_time,topic,status,group:groups(name, course:courses(title,level))")
    .order("session_date", { ascending: false })
    .order("start_time", { ascending: false })
    .limit(150);

  if (error) throw error;

  root.innerHTML = `
    ${pageHeader("Asistencia", "Registra y revisa la asistencia de tus clases.")}
    ${(sessions ?? []).length ? `
      <section class="card attendance-card">
        <div class="toolbar">
          <label class="select-label" for="session-select">Sesión</label>
          <select class="input select-inline" id="session-select">
            ${(sessions ?? []).map((session) => `
              <option value="${session.id}">
                ${date(session.session_date)} · ${time(session.start_time)} · ${escapeHtml(session.group?.name ?? "Grupo")}
              </option>`).join("")}
          </select>
        </div>
        <div id="roster-container"></div>
      </section>` : emptyState({
        title: "Sin sesiones",
        text: "Programa sesiones para tus grupos desde el panel de administración.",
        icon: "calendar",
      })}`;

  if (!(sessions ?? []).length) return;

  const select = root.querySelector("#session-select");
  const initial = ctx.query.get("session");
  if (initial && (sessions ?? []).some((session) => session.id === initial)) select.value = initial;

  const loadSession = async () => {
    const session = (sessions ?? []).find((item) => item.id === select.value);
    if (!session) return;
    const container = root.querySelector("#roster-container");
    container.innerHTML = `<div class="loading-state"><span class="spinner"></span><p>Cargando lista…</p></div>`;

    const [{ data: enrollments }, { data: existing }] = await Promise.all([
      supabase.from("enrollments")
        .select("student_id,status, student:profiles(id,full_name,email,level)")
        .eq("group_id", session.group_id)
        .in("status", ["active", "completed"]),
      supabase.from("attendance").select("*").eq("session_id", session.id),
    ]);

    const current = new Map((existing ?? []).map((item) => [item.student_id, item.status]));
    const state = new Map((enrollments ?? []).map((item) => [item.student_id, current.get(item.student_id) ?? "present"]));

    if (!(enrollments ?? []).length) {
      container.innerHTML = emptyState({ title: "Sin estudiantes", text: "Este grupo todavía no tiene alumnos activos.", icon: "users" });
      return;
    }

    container.innerHTML = `
      <div class="attendance-session-head">
        <div>
          <h2>${escapeHtml(session.group?.name ?? "Sesión")}</h2>
          <p class="muted">${date(session.session_date, { long: true })} · ${time(session.start_time)}${session.end_time ? ` – ${time(session.end_time)}` : ""} · ${escapeHtml(session.topic ?? "Clase")}</p>
        </div>
        <div class="attendance-summary" data-summary></div>
      </div>

      <div class="attendance-roster" id="roster">
        ${(enrollments ?? []).map((item) => {
          const student = item.student;
          const selected = state.get(item.student_id);
          return `
            <div class="attendance-row" data-student="${item.student_id}">
              <span class="avatar">${escapeHtml(initials(student?.full_name ?? "?"))}</span>
              <div class="attendance-name">
                <strong>${escapeHtml(student?.full_name ?? "Estudiante")}</strong>
                <small>${escapeHtml(student?.email ?? "")}${student?.level ? ` · Nivel ${escapeHtml(student.level)}` : ""}</small>
              </div>
              <div class="segmented" role="radiogroup" aria-label="Asistencia de ${escapeHtml(student?.full_name ?? "estudiante")}">
                ${STATUSES.map((status) => `
                  <button type="button" class="segment segment-${status.key} ${selected === status.key ? "is-active" : ""}"
                    data-status="${status.key}" role="radio" aria-checked="${selected === status.key}">
                    ${status.short}
                  </button>`).join("")}
              </div>
            </div>`;
        }).join("")}
      </div>

      <div class="attendance-foot">
        <button type="button" class="btn btn-ghost btn-sm" data-all-present>${icon("check", 14)} Todos presentes</button>
        <button type="button" class="btn btn-primary" data-save>${icon("check-circle", 16)} Guardar asistencia</button>
      </div>`;

    const summary = container.querySelector("[data-summary]");
    const roster = container.querySelector("#roster");

    const updateSummary = () => {
      const counts = {};
      for (const status of state.values()) counts[status] = (counts[status] ?? 0) + 1;
      summary.innerHTML = STATUSES.map((status) =>
        `<span class="summary-pill segment-${status.key}">${counts[status.key] ?? 0} ${status.short.toLowerCase()}</span>`).join("");
    };

    roster.addEventListener("click", (event) => {
      const button = event.target.closest("[data-status]");
      if (!button) return;
      const row = button.closest("[data-student]");
      state.set(row.dataset.student, button.dataset.status);
      row.querySelectorAll("[data-status]").forEach((item) => {
        const active = item === button;
        item.classList.toggle("is-active", active);
        item.setAttribute("aria-checked", String(active));
      });
      updateSummary();
    });

    container.querySelector("[data-all-present]").addEventListener("click", () => {
      for (const key of state.keys()) state.set(key, "present");
      roster.querySelectorAll("[data-student]").forEach((row) => {
        row.querySelectorAll("[data-status]").forEach((item) => {
          const active = item.dataset.status === "present";
          item.classList.toggle("is-active", active);
          item.setAttribute("aria-checked", String(active));
        });
      });
      updateSummary();
    });

    container.querySelector("[data-save]").addEventListener("click", async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      const rows = [...state.entries()].map(([student_id, status]) => ({
        session_id: session.id,
        student_id,
        status,
        marked_by: uid,
        marked_at: new Date().toISOString(),
      }));

      const { error: saveError } = await supabase
        .from("attendance")
        .upsert(rows, { onConflict: "session_id,student_id" });

      if (saveError) {
        toast(saveError.message, "error");
      } else {
        await supabase.from("group_sessions").update({ status: "done" }).eq("id", session.id);
        toast("Asistencia guardada", "success");
      }
      button.disabled = false;
    });

    updateSummary();
  };

  select.addEventListener("change", loadSession);
  loadSession();
}

async function studentAttendance(root, ctx) {
  const uid = ctx.profile.id;

  const { data, error } = await supabase
    .from("attendance")
    .select("*, session:group_sessions(session_date,topic, group:groups(name, course:courses(title,level)))")
    .eq("student_id", uid)
    .order("marked_at", { ascending: false })
    .limit(100);

  if (error) throw error;

  const rows = data ?? [];
  const counts = { present: 0, late: 0, absent: 0, excused: 0 };
  rows.forEach((item) => { counts[item.status] = (counts[item.status] ?? 0) + 1; });
  const attended = counts.present + counts.late;
  const countable = rows.length - counts.excused;
  const pct = percentage(attended, countable);

  root.innerHTML = `
    ${pageHeader("Mi asistencia", "Tu historial de clases.")}
    <div class="grid-2">
      <article class="card attendance-summary-card">
        ${donut(pct, { sublabel: "asistencia" })}
        <div>
          <h2>${pct >= 80 ? "¡Excelente constancia!" : "Cada clase cuenta"}</h2>
          <p class="muted">${attended} de ${countable} clases asistidas.</p>
          <div class="summary-chips">
            ${STATUSES.map((status) => `<span class="summary-pill segment-${status.key}">${counts[status.key] ?? 0} ${status.short.toLowerCase()}</span>`).join("")}
          </div>
        </div>
      </article>

      <article class="card">
        <div class="card-head"><h2>Últimos registros</h2><span class="muted">${rows.length} en total</span></div>
        ${rows.length ? `
          <ul class="list-clean">
            ${rows.slice(0, 10).map((item) => `
              <li class="list-row">
                <span class="date-mini"><strong>${new Date(`${item.session?.session_date}T00:00:00`).getDate()}</strong><span>${new Date(`${item.session?.session_date}T00:00:00`).toLocaleDateString("es", { month: "short" })}</span></span>
                <span class="list-main"><strong>${escapeHtml(item.session?.group?.course?.title ?? "Clase")}</strong><small>${escapeHtml(item.session?.topic ?? item.session?.group?.name ?? "")}</small></span>
                ${badge(statusLabel(item.status), statusTone(item.status))}
              </li>`).join("")}
          </ul>` : emptyState({ title: "Sin registros", text: "Cuando tus profesores tomen asistencia verás el historial aquí.", icon: "check-circle" })}
      </article>
    </div>`;
}
