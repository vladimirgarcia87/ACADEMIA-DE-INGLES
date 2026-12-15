import { supabase, isConfigured } from "./lib/supabase.js";
import { ACADEMY, LEVEL_INFO } from "./config.js";
import { date, escapeHtml, money } from "./lib/format.js";
import { errorState, icon, loadingState } from "./lib/ui.js";
import { initPlacementTest } from "./placement.js";
import { registerPWA } from "./pwa.js";

// Solo ocultamos los bloques reveal si el JS llegó a ejecutarse.
document.documentElement.classList.add("js");

const FALLBACK_COURSES = [
  { level: "A1", title: "Inglés A1 · Starter", subtitle: "Desde cero, con bases sólidas", price_cents: 24900, duration_weeks: 12, hours_per_week: 4 },
  { level: "A2", title: "Inglés A2 · Elementary", subtitle: "Desenvuélvete en situaciones reales", price_cents: 26900, duration_weeks: 12, hours_per_week: 4 },
  { level: "B1", title: "Inglés B1 · Intermediate", subtitle: "La independencia del idioma", price_cents: 28900, duration_weeks: 12, hours_per_week: 4 },
  { level: "B2", title: "Inglés B2 · Upper Intermediate", subtitle: "Piensa y argumenta en inglés", price_cents: 30900, duration_weeks: 12, hours_per_week: 4 },
  { level: "C1", title: "Inglés C1 · Advanced", subtitle: "Precisión y matices", price_cents: 32900, duration_weeks: 12, hours_per_week: 4 },
  { level: "C2", title: "Inglés C2 · Mastery", subtitle: "Comunicación casi nativa", price_cents: 34900, duration_weeks: 12, hours_per_week: 4 },
];

const FALLBACK_REVIEWS = [
  { name: "María G.", rating: 5, comment: "Llegué sin saber nada y en un año ya sostengo conversaciones de trabajo. Los profesores son increíbles." },
  { name: "Carlos R.", rating: 5, comment: "Las clases son dinámicas y el club de conversación me quitó el miedo a hablar. 100 % recomendado." },
  { name: "Ana P.", rating: 4, comment: "Me prepararon para una entrevista en inglés y conseguí el puesto. El material es muy bueno." },
];

function courseCard(course) {
  const info = LEVEL_INFO[course.level] ?? { label: course.level };
  return `
    <article class="course-card level-${escapeHtml(course.level)} reveal">
      <div class="course-card-top">
        <span class="level-chip">${escapeHtml(course.level)}</span>
        <span class="course-weeks">${escapeHtml(String(course.duration_weeks))} semanas</span>
      </div>
      <h3>${escapeHtml(course.title)}</h3>
      <p>${escapeHtml(course.subtitle ?? "")}</p>
      <ul class="course-meta">
        <li>${icon("clock", 15)} ${escapeHtml(String(course.hours_per_week))} h / semana</li>
        <li>${icon("graduation", 15)} ${escapeHtml(info.label)}</li>
      </ul>
      <div class="course-foot">
        <span class="price">${money(course.price_cents, ACADEMY.currency)}</span>
        <a class="btn btn-outline btn-sm" href="app.html#/registro">Inscribirme ${icon("arrow-right", 14)}</a>
      </div>
    </article>`;
}

function reviewCard(review) {
  const stars = Array.from({ length: 5 }, (_, index) =>
    `<span class="${index < review.rating ? "is-on" : ""}" aria-hidden="true">★</span>`).join("");
  return `
    <article class="review-card reveal">
      <div class="review-stars" aria-label="${review.rating} de 5">${stars}</div>
      <blockquote>“${escapeHtml(review.comment ?? "")}”</blockquote>
      <footer><span class="avatar avatar-sm">${escapeHtml((review.name ?? "?").slice(0, 1))}</span>${escapeHtml(review.name ?? "Estudiante")}</footer>
    </article>`;
}

function observeReveals() {
  const elements = document.querySelectorAll(".reveal:not(.is-observed)");
  if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    elements.forEach((element) => { element.classList.add("is-observed", "is-visible"); });
    return;
  }
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: "0px 0px -40px" });
  elements.forEach((element) => {
    element.classList.add("is-observed");
    observer.observe(element);
  });
}

function setupHeader() {
  const header = document.querySelector(".site-header");
  const toggle = document.querySelector("[data-nav-toggle]");
  const nav = document.getElementById("site-nav");

  const onScroll = () => header?.classList.toggle("is-scrolled", window.scrollY > 8);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  toggle?.addEventListener("click", () => {
    const open = nav?.classList.toggle("is-open");
    toggle.setAttribute("aria-expanded", String(Boolean(open)));
  });

  nav?.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      nav.classList.remove("is-open");
      toggle?.setAttribute("aria-expanded", "false");
    });
  });
}

function setupCertificateVerify() {
  const form = document.getElementById("verify-form");
  if (!form) return;
  const input = form.querySelector("input[name='code']");
  const result = document.getElementById("verify-result");
  const params = new URLSearchParams(window.location.search);
  const preset = params.get("cert");
  if (preset && input) input.value = preset;

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const code = input.value.trim();
    if (!code || !result) return;

    if (!supabase) {
      result.innerHTML = `<p class="muted">La verificación se activa al conectar Supabase.</p>`;
      return;
    }

    result.innerHTML = loadingState("Verificando certificado…");
    const { data, error } = await supabase.rpc("verify_certificate", { p_code: code });
    if (error) {
      result.innerHTML = errorState(error.message);
      return;
    }
    if (!data?.valid) {
      result.innerHTML = `
        <div class="verify-result is-invalid">
          ${icon("alert", 22)}
          <div><strong>Certificado no válido</strong><p>Revisa el código e inténtalo de nuevo.</p></div>
        </div>`;
      return;
    }
    result.innerHTML = `
      <div class="verify-result is-valid">
        ${icon("check-circle", 22)}
        <div>
          <strong>${escapeHtml(data.student)}</strong>
          <p>${escapeHtml(data.course ?? "Curso")} · Nivel ${escapeHtml(data.level ?? "—")} · Emitido el ${date(data.issued_at)}</p>
          <span class="mono">${escapeHtml(data.code)}</span>
        </div>
      </div>`;
  });
}

function setupContact() {
  document.querySelectorAll("[data-academy-email]").forEach((el) => { el.textContent = ACADEMY.email; });
  document.querySelectorAll("[data-academy-phone]").forEach((el) => { el.textContent = ACADEMY.phone; });
  document.querySelectorAll("[data-academy-address]").forEach((el) => { el.textContent = ACADEMY.address; });
  document.querySelectorAll("[data-year]").forEach((el) => { el.textContent = String(new Date().getFullYear()); });
}

function setupSetupBanner() {
  if (isConfigured()) return;
  const banner = document.createElement("div");
  banner.className = "setup-banner";
  banner.innerHTML = `${icon("alert", 16)} <span>Modo plantilla: configura <code>js/config.js</code> con tu proyecto de Supabase para activar el portal, los cursos y el test de nivel.</span>`;
  document.body.prepend(banner);
}

async function loadContent() {
  const coursesGrid = document.getElementById("courses-grid");
  const reviewsTrack = document.getElementById("reviews-track");

  if (!supabase) {
    if (coursesGrid) coursesGrid.innerHTML = FALLBACK_COURSES.map(courseCard).join("");
    if (reviewsTrack) reviewsTrack.innerHTML = FALLBACK_REVIEWS.map(reviewCard).join("");
    observeReveals();
    return;
  }

  const [coursesRes, reviewsRes] = await Promise.allSettled([
    supabase.from("courses").select("level,title,subtitle,price_cents,duration_weeks,hours_per_week").eq("is_active", true).order("level"),
    supabase.from("reviews").select("name,rating,comment").eq("is_approved", true).order("created_at", { ascending: false }).limit(6),
  ]);

  const courses = coursesRes.status === "fulfilled" && !coursesRes.value.error && coursesRes.value.data?.length
    ? coursesRes.value.data
    : FALLBACK_COURSES;
  const reviews = reviewsRes.status === "fulfilled" && !reviewsRes.value.error && reviewsRes.value.data?.length
    ? reviewsRes.value.data
    : FALLBACK_REVIEWS;

  if (coursesGrid) coursesGrid.innerHTML = courses.map(courseCard).join("");
  if (reviewsTrack) reviewsTrack.innerHTML = reviews.map(reviewCard).join("");
  observeReveals();
}

setupHeader();
setupContact();
setupCertificateVerify();
setupSetupBanner();
initPlacementTest(document);
registerPWA();
loadContent();
observeReveals();
