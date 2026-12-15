import { ACADEMY } from "../config.js";
import { escapeHtml, initials } from "../lib/format.js";
import { icon } from "../lib/ui.js";
import { initNotifications } from "./notifications.js";

const NAV = {
  student: [
    { route: "/dashboard", label: "Panel", icon: "home" },
    { route: "/mis-cursos", label: "Mis cursos", icon: "book" },
    { route: "/horario", label: "Horario", icon: "calendar" },
    { route: "/tareas", label: "Tareas", icon: "clipboard" },
    { route: "/asistencia", label: "Asistencia", icon: "check-circle" },
    { route: "/pagos", label: "Pagos", icon: "card" },
    { route: "/certificados", label: "Certificados", icon: "award" },
    { route: "/mensajes", label: "Mensajes", icon: "chat" },
    { route: "/perfil", label: "Mi perfil", icon: "user" },
  ],
  teacher: [
    { route: "/dashboard", label: "Panel", icon: "home" },
    { route: "/mis-grupos", label: "Mis grupos", icon: "users" },
    { route: "/horario", label: "Horario", icon: "calendar" },
    { route: "/asistencia", label: "Asistencia", icon: "check-circle" },
    { route: "/tareas", label: "Tareas", icon: "clipboard" },
    { route: "/estudiantes", label: "Estudiantes", icon: "graduation" },
    { route: "/mensajes", label: "Mensajes", icon: "chat" },
    { route: "/perfil", label: "Mi perfil", icon: "user" },
  ],
  admin: [
    { route: "/dashboard", label: "Panel", icon: "home" },
    { route: "/admin/estudiantes", label: "Estudiantes", icon: "graduation" },
    { route: "/admin/profesores", label: "Profesores", icon: "users" },
    { route: "/admin/cursos", label: "Cursos", icon: "book" },
    { route: "/admin/grupos", label: "Grupos", icon: "calendar" },
    { route: "/admin/sesiones", label: "Sesiones", icon: "clock" },
    { route: "/admin/inscripciones", label: "Inscripciones", icon: "clipboard" },
    { route: "/admin/pagos", label: "Pagos", icon: "card" },
    { route: "/admin/test", label: "Test de nivel", icon: "spark" },
    { route: "/admin/certificados", label: "Certificados", icon: "award" },
    { route: "/admin/ajustes", label: "Ajustes", icon: "settings" },
    { route: "/perfil", label: "Mi perfil", icon: "user" },
  ],
};

const ROLE_LABEL = { admin: "Administrador", teacher: "Profesor", student: "Estudiante" };

export function renderShell(root, ctx) {
  const { profile } = ctx;
  const nav = NAV[profile.role] ?? NAV.student;
  const role = ROLE_LABEL[profile.role] ?? "Usuario";

  root.innerHTML = `
    <a class="skip-link" href="#main-content">Saltar al contenido</a>
    <div class="app-shell">
      <aside class="sidebar" id="sidebar" aria-label="Navegación principal">
        <a class="brand brand-light" href="#/dashboard">
          <span class="brand-mark">lb</span>
          <span class="brand-name">LinguaBridge<span>Academy</span></span>
        </a>

        <nav class="side-nav">
          <p class="side-label">Menú</p>
          ${nav.map((item) => `
            <a class="side-link" href="#${item.route}" data-route="${item.route}">
              ${icon(item.icon, 19)}<span>${escapeHtml(item.label)}</span>
            </a>`).join("")}
        </nav>

        <div class="sidebar-foot">
          <a class="sidebar-user" href="#/perfil">
            <span class="avatar">${profile.avatar_url ? `<img src="${escapeHtml(profile.avatar_url)}" alt="">` : escapeHtml(initials(profile.full_name))}</span>
            <span class="sidebar-user-text">
              <strong>${escapeHtml(profile.full_name || "Usuario")}</strong>
              <span>${escapeHtml(role)}${profile.level ? ` · ${escapeHtml(profile.level)}` : ""}</span>
            </span>
          </a>
          <button type="button" class="side-link side-logout" id="logout-btn">
            ${icon("logout", 18)}<span>Salir</span>
          </button>
        </div>
      </aside>

      <div class="sidebar-overlay" id="sidebar-overlay" hidden></div>

      <div class="app-main">
        <header class="topbar">
          <button type="button" class="icon-btn mobile-only" id="menu-toggle" aria-label="Abrir menú" aria-expanded="false">
            ${icon("menu")}
          </button>
          <div class="topbar-title">
            <span class="topbar-kicker" id="page-title">Panel</span>
          </div>
          <div class="topbar-actions">
            <a class="icon-btn desktop-only" href="index.html" title="Ir al sitio" aria-label="Ir al sitio">${icon("globe")}</a>
            <button type="button" class="icon-btn notif-btn" id="notif-btn" aria-label="Notificaciones" aria-expanded="false">
              ${icon("bell")}
              <span class="notif-dot" id="notif-dot" hidden></span>
            </button>
            <a class="avatar topbar-avatar" href="#/perfil" aria-label="Mi perfil">
              ${profile.avatar_url ? `<img src="${escapeHtml(profile.avatar_url)}" alt="">` : escapeHtml(initials(profile.full_name))}
            </a>
          </div>
        </header>

        <main id="main-content" class="page" tabindex="-1"></main>

        <footer class="app-footer">
          <span>${escapeHtml(ACADEMY.name)}</span>
          <span>Tu puente al inglés</span>
        </footer>
      </div>

      <div class="notif-panel" id="notif-panel" hidden aria-label="Notificaciones"></div>
    </div>`;

  const body = document.body;
  const menu = root.querySelector("#menu-toggle");
  const overlay = root.querySelector("#sidebar-overlay");

  const closeNav = () => {
    body.classList.remove("nav-open");
    menu?.setAttribute("aria-expanded", "false");
    if (overlay) overlay.hidden = true;
  };

  menu?.addEventListener("click", () => {
    const open = body.classList.toggle("nav-open");
    menu.setAttribute("aria-expanded", String(open));
    if (overlay) overlay.hidden = !open;
  });
  overlay?.addEventListener("click", closeNav);
  root.querySelectorAll(".side-link[data-route]").forEach((link) => link.addEventListener("click", closeNav));

  root.querySelector("#logout-btn")?.addEventListener("click", () => ctx.onLogout?.());

  const destroyNotifications = initNotifications({ root, profile });

  return {
    outlet: root.querySelector("#main-content"),
    destroy: () => destroyNotifications?.(),
  };
}
