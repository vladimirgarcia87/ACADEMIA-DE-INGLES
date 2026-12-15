import { supabase } from "../../lib/supabase.js";
import { createCrud } from "../../lib/crud.js";
import { escapeHtml, statusLabel, statusTone } from "../../lib/format.js";
import { badge, icon, openModal, toast } from "../../lib/ui.js";

const STATUSES = ["draft", "open", "active", "completed", "cancelled"];

export default async function adminGroups(root, ctx) {
  const [coursesRes, teachersRes, studentsRes] = await Promise.all([
    supabase.from("courses").select("id,title,level").order("level"),
    supabase.from("profiles").select("id,full_name").eq("role", "teacher").eq("is_active", true).order("full_name"),
    supabase.from("profiles").select("id,full_name,email,level").eq("role", "student").eq("is_active", true).order("full_name"),
  ]);

  const courseOptions = (coursesRes.data ?? []).map((course) => ({ value: course.id, label: `${course.level} · ${course.title}` }));
  const teacherOptions = (teachersRes.data ?? []).map((teacher) => ({ value: teacher.id, label: teacher.full_name || teacher.id }));
  const studentOptions = (studentsRes.data ?? []).map((student) => ({ value: student.id, label: `${student.full_name} · ${student.email}` }));

  createCrud(root, ctx, {
    table: "groups",
    title: "Grupos",
    subtitle: "Clases, profesores, horarios y cupos.",
    select: "*, course:courses(title,level), teacher:profiles(full_name), enrollments(count)",
    searchColumns: ["name", "room", "schedule_text"],
    order: { column: "created_at", ascending: false },
    searchPlaceholder: "Buscar grupo, aula u horario…",
    filter: {
      column: "status",
      label: "Estado",
      options: [{ value: "", label: "Todos los estados" }, ...STATUSES.map((status) => ({ value: status, label: statusLabel(status) }))],
    },
    columns: [
      {
        key: "name",
        label: "Grupo",
        render: (row) => `
          <div class="table-user">
            <span class="level-chip level-${escapeHtml(row.course?.level ?? "A1")}">${escapeHtml(row.course?.level ?? "A1")}</span>
            <span><strong>${escapeHtml(row.name)}</strong><small>${escapeHtml(row.course?.title ?? "")}</small></span>
          </div>`,
      },
      { key: "teacher", label: "Profesor", render: (row) => escapeHtml(row.teacher?.full_name ?? "Sin asignar") },
      { key: "capacity", label: "Cupos", render: (row) => `${row.enrollments?.[0]?.count ?? 0} / ${row.capacity}` },
      { key: "schedule_text", label: "Horario", render: (row) => escapeHtml(row.schedule_text ?? "Por definir") },
      { key: "status", label: "Estado", render: (row) => badge(statusLabel(row.status), statusTone(row.status)) },
    ],
    fields: [
      { key: "name", label: "Nombre del grupo", required: true, placeholder: "Ej. B1 · Noche A" },
      { key: "course_id", label: "Curso", type: "select", required: true, placeholder: "Selecciona un curso", load: async () => courseOptions },
      { key: "teacher_id", label: "Profesor", type: "select", placeholder: "Sin asignar", load: async () => teacherOptions },
      { key: "capacity", label: "Capacidad", type: "number", min: 1, default: 15, required: true },
      { key: "room", label: "Aula / enlace", placeholder: "Aula 2 o enlace de videollamada" },
      { key: "schedule_text", label: "Horario", placeholder: "Lun/Mié 18:00–19:30" },
      { key: "start_date", label: "Inicio", type: "date" },
      { key: "end_date", label: "Fin", type: "date" },
      {
        key: "status", label: "Estado", type: "select", default: "open",
        options: STATUSES.map((status) => ({ value: status, label: statusLabel(status) })),
      },
    ],
    canCreate: true,
    canEdit: true,
    canDelete: false,
    createLabel: "Nuevo grupo",
    singular: "grupo",
    emptyTitle: "Sin grupos",
    emptyText: "Crea un grupo y asígnale profesor y horario.",
    emptyIcon: "users",
    rowActions: [
      {
        label: "Sesiones",
        icon: "calendar",
        onClick: (row) => {
          ctx.navigate(`/admin/sesiones?group=${row.id}`);
          return false;
        },
      },
      {
        label: "Inscribir",
        icon: "plus",
        onClick: (row) => openEnroll(ctx, row, studentOptions),
      },
    ],
  });
}

function openEnroll(ctx, group, studentOptions) {
  return new Promise((resolve) => {
    let settled = false;
    const form = document.createElement("form");
    form.className = "form-grid";
    form.innerHTML = `
      <div class="field field-full">
        <label for="en-student">Estudiante</label>
        <select class="input" id="en-student" name="student_id" required>
          <option value="">Selecciona un estudiante</option>
          ${studentOptions.map((student) => `<option value="${student.value}">${escapeHtml(student.label)}</option>`).join("")}
        </select>
      </div>
      <div class="field">
        <label for="en-status">Estado inicial</label>
        <select class="input" id="en-status" name="status">
          <option value="pending">Pendiente de aprobación</option>
          <option value="active">Activo (aprobado)</option>
        </select>
      </div>
      <div class="field">
        <label for="en-notes">Notas</label>
        <input class="input" id="en-notes" name="notes" maxlength="200" placeholder="Opcional">
      </div>
      <p class="field-hint field-full">Cupo disponible: ${group.capacity} estudiantes. El sistema rechaza la inscripción si el grupo está lleno.</p>`;

    openModal({
      title: `Inscribir en ${group.name}`,
      body: form,
      actions: [
        {
          label: "Cancelar",
          onClick: () => { settled = true; resolve(false); },
        },
        {
          label: "Inscribir",
          variant: "btn-primary",
          onClick: async () => {
            if (!form.reportValidity()) return false;
            const fd = new FormData(form);
            const { error } = await supabase.from("enrollments").insert({
              student_id: String(fd.get("student_id")),
              group_id: group.id,
              status: String(fd.get("status")),
              notes: fd.get("notes") ? String(fd.get("notes")) : null,
            });
            if (error) {
              toast(error.message, "error");
              return false;
            }
            toast("Estudiante inscrito", "success");
            settled = true;
            resolve(true);
          },
        },
      ],
      onClose: () => { if (!settled) resolve(false); },
    });
  });
}
