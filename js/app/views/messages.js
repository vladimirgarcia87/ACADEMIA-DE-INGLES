import { supabase } from "../../lib/supabase.js";
import { date, escapeHtml, initials, time } from "../../lib/format.js";
import { emptyState, icon, pageHeader, toast } from "../../lib/ui.js";

export default async function messages(root, ctx) {
  const uid = ctx.profile.id;
  const role = ctx.profile.role;

  let groups = [];
  if (role === "student") {
    const { data } = await supabase.from("enrollments")
      .select("group:groups(id,name,course:courses(title,level))")
      .eq("student_id", uid)
      .in("status", ["active", "completed"]);
    groups = (data ?? []).map((item) => item.group).filter(Boolean);
  } else if (role === "teacher") {
    const { data } = await supabase.from("groups")
      .select("id,name,course:courses(title,level)")
      .eq("teacher_id", uid);
    groups = data ?? [];
  } else {
    const { data } = await supabase.from("groups")
      .select("id,name,course:courses(title,level)")
      .in("status", ["active", "open"])
      .order("created_at", { ascending: false });
    groups = data ?? [];
  }

  const unique = [...new Map(groups.map((group) => [group.id, group])).values()];

  root.innerHTML = `
    ${pageHeader("Mensajes", "Comunícate con tu grupo y tus profesores.")}
    ${unique.length ? `
      <div class="messages-layout" id="messages-layout">
        <aside class="conversations" aria-label="Conversaciones">
          <div class="conversations-head"><strong>Grupos</strong><span>${unique.length}</span></div>
          ${unique.map((group) => `
            <button type="button" class="conversation" data-group="${group.id}">
              <span class="avatar avatar-group">${escapeHtml(initials(group.name))}</span>
              <span class="conversation-main">
                <strong>${escapeHtml(group.name)}</strong>
                <small>${escapeHtml(group.course?.title ?? "")}</small>
              </span>
              ${icon("chevron-right", 16)}
            </button>`).join("")}
        </aside>
        <section class="chat-panel" id="chat-panel" aria-live="polite"></section>
      </div>` : emptyState({
        title: "Sin conversaciones",
        text: "Cuando formes parte de un grupo podrás chatear con él.",
        icon: "chat",
      })}`;

  if (!unique.length) return;

  const layout = root.querySelector("#messages-layout");
  const panel = root.querySelector("#chat-panel");
  let channel = null;
  let activeGroup = null;

  const closeChannel = () => {
    if (channel) {
      supabase.removeChannel(channel);
      channel = null;
    }
  };
  ctx.registerCleanup(closeChannel);

  async function loadMessages(scroll = true) {
    if (!activeGroup) return;
    const { data, error } = await supabase
      .from("messages")
      .select("*, sender:profiles!messages_sender_id_fkey(full_name, role, avatar_url)")
      .eq("group_id", activeGroup.id)
      .order("created_at")
      .limit(200);

    const box = panel.querySelector("#chat-messages");
    if (!box) return;

    if (error) {
      box.innerHTML = `<p class="muted">${escapeHtml(error.message)}</p>`;
      return;
    }

    const rows = data ?? [];
    let lastDay = "";
    box.innerHTML = rows.length ? rows.map((message) => {
      const mine = message.sender_id === uid;
      const day = date(message.created_at);
      const separator = day !== lastDay ? `<div class="chat-day">${day}</div>` : "";
      lastDay = day;
      return `
        ${separator}
        <article class="chat-message ${mine ? "is-mine" : ""}">
          ${mine ? "" : `<span class="avatar avatar-sm">${escapeHtml(initials(message.sender?.full_name ?? "?"))}</span>`}
          <div class="chat-bubble">
            ${mine ? "" : `<strong class="chat-sender">${escapeHtml(message.sender?.full_name ?? "Usuario")} · ${escapeHtml(message.sender?.role ?? "")}</strong>`}
            <p>${escapeHtml(message.body)}</p>
            <span class="chat-time">${time(message.created_at)}</span>
          </div>
        </article>`;
    }).join("") : `<div class="chat-empty">${icon("chat", 22)}<p>Sé el primero en escribir en este grupo.</p></div>`;

    if (scroll) box.scrollTop = box.scrollHeight;
  }

  async function openGroup(group) {
    activeGroup = group;
    closeChannel();
    layout.classList.add("is-chat-open");
    root.querySelectorAll(".conversation").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.group === group.id);
    });

    panel.innerHTML = `
      <header class="chat-head">
        <button type="button" class="icon-btn mobile-only" data-back aria-label="Volver">${icon("chevron-right", 18)}</button>
        <span class="avatar avatar-group">${escapeHtml(initials(group.name))}</span>
        <div><strong>${escapeHtml(group.name)}</strong><small>${escapeHtml(group.course?.title ?? "")}</small></div>
      </header>
      <div class="chat-messages" id="chat-messages"></div>
      <form class="chat-form" id="chat-form">
        <textarea class="input" name="body" rows="1" maxlength="4000" required placeholder="Escribe un mensaje…" aria-label="Mensaje"></textarea>
        <button type="submit" class="btn btn-primary" aria-label="Enviar">${icon("send", 17)}</button>
      </form>`;

    panel.querySelector("[data-back]")?.addEventListener("click", () => layout.classList.remove("is-chat-open"));
    await loadMessages();

    panel.querySelector("#chat-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const textarea = event.target.querySelector("textarea");
      const body = textarea.value.trim();
      if (!body) return;
      const button = event.target.querySelector("button");
      button.disabled = true;
      const { error } = await supabase.from("messages").insert({
        group_id: group.id,
        sender_id: uid,
        body,
      });
      button.disabled = false;
      if (error) {
        toast(error.message, "error");
        return;
      }
      textarea.value = "";
      await loadMessages();
    });

    try {
      channel = supabase
        .channel(`group-chat-${group.id}-${Date.now()}`)
        .on("postgres_changes", {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `group_id=eq.${group.id}`,
        }, () => loadMessages())
        .subscribe();
    } catch (error) {
      console.warn("Realtime del chat no disponible:", error);
      channel = null;
    }
  }

  root.querySelectorAll(".conversation").forEach((button) => {
    button.addEventListener("click", () => {
      const group = unique.find((item) => item.id === button.dataset.group);
      if (group) openGroup(group);
    });
  });

  const initial = ctx.query.get("group");
  await openGroup(unique.find((group) => group.id === initial) ?? unique[0]);
}
