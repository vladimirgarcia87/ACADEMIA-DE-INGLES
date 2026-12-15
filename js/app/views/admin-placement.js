import { supabase } from "../../lib/supabase.js";
import { createCrud } from "../../lib/crud.js";
import { dateTime, escapeHtml } from "../../lib/format.js";
import { badge, icon, openModal } from "../../lib/ui.js";

export default async function adminPlacement(root, ctx) {
  createCrud(root, ctx, {
    table: "placement_attempts",
    title: "Test de nivel",
    subtitle: "Resultados y prospectos que hicieron el test.",
    select: "*",
    order: { column: "finished_at", ascending: false },
    columns: [
      {
        key: "full_name",
        label: "Prospecto",
        render: (row) => `<strong>${escapeHtml(row.full_name ?? "Invitado")}</strong><br><small class="muted">${escapeHtml(row.email ?? "")}</small>`,
      },
      { key: "recommended_level", label: "Nivel", render: (row) => (row.recommended_level ? badge(row.recommended_level, "info") : "—") },
      { key: "score", label: "Resultado", render: (row) => `${row.score} / ${row.total}` },
      { key: "student_id", label: "Alumno", render: (row) => (row.student_id ? badge("Registrado", "ok") : badge("Prospecto", "warn")) },
      { key: "finished_at", label: "Fecha", render: (row) => dateTime(row.finished_at) },
    ],
    canCreate: false,
    canEdit: false,
    canDelete: true,
    deleteTitle: "Eliminar intento",
    deleteMessage: "Se eliminará el resultado del test. ¿Continuar?",
    emptyTitle: "Sin intentos",
    emptyText: "Los resultados del test de la landing aparecerán aquí como prospectos.",
    emptyIcon: "spark",
    rowActions: [
      {
        label: "Respuestas",
        icon: "eye",
        onClick: (row) => {
          showAnswers(row);
          return false;
        },
      },
    ],
  });
}

async function showAnswers(attempt) {
  const { data: questions } = await supabase
    .from("placement_questions")
    .select("id,prompt,options,correct_key,level");

  const map = new Map((questions ?? []).map((question) => [question.id, question]));
  const answers = Array.isArray(attempt.answers) ? attempt.answers : [];

  const body = `
    <div class="placement-review">
      <div class="placement-review-head">
        <div>
          <strong>${escapeHtml(attempt.full_name ?? "Invitado")}</strong>
          <p class="muted">${escapeHtml(attempt.email ?? "")} · ${dateTime(attempt.finished_at)}</p>
        </div>
        <div class="placement-review-score">
          <span class="level-chip level-${escapeHtml(attempt.recommended_level ?? "A1")}">${escapeHtml(attempt.recommended_level ?? "A1")}</span>
          <strong>${attempt.score} / ${attempt.total}</strong>
        </div>
      </div>
      <div class="placement-review-list">
        ${answers.map((answer) => {
          const question = map.get(answer.question_id);
          const selected = question?.options?.find((option) => option.key === answer.selected_key);
          const correct = question?.options?.find((option) => option.key === question.correct_key);
          return `
            <div class="answer-row ${answer.is_correct ? "is-correct" : "is-wrong"}">
              <span class="answer-icon">${icon(answer.is_correct ? "check" : "x", 15)}</span>
              <div>
                <p class="answer-prompt"><span class="level-chip level-${escapeHtml(answer.level ?? question?.level ?? "A1")}">${escapeHtml(answer.level ?? question?.level ?? "")}</span> ${escapeHtml(question?.prompt ?? "Pregunta eliminada")}</p>
                <small>Respondió: <strong>${escapeHtml(selected?.text ?? "Sin respuesta")}</strong>${answer.is_correct ? "" : ` · Correcta: <strong>${escapeHtml(correct?.text ?? "—")}</strong>`}</small>
              </div>
            </div>`;
        }).join("") || `<p class="muted">Sin respuestas registradas.</p>`}
      </div>
    </div>`;

  openModal({ title: "Detalle del test", size: "lg", body, actions: [{ label: "Cerrar" }] });
}
