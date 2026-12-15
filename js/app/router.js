import { errorState, loadingState, toast } from "../lib/ui.js";

import dashboard from "./views/dashboard.js";
import courses from "./views/courses.js";
import schedule from "./views/schedule.js";
import attendance from "./views/attendance.js";
import assignments from "./views/assignments.js";
import payments from "./views/payments.js";
import messages from "./views/messages.js";
import certificates from "./views/certificates.js";
import profile from "./views/profile.js";
import teacherGroups from "./views/teacher-groups.js";
import teacherStudents from "./views/teacher-students.js";
import adminUsers from "./views/admin-users.js";
import adminCourses from "./views/admin-courses.js";
import adminGroups from "./views/admin-groups.js";
import adminSessions from "./views/admin-sessions.js";
import adminEnrollments from "./views/admin-enrollments.js";
import adminPayments from "./views/admin-payments.js";
import adminPlacement from "./views/admin-placement.js";
import adminCertificates from "./views/admin-certificates.js";
import adminSettings from "./views/admin-settings.js";

const ALL = ["student", "teacher", "admin"];

const ROUTES = [
  { path: "/dashboard", title: "Panel", roles: ALL, view: dashboard },
  { path: "/mis-cursos", title: "Mis cursos", roles: ["student"], view: courses },
  { path: "/mis-grupos", title: "Mis grupos", roles: ["teacher"], view: teacherGroups },
  { path: "/horario", title: "Horario", roles: ["student", "teacher"], view: schedule },
  { path: "/tareas", title: "Tareas", roles: ["student", "teacher"], view: assignments },
  { path: "/asistencia", title: "Asistencia", roles: ["student", "teacher", "admin"], view: attendance },
  { path: "/estudiantes", title: "Estudiantes", roles: ["teacher"], view: teacherStudents },
  { path: "/pagos", title: "Pagos", roles: ["student"], view: payments },
  { path: "/certificados", title: "Certificados", roles: ["student"], view: certificates },
  { path: "/mensajes", title: "Mensajes", roles: ["student", "teacher", "admin"], view: messages },
  { path: "/perfil", title: "Mi perfil", roles: ALL, view: profile },
  { path: "/admin/estudiantes", title: "Estudiantes", roles: ["admin"], view: adminUsers, meta: { role: "student" } },
  { path: "/admin/profesores", title: "Profesores", roles: ["admin"], view: adminUsers, meta: { role: "teacher" } },
  { path: "/admin/cursos", title: "Cursos", roles: ["admin"], view: adminCourses },
  { path: "/admin/grupos", title: "Grupos", roles: ["admin"], view: adminGroups },
  { path: "/admin/sesiones", title: "Sesiones", roles: ["admin"], view: adminSessions },
  { path: "/admin/inscripciones", title: "Inscripciones", roles: ["admin"], view: adminEnrollments },
  { path: "/admin/pagos", title: "Pagos", roles: ["admin"], view: adminPayments },
  { path: "/admin/test", title: "Test de nivel", roles: ["admin"], view: adminPlacement },
  { path: "/admin/certificados", title: "Certificados", roles: ["admin"], view: adminCertificates },
  { path: "/admin/ajustes", title: "Ajustes", roles: ["admin"], view: adminSettings },
];

export function createRouter(ctx) {
  const outlet = ctx.outlet;
  let cleanup = null;

  const render = async () => {
    const raw = location.hash.replace(/^#/, "") || "/dashboard";
    const [path, queryString] = raw.split("?");
    const query = new URLSearchParams(queryString ?? "");

    let route = ROUTES.find((item) => item.path === path);

    if (!route) {
      history.replaceState(null, "", "#/dashboard");
      route = ROUTES[0];
    } else if (!route.roles.includes(ctx.profile.role)) {
      toast("No tienes acceso a esa sección", "error");
      history.replaceState(null, "", "#/dashboard");
      route = ROUTES[0];
    }

    if (cleanup) {
      try { cleanup(); } catch { /* noop */ }
      cleanup = null;
    }

    document.title = `${route.title} · LinguaBridge Academy`;
    const kicker = document.getElementById("page-title");
    if (kicker) kicker.textContent = route.title;
    document.querySelectorAll("[data-route]").forEach((link) => {
      link.classList.toggle("is-active", link.dataset.route === route.path);
    });
    document.body.classList.remove("nav-open");

    outlet.innerHTML = loadingState();
    const viewCtx = {
      ...ctx,
      query,
      meta: route.meta ?? {},
      route: route.path,
      navigate: (to) => { location.hash = `#${to}`; },
      registerCleanup: (fn) => { cleanup = fn; },
    };

    try {
      await route.view(outlet, viewCtx);
      outlet.focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: "auto" });
    } catch (error) {
      console.error(error);
      outlet.innerHTML = errorState(error.message ?? "No se pudo cargar la vista.");
    }
  };

  window.addEventListener("hashchange", render);
  render();

  return {
    render,
    destroy: () => {
      window.removeEventListener("hashchange", render);
      if (cleanup) cleanup();
      cleanup = null;
    },
  };
}
