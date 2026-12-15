import { supabase } from "../lib/supabase.js";
import { ACADEMY } from "../config.js";
import { escapeHtml } from "../lib/format.js";
import { icon, toast } from "../lib/ui.js";

const MODES = ["login", "register", "recover", "new-password"];

function modeFromHash() {
  const hash = location.hash.replace(/^#\/?/, "");
  if (hash === "registro") return "register";
  if (hash === "recuperar") return "recover";
  if (hash === "nueva-clave") return "new-password";
  if (hash === "login") return "login";
  return null;
}

function tabs(mode) {
  return `
    <div class="auth-tabs" role="tablist" aria-label="Acceso">
      <button type="button" role="tab" aria-selected="${mode === "login"}" class="${mode === "login" ? "is-active" : ""}" data-auth-mode="login">Ingresar</button>
      <button type="button" role="tab" aria-selected="${mode === "register"}" class="${mode === "register" ? "is-active" : ""}" data-auth-mode="register">Crear cuenta</button>
    </div>`;
}

function errorBox() {
  return `<div class="form-error" id="auth-error" role="alert" hidden></div>`;
}

function loginForm() {
  return `
    <form class="form-grid" id="auth-form" novalidate>
      <div class="field">
        <label for="login-email">Correo electrónico</label>
        <input class="input" id="login-email" name="email" type="email" required autocomplete="email" placeholder="tu@correo.com">
      </div>
      <div class="field">
        <label for="login-password">Contraseña</label>
        <input class="input" id="login-password" name="password" type="password" required autocomplete="current-password" placeholder="••••••••">
      </div>
      ${errorBox()}
      <button class="btn btn-primary btn-block" type="submit">Ingresar ${icon("arrow-right", 16)}</button>
      <button class="link-btn" type="button" data-auth-mode="recover">¿Olvidaste tu contraseña?</button>
    </form>`;
}

function registerForm() {
  return `
    <form class="form-grid" id="auth-form" novalidate>
      <div class="field">
        <label for="register-name">Nombre completo</label>
        <input class="input" id="register-name" name="full_name" required maxlength="120" autocomplete="name" placeholder="Tu nombre">
      </div>
      <div class="field">
        <label for="register-email">Correo electrónico</label>
        <input class="input" id="register-email" name="email" type="email" required autocomplete="email" placeholder="tu@correo.com">
      </div>
      <div class="field">
        <label for="register-password">Contraseña</label>
        <input class="input" id="register-password" name="password" type="password" required minlength="8" autocomplete="new-password" placeholder="Mínimo 8 caracteres">
        <small class="field-hint">Mínimo 8 caracteres.</small>
      </div>
      ${errorBox()}
      <button class="btn btn-primary btn-block" type="submit">Crear mi cuenta ${icon("arrow-right", 16)}</button>
      <p class="auth-legal">Al registrarte aceptas ser contactado por la academia sobre tu proceso de aprendizaje.</p>
    </form>`;
}

function recoverForm() {
  return `
    <div class="auth-heading">
      <span class="eyebrow">Recuperar acceso</span>
      <h2>Restablece tu contraseña</h2>
      <p>Escribe tu correo y te enviaremos un enlace seguro.</p>
    </div>
    <form class="form-grid" id="auth-form" novalidate>
      <div class="field">
        <label for="recover-email">Correo electrónico</label>
        <input class="input" id="recover-email" name="email" type="email" required autocomplete="email" placeholder="tu@correo.com">
      </div>
      ${errorBox()}
      <button class="btn btn-primary btn-block" type="submit">Enviar enlace</button>
      <button class="link-btn" type="button" data-auth-mode="login">Volver a ingresar</button>
    </form>`;
}

function newPasswordForm() {
  return `
    <div class="auth-heading">
      <span class="eyebrow">Casi listo</span>
      <h2>Elige una nueva contraseña</h2>
    </div>
    <form class="form-grid" id="auth-form" novalidate>
      <div class="field">
        <label for="new-password">Nueva contraseña</label>
        <input class="input" id="new-password" name="password" type="password" required minlength="8" autocomplete="new-password" placeholder="Mínimo 8 caracteres">
      </div>
      <div class="field">
        <label for="new-password-2">Confirma la contraseña</label>
        <input class="input" id="new-password-2" name="confirm" type="password" required minlength="8" autocomplete="new-password" placeholder="Repite la contraseña">
      </div>
      ${errorBox()}
      <button class="btn btn-primary btn-block" type="submit">Guardar contraseña</button>
    </form>`;
}

function formFor(mode) {
  if (mode === "register") return registerForm();
  if (mode === "recover") return recoverForm();
  if (mode === "new-password") return newPasswordForm();
  return loginForm();
}

export function renderAuth(root, { mode = "login", message = "" } = {}) {
  mode = modeFromHash() ?? (MODES.includes(mode) ? mode : "login");
  root.hidden = false;

  root.innerHTML = `
    <div class="auth-shell">
      <section class="auth-visual" aria-label="LinguaBridge Academy">
        <a class="brand brand-light" href="index.html">
          <span class="brand-mark">lb</span>
          <span class="brand-name">LinguaBridge<span>Academy</span></span>
        </a>
        <div class="auth-visual-content">
          <span class="eyebrow">${escapeHtml(ACADEMY.tagline)}</span>
          <h1>Tu inglés, <em>paso a paso.</em></h1>
          <p>Clases en vivo, seguimiento real y una comunidad que te acompaña de A1 a C2.</p>
          <ul class="auth-points">
            <li>${icon("check-circle", 18)} Profesores certificados</li>
            <li>${icon("check-circle", 18)} Test de nivel gratuito</li>
            <li>${icon("check-circle", 18)} Certificados verificables</li>
          </ul>
        </div>
        <p class="auth-visual-foot">© ${new Date().getFullYear()} ${escapeHtml(ACADEMY.name)} · <a href="index.html">Volver al sitio</a></p>
      </section>

      <section class="auth-panel">
        <div class="auth-card">
          <a class="brand auth-brand-mobile" href="index.html">
            <span class="brand-mark">lb</span>
            <span class="brand-name">LinguaBridge<span>Academy</span></span>
          </a>
          ${mode === "recover" || mode === "new-password" ? "" : tabs(mode)}
          ${message ? `<div class="form-message">${escapeHtml(message)}</div>` : ""}
          <div class="auth-forms">${formFor(mode)}</div>
        </div>
      </section>
    </div>`;

  bind(root, mode);
}

function bind(root, mode) {
  root.querySelectorAll("[data-auth-mode]").forEach((button) => {
    button.addEventListener("click", () => {
      const next = button.dataset.authMode;
      const hash = next === "register" ? "#/registro" : next === "recover" ? "#/recuperar" : "#/login";
      history.replaceState(null, "", hash);
      renderAuth(root, { mode: next });
    });
  });

  const form = root.querySelector("#auth-form");
  if (!form) return;

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const submit = form.querySelector("button[type='submit']");
    const errorEl = root.querySelector("#auth-error");
    const fd = new FormData(form);
    const email = String(fd.get("email") ?? "").trim();
    const password = String(fd.get("password") ?? "");

    const showError = (text) => {
      if (errorEl) {
        errorEl.hidden = false;
        errorEl.textContent = text;
      }
      toast(text, "error");
    };

    if (submit) {
      submit.disabled = true;
      submit.classList.add("is-loading");
    }
    if (errorEl) errorEl.hidden = true;

    try {
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else if (mode === "register") {
        const fullName = String(fd.get("full_name") ?? "").trim();
        if (!fullName) throw new Error("Escribe tu nombre completo");
        if (password.length < 8) throw new Error("La contraseña debe tener al menos 8 caracteres");
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: fullName },
            emailRedirectTo: `${location.origin}${location.pathname}`,
          },
        });
        if (error) throw error;
        if (!data.session) {
          renderAuth(root, {
            mode: "login",
            message: "Cuenta creada. Revisa tu correo para confirmarla y luego ingresa.",
          });
        }
      } else if (mode === "recover") {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${location.origin}${location.pathname}#/nueva-clave`,
        });
        if (error) throw error;
        renderAuth(root, {
          mode: "login",
          message: "Si el correo existe, recibirás un enlace para restablecer tu contraseña.",
        });
      } else if (mode === "new-password") {
        if (password.length < 8) throw new Error("La contraseña debe tener al menos 8 caracteres");
        if (password !== String(fd.get("confirm") ?? "")) throw new Error("Las contraseñas no coinciden");
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        history.replaceState(null, "", "#/dashboard");
        location.reload();
      }
    } catch (error) {
      showError(error.message ?? "Ocurrió un error");
    } finally {
      if (submit) {
        submit.disabled = false;
        submit.classList.remove("is-loading");
      }
    }
  });
}
