import { supabase } from "../../lib/supabase.js";
import { LEVELS } from "../../config.js";
import { createCrud } from "../../lib/crud.js";
import { date, escapeHtml, initials } from "../../lib/format.js";
import { badge, openModal, toast } from "../../lib/ui.js";

export default async function adminUsers(root, ctx) {
  const role = ctx.meta.role ?? "student";
  const isTeacher = role === "teacher";

  createCrud(root, ctx, {
    table: "profiles",
    title: isTeacher ? "Profesores" : "Estudiantes",
    subtitle: isTeacher
      ? "Equipo docente de la academia. Crea cuentas y ajusta su perfil."
      : "Alumnos registrados. Crea cuentas, asigna nivel y controla su acceso.",
    select: "*",
    baseFilter: { column: "role", value: role },
    searchColumns: ["full_name", "email", "phone"],
    order: { column: "created_at", ascending: false },
    searchPlaceholder: "Buscar por nombre, correo o teléfono…",
    columns: [
      {
        key: "full_name",
        label: "Nombre",
        render: (row) => `
          <div class="table-user">
            <span class="avatar avatar-sm">${row.avatar_url ? `<img src="${escapeHtml(row.avatar_url)}" alt="">` : escapeHtml(initials(row.full_name))}</span>
            <span><strong>${escapeHtml(row.full_name || "Sin nombre")}</strong><small>${escapeHtml(row.email)}</small></span>
          </div>`,
      },
      { key: "level", label: "Nivel", render: (row) => (row.level ? badge(row.level, "info") : "—") },
      { key: "phone", label: "Teléfono", render: (row) => escapeHtml(row.phone ?? "—") },
      { key: "is_active", label: "Acceso", render: (row) => badge(row.is_active ? "Activo" : "Inactivo", row.is_active ? "ok" : "neutral") },
      { key: "created_at", label: "Alta", render: (row) => date(row.created_at) },
    ],
    fields: [
      { key: "full_name", label: "Nombre completo", required: true },
      { key: "phone", label: "Teléfono" },
      {
        key: "level",
        label: "Nivel",
        type: "select",
        placeholder: "Sin nivel asignado",
        options: LEVELS.map((level) => ({ value: level, label: level })),
      },
      { key: "is_active", label: "Cuenta activa", type: "checkbox", default: true },
    ],
    canCreate: true,
    createLabel: isTeacher ? "Nuevo profesor" : "Nuevo estudiante",
    customCreate: (viewCtx, reload) => openCreateUser(viewCtx, reload, role),
    canDelete: false,
    emptyTitle: isTeacher ? "Sin profesores" : "Sin estudiantes",
    emptyText: "Crea la primera cuenta con el botón de arriba.",
    emptyIcon: "graduation",
  });
}

function openCreateUser(ctx, reload, role) {
  const form = document.createElement("form");
  form.className = "form-grid";
  form.innerHTML = `
    <div class="field field-full">
      <label for="cu-name">Nombre completo</label>
      <input class="input" id="cu-name" name="full_name" required maxlength="120" placeholder="Nombre y apellidos">
    </div>
    <div class="field">
      <label for="cu-email">Correo</label>
      <input class="input" id="cu-email" name="email" type="email" required autocomplete="off" placeholder="persona@correo.com">
    </div>
    <div class="field">
      <label for="cu-phone">Teléfono</label>
      <input class="input" id="cu-phone" name="phone" type="tel" maxlength="40" placeholder="+1 555 000 0000">
    </div>
    <div class="field">
      <label for="cu-password">Contraseña temporal</label>
      <input class="input" id="cu-password" name="password" type="password" required minlength="8" autocomplete="new-password" placeholder="Mínimo 8 caracteres">
    </div>
    <div class="field">
      <label for="cu-level">Nivel</label>
      <select class="input" id="cu-level" name="level">
        <option value="">Sin nivel</option>
        ${LEVELS.map((level) => `<option value="${level}">${level}</option>`).join("")}
      </select>
    </div>
    <p class="field-hint field-full">La cuenta se crea confirmada. Comparte la contraseña temporal y pide cambiarla al ingresar.</p>`;

  openModal({
    title: role === "teacher" ? "Nuevo profesor" : "Nuevo estudiante",
    body: form,
    actions: [
      { label: "Cancelar" },
      {
        label: `Crear ${role === "teacher" ? "profesor" : "estudiante"}`,
        variant: "btn-primary",
        onClick: async () => {
          if (!form.reportValidity()) return false;
          const fd = new FormData(form);

          const { data, error } = await supabase.functions.invoke("create-user", {
            body: {
              full_name: String(fd.get("full_name") ?? "").trim(),
              email: String(fd.get("email") ?? "").trim(),
              password: String(fd.get("password") ?? ""),
              phone: fd.get("phone") ? String(fd.get("phone")) : null,
              level: fd.get("level") ? String(fd.get("level")) : null,
              role,
            },
          });

          if (error) {
            toast("No se pudo crear la cuenta. ¿Desplegaste la Edge Function create-user?", "error");
            return false;
          }
          if (data?.error) {
            toast(data.error, "error");
            return false;
          }

          toast("Cuenta creada", "success");
          await reload();
        },
      },
    ],
  });
}
