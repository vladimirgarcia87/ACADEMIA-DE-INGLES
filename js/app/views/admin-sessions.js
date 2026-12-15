import { supabase } from "../../lib/supabase.js";
import { createCrud } from "../../lib/crud.js";
import { date, escapeHtml, statusLabel, statusTone, time } from "../../lib/format.js";
import { badge } from "../../lib/ui.js";

const STATUSES = ["scheduled", "done", "cancelled"];

export default async function adminSessions(root, ctx) {
  const { data: groups } = await supabase
    .from("groups").select("id,name, course:courses(title,level)").order("name");

  const groupOptions = (groups ?? []).map((group) => ({
    value: group.id,
    label: `${group.name}${group.course?.level ? ` · ${group.course.level}` : ""}`,
  }));

  createCrud(root, ctx, {
    table: "group_sessions",
    title: "Sesiones",
    subtitle: "Programa las clases de cada grupo.",
    select: "*, group:groups(name, course:courses(title,level))",
    searchColumns: ["topic"],
    order: { column: "session_date", ascending: false },
    filter: {
      column: "group_id",
      label: "Grupo",
      value: ctx.query.get("group") ?? "",
      options: [{ value: "", label: "Todos los grupos" }, ...groupOptions],
    },
    columns: [
      {
        key: "session_date",
        label: "Fecha",
        render: (row) => `
          <div class="table-user">
            <span class="date-mini"><strong>${new Date(`${row.session_date}T00:00:00`).getDate()}</strong><span>${new Date(`${row.session_date}T00:00:00`).toLocaleDateString("es", { month: "short" })}</span></span>
            <span><strong>${date(row.session_date)}</strong><small>${time(row.start_time)}${row.end_time ? ` – ${time(row.end_time)}` : ""}</small></span>
          </div>`,
      },
      {
        key: "group",
        label: "Grupo",
        render: (row) => `<strong>${escapeHtml(row.group?.name ?? "—")}</strong><br><small class="muted">${escapeHtml(row.group?.course?.title ?? "")}</small>`,
      },
      { key: "topic", label: "Tema", render: (row) => escapeHtml(row.topic ?? "—") },
      { key: "status", label: "Estado", render: (row) => badge(statusLabel(row.status), statusTone(row.status)) },
    ],
    fields: [
      { key: "group_id", label: "Grupo", type: "select", required: true, placeholder: "Selecciona un grupo", load: async () => groupOptions },
      { key: "session_date", label: "Fecha", type: "date", required: true },
      { key: "start_time", label: "Hora de inicio", type: "time", required: true },
      { key: "end_time", label: "Hora de fin", type: "time" },
      { key: "topic", label: "Tema", placeholder: "Ej. Past simple · speaking" },
      {
        key: "status", label: "Estado", type: "select", default: "scheduled",
        options: STATUSES.map((status) => ({ value: status, label: statusLabel(status) })),
      },
      { key: "notes", label: "Notas", type: "textarea", rows: 2, full: true },
    ],
    canCreate: true,
    canEdit: true,
    canDelete: true,
    createLabel: "Nueva sesión",
    singular: "sesión",
    emptyTitle: "Sin sesiones",
    emptyText: "Programa la primera clase de tus grupos.",
    emptyIcon: "calendar",
    rowActions: [
      {
        label: "Asistencia",
        icon: "check-circle",
        onClick: (row) => {
          ctx.navigate(`/asistencia?session=${row.id}`);
          return false;
        },
      },
    ],
  });
}
