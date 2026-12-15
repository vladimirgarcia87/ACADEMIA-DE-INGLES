import { supabase } from "../../lib/supabase.js";
import { dateTime, escapeHtml, initials, statusLabel, statusTone } from "../../lib/format.js";
import { badge, confirmDialog, emptyState, icon, openModal, pageHeader, toast } from "../../lib/ui.js";

export default async function assignments(root, ctx) {
  if (ctx.profile.role === "teacher") return teacherAssignments(root, ctx);
  return studentAssignments(root, ctx);
}

function dueLabel(dueAt) {
  if (!dueAt) return "Sin fecha de entrega";
  const overdue = new Date(dueAt) < new Date();
  return `${overdue ? "Venció" : "Entrega"}: ${dateTime(dueAt)}`;
}

// ---------------------------------------------------------------------------
// Alumno
// ---------------------------------------------------------------------------
async function studentAssignments(root, ctx) {
  const uid = ctx.profile.id;

  const { data: enrollments } = await supabase
    .from("enrollments").select("group_id").eq("student_id", uid).eq("status", "active");
  const groupIds = [...new Set((enrollments ?? []).map((item) => item.group_id))];

  if (!groupIds.length) {
    root.innerHTML = `
      ${pageHeader("Tareas", "Tus entregas y calificaciones.")}
      ${emptyState({ title: "Sin tareas por ahora", text: "Cuando estés inscrito en un grupo activo verás tus tareas aquí.", icon: "clipboard" })}`;
    return;
  }

  const { data: list, error } = await supabase
    .from("assignments")
    .select("*, group:groups(name, course:courses(title,level))")
    .in("group_id", groupIds)
    .eq("is_published", true)
    .order("due_at", { ascending: true });

  if (error) throw error;

  const ids = (list ?? []).map((item) => item.id);
  const { data: submissions } = ids.length
    ? await supabase.from("submissions").select("*").eq("student_id", uid).in("assignment_id", ids)
    : { data: [] };

  const submissionMap = new Map((submissions ?? []).map((item) => [item.assignment_id, item]));
  const pending = (list ?? []).filter((item) => {
    const sub = submissionMap.get(item.id);
    return !sub || sub.status === "returned";
  });
  const done = (list ?? []).filter((item) => {
    const sub = submissionMap.get(item.id);
    return sub && sub.status !== "returned";
  });

  const card = (assignment) => {
    const sub = submissionMap.get(assignment.id);
    const overdue = assignment.due_at && new Date(assignment.due_at) < new Date() && !sub;
    return `
      <article class="card assignment-card ${overdue ? "is-overdue" : ""}">
        <div class="assignment-head">
          <div>
            <span class="level-chip level-${escapeHtml(assignment.group?.course?.level ?? "A1")}">${escapeHtml(assignment.group?.course?.level ?? "")}</span>
            <h3>${escapeHtml(assignment.title)}</h3>
            <p class="muted">${escapeHtml(assignment.group?.course?.title ?? "")} · ${escapeHtml(assignment.group?.name ?? "")}</p>
          </div>
          ${sub ? badge(statusLabel(sub.status), statusTone(sub.status)) : badge("Pendiente", "warn")}
        </div>
        ${assignment.instructions ? `<p class="assignment-instructions">${escapeHtml(assignment.instructions)}</p>` : ""}
        <div class="assignment-meta">
          <span>${icon("clock", 14)} ${escapeHtml(dueLabel(assignment.due_at))}</span>
          <span>${icon("award", 14)} ${assignment.max_points} pts</span>
          ${sub?.grade != null ? `<span class="grade-pill">${icon("check-circle", 14)} Nota: ${sub.grade}</span>` : ""}
        </div>
        <div class="assignment-actions">
          ${sub && sub.status !== "returned"
            ? `<button type="button" class="btn btn-sm btn-outline" data-view="${assignment.id}">Ver mi entrega</button>`
            : `<button type="button" class="btn btn-sm btn-primary" data-submit="${assignment.id}">${sub ? "Volver a entregar" : "Entregar tarea"} ${icon("arrow-right", 14)}</button>`}
        </div>
      </article>`;
  };

  root.innerHTML = `
    ${pageHeader("Tareas", "Tus entregas y calificaciones.")}
    <section class="stack">
      <div class="section-title"><h2>Pendientes</h2><span class="badge badge-warn">${pending.length}</span></div>
      ${pending.length ? pending.map(card).join("") : emptyState({ title: "¡Todo entregado!", text: "No tienes tareas pendientes.", icon: "check-circle" })}
      ${done.length ? `
        <div class="section-title"><h2>Entregadas</h2><span class="badge badge-ok">${done.length}</span></div>
        ${done.map(card).join("")}` : ""}
    </section>`;

  const byId = new Map((list ?? []).map((item) => [item.id, item]));

  root.querySelectorAll("[data-submit]").forEach((button) => {
    button.addEventListener("click", () => openSubmit(byId.get(button.dataset.submit), submissionMap.get(button.dataset.submit), root, ctx));
  });

  root.querySelectorAll("[data-view]").forEach((button) => {
    button.addEventListener("click", () => {
      const assignment = byId.get(button.dataset.view);
      const sub = submissionMap.get(button.dataset.view);
      openModal({
        title: assignment?.title ?? "Entrega",
        body: `
          <div class="submission-view">
            <div class="assignment-meta">
              ${badge(statusLabel(sub.status), statusTone(sub.status))}
              ${sub.grade != null ? `<span class="grade-pill">Nota: ${sub.grade} / ${assignment?.max_points ?? 100}</span>` : ""}
            </div>
            <h3>Tu respuesta</h3>
            <p>${escapeHtml(sub.content ?? "Sin texto")}</p>
            ${sub.file_url ? `<a class="btn btn-sm btn-outline" href="${escapeHtml(sub.file_url)}" target="_blank" rel="noopener">${icon("link", 14)} Ver archivo</a>` : ""}
            ${sub.feedback ? `<div class="feedback-box"><strong>Retroalimentación del profesor</strong><p>${escapeHtml(sub.feedback)}</p></div>` : ""}
          </div>`,
        actions: [{ label: "Cerrar" }],
      });
    });
  });
}

function openSubmit(assignment, existing, root, ctx) {
  const form = document.createElement("form");
  form.className = "form-grid";
  form.innerHTML = `
    <div class="field field-full">
      <label for="submission-content">Tu respuesta</label>
      <textarea class="input" id="submission-content" name="content" rows="6" required
        placeholder="Escribe tu respuesta, reflexión o texto solicitado…">${escapeHtml(existing?.content ?? "")}</textarea>
    </div>
    <div class="field field-full">
      <label for="submission-url">Enlace de archivo (opcional)</label>
      <input class="input" id="submission-url" name="file_url" type="url"
        value="${escapeHtml(existing?.file_url ?? "")}" placeholder="https://drive.google.com/…">
      <small class="field-hint">Pega un enlace a tu documento, audio o video.</small>
    </div>`;

  openModal({
    title: assignment?.title ?? "Entregar tarea",
    body: form,
    actions: [
      { label: "Cancelar" },
      {
        label: "Entregar",
        variant: "btn-primary",
        onClick: async () => {
          if (!form.reportValidity()) return false;
          const fd = new FormData(form);
          const { error } = await supabase.from("submissions").upsert({
            assignment_id: assignment.id,
            student_id: ctx.profile.id,
            content: String(fd.get("content") ?? "").trim(),
            file_url: fd.get("file_url") ? String(fd.get("file_url")) : null,
            status: "submitted",
            submitted_at: new Date().toISOString(),
          }, { onConflict: "assignment_id,student_id" });

          if (error) {
            toast(error.message, "error");
            return false;
          }
          toast("Tarea entregada", "success");
          await studentAssignments(root, ctx);
        },
      },
    ],
  });
}

// ---------------------------------------------------------------------------
// Profesor
// ---------------------------------------------------------------------------
async function teacherAssignments(root, ctx) {
  const uid = ctx.profile.id;

  const { data: groups } = await supabase
    .from("groups").select("id,name, course:courses(title,level)")
    .eq("teacher_id", uid).order("created_at", { ascending: false });

  if (!(groups ?? []).length) {
    root.innerHTML = `
      ${pageHeader("Tareas", "Crea y califica las tareas de tus grupos.")}
      ${emptyState({ title: "Sin grupos", text: "Cuando tengas un grupo asignado podrás crear tareas.", icon: "clipboard" })}`;
    return;
  }

  const preferred = ctx.query.get("group");
  const initial = (groups ?? []).find((group) => group.id === preferred)?.id ?? groups[0].id;

  root.innerHTML = `
    ${pageHeader("Tareas", "Crea y califica las tareas de tus grupos.")}
    <section class="card">
      <div class="toolbar">
        <select class="input select-inline" id="assignment-group" aria-label="Grupo">
          ${(groups ?? []).map((group) => `<option value="${group.id}" ${group.id === initial ? "selected" : ""}>${escapeHtml(group.name)} · ${escapeHtml(group.course?.title ?? "")}</option>`).join("")}
        </select>
        <button type="button" class="btn btn-primary" id="new-assignment">${icon("plus", 16)} Nueva tarea</button>
      </div>
      <div id="teacher-assignment-list"></div>
    </section>`;

  const select = root.querySelector("#assignment-group");
  const listEl = root.querySelector("#teacher-assignment-list");

  async function load() {
    const groupId = select.value;
    listEl.innerHTML = `<div class="loading-state"><span class="spinner"></span><p>Cargando tareas…</p></div>`;

    const { data: list, error } = await supabase
      .from("assignments")
      .select("*, submissions(id,status,grade,student:profiles(full_name))")
      .eq("group_id", groupId)
      .order("created_at", { ascending: false });

    if (error) {
      listEl.innerHTML = `<p class="muted">${escapeHtml(error.message)}</p>`;
      return;
    }

    if (!(list ?? []).length) {
      listEl.innerHTML = emptyState({ title: "Sin tareas", text: "Crea la primera tarea para este grupo.", icon: "clipboard" });
      return;
    }

    listEl.innerHTML = `
      <div class="stack-sm">
        ${list.map((assignment) => {
          const subs = assignment.submissions ?? [];
          const graded = subs.filter((item) => item.status === "graded").length;
          return `
            <article class="assignment-row">
              <div class="assignment-row-main">
                <h3>${escapeHtml(assignment.title)}</h3>
                <p class="muted">${dueLabel(assignment.due_at)} · ${assignment.max_points} pts</p>
              </div>
              <div class="assignment-row-side">
                <span class="badge badge-neutral">${subs.length} entregas · ${graded} calificadas</span>
                <button type="button" class="btn btn-xs btn-outline" data-subs="${assignment.id}">${icon("eye", 13)} Entregas</button>
                <button type="button" class="icon-btn icon-danger" data-del="${assignment.id}" aria-label="Eliminar tarea">${icon("trash", 15)}</button>
              </div>
            </article>`;
        }).join("")}
      </div>`;

    listEl.querySelectorAll("[data-subs]").forEach((button) => {
      button.addEventListener("click", () => openSubmissions(list.find((item) => item.id === button.dataset.subs), ctx));
    });

    listEl.querySelectorAll("[data-del]").forEach((button) => {
      button.addEventListener("click", async () => {
        const assignment = list.find((item) => item.id === button.dataset.del);
        const ok = await confirmDialog({
          title: "Eliminar tarea",
          message: `Se eliminará "${assignment.title}" y sus entregas. Esta acción no se puede deshacer.`,
          confirmLabel: "Eliminar",
          danger: true,
        });
        if (!ok) return;
        const { error: deleteError } = await supabase.from("assignments").delete().eq("id", assignment.id);
        if (deleteError) toast(deleteError.message, "error");
        else { toast("Tarea eliminada", "success"); load(); }
      });
    });
  }

  async function openSubmissions(assignment, ctx) {
    const { data: subs } = await supabase
      .from("submissions")
      .select("*, student:profiles(full_name,email)")
      .eq("assignment_id", assignment.id)
      .order("submitted_at");

    const body = document.createElement("div");
    body.className = "submissions-list";
    body.innerHTML = (subs ?? []).length ? subs.map((sub) => `
      <div class="submission-card" data-submission="${sub.id}">
        <div class="submission-head">
          <span class="avatar">${escapeHtml(initials(sub.student?.full_name ?? "?"))}</span>
          <div><strong>${escapeHtml(sub.student?.full_name ?? "Estudiante")}</strong><small>${dateTime(sub.submitted_at)}</small></div>
          ${badge(statusLabel(sub.status), statusTone(sub.status))}
        </div>
        <p class="submission-content">${escapeHtml(sub.content ?? "Sin texto")}</p>
        ${sub.file_url ? `<a class="btn btn-xs btn-outline" href="${escapeHtml(sub.file_url)}" target="_blank" rel="noopener">${icon("link", 13)} Abrir archivo</a>` : ""}
        <div class="form-grid form-grid-2 submission-grade">
          <div class="field">
            <label>Nota (0–${assignment.max_points})</label>
            <input class="input" type="number" min="0" max="${assignment.max_points}" step="0.01" value="${sub.grade ?? ""}" data-grade>
          </div>
          <div class="field field-full">
            <label>Retroalimentación</label>
            <textarea class="input" rows="2" data-feedback>${escapeHtml(sub.feedback ?? "")}</textarea>
          </div>
          <button type="button" class="btn btn-sm btn-primary" data-grade-save>${icon("check", 14)} Guardar calificación</button>
        </div>
      </div>`).join("") : emptyState({ title: "Sin entregas", text: "Los alumnos aún no han entregado esta tarea.", icon: "clipboard" });

    body.querySelectorAll("[data-grade-save]").forEach((button) => {
      button.addEventListener("click", async () => {
        const card = button.closest("[data-submission]");
        const grade = Number(card.querySelector("[data-grade]").value);
        const feedback = card.querySelector("[data-feedback]").value;
        if (!Number.isFinite(grade) || grade < 0 || grade > assignment.max_points) {
          toast(`La nota debe estar entre 0 y ${assignment.max_points}`, "error");
          return;
        }
        button.disabled = true;
        const { error } = await supabase.from("submissions").update({
          grade,
          feedback,
          status: "graded",
          graded_by: uid,
          graded_at: new Date().toISOString(),
        }).eq("id", card.dataset.submission);
        if (error) {
          toast(error.message, "error");
          button.disabled = false;
        } else {
          toast("Calificación guardada", "success");
          button.textContent = "Guardada";
        }
      });
    });

    openModal({ title: `Entregas · ${assignment.title}`, body, size: "lg", actions: [{ label: "Cerrar" }] });
  }

  select.addEventListener("change", load);

  root.querySelector("#new-assignment").addEventListener("click", () => {
    const form = document.createElement("form");
    form.className = "form-grid";
    form.innerHTML = `
      <div class="field field-full">
        <label for="a-title">Título</label>
        <input class="input" id="a-title" name="title" required maxlength="140" placeholder="Ej. Writing: my daily routine">
      </div>
      <div class="field field-full">
        <label for="a-instructions">Instrucciones</label>
        <textarea class="input" id="a-instructions" name="instructions" rows="3" placeholder="Describe lo que deben hacer…"></textarea>
      </div>
      <div class="field">
        <label for="a-due">Fecha límite</label>
        <input class="input" id="a-due" name="due_at" type="datetime-local" value="${defaultDue()}">
      </div>
      <div class="field">
        <label for="a-points">Puntos máximos</label>
        <input class="input" id="a-points" name="max_points" type="number" min="1" step="1" value="100">
      </div>`;

    openModal({
      title: "Nueva tarea",
      body: form,
      actions: [
        { label: "Cancelar" },
        {
          label: "Publicar tarea",
          variant: "btn-primary",
          onClick: async () => {
            if (!form.reportValidity()) return false;
            const fd = new FormData(form);
            const { error } = await supabase.from("assignments").insert({
              group_id: select.value,
              title: String(fd.get("title") ?? "").trim(),
              instructions: fd.get("instructions") ? String(fd.get("instructions")) : null,
              due_at: fd.get("due_at") ? new Date(String(fd.get("due_at"))).toISOString() : null,
              max_points: Number(fd.get("max_points")) || 100,
              created_by: ctx.profile.id,
            });
            if (error) {
              toast(error.message, "error");
              return false;
            }
            toast("Tarea publicada", "success");
            await load();
          },
        },
      ],
    });
  });

  load();
}

function defaultDue() {
  const d = new Date(Date.now() + 7 * 86400000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T23:59`;
}
