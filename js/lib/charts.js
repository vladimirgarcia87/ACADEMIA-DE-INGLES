import { escapeHtml, money } from "./format.js";

// Gráficos propios en SVG/CSS, sin dependencias.

export function donut(percent, {
  size = 136,
  stroke = 12,
  color = "var(--brand)",
  track = "var(--line)",
  sublabel = "",
} = {}) {
  const p = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - p / 100);

  return `
    <svg class="donut" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" role="img" aria-label="${p}%${sublabel ? ` ${escapeHtml(sublabel)}` : ""}">
      <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none" stroke="${track}" stroke-width="${stroke}"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none" stroke="${color}" stroke-width="${stroke}"
        stroke-linecap="round" stroke-dasharray="${circumference}" stroke-dashoffset="${offset}"
        transform="rotate(-90 ${size / 2} ${size / 2})"/>
      <text x="50%" y="48%" text-anchor="middle" class="donut-value">${p}%</text>
      ${sublabel ? `<text x="50%" y="61%" text-anchor="middle" class="donut-label">${escapeHtml(sublabel)}</text>` : ""}
    </svg>`;
}

export function bars(items, { height = 180, currency = null } = {}) {
  const safe = items.length ? items : [{ label: "—", value: 0 }];
  const max = Math.max(...safe.map((item) => Number(item.value) || 0), 1);
  const format = (value) => (currency ? money(value, currency) : String(value));

  return `
    <div class="chart-bars" style="--chart-height:${height}px" role="img" aria-label="Gráfico de barras">
      ${safe.map((item) => `
        <div class="chart-bar" title="${escapeHtml(item.label)}: ${escapeHtml(format(item.value))}">
          <span class="chart-bar-value">${escapeHtml(format(item.value))}</span>
          <div class="chart-bar-track">
            <span style="height:${Math.max(3, ((Number(item.value) || 0) / max) * 100)}%"></span>
          </div>
          <span class="chart-bar-label">${escapeHtml(item.label)}</span>
        </div>`).join("")}
    </div>`;
}

export function progressBar(percent, { tone = "brand", label = "" } = {}) {
  const p = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
  return `
    <div class="progress-wrap">
      ${label ? `<div class="progress-label"><span>${escapeHtml(label)}</span><strong>${p}%</strong></div>` : ""}
      <div class="progress" role="progressbar" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100">
        <span class="progress-fill tone-${tone}" style="width:${p}%"></span>
      </div>
    </div>`;
}
