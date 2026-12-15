import { supabase } from "../../lib/supabase.js";
import { createCrud } from "../../lib/crud.js";
import { date, escapeHtml, money, statusLabel, statusTone } from "../../lib/format.js";
import { badge, toast } from "../../lib/ui.js";

const STATUSES = ["draft", "open", "paid", "void", "refunded"];

export default async function adminPayments(root, ctx) {
  const [studentsRes, plansRes] = await Promise.all([
    supabase.from("profiles").select("id,full_name,email").eq("role", "student").order("full_name"),
    supabase.from("plans").select("id,name,price_cents").eq("is_active", true).order("name"),
  ]);

  const studentOptions = (studentsRes.data ?? []).map((student) => ({ value: student.id, label: `${student.full_name} · ${student.email}` }));
  const planOptions = (plansRes.data ?? []).map((plan) => ({ value: plan.id, label: `${plan.name} · ${money(plan.price_cents)}` }));

  root.innerHTML = `<div id="invoices-crud"></div><div id="payments-history"></div>`;

  createCrud(root.querySelector("#invoices-crud"), ctx, {
    table: "invoices",
    title: "Facturas y pagos",
    subtitle: "Emite facturas, registra pagos y concilia con Stripe.",
    select: "*, student:profiles!invoices_student_id_fkey(full_name,email)",
    order: { column: "issued_at", ascending: false },
    filter: {
      column: "status",
      label: "Estado",
      options: [{ value: "", label: "Todas" }, ...STATUSES.map((status) => ({ value: status, label: statusLabel(status) }))],
    },
    columns: [
      { key: "number", label: "Factura", render: (row) => `<span class="mono">${escapeHtml(row.number)}</span>` },
      {
        key: "student",
        label: "Alumno",
        render: (row) => `<strong>${escapeHtml(row.student?.full_name ?? "—")}</strong><br><small class="muted">${escapeHtml(row.student?.email ?? "")}</small>`,
      },
      { key: "description", label: "Concepto", render: (row) => escapeHtml(row.description ?? "—") },
      { key: "amount_cents", label: "Monto", render: (row) => money(row.amount_cents, row.currency) },
      { key: "status", label: "Estado", render: (row) => badge(statusLabel(row.status), statusTone(row.status)) },
      { key: "due_date", label: "Vence", render: (row) => date(row.due_date) },
    ],
    fields: [
      {
        key: "student_id", label: "Alumno", type: "select", required: true,
        placeholder: "Selecciona un alumno", load: async () => studentOptions,
      },
      {
        key: "plan_id", label: "Plan (opcional)", type: "select",
        placeholder: "Sin plan", load: async () => planOptions,
      },
      { key: "description", label: "Concepto", required: true, placeholder: "Mensualidad de octubre" },
      { key: "amount_cents", label: "Monto", type: "money", required: true },
      { key: "due_date", label: "Fecha límite", type: "date" },
      {
        key: "status", label: "Estado", type: "select", default: "open",
        options: STATUSES.map((status) => ({ value: status, label: statusLabel(status) })),
      },
      { key: "created_by", type: "hidden", default: ctx.profile.id },
    ],
    canCreate: true,
    canEdit: true,
    canDelete: (row) => row.status !== "paid",
    createLabel: "Nueva factura",
    singular: "factura",
    emptyTitle: "Sin facturas",
    emptyText: "Emite la primera factura a un alumno.",
    emptyIcon: "card",
    rowActions: (row) => {
      const actions = [];
      if (row.status === "open") {
        actions.push({
          label: "Cobrar",
          icon: "card",
          variant: "btn-primary",
          onClick: async () => {
            const { data, error } = await supabase.functions.invoke("stripe-checkout", {
              body: { invoice_id: row.id },
            });
            if (error) {
              toast("No se pudo abrir el pago. Verifica Stripe y la función desplegada.", "error");
              return false;
            }
            if (data?.url) {
              try {
                await navigator.clipboard.writeText(data.url);
                toast("Link de pago copiado. Compártelo con el alumno.", "success");
              } catch {
                window.prompt("Link de pago", data.url);
              }
              return false;
            }
            if (data?.free) {
              toast("Factura marcada como pagada", "success");
              return true;
            }
            toast(data?.error ?? "No se pudo iniciar el pago", "error");
            return false;
          },
        });
        actions.push({
          label: "Marcar pagada",
          icon: "check",
          onClick: async () => {
            const { error } = await supabase.from("invoices")
              .update({ status: "paid", paid_at: new Date().toISOString() })
              .eq("id", row.id);
            if (error) { toast(error.message, "error"); return false; }
            toast("Factura marcada como pagada", "success");
            return true;
          },
        });
      }
      return actions;
    },
  });

  createCrud(root.querySelector("#payments-history"), ctx, {
    table: "payments",
    title: "Pagos recibidos",
    subtitle: "Historial conciliado de Stripe, efectivo y transferencias.",
    select: "*, invoice:invoices(number, student:profiles!invoices_student_id_fkey(full_name))",
    order: { column: "created_at", ascending: false },
    columns: [
      { key: "created_at", label: "Fecha", render: (row) => date(row.created_at) },
      { key: "invoice", label: "Factura", render: (row) => `<span class="mono">${escapeHtml(row.invoice?.number ?? "—")}</span>` },
      { key: "student", label: "Alumno", render: (row) => escapeHtml(row.invoice?.student?.full_name ?? "—") },
      { key: "amount_cents", label: "Monto", render: (row) => money(row.amount_cents) },
      { key: "method", label: "Método", render: (row) => badge(row.method, "neutral") },
      { key: "status", label: "Estado", render: (row) => badge(statusLabel(row.status), statusTone(row.status)) },
    ],
    canCreate: false,
    canEdit: false,
    canDelete: false,
    emptyTitle: "Sin pagos registrados",
    emptyText: "Los pagos de Stripe aparecerán aquí automáticamente.",
    emptyIcon: "dollar",
  });
}
