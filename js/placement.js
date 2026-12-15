import { supabase } from "./lib/supabase.js";
import { LEVEL_INFO } from "./config.js";
import { escapeHtml } from "./lib/format.js";
import { errorState, icon, loadingState, openModal } from "./lib/ui.js";

const LEVEL_MESSAGES = {
  A1: "Empiezas desde lo esencial. Un curso A1 te dará bases sólidas para tu primera conversación.",
  A2: "Ya tienes las bases. Un A2 te ayudará a desenvolverte en situaciones cotidianas y de viaje.",
  B1: "Puedes comunicarte y mantenerte en la conversación. B1 es el nivel ideal para ganar independencia.",
  B2: "Tienes soltura para trabajar y argumentar en inglés. B2 consolidará tu fluidez profesional.",
  C1: "Tienes un alto dominio del idioma. C1 pulirá precisión, registro y escritura avanzada.",
  C2: "Tu dominio es excepcional. C2 es para matizar, analizar y comunicarte casi como un nativo.",
};

export function initPlacementTest(scope = document) {
  scope.querySelectorAll("[data-placement]").forEach((button) => {
    button.addEventListener("click", (event) => {
      event.preventDefault();
      start();
    });
  });
}

async function start() {
  if (!supabase) {
    openModal({
      title: "Test de nivel",
      body: `<p class="muted">El test se activa cuando la academia conecta su base de datos. Mientras tanto, puedes escribirnos y te orientamos por WhatsApp.</p>`,
      actions: [{ label: "Entendido", variant: "btn-primary" }],
    });
    return;
  }

  const modal = openModal({
    title: "Test de nivel",
    body: loadingState("Preparando tu test…"),
    size: "lg",
  });

  try {
    const [{ data: questions, error }, { data: authData }] = await Promise.all([
      supabase.rpc("get_placement_questions"),
      supabase.auth.getUser(),
    ]);

    if (error) throw error;
    if (!questions?.length) {
      modal.body.innerHTML = errorState("Aún no hay preguntas configuradas para el test.");
      return;
    }

    const user = authData?.user;
    const state = {
      questions,
      index: 0,
      answers: new Map(),
      fullName: user?.user_metadata?.full_name ?? "",
      email: user?.email ?? "",
    };

    renderIntro(modal, state);
  } catch (error) {
    modal.body.innerHTML = errorState(error.message ?? "No se pudo cargar el test.");
  }
}

function renderIntro(modal, state) {
  modal.body.innerHTML = `
    <div class="placement">
      <div class="placement-hero">
        <span class="placement-kicker">${icon("spark", 14)} Test de nivel A1–C2</span>
        <h3>Descubre tu nivel real de inglés</h3>
        <p>${state.questions.length} preguntas · unos 5 minutos · resultado inmediato</p>
      </div>
      <form class="form-grid" id="placement-start">
        <div class="field">
          <label for="p-name">Nombre completo</label>
          <input class="input" id="p-name" name="full_name" required maxlength="120"
            value="${escapeHtml(state.fullName)}" placeholder="Tu nombre">
        </div>
        <div class="field">
          <label for="p-email">Correo electrónico</label>
          <input class="input" id="p-email" type="email" name="email" required
            value="${escapeHtml(state.email)}" placeholder="tu@correo.com">
        </div>
        <p class="field-hint field-full">${icon("lock", 14)} Usamos tu resultado solo para orientarte. No compartimos tus datos.</p>
        <button class="btn btn-primary btn-block field-full">Comenzar test ${icon("arrow-right", 16)}</button>
      </form>
    </div>`;

  modal.body.querySelector("#placement-start").addEventListener("submit", (event) => {
    event.preventDefault();
    const fd = new FormData(event.target);
    state.fullName = String(fd.get("full_name") ?? "");
    state.email = String(fd.get("email") ?? "");
    state.index = 0;
    state.answers.clear();
    renderQuestion(modal, state);
  });
}

function renderQuestion(modal, state) {
  const question = state.questions[state.index];
  const selected = state.answers.get(question.id);
  const progress = Math.round((state.index / state.questions.length) * 100);
  const isLast = state.index === state.questions.length - 1;

  modal.body.innerHTML = `
    <div class="placement">
      <div class="placement-top">
        <span class="placement-count">Pregunta ${state.index + 1} de ${state.questions.length}</span>
        <span class="level-chip level-${escapeHtml(question.level)}">${escapeHtml(question.level)}</span>
      </div>
      <div class="progress" role="progressbar" aria-valuenow="${progress}" aria-valuemin="0" aria-valuemax="100">
        <span style="width:${progress}%"></span>
      </div>
      <h3 class="placement-prompt">${escapeHtml(question.prompt)}</h3>
      <div class="placement-options" role="radiogroup" aria-label="Opciones de respuesta">
        ${question.options.map((option) => `
          <button type="button" class="option ${selected === option.key ? "is-selected" : ""}"
            data-key="${escapeHtml(option.key)}" role="radio" aria-checked="${selected === option.key}">
            ${escapeHtml(option.text)}
          </button>`).join("")}
      </div>
      <div class="placement-nav">
        <button type="button" class="btn btn-ghost" data-prev ${state.index === 0 ? "disabled" : ""}>
          <span class="flip-x">${icon("chevron-right", 14)}</span> Anterior
        </button>
        <button type="button" class="btn btn-primary" data-next ${selected ? "" : "disabled"}>
          ${isLast ? "Ver mi resultado" : "Siguiente"}
        </button>
      </div>
    </div>`;

  modal.body.querySelectorAll(".option").forEach((button) => {
    button.addEventListener("click", () => {
      state.answers.set(question.id, button.dataset.key);
      renderQuestion(modal, state);
    });
  });

  modal.body.querySelector("[data-prev]")?.addEventListener("click", () => {
    if (state.index > 0) {
      state.index--;
      renderQuestion(modal, state);
    }
  });

  modal.body.querySelector("[data-next]")?.addEventListener("click", () => {
    if (!state.answers.get(question.id)) return;
    if (isLast) submitTest(modal, state);
    else {
      state.index++;
      renderQuestion(modal, state);
    }
  });
}

async function submitTest(modal, state) {
  modal.body.innerHTML = loadingState("Calculando tu nivel…");

  const answers = [...state.answers.entries()].map(([question_id, selected_key]) => ({
    question_id,
    selected_key,
  }));

  const { data, error } = await supabase.rpc("submit_placement_attempt", {
    p_full_name: state.fullName,
    p_email: state.email,
    p_answers: answers,
  });

  if (error) {
    modal.body.innerHTML = errorState(error.message);
    return;
  }

  renderResult(modal, state, data);
}

function renderResult(modal, state, result) {
  const level = result.level;
  const info = LEVEL_INFO[level] ?? { label: level };
  const percent = result.total ? Math.round((result.score / result.total) * 100) : 0;

  modal.body.innerHTML = `
    <div class="placement placement-result level-${escapeHtml(level)}">
      <span class="level-chip">Nivel ${escapeHtml(level)}</span>
      <div class="result-level">${escapeHtml(level)}</div>
      <h3>${escapeHtml(info.label)}</h3>
      <p>Acertaste <strong>${result.score} de ${result.total}</strong> respuestas. ${escapeHtml(LEVEL_MESSAGES[level] ?? "")}</p>
      <div class="result-meter" role="img" aria-label="${percent}% de respuestas correctas">
        <span style="width:${percent}%"></span>
      </div>
      <div class="result-actions">
        <a class="btn btn-primary" href="app.html#/registro">Inscribirme ${icon("arrow-right", 16)}</a>
        <button type="button" class="btn btn-ghost" data-retry>Repetir test</button>
      </div>
    </div>`;

  modal.body.querySelector("[data-retry]")?.addEventListener("click", () => {
    state.index = 0;
    state.answers.clear();
    renderIntro(modal, state);
  });
  modal.body.querySelector("a.btn")?.addEventListener("click", () => modal.close());
}
