import { supabase } from "../../lib/supabase.js";
import { ACADEMY } from "../../config.js";
import { date, escapeHtml, levelClass } from "../../lib/format.js";
import { emptyState, icon, openModal, pageHeader } from "../../lib/ui.js";

export default async function certificates(root, ctx) {
  const uid = ctx.profile.id;

  const { data, error } = await supabase
    .from("certificates")
    .select("*, course:courses(title,level)")
    .eq("student_id", uid)
    .order("issued_at", { ascending: false });

  if (error) throw error;
  const rows = data ?? [];

  root.innerHTML = `
    ${pageHeader("Certificados", "Tus logros, listos para compartir.")}
    ${rows.length ? `
      <div class="grid-2">
        ${rows.map((cert) => `
          <article class="card certificate-card ${levelClass(cert.level)}">
            <div class="certificate-seal">${icon("award", 26)}</div>
            <div class="certificate-main">
              <span class="level-chip">${escapeHtml(cert.level ?? "Inglés")}</span>
              <h3>${escapeHtml(cert.course?.title ?? "Curso de inglés")}</h3>
              <p class="muted">Emitido el ${date(cert.issued_at)}</p>
              <p class="mono small">Código: ${escapeHtml(cert.code)}</p>
            </div>
            <div class="certificate-actions">
              <button type="button" class="btn btn-sm btn-primary" data-view="${cert.id}">${icon("eye", 14)} Ver</button>
              <a class="btn btn-sm btn-outline" href="index.html?cert=${encodeURIComponent(cert.code)}#verificar">${icon("external", 14)} Verificar</a>
            </div>
          </article>`).join("")}
      </div>` : emptyState({
        title: "Aún no tienes certificados",
        text: "Al completar un curso, la academia emitirá tu certificado y aparecerá aquí.",
        icon: "award",
      })}`;

  const byId = new Map(rows.map((item) => [item.id, item]));
  root.querySelectorAll("[data-view]").forEach((button) => {
    button.addEventListener("click", () => {
      const cert = byId.get(button.dataset.view);
      openModal({
        title: "Certificado",
        size: "lg",
        body: `<div class="certificate-preview">${certificateHtml(cert, ctx.profile)}</div>`,
        actions: [
          { label: "Cerrar" },
          { label: `${icon("download", 15)} Imprimir / PDF`, variant: "btn-primary", onClick: () => printCertificate(cert, ctx.profile) },
        ],
      });
    });
  });
}

function certificateHtml(cert, profile) {
  return `
    <div class="certificate-sheet">
      <div class="certificate-sheet-brand">
        <span class="brand-mark">lb</span>
        <span>${escapeHtml(ACADEMY.name)}</span>
      </div>
      <p class="certificate-kicker">Certificado de finalización</p>
      <h2>${escapeHtml(profile.full_name || "Estudiante")}</h2>
      <p class="certificate-text">ha completado satisfactoriamente el programa</p>
      <h3>${escapeHtml(cert.course?.title ?? "Curso de inglés")}</h3>
      <p class="certificate-text">Nivel ${escapeHtml(cert.level ?? "—")} del Marco Común Europeo de Referencia (MCER)</p>
      <div class="certificate-sheet-foot">
        <div><strong>${date(cert.issued_at)}</strong><span>Fecha de emisión</span></div>
        <div class="certificate-signature"><em>LinguaBridge</em><span>Dirección académica</span></div>
        <div><strong class="mono">${escapeHtml(cert.code)}</strong><span>Código de verificación</span></div>
      </div>
    </div>`;
}

function printCertificate(cert, profile) {
  const win = window.open("", "_blank", "width=900,height=700");
  if (!win) return;
  win.document.write(`
    <!doctype html><html lang="es"><head><meta charset="utf-8"><title>Certificado ${escapeHtml(cert.code)}</title>
    <style>
      * { box-sizing: border-box; }
      body { margin: 0; padding: 40px; font-family: Georgia, serif; background: #f7f4ec; color: #10231c; }
      .sheet { max-width: 800px; margin: 0 auto; background: #fffdf8; border: 10px double #0e4d3a; padding: 56px; text-align: center; }
      .brand { display: flex; align-items: center; justify-content: center; gap: 10px; font-family: Arial, sans-serif; font-weight: 700; letter-spacing: .02em; }
      .mark { width: 34px; height: 34px; border-radius: 10px; background: #0e4d3a; color: #fffdf8; display: grid; place-items: center; font-style: italic; }
      .kicker { margin-top: 40px; text-transform: uppercase; letter-spacing: .22em; font-family: Arial, sans-serif; font-size: 11px; color: #8a6a2f; }
      h1 { font-size: 34px; margin: 18px 0 6px; font-weight: 400; }
      h2 { font-size: 26px; margin: 26px 0 6px; color: #0e4d3a; }
      p { font-size: 15px; line-height: 1.7; margin: 6px 0; }
      .rule { width: 80px; height: 2px; background: #f2a13b; margin: 24px auto; }
      .foot { margin-top: 48px; display: flex; justify-content: space-between; gap: 24px; font-family: Arial, sans-serif; font-size: 11px; color: #4b5f56; }
      .foot strong { display: block; font-size: 12px; color: #10231c; margin-bottom: 4px; }
      .signature em { font-family: Georgia, serif; font-size: 22px; color: #0e4d3a; }
      @media print { body { background: #fff; padding: 0; } .sheet { border-width: 8px; } }
    </style></head>
    <body>
      <div class="sheet">
        <div class="brand"><span class="mark">lb</span> ${escapeHtml(ACADEMY.name)}</div>
        <p class="kicker">Certificado de finalización</p>
        <h1>${escapeHtml(profile.full_name || "Estudiante")}</h1>
        <div class="rule"></div>
        <p>ha completado satisfactoriamente el programa</p>
        <h2>${escapeHtml(cert.course?.title ?? "Curso de inglés")}</h2>
        <p>Nivel ${escapeHtml(cert.level ?? "—")} del Marco Común Europeo de Referencia (MCER)</p>
        <div class="foot">
          <div><strong>${date(cert.issued_at)}</strong>Fecha de emisión</div>
          <div class="signature"><em>LinguaBridge</em><strong></strong>Dirección académica</div>
          <div><strong>${escapeHtml(cert.code)}</strong>Código de verificación</div>
        </div>
      </div>
    </body></html>`);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 350);
}
