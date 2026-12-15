import { supabase } from "../../lib/supabase.js";
import { LEVELS } from "../../config.js";
import { createCrud } from "../../lib/crud.js";
import { date, escapeHtml } from "../../lib/format.js";
import { badge, toast } from "../../lib/ui.js";

export default async function adminCertificates(root, ctx) {
  const [studentsRes, coursesRes] = await Promise.all([
    supabase.from("profiles").select("id,full_name,email").eq("role", "student").order("full_name"),
    supabase.from("courses").select("id,title,level").order("level"),
  ]);

  const studentOptions = (studentsRes.data ?? []).map((student) => ({ value: student.id, label: `${student.full_name} · ${student.email}` }));
  const courseOptions = (coursesRes.data ?? []).map((course) => ({ value: course.id, label: `${course.level} · ${course.title}` }));

  createCrud(root, ctx, {
    table: "certificates",
    title: "Certificados",
    subtitle: "Emite certificados verificables para tus alumnos.",
    select: "*, student:profiles(full_name,email), course:courses(title,level)",
    order: { column: "issued_at", ascending: false },
    columns: [
      { key: "code", label: "Código", render: (row) => `<span class="mono">${escapeHtml(row.code)}</span>` },
      {
        key: "student",
        label: "Alumno",
        render: (row) => `<strong>${escapeHtml(row.student?.full_name ?? "—")}</strong><br><small class="muted">${escapeHtml(row.student?.email ?? "")}</small>`,
      },
      { key: "course", label: "Curso", render: (row) => escapeHtml(row.course?.title ?? "—") },
      { key: "level", label: "Nivel", render: (row) => (row.level ? badge(row.level, "info") : "—") },
      { key: "issued_at", label: "Emitido", render: (row) => date(row.issued_at) },
      { key: "revoked", label: "Estado", render: (row) => badge(row.revoked ? "Revocado" : "Válido", row.revoked ? "danger" : "ok") },
    ],
    fields: [
      {
        key: "student_id", label: "Alumno", type: "select", required: true,
        placeholder: "Selecciona un alumno", load: async () => studentOptions,
      },
      {
        key: "course_id", label: "Curso", type: "select",
        placeholder: "Sin curso", load: async () => courseOptions,
      },
      {
        key: "level", label: "Nivel", type: "select", placeholder: "Sin nivel",
        options: LEVELS.map((level) => ({ value: level, label: level })),
      },
      { key: "pdf_url", label: "URL del PDF (opcional)", type: "url", placeholder: "https://…" },
      { key: "revoked", label: "Certificado revocado", type: "checkbox" },
    ],
    canCreate: true,
    canEdit: true,
    canDelete: true,
    createLabel: "Emitir certificado",
    singular: "certificado",
    emptyTitle: "Sin certificados",
    emptyText: "Emite el primer certificado a un alumno que completó su curso.",
    emptyIcon: "award",
    rowActions: [
      {
        label: "Copiar código",
        icon: "copy",
        onClick: async (row) => {
          await navigator.clipboard.writeText(row.code);
          toast("Código copiado", "success");
          return false;
        },
      },
    ],
  });
}
