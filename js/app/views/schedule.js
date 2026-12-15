import { supabase } from "../../lib/supabase.js";
import { date, escapeHtml, statusLabel, statusTone, time } from "../../lib/format.js";
import { badge, emptyState, icon, pageHeader } from "../../lib/ui.js";

export default async function schedule(root, ctx) {
  const uid = ctx.profile.id;
  const role = ctx.profile.role;

  let groupIds = [];
  if (role === "teacher") {
    const { data } = await supabase.from("groups").select("id").eq("teacher_id", uid);
    groupIds = (data ?? []).map((item) => item.id);
  } else {
    const { data } = await supabase.from("enrollments").select("group_id").eq("student_id", uid).in("status", ["active", "completed"]);
    groupIds = [...new Set((data ?? []).map((item) => item.group_id))];
  }

  if (!groupIds.length) {
    root.innerHTML = `
      ${pageHeader("Horario", "Tus clases programadas.")}
      ${emptyState({
        title: "Sin clases programadas",
        text: role === "teacher" ? "Aún no tienes grupos asignados." : "Cuando tu inscripción se active verás aquí tu horario.",
        icon: "calendar",
      })}`;
    return;
  }

  const [sessionsRes, attendanceRes] = await Promise.all([
    supabase.from("group_sessions")
      .select("*, group:groups(name, course:courses(title,level), teacher:profiles(full_name))")
      .in("group_id", groupIds)
      .order("session_date", { ascending: false })
      .order("start_time", { ascending: false })
      .limit(300),
    role === "student"
      ? supabase.from("attendance").select("session_id,status").eq("student_id", uid)
      : Promise.resolve({ data: [] }),
  ]);

  const attendanceMap = new Map((attendanceRes.data ?? []).map((item) => [item.session_id, item.status]));
  const now = new Date();
  const moment = (session) => new Date(`${session.session_date}T${session.start_time}`);

  const upcoming = (sessionsRes.data ?? [])
    .filter((session) => moment(session) >= now && session.status !== "cancelled")
    .sort((a, b) => moment(a) - moment(b));
  const past = (sessionsRes.data ?? [])
    .filter((session) => moment(session) < now || session.status === "cancelled")
    .sort((a, b) => moment(b) - moment(a));

  root.innerHTML = `
    ${pageHeader("Horario", "Tus clases programadas y su historial.")}
    <div class="tabs-pill" role="tablist" aria-label="Filtrar horario">
      <button type="button" role="tab" aria-selected="true" class="is-active" data-tab="upcoming">Próximas <span>${upcoming.length}</span></button>
      <button type="button" role="tab" aria-selected="false" data-tab="past">Pasadas <span>${past.length}</span></button>
    </div>
    <div id="schedule-list" class="schedule-list"></div>`;

  const list = root.querySelector("#schedule-list");
  const tabs = [...root.querySelectorAll("[data-tab]")];

  const renderList = (items, emptyText) => {
    if (!items.length) {
      list.innerHTML = emptyState({ title: "Nada por aquí", text: emptyText, icon: "calendar" });
      return;
    }

    const byDate = new Map();
    for (const session of items) {
      const key = session.session_date;
      if (!byDate.has(key)) byDate.set(key, []);
      byDate.get(key).push(session);
    }

    list.innerHTML = [...byDate.entries()].map(([day, sessions]) => `
      <section class="timeline-day">
        <h2 class="timeline-day-title">${escapeHtml(date(day, { long: true }))}</h2>
        ${sessions.map((session) => {
          const att = attendanceMap.get(session.id);
          return `
            <article class="timeline-card ${session.status === "cancelled" ? "is-cancelled" : ""}">
              <div class="timeline-time">
                <strong>${time(session.start_time)}</strong>
                ${session.end_time ? `<span>${time(session.end_time)}</span>` : ""}
              </div>
              <div class="timeline-body">
                <div class="timeline-head">
                  <h3>${escapeHtml(session.topic ?? session.group?.course?.title ?? "Sesión")}</h3>
                  ${badge(statusLabel(session.status), statusTone(session.status))}
                </div>
                <p class="muted">
                  ${escapeHtml(session.group?.name ?? "")} ·
                  ${escapeHtml(session.group?.course?.title ?? "")} ·
                  ${escapeHtml(session.group?.teacher?.full_name ?? "")}
                </p>
                <div class="timeline-actions">
                  ${role === "teacher" ? `<a class="btn btn-xs btn-outline" href="#/asistencia?session=${session.id}">${icon("check-circle", 13)} Asistencia</a>` : ""}
                  ${att ? badge(`Asistencia: ${statusLabel(att)}`, statusTone(att)) : ""}
                </div>
              </div>
            </article>`;
        }).join("")}
      </section>`).join("");
  };

  const activate = (tab) => {
    tabs.forEach((button) => {
      const active = button.dataset.tab === tab;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", String(active));
    });
    if (tab === "upcoming") renderList(upcoming, "No tienes clases próximas.");
    else renderList(past, "Todavía no hay clases pasadas.");
  };

  tabs.forEach((button) => button.addEventListener("click", () => activate(button.dataset.tab)));
  activate("upcoming");
}
