// Utilidades de formato y texto.

export function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  }[char]));
}

export function money(cents, currency = "USD") {
  const value = Number(cents ?? 0) / 100;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: Number.isInteger(value) ? 0 : 2,
  }).format(value);
}

function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T00:00:00`);
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function date(value, { long = false } = {}) {
  const d = toDate(value);
  if (!d) return "—";
  return new Intl.DateTimeFormat("es-ES", long
    ? { weekday: "long", day: "numeric", month: "long", year: "numeric" }
    : { day: "2-digit", month: "short", year: "numeric" }).format(d);
}

export function time(value) {
  if (!value) return "—";
  if (typeof value === "string" && /^\d{2}:\d{2}/.test(value)) return value.slice(0, 5);
  const d = toDate(value);
  if (!d) return "—";
  return new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit" }).format(d);
}

export function dateTime(value) {
  const d = toDate(value);
  if (!d) return "—";
  return `${date(d)} · ${time(d)}`;
}

export function relative(value) {
  const d = toDate(value);
  if (!d) return "—";
  const diff = d.getTime() - Date.now();
  const minutes = Math.round(diff / 60000);
  const rtf = new Intl.RelativeTimeFormat("es", { numeric: "auto" });
  if (Math.abs(minutes) < 60) return rtf.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return rtf.format(hours, "hour");
  const days = Math.round(hours / 24);
  if (Math.abs(days) < 30) return rtf.format(days, "day");
  return date(d);
}

export function initials(name = "") {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
}

export function todayISO() {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  return new Date(now.getTime() - offset * 60000).toISOString().slice(0, 10);
}

export function debounce(fn, wait = 250) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export function truncate(value = "", max = 80) {
  const text = String(value);
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export const STATUS_LABELS = {
  pending: "Pendiente",
  active: "Activo",
  completed: "Completado",
  cancelled: "Cancelado",
  waitlist: "En espera",
  open: "Abierto",
  draft: "Borrador",
  scheduled: "Programada",
  done: "Realizada",
  present: "Presente",
  absent: "Ausente",
  late: "Tardanza",
  excused: "Justificado",
  submitted: "Entregada",
  graded: "Calificada",
  returned: "Devuelta",
  paid: "Pagada",
  void: "Anulada",
  refunded: "Reembolsada",
  succeeded: "Aprobado",
  failed: "Fallido",
};

export const STATUS_TONES = {
  pending: "warn",
  active: "ok",
  completed: "info",
  cancelled: "danger",
  waitlist: "neutral",
  open: "ok",
  draft: "neutral",
  scheduled: "info",
  done: "ok",
  present: "ok",
  absent: "danger",
  late: "warn",
  excused: "info",
  submitted: "info",
  graded: "ok",
  returned: "warn",
  paid: "ok",
  void: "neutral",
  refunded: "warn",
  succeeded: "ok",
  failed: "danger",
};

export function statusLabel(status) {
  return STATUS_LABELS[status] ?? status ?? "—";
}

export function statusTone(status) {
  return STATUS_TONES[status] ?? "neutral";
}

export function levelClass(level) {
  return level ? `level-${level}` : "level-none";
}

export function percentage(part, total) {
  if (!total) return 0;
  return Math.round((Number(part) / Number(total)) * 100);
}

export function firstName(name = "") {
  return String(name).trim().split(/\s+/)[0] || "estudiante";
}
