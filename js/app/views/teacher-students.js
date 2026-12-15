import { supabase } from "../../lib/supabase.js";
import { escapeHtml, initials, percentage } from "../../lib/format.js";
import { badge, emptyState, icon, pageHeader } from "../../lib/ui.js";

export default async function teacherStudents(root, ctx) {
  const uid = ctx.profile.id;

  const { data: enrollments, error } = await supabase
    .from("enrollments")
    .select("status, group:groups(id,name,course:courses(title,level)), student:profiles(id,full_name,email,level,avatar_url)")
    .in("status", ["active", "completed"]);

  if (error) throw error;

  const { data: attendance } = await supabase
    .from("attendance")
    .select("student_id,status")
    .limit(4000);

  const attendanceByStudent = new Map();
  for (const row of attendance ?? []) {
    const current = attendanceByStudent.get(row.student_id) ?? { present: 0, late: 0, absent: 0, excused: 0 };
    current[row.status] = (current[row.status] ?? 0) + 1;
    attendanceByStudent.set(row.student_id, current);
  }

  const students = new Map();
  for (const item of enrollments ?? []) {
    if (!item.student) continue;
    if (!students.has(item.student.id)) students.set(item.student.id, { student: item.student, groups: new Set() });
    students.get(item.student.id).groups.add(item.group?.name);
  }

  const rows = [...students.values()];

  root.innerHTML = `
    ${pageHeader("Estudiantes", "Los alumnos de tus grupos.")}
    ${rows.length ? `
      <section class="card">
        <div class="toolbar">
          <div class="search-box">${icon("search")}<input class="input" type="search" id="student-search" placeholder="Buscar por nombre, correo o grupo…" aria-label="Buscar estudiantes"></div>
          <span class="muted small">${rows.length} estudiantes</span>
        </div>
        <div class="table-wrap">
          <table class="table" id="students-table">
            <thead><tr><th>Estudiante</th><th>Nivel</th><th>Grupos</th><th>Asistencia</th></tr></thead>
            <tbody>
              ${rows.map(({ student, groups }) => {
                const counts = attendanceByStudent.get(student.id) ?? { present: 0, late: 0, absent: 0, excused: 0 };
                const attended = counts.present + counts.late;
                const total = counts.present + counts.late + counts.absent;
                const pct = percentage(attended, total);
                const haystack = `${student.full_name} ${student.email} ${[...groups].join(" ")}`.toLowerCase();
                return `
                  <tr data-search="${escapeHtml(haystack)}">
                    <td data-label="Estudiante">
                      <div class="table-user">
                        <span class="avatar avatar-sm">${student.avatar_url ? `<img src="${escapeHtml(student.avatar_url)}" alt="">` : escapeHtml(initials(student.full_name))}</span>
                        <span><strong>${escapeHtml(student.full_name || "Estudiante")}</strong><small>${escapeHtml(student.email)}</small></span>
                      </div>
                    </td>
                    <td data-label="Nivel">${student.level ? badge(student.level, "info") : "—"}</td>
                    <td data-label="Grupos">${[...groups].filter(Boolean).map((name) => escapeHtml(name)).join(", ") || "—"}</td>
                    <td data-label="Asistencia">
                      ${total ? `<span class="inline-progress"><span class="progress"><span class="progress-fill tone-${pct >= 80 ? "ok" : pct >= 60 ? "warn" : "danger"}" style="width:${pct}%"></span></span><strong>${pct}%</strong></span>` : '<span class="muted">Sin registros</span>'}
                    </td>
                  </tr>`;
              }).join("")}
            </tbody>
          </table>
        </div>
        <p class="muted small table-empty-search" id="students-empty" hidden>No se encontraron estudiantes con ese criterio.</p>
      </section>` : emptyState({
        title: "Sin estudiantes",
        text: "Cuando tengas alumnos inscritos en tus grupos aparecerán aquí.",
        icon: "graduation",
      })}`;

  const search = root.querySelector("#student-search");
  if (search) {
    search.addEventListener("input", () => {
      const term = search.value.trim().toLowerCase();
      let visible = 0;
      root.querySelectorAll("#students-table tbody tr").forEach((row) => {
        const match = !term || row.dataset.search.includes(term);
        row.hidden = !match;
        if (match) visible++;
      });
      const empty = root.querySelector("#students-empty");
      if (empty) empty.hidden = visible > 0;
    });
  }
}
