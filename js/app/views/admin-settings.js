import { supabase } from "../../lib/supabase.js";
import { createCrud } from "../../lib/crud.js";
import { escapeHtml, money } from "../../lib/format.js";
import { badge, icon, pageHeader, toast } from "../../lib/ui.js";

const CURRENCIES = ["USD", "EUR", "MXN", "COP", "PEN", "CLP", "ARS"];

export default async function adminSettings(root, ctx) {
  const { data: settings, error } = await supabase.from("settings").select("*").eq("id", 1).single();
  if (error) throw error;

  root.innerHTML = `
    ${pageHeader("Ajustes", "Datos de la academia, planes e integraciones.")}
    <div class="grid-2">
      <article class="card">
        <div class="card-head"><h2>Datos de la academia</h2>${icon("settings", 18)}</div>
        <form class="form-grid" id="settings-form">
          <div class="field">
            <label for="s-name">Nombre</label>
            <input class="input" id="s-name" name="academy_name" required maxlength="120" value="${escapeHtml(settings.academy_name ?? "")}">
          </div>
          <div class="field">
            <label for="s-tagline">Lema</label>
            <input class="input" id="s-tagline" name="tagline" maxlength="160" value="${escapeHtml(settings.tagline ?? "")}">
          </div>
          <div class="field">
            <label for="s-email">Correo</label>
            <input class="input" id="s-email" name="email" type="email" value="${escapeHtml(settings.email ?? "")}">
          </div>
          <div class="field">
            <label for="s-phone">Teléfono</label>
            <input class="input" id="s-phone" name="phone" type="tel" value="${escapeHtml(settings.phone ?? "")}">
          </div>
          <div class="field">
            <label for="s-whatsapp">WhatsApp</label>
            <input class="input" id="s-whatsapp" name="whatsapp" value="${escapeHtml(settings.whatsapp ?? "")}">
          </div>
          <div class="field">
            <label for="s-currency">Moneda</label>
            <select class="input" id="s-currency" name="currency">
              ${CURRENCIES.map((currency) => `<option value="${currency}" ${settings.currency === currency ? "selected" : ""}>${currency}</option>`).join("")}
            </select>
          </div>
          <div class="field field-full">
            <label for="s-address">Dirección</label>
            <input class="input" id="s-address" name="address" value="${escapeHtml(settings.address ?? "")}">
          </div>
          <div class="field field-full toggles-row">
            <label class="switch"><input type="checkbox" name="placement_test_enabled" ${settings.placement_test_enabled ? "checked" : ""}><span class="switch-track"></span><span>Test de nivel visible en la landing</span></label>
            <label class="switch"><input type="checkbox" name="enrollment_open" ${settings.enrollment_open ? "checked" : ""}><span class="switch-track"></span><span>Inscripciones abiertas</span></label>
          </div>
          <button class="btn btn-primary" type="submit">${icon("check", 15)} Guardar cambios</button>
        </form>
      </article>

      <article class="card">
        <div class="card-head"><h2>Integraciones</h2>${icon("spark", 18)}</div>
        <ul class="integration-list">
          <li><span class="integration-icon">${icon("card", 17)}</span><div><strong>Stripe</strong><p class="muted">Cobra en línea desde la factura. Configura <code>STRIPE_SECRET_KEY</code>, <code>STRIPE_WEBHOOK_SECRET</code> y <code>APP_URL</code> como secrets de Supabase.</p></div>${badge("Preparado", "info")}</li>
          <li><span class="integration-icon">${icon("bell", 17)}</span><div><strong>Notificaciones push</strong><p class="muted">Genera claves VAPID, pega la pública en <code>js/config.js</code> y despliega <code>send-push</code>.</p></div>${badge("Opcional", "neutral")}</li>
          <li><span class="integration-icon">${icon("globe", 17)}</span><div><strong>Hosting</strong><p class="muted">Sitio estático en Vercel, base de datos y funciones en Supabase.</p></div>${badge("Vercel", "ok")}</li>
        </ul>
      </article>
    </div>

    <div id="plans-crud"></div>`;

  root.querySelector("#settings-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.target;
    const button = form.querySelector("button[type='submit']");
    const fd = new FormData(form);
    button.disabled = true;

    const { error: saveError } = await supabase.from("settings").update({
      academy_name: String(fd.get("academy_name") ?? "").trim(),
      tagline: fd.get("tagline") ? String(fd.get("tagline")) : null,
      email: fd.get("email") ? String(fd.get("email")) : null,
      phone: fd.get("phone") ? String(fd.get("phone")) : null,
      whatsapp: fd.get("whatsapp") ? String(fd.get("whatsapp")) : null,
      address: fd.get("address") ? String(fd.get("address")) : null,
      currency: String(fd.get("currency") ?? "USD"),
      placement_test_enabled: form.querySelector("[name='placement_test_enabled']").checked,
      enrollment_open: form.querySelector("[name='enrollment_open']").checked,
    }).eq("id", 1);

    button.disabled = false;
    if (saveError) toast(saveError.message, "error");
    else toast("Configuración guardada", "success");
  });

  createCrud(root.querySelector("#plans-crud"), ctx, {
    table: "plans",
    title: "Planes",
    subtitle: "Precios que puedes ofrecer a tus alumnos.",
    select: "*",
    order: { column: "price_cents", ascending: true },
    columns: [
      { key: "name", label: "Plan", render: (row) => `<strong>${escapeHtml(row.name)}</strong><br><small class="muted">${escapeHtml(row.description ?? "")}</small>` },
      { key: "price_cents", label: "Precio", render: (row) => `${money(row.price_cents)} / ${row.interval === "monthly" ? "mes" : "curso"}` },
      { key: "is_active", label: "Estado", render: (row) => badge(row.is_active ? "Activo" : "Inactivo", row.is_active ? "ok" : "neutral") },
    ],
    fields: [
      { key: "name", label: "Nombre", required: true },
      { key: "description", label: "Descripción", type: "textarea", rows: 2, full: true },
      { key: "price_cents", label: "Precio", type: "money", required: true },
      {
        key: "interval", label: "Periodicidad", type: "select", default: "monthly",
        options: [{ value: "monthly", label: "Mensual" }, { value: "course", label: "Por curso" }],
      },
      { key: "stripe_price_id", label: "Stripe Price ID", placeholder: "price_…" },
      { key: "features", label: "Beneficios", type: "textarea", rows: 4, full: true, hint: "Uno por línea.", formatValue: (value) => (Array.isArray(value) ? value.join("\n") : "") },
      { key: "is_active", label: "Plan activo", type: "checkbox", default: true },
    ],
    canCreate: true,
    canEdit: true,
    canDelete: true,
    createLabel: "Nuevo plan",
    singular: "plan",
    emptyTitle: "Sin planes",
    emptyText: "Crea un plan para ofrecerlo a tus alumnos.",
    emptyIcon: "card",
    onSave: async (payload, row) => {
      const features = String(payload.features ?? "")
        .split("\n").map((line) => line.trim()).filter(Boolean);
      const data = { ...payload, features };
      if (row) {
        const { error: updateError } = await supabase.from("plans").update(data).eq("id", row.id);
        if (updateError) throw updateError;
      } else {
        const { error: insertError } = await supabase.from("plans").insert(data);
        if (insertError) throw insertError;
      }
    },
  });
}
