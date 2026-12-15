import { supabase } from "../../lib/supabase.js";
import { LEVELS } from "../../config.js";
import { createCrud } from "../../lib/crud.js";
import { escapeHtml, money } from "../../lib/format.js";
import { badge, confirmDialog, icon, openModal, toast } from "../../lib/ui.js";

export default async function adminCourses(root, ctx) {
  createCrud(root, ctx, {
    table: "courses",
    title: "Cursos",
    subtitle: "Catálogo, precios y contenido de cada nivel.",
    select: "*",
    searchColumns: ["title", "slug"],
    order: { column: "level", ascending: true },
    searchPlaceholder: "Buscar curso…",
    columns: [
      {
        key: "title",
        label: "Curso",
        render: (row) => `
          <div class="table-user">
            <span class="level-chip level-${escapeHtml(row.level)}">${escapeHtml(row.level)}</span>
            <span><strong>${escapeHtml(row.title)}</strong><small>${escapeHtml(row.subtitle ?? row.slug)}</small></span>
          </div>`,
      },
      { key: "price_cents", label: "Precio", render: (row) => money(row.price_cents) },
      { key: "duration_weeks", label: "Duración", render: (row) => `${row.duration_weeks} sem · ${row.hours_per_week} h/sem` },
      { key: "is_active", label: "Estado", render: (row) => badge(row.is_active ? "Publicado" : "Borrador", row.is_active ? "ok" : "neutral") },
    ],
    fields: [
      { key: "title", label: "Título", required: true },
      { key: "slug", label: "Slug (URL)", required: true, hint: "minúsculas, sin espacios. Ej: ingles-a1-starter" },
      {
        key: "level", label: "Nivel", type: "select", required: true,
        options: LEVELS.map((level) => ({ value: level, label: level })),
      },
      { key: "subtitle", label: "Subtítulo" },
      { key: "description", label: "Descripción", type: "textarea", rows: 4, full: true },
      { key: "price_cents", label: "Precio", type: "money", required: true, default: 0 },
      { key: "duration_weeks", label: "Semanas", type: "number", min: 1, default: 12 },
      { key: "hours_per_week", label: "Horas por semana", type: "number", step: "0.5", min: 0.5, default: 4 },
      { key: "is_active", label: "Curso publicado", type: "checkbox", default: true },
    ],
    canCreate: true,
    canEdit: true,
    canDelete: true,
    createLabel: "Nuevo curso",
    singular: "curso",
    emptyTitle: "Sin cursos",
    emptyText: "Crea tu primer curso para empezar.",
    emptyIcon: "book",
    rowActions: [
      {
        label: "Contenido",
        icon: "book",
        onClick: (row) => {
          openContentManager(row);
          return false;
        },
      },
    ],
  });
}

function openContentManager(course) {
  const modal = openModal({
    title: `Contenido · ${course.title}`,
    size: "lg",
    body: `<div class="content-manager"></div>`,
    actions: [{ label: "Cerrar" }],
  });

  const wrap = modal.body.querySelector(".content-manager");

  const nextPosition = async (table, column, value) => {
    const { data } = await supabase.from(table).select("position").eq(column, value).order("position", { ascending: false }).limit(1);
    return (data?.[0]?.position ?? 0) + 1;
  };

  const render = async () => {
    wrap.innerHTML = `<div class="loading-state"><span class="spinner"></span><p>Cargando contenido…</p></div>`;

    const { data: modules, error } = await supabase
      .from("modules").select("*, lessons(*)").eq("course_id", course.id).order("position");

    if (error) {
      wrap.innerHTML = `<p class="muted">${escapeHtml(error.message)}</p>`;
      return;
    }

    (modules ?? []).forEach((module) => module.lessons.sort((a, b) => a.position - b.position));

    wrap.innerHTML = `
      <div class="content-modules">
        ${(modules ?? []).length ? modules.map((module) => `
          <section class="content-module" data-module="${module.id}">
            <header>
              <div><strong>M${module.position} · ${escapeHtml(module.title)}</strong><small>${module.lessons.length} lecciones</small></div>
              <button type="button" class="icon-btn icon-danger" data-del-module="${module.id}" aria-label="Eliminar módulo">${icon("trash", 15)}</button>
            </header>
            <ul class="content-lessons">
              ${module.lessons.length ? module.lessons.map((lesson) => `
                <li>
                  <span>${escapeHtml(lesson.title)}</span>
                  <small>${lesson.duration_min} min</small>
                  <button type="button" class="icon-btn icon-danger" data-del-lesson="${lesson.id}" aria-label="Eliminar lección">${icon("trash", 14)}</button>
                </li>`).join("") : `<li class="muted">Sin lecciones</li>`}
            </ul>
            <form class="content-add" data-add-lesson="${module.id}">
              <input class="input" name="title" placeholder="Nueva lección" required maxlength="120">
              <input class="input input-min" name="duration" type="number" min="0" max="600" value="45" aria-label="Minutos">
              <button type="submit" class="btn btn-xs btn-outline" aria-label="Añadir lección">${icon("plus", 13)}</button>
            </form>
          </section>`).join("") : `<p class="muted">Aún no hay módulos en este curso.</p>`}
      </div>
      <form class="content-add content-add-module" data-add-module>
        <input class="input" name="title" placeholder="Nuevo módulo" required maxlength="120">
        <button type="submit" class="btn btn-sm btn-primary">${icon("plus", 14)} Añadir módulo</button>
      </form>`;

    wrap.querySelectorAll("[data-del-module]").forEach((button) => {
      button.addEventListener("click", async () => {
        const ok = await confirmDialog({
          title: "Eliminar módulo",
          message: "Se eliminarán también sus lecciones. ¿Continuar?",
          confirmLabel: "Eliminar",
          danger: true,
        });
        if (!ok) return;
        const { error: delError } = await supabase.from("modules").delete().eq("id", button.dataset.delModule);
        if (delError) toast(delError.message, "error");
        else { toast("Módulo eliminado", "success"); render(); }
      });
    });

    wrap.querySelectorAll("[data-del-lesson]").forEach((button) => {
      button.addEventListener("click", async () => {
        const { error: delError } = await supabase.from("lessons").delete().eq("id", button.dataset.delLesson);
        if (delError) toast(delError.message, "error");
        else { toast("Lección eliminada", "success"); render(); }
      });
    });

    wrap.querySelectorAll("[data-add-lesson]").forEach((form) => {
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        const fd = new FormData(form);
        const position = await nextPosition("lessons", "module_id", form.dataset.addLesson);
        const { error: insertError } = await supabase.from("lessons").insert({
          module_id: form.dataset.addLesson,
          title: String(fd.get("title") ?? "").trim(),
          duration_min: Number(fd.get("duration")) || 45,
          position,
        });
        if (insertError) toast(insertError.message, "error");
        else render();
      });
    });

    wrap.querySelector("[data-add-module]").addEventListener("submit", async (event) => {
      event.preventDefault();
      const fd = new FormData(event.target);
      const position = await nextPosition("modules", "course_id", course.id);
      const { error: insertError } = await supabase.from("modules").insert({
        course_id: course.id,
        title: String(fd.get("title") ?? "").trim(),
        position,
      });
      if (insertError) toast(insertError.message, "error");
      else render();
    });
  };

  render();
}
