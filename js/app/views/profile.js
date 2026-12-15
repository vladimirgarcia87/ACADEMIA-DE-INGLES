import { supabase } from "../../lib/supabase.js";
import { enablePush, pushSupported } from "../../lib/push.js";
import { date, escapeHtml, initials } from "../../lib/format.js";
import { badge, icon, pageHeader, toast } from "../../lib/ui.js";

const ROLE_LABEL = { admin: "Administrador", teacher: "Profesor", student: "Estudiante" };

export default async function profile(root, ctx) {
  const { data } = await supabase.from("profiles").select("*").eq("id", ctx.profile.id).single();
  const me = data ?? ctx.profile;

  root.innerHTML = `
    ${pageHeader("Mi perfil", "Tus datos, tu seguridad y tus notificaciones.")}
    <div class="grid-2">
      <article class="card profile-card">
        <div class="profile-avatar-row">
          <span class="avatar avatar-xl" id="avatar-preview">
            ${me.avatar_url ? `<img src="${escapeHtml(me.avatar_url)}" alt="">` : escapeHtml(initials(me.full_name))}
          </span>
          <div>
            <h2>${escapeHtml(me.full_name || "Estudiante")}</h2>
            <p class="muted">${escapeHtml(me.email)}</p>
            <div class="profile-chips">
              ${badge(ROLE_LABEL[me.role] ?? me.role, "info")}
              ${me.level ? badge(`Nivel ${me.level}`, "ok") : ""}
              ${badge(`Desde ${date(me.created_at)}`, "neutral")}
            </div>
          </div>
        </div>

        <label class="btn btn-sm btn-outline profile-upload">
          ${icon("upload", 14)} Cambiar foto
          <input type="file" id="avatar-input" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden>
        </label>
        <small class="field-hint">PNG, JPG, WebP o SVG · máximo 2 MB.</small>

        <form class="form-grid profile-form" id="profile-form">
          <div class="field">
            <label for="p-name">Nombre completo</label>
            <input class="input" id="p-name" name="full_name" required maxlength="120" value="${escapeHtml(me.full_name ?? "")}">
          </div>
          <div class="field">
            <label for="p-phone">Teléfono</label>
            <input class="input" id="p-phone" name="phone" type="tel" maxlength="40" value="${escapeHtml(me.phone ?? "")}" placeholder="+1 555 000 0000">
          </div>
          <div class="field field-full">
            <label for="p-bio">Sobre mí</label>
            <textarea class="input" id="p-bio" name="bio" rows="3" maxlength="500" placeholder="Cuéntanos qué te motiva a aprender inglés…">${escapeHtml(me.bio ?? "")}</textarea>
          </div>
          <button class="btn btn-primary" type="submit">Guardar cambios</button>
        </form>
      </article>

      <div class="stack">
        <article class="card">
          <div class="card-head"><h2>Seguridad</h2>${icon("lock", 18)}</div>
          <form class="form-grid" id="password-form">
            <div class="field">
              <label for="np">Nueva contraseña</label>
              <input class="input" id="np" name="password" type="password" required minlength="8" autocomplete="new-password">
            </div>
            <div class="field">
              <label for="np2">Confirmar contraseña</label>
              <input class="input" id="np2" name="confirm" type="password" required minlength="8" autocomplete="new-password">
            </div>
            <button class="btn btn-outline" type="submit">Actualizar contraseña</button>
          </form>
        </article>

        <article class="card">
          <div class="card-head"><h2>Notificaciones</h2>${icon("bell", 18)}</div>
          <p class="muted">Recibe avisos de tareas, mensajes y pagos incluso con la app cerrada.</p>
          ${pushSupported()
            ? `<button type="button" class="btn btn-outline" id="push-btn">${icon("bell", 15)} Activar notificaciones push</button>`
            : `<p class="field-hint">${icon("alert", 14)} Push no está disponible en este navegador o aún no se configuró la clave VAPID.</p>`}
        </article>

        <article class="card">
          <div class="card-head"><h2>Cuenta</h2>${icon("user", 18)}</div>
          <p class="muted">Sesión iniciada como <strong>${escapeHtml(me.email)}</strong>.</p>
          <button type="button" class="btn btn-danger-ghost" id="profile-logout">${icon("logout", 15)} Cerrar sesión</button>
        </article>
      </div>
    </div>`;

  root.querySelector("#profile-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const fd = new FormData(event.target);
    const button = event.target.querySelector("button");
    button.disabled = true;
    const { error } = await supabase.from("profiles").update({
      full_name: String(fd.get("full_name") ?? "").trim(),
      phone: fd.get("phone") ? String(fd.get("phone")) : null,
      bio: fd.get("bio") ? String(fd.get("bio")) : null,
    }).eq("id", ctx.profile.id);
    button.disabled = false;
    if (error) toast(error.message, "error");
    else {
      toast("Perfil actualizado", "success");
      await ctx.refreshProfile?.();
    }
  });

  root.querySelector("#avatar-input").addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      toast("La imagen no puede superar 2 MB", "error");
      event.target.value = "";
      return;
    }
    const ext = (file.name.split(".").pop() ?? "png").toLowerCase();
    const path = `${ctx.profile.id}/avatar-${Date.now()}.${ext}`;

    const { error } = await supabase.storage.from("avatars").upload(path, file, {
      upsert: true,
      contentType: file.type || "image/png",
    });
    if (error) {
      toast(error.message, "error");
      return;
    }

    const { data: pub } = supabase.storage.from("avatars").getPublicUrl(path);
    const { error: updateError } = await supabase.from("profiles")
      .update({ avatar_url: pub.publicUrl })
      .eq("id", ctx.profile.id);

    if (updateError) {
      toast(updateError.message, "error");
      return;
    }

    root.querySelector("#avatar-preview").innerHTML = `<img src="${escapeHtml(pub.publicUrl)}" alt="">`;
    toast("Foto actualizada", "success");
    await ctx.refreshProfile?.();
  });

  root.querySelector("#password-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const fd = new FormData(event.target);
    const password = String(fd.get("password") ?? "");
    if (password !== String(fd.get("confirm") ?? "")) {
      toast("Las contraseñas no coinciden", "error");
      return;
    }
    const { error } = await supabase.auth.updateUser({ password });
    if (error) toast(error.message, "error");
    else {
      toast("Contraseña actualizada", "success");
      event.target.reset();
    }
  });

  root.querySelector("#push-btn")?.addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await enablePush(ctx.profile.id);
      button.textContent = "Notificaciones activadas";
      toast("Notificaciones activadas", "success");
    } catch (error) {
      toast(error.message, "error");
      button.disabled = false;
    }
  });

  root.querySelector("#profile-logout").addEventListener("click", () => ctx.onLogout?.());
}
