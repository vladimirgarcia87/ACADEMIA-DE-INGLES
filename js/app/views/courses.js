import { supabase } from "../../lib/supabase.js";
import { LEVEL_INFO } from "../../config.js";
import { escapeHtml, percentage } from "../../lib/format.js";
import { emptyState, icon, pageHeader } from "../../lib/ui.js";

export default async function courses(root, ctx) {
  if (ctx.profile.role === "teacher") return teacherCourses(root, ctx);
  return studentCourses(root, ctx);
}

async function courseContent(courseId) {
  const [{ data: modules }, { data: materials }] = await Promise.all([
    supabase.from("modules").select("*, lessons(*)").eq("course_id", courseId).order("position"),
    supabase.from("materials").select("*").eq("course_id", courseId).order("created_at"),
  ]);

  const ordered = (modules ?? []).map((module) => ({
    ...module,
    lessons: [...(module.lessons ?? [])].sort((a, b) => a.position - b.position),
  }));
  return { modules: ordered, materials: materials ?? [] };
}

function materialsBlock(materials) {
  if (!materials.length) return "";
  return `
    <div class="materials-block">
      <h3>${icon("file", 16)} Materiales del curso</h3>
      <ul class="list-clean">
        ${materials.map((item) => `
          <li class="list-row">
            <span class="list-icon">${icon(item.type === "video" ? "video" : item.type === "audio" ? "play" : "file", 16)}</span>
            <span class="list-main"><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.type.toUpperCase())}</small></span>
            <a class="btn btn-xs btn-outline" href="${escapeHtml(item.file_url)}" target="_blank" rel="noopener">Abrir ${icon("external", 12)}</a>
          </li>`).join("")}
      </ul>
    </div>`;
}

function modulesBlock(modules, { editable, progressSet }) {
  if (!modules.length) return emptyState({ title: "Contenido en preparación", text: "Tu profesor publicará módulos y lecciones pronto.", icon: "book" });

  return modules.map((module, index) => `
    <details class="module" ${index === 0 ? "open" : ""}>
      <summary>
        <span class="module-title"><strong>${escapeHtml(module.title)}</strong><small>${escapeHtml(module.description ?? "")}</small></span>
        <span class="module-count">${module.lessons.length} lecciones ${icon("chevron-down", 16)}</span>
      </summary>
      <div class="lessons">
        ${module.lessons.map((lesson) => {
          const done = progressSet?.has(lesson.id);
          return editable ? `
            <label class="lesson-row ${done ? "is-done" : ""}">
              <input type="checkbox" data-lesson="${lesson.id}" ${done ? "checked" : ""}>
              <span class="lesson-check">${icon("check", 13)}</span>
              <span class="lesson-main"><strong>${escapeHtml(lesson.title)}</strong><small>${lesson.duration_min} min · ${escapeHtml(lesson.description ?? "")}</small></span>
            </label>` : `
            <div class="lesson-row">
              <span class="lesson-check">${icon(lesson.is_preview ? "play" : "book", 13)}</span>
              <span class="lesson-main"><strong>${escapeHtml(lesson.title)}</strong><small>${lesson.duration_min} min · ${escapeHtml(lesson.description ?? "")}</small></span>
            </div>`;
        }).join("")}
      </div>
    </details>`).join("");
}

async function studentCourses(root, ctx) {
  const uid = ctx.profile.id;

  const { data: enrollments, error } = await supabase
    .from("enrollments")
    .select("id,status,group:groups(id,name,teacher:profiles(full_name),course:courses(id,title,subtitle,level,duration_weeks,hours_per_week))")
    .eq("student_id", uid)
    .in("status", ["active", "completed"])
    .order("enrolled_at", { ascending: false });

  if (error) throw error;

  const seen = new Set();
  const items = (enrollments ?? []).filter((item) => {
    const id = item.group?.course?.id;
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });

  const { data: progress } = await supabase.from("lesson_progress").select("lesson_id").eq("student_id", uid);
  const progressSet = new Set((progress ?? []).map((item) => item.lesson_id));

  const panels = [];
  for (const enrollment of items) {
    const course = enrollment.group.course;
    const { modules, materials } = await courseContent(course.id);
    const lessons = modules.flatMap((module) => module.lessons);
    const done = lessons.filter((lesson) => progressSet.has(lesson.id)).length;
    const pct = percentage(done, lessons.length);

    panels.push(`
      <article class="card course-panel level-${escapeHtml(course.level)}" data-course="${course.id}">
        <header class="course-panel-head">
          <div>
            <span class="level-chip">${escapeHtml(course.level)}</span>
            <h2>${escapeHtml(course.title)}</h2>
            <p>${escapeHtml(course.subtitle ?? "")}</p>
          </div>
          <div class="course-progress">
            <strong data-progress-label>${done}/${lessons.length}</strong>
            <div class="progress"><span class="course-progress-fill" style="width:${pct}%"></span></div>
          </div>
        </header>
        <div class="course-panel-meta">
          <span>${icon("users", 14)} ${escapeHtml(enrollment.group.name ?? "")}</span>
          <span>${icon("user", 14)} ${escapeHtml(enrollment.group.teacher?.full_name ?? "Profesor por asignar")}</span>
          <span>${icon("clock", 14)} ${course.duration_weeks} semanas · ${course.hours_per_week} h/semana</span>
          <span>${icon("graduation", 14)} ${escapeHtml(LEVEL_INFO[course.level]?.label ?? "")}</span>
        </div>
        <div class="course-modules">
          ${modulesBlock(modules, { editable: enrollment.status === "active", progressSet })}
        </div>
        ${materialsBlock(materials)}
      </article>`);
  }

  root.innerHTML = `
    ${pageHeader("Mis cursos", "Tu contenido, tus módulos y tu progreso.")}
    ${items.length ? `<div class="stack">${panels.join("")}</div>` : emptyState({
      title: "Aún no estás inscrito en un curso",
      text: "Cuando el equipo de la academia apruebe tu inscripción verás aquí tus módulos y lecciones.",
      action: `<a class="btn btn-primary" href="index.html#cursos">Explorar cursos ${icon("arrow-right", 16)}</a>`,
      icon: "book",
    })}`;

  root.querySelector(".stack")?.addEventListener("change", async (event) => {
    const input = event.target.closest("input[data-lesson]");
    if (!input) return;
    const lessonId = input.dataset.lesson;
    const card = input.closest("[data-course]");

    input.disabled = true;
    const { error: saveError } = input.checked
      ? await supabase.from("lesson_progress").insert({ student_id: uid, lesson_id: lessonId })
      : await supabase.from("lesson_progress").delete().eq("student_id", uid).eq("lesson_id", lessonId);
    input.disabled = false;

    if (saveError) {
      input.checked = !input.checked;
      return;
    }

    input.closest(".lesson-row")?.classList.toggle("is-done", input.checked);

    if (card) {
      const boxes = [...card.querySelectorAll("input[data-lesson]")];
      const done = boxes.filter((box) => box.checked).length;
      const pct = percentage(done, boxes.length);
      card.querySelector("[data-progress-label]").textContent = `${done}/${boxes.length}`;
      card.querySelector(".course-progress-fill").style.width = `${pct}%`;
    }
  });
}

async function teacherCourses(root, ctx) {
  const uid = ctx.profile.id;

  const { data: groups, error } = await supabase
    .from("groups")
    .select("id,name,status,course:courses(id,title,subtitle,level,duration_weeks,hours_per_week)")
    .eq("teacher_id", uid)
    .order("created_at", { ascending: false });

  if (error) throw error;

  const byCourse = new Map();
  for (const group of groups ?? []) {
    const course = group.course;
    if (!course) continue;
    if (!byCourse.has(course.id)) byCourse.set(course.id, { course, groups: [] });
    byCourse.get(course.id).groups.push(group);
  }

  const panels = [];
  for (const { course, groups: courseGroups } of byCourse.values()) {
    const { modules, materials } = await courseContent(course.id);
    const lessons = modules.flatMap((module) => module.lessons);
    panels.push(`
      <article class="card course-panel level-${escapeHtml(course.level)}">
        <header class="course-panel-head">
          <div>
            <span class="level-chip">${escapeHtml(course.level)}</span>
            <h2>${escapeHtml(course.title)}</h2>
            <p>${escapeHtml(course.subtitle ?? "")}</p>
          </div>
          <div class="course-progress"><strong>${lessons.length}</strong><span class="muted small">lecciones</span></div>
        </header>
        <div class="course-panel-meta">
          ${courseGroups.map((group) => `<span>${icon("users", 14)} ${escapeHtml(group.name)}</span>`).join("")}
          <span>${icon("clock", 14)} ${course.duration_weeks} semanas · ${course.hours_per_week} h/semana</span>
        </div>
        <div class="course-modules">
          ${modulesBlock(modules, { editable: false })}
        </div>
        ${materialsBlock(materials)}
      </article>`);
  }

  root.innerHTML = `
    ${pageHeader("Mis cursos", "El contenido de los grupos que enseñas.")}
    ${panels.length ? `<div class="stack">${panels.join("")}</div>` : emptyState({
      title: "Sin grupos asignados",
      text: "Cuando el administrador te asigne un grupo, verás aquí su contenido.",
      icon: "book",
    })}`;
}
