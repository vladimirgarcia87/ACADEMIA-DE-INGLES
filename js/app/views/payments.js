import { supabase } from "../../lib/supabase.js";
import { date, escapeHtml, money, statusLabel, statusTone } from "../../lib/format.js";
import { badge, emptyState, icon, pageHeader, statCard, toast } from "../../lib/ui.js";

export default async function payments(root, ctx) {
  const uid = ctx.profile.id;

  const checkout = ctx.query.get("checkout");
  if (checkout) {
    history.replaceState(null, "", "#/pagos");
    if (checkout === "success") toast("Pago completado. La factura se actualizará en unos segundos.", "success");
    else toast("Pago cancelado.", "info");
  }

  const { data: invoices, error } = await supabase
    .from("invoices")
    .select("*, plan:plans(name), payments(*)")
    .eq("student_id", uid)
    .order("issued_at", { ascending: false });

  if (error) throw error;

  const rows = invoices ?? [];
  const open = rows.filter((item) => item.status === "open");
  const paid = rows.filter((item) => item.status === "paid");
  const balance = open.reduce((sum, item) => sum + item.amount_cents, 0);
  const totalPaid = rows
    .flatMap((item) => item.payments ?? [])
    .filter((payment) => payment.status === "succeeded")
    .reduce((sum, payment) => sum + payment.amount_cents, 0);
  const currency = rows[0]?.currency ?? "USD";

  root.innerHTML = `
    ${pageHeader("Pagos", "Tus facturas, saldo y pagos con tarjeta.")}

    <div class="grid-stats">
      ${statCard({ label: "Saldo pendiente", value: money(balance, currency), hint: `${open.length} facturas abiertas`, icon: "card", tone: balance ? "danger" : "ok" })}
      ${statCard({ label: "Pagado", value: money(totalPaid, currency), hint: "Historial de pagos", icon: "check-circle", tone: "ok" })}
      ${statCard({ label: "Facturas", value: rows.length, hint: `${paid.length} pagadas`, icon: "file", tone: "brand" })}
    </div>

    <section class="stack">
      <div class="section-title"><h2>Pendientes de pago</h2><span class="badge badge-warn">${open.length}</span></div>
      ${open.length ? open.map((invoice) => `
        <article class="card invoice-card">
          <div class="invoice-main">
            <span class="invoice-icon">${icon("card", 20)}</span>
            <div>
              <h3>${escapeHtml(invoice.description ?? "Servicio de academia")}</h3>
              <p class="muted">${escapeHtml(invoice.number)} · Vence ${date(invoice.due_date)}${invoice.plan?.name ? ` · ${escapeHtml(invoice.plan.name)}` : ""}</p>
            </div>
          </div>
          <div class="invoice-side">
            <strong class="invoice-amount">${money(invoice.amount_cents, invoice.currency)}</strong>
            <button type="button" class="btn btn-primary btn-sm" data-pay="${invoice.id}">
              ${icon("card", 14)} Pagar con tarjeta
            </button>
          </div>
        </article>`).join("")
        : emptyState({ title: "Sin saldo pendiente", text: "No tienes facturas abiertas.", icon: "check-circle" })}

      <div class="section-title"><h2>Historial</h2></div>
      <section class="card">
        ${rows.length ? `
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>Factura</th><th>Concepto</th><th>Monto</th><th>Estado</th><th>Fecha</th></tr></thead>
              <tbody>
                ${rows.map((invoice) => `
                  <tr>
                    <td data-label="Factura" class="mono">${escapeHtml(invoice.number)}</td>
                    <td data-label="Concepto">${escapeHtml(invoice.description ?? "—")}</td>
                    <td data-label="Monto">${money(invoice.amount_cents, invoice.currency)}</td>
                    <td data-label="Estado">${badge(statusLabel(invoice.status), statusTone(invoice.status))}</td>
                    <td data-label="Fecha">${date(invoice.issued_at)}</td>
                  </tr>`).join("")}
              </tbody>
            </table>
          </div>` : emptyState({ title: "Sin facturas", text: "Cuando la academia emita una factura aparecerá aquí.", icon: "file" })}
      </section>
      <p class="muted small pay-note">${icon("lock", 14)} Los pagos con tarjeta se procesan de forma segura con Stripe. Nunca almacenamos datos de tu tarjeta.</p>
    </section>`;

  root.querySelectorAll("[data-pay]").forEach((button) => {
    button.addEventListener("click", async () => {
      button.disabled = true;
      button.classList.add("is-loading");
      try {
        const { data, error } = await supabase.functions.invoke("stripe-checkout", {
          body: { invoice_id: button.dataset.pay },
        });
        if (error) throw error;
        if (data?.url) {
          window.location.href = data.url;
        } else if (data?.free) {
          toast("Factura marcada como pagada", "success");
          await payments(root, { ...ctx, query: new URLSearchParams() });
        } else {
          throw new Error(data?.error ?? "No se pudo iniciar el pago");
        }
      } catch (error) {
        const message = String(error.message ?? "");
        toast(
          /failed to send|not found|404/i.test(message)
            ? "El pago en línea aún no está activado. Escríbenos para coordinarlo."
            : message,
          "error",
        );
        button.disabled = false;
        button.classList.remove("is-loading");
      }
    });
  });
}
