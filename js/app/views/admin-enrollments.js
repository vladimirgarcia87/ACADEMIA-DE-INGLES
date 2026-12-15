import { supabase } from "../../lib/supabase.js";
import { createCrud } from "../../lib/crud.js";
import { date, escapeHtml, money, statusLabel, statusTone } from "../../lib/format.js";
import { badge, confirmDialog, toast } from "../../lib/ui.js";

const STATUSES = ["pending", "active", "completed", "cancelled", "waitlist"];

export default async function adminEnrollments(root, ctx) {
  createCrud(root, ctx, {
    table: "enrollments",
    title: "Inscripciones",
    subtitle: "Aprueba alumnos, factura y da seguimiento a cada grupo.",
    select: "*, student:profiles(full_name,email), group:groups(name, course:courses(title,level,price_cents))",
    order: { column: "enrolled_at", ascending: false },
    filter: {
      column: "status",
      label: "Estado",
      options: [{ value: "", label: "Todas" }, ...STATUSES.map((status) => ({ value: status, label: statusLabel(status) }))],
    },
    columns: [
      {
        key: "student",
        label: "Alumno",
        render: (row) => `<strong>${escapeHtml(row.student?.full_name ?? "—")}</strong><br><small class="muted">${escapeHtml(row.student?.email ?? "")}</small>`,
      },
      {
        key: "group",
        label: "Grupo",
        render: (row) => `${escapeHtml(row.group?.name ?? "—")}<br><small class="muted">${escapeHtml(row.group?.course?.title ?? "")}</small>`,
      },
      { key: "status", label: "Estado", render: (row) => badge(statusLabel(row.status), statusTone(row.status)) },
      { key: "enrolled_at", label: "Solicitud", render: (row) => date(row.enrolled_at) },
      { key: "final_grade", label: "Nota final", render: (row) => (row.final_grade != null ? row.final_grade : "—") },
    ],
    fields: [
      {
        key: "status", label: "Estado", type: "select",
        options: STATUSES.map((status) => ({ value: status, label: statusLabel(status) })),
      },
      { key: "final_grade", label: "Nota final (0–100)", type: "number", min: 0, step: "0.01" },
      { key: "notes", label: "Notas internas", type: "textarea", rows: 3, full: true },
    ],
    canCreate: false,
    canEdit: true,
    canDelete: true,
    editLabel: "Editar inscripción",
    deleteTitle: "Eliminar inscripción",
    deleteMessage: "Se eliminará la inscripción, no la cuenta del alumno. ¿Continuar?",
    emptyTitle: "Sin inscripciones",
    emptyText: "Las solicitudes de los alumnos aparecerán aquí.",
    emptyIcon: "clipboard",
    rowActions: (row) => {
      const actions = [];
      if (row.status === "pending") {
        actions.push({
          label: "Aprobar",
          icon: "check",
          variant: "btn-primary",
          onClick: () => approve(row, ctx),
        });
      }
      if (row.status === "active") {
        actions.push({
          label: "Completar",
          icon: "award",
          onClick: async () => {
            const ok = await confirmDialog({
              title: "Completar curso",
              message: `Se marcará como completado el curso de ${row.student?.full_name}. Podrás emitir su certificado después.`,
              confirmLabel: "Completar",
            });
            if (!ok) return false;
            const { error } = await supabase.from("enrollments")
              .update({ status: "completed", completed_at: new Date().toISOString() })
              .eq("id", row.id);
            if (error) { toast(error.message, "error"); return false; }
            toast("Curso completado", "success");
            return true;
          },
        });
      }
      if (row.status === "pending" || row.status === "active") {
        actions.push({
          label: "Cancelar",
          icon: "x",
          variant: "btn-danger-ghost",
          onClick: async () => {
            const ok = await confirmDialog({
              title: "Cancelar inscripción",
              message: `¿Cancelar la inscripción de ${row.student?.full_name}? El alumno recibirá una notificación.`,
              confirmLabel: "Cancelar inscripción",
              danger: true,
            });
            if (!ok) return false;
            const { error } = await supabase.from("enrollments").update({ status: "cancelled" }).eq("id", row.id);
            if (error) { toast(error.message, "error"); return false; }
            toast("Inscripción cancelada", "success");
            return true;
          },
        });
      }
      return actions;
    },
  });
}

async function approve(row, ctx) {
  const price = row.group?.course?.price_cents ?? 0;
  const ok = await confirmDialog({
    title: "Aprobar inscripción",
    message: `Se activará a ${row.student?.full_name} en ${row.group?.name}.${price ? ` Se creará una factura por ${money(price)}.` : ""}`,
    confirmLabel: price ? "Aprobar y facturar" : "Aprobar",
  });
  if (!ok) return false;

  const { error } = await supabase.from("enrollments").update({ status: "active" }).eq("id", row.id);
  if (error) {
    toast(error.message, "error");
    return false;
  }

  if (price > 0) {
    const due = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const { error: invoiceError } = await supabase.from("invoices").insert({
      student_id: row.student_id,
      enrollment_id: row.id,
      description: `Inscripción · ${row.group?.course?.title ?? "Curso"}`,
      amount_cents: price,
      due_date: due,
      created_by: ctx.profile.id,
    });
    if (invoiceError) {
      toast(`Inscripción aprobada, pero no se creó la factura: ${invoiceError.message}`, "error");
    }
  }

  toast("Inscripción aprobada", "success");
  return true;
}
