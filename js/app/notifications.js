import { supabase } from "../lib/supabase.js";
import { escapeHtml, relative } from "../lib/format.js";
import { emptyState, icon } from "../lib/ui.js";

const TYPE_ICON = {
  message: "chat",
  payment: "card",
  grade: "award",
  assignment: "clipboard",
  enrollment: "graduation",
  info: "bell",
};

export function initNotifications({ root, profile }) {
  const button = root.querySelector("#notif-btn");
  const panel = root.querySelector("#notif-panel");
  const dot = root.querySelector("#notif-dot");
  if (!button || !panel) return () => {};

  let channel = null;
  let items = [];

  async function load() {
    const { data, error } = await supabase
      .from("notifications")
      .select("*")
      .eq("user_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(12);

    if (error) {
      panel.innerHTML = `<p class="muted notif-error">No se pudieron cargar las notificaciones.</p>`;
      return;
    }

    items = data ?? [];
    const hasUnread = items.some((item) => !item.is_read);
    if (dot) dot.hidden = !hasUnread;

    panel.innerHTML = `
      <div class="notif-head">
        <strong>Notificaciones</strong>
        ${hasUnread ? `<button type="button" class="link-btn" data-mark-all>Marcar leídas</button>` : ""}
      </div>
      <div class="notif-list">
        ${items.length ? items.map((item) => `
          <button type="button" class="notif-item ${item.is_read ? "" : "is-unread"}"
            data-notif="${item.id}" data-link="${escapeHtml(item.link ?? "")}">
            <span class="notif-icon">${icon(TYPE_ICON[item.type] ?? "bell", 17)}</span>
            <span class="notif-text">
              <strong>${escapeHtml(item.title)}</strong>
              ${item.body ? `<small>${escapeHtml(item.body)}</small>` : ""}
              <em>${relative(item.created_at)}</em>
            </span>
          </button>`).join("")
          : emptyState({ title: "Sin notificaciones", text: "Aquí verás avisos de tareas, pagos y mensajes.", icon: "bell" })}
      </div>`;
  }

  button.addEventListener("click", async () => {
    const willOpen = panel.hidden;
    panel.hidden = !willOpen;
    button.setAttribute("aria-expanded", String(willOpen));
    if (willOpen) await load();
  });

  const onDocumentClick = (event) => {
    if (!panel.hidden && !panel.contains(event.target) && !button.contains(event.target)) {
      panel.hidden = true;
      button.setAttribute("aria-expanded", "false");
    }
  };
  document.addEventListener("click", onDocumentClick);

  panel.addEventListener("click", async (event) => {
    const markAll = event.target.closest("[data-mark-all]");
    if (markAll) {
      await supabase.from("notifications")
        .update({ is_read: true })
        .eq("user_id", profile.id)
        .eq("is_read", false);
      if (dot) dot.hidden = true;
      await load();
      return;
    }

    const item = event.target.closest("[data-notif]");
    if (!item) return;

    await supabase.from("notifications").update({ is_read: true }).eq("id", item.dataset.notif);
    panel.hidden = true;
    button.setAttribute("aria-expanded", "false");

    const link = item.dataset.link;
    if (link) {
      if (link.includes("#")) {
        location.hash = `#${link.split("#")[1]}`;
      } else {
        location.href = link;
      }
    } else {
      await load();
    }
  });

  // Punto inicial + tiempo real.
  supabase.from("notifications")
    .select("id", { count: "exact", head: true })
    .eq("user_id", profile.id)
    .eq("is_read", false)
    .then(({ count }) => { if (dot) dot.hidden = !count; });

  try {
    channel = supabase
      .channel(`notifications-${profile.id}-${Date.now()}`)
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "notifications",
        filter: `user_id=eq.${profile.id}`,
      }, () => {
        if (dot) dot.hidden = false;
        if (!panel.hidden) load();
      })
      .subscribe();
  } catch (error) {
    // Realtime es opcional: si falla, el portal sigue funcionando.
    console.warn("Realtime de notificaciones no disponible:", error);
    channel = null;
  }

  return () => {
    if (channel) supabase.removeChannel(channel);
    document.removeEventListener("click", onDocumentClick);
  };
}
