// Envía una notificación Web Push a un usuario. Solo admin.
// Requiere las claves VAPID (pública en el frontend, privada aquí).
import webpush from "npm:web-push@3.6.7";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { env, json, preflight } from "../_shared/cors.ts";

Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;

  try {
    const supabaseUrl = env("SUPABASE_URL");
    const anonKey = env("SUPABASE_ANON_KEY");
    const serviceKey = env("SUPABASE_SERVICE_ROLE_KEY");

    const caller = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });
    const { data: { user } } = await caller.auth.getUser();
    if (!user) return json({ error: "No autenticado" }, 401);

    const { data: profile } = await caller
      .from("profiles").select("role").eq("id", user.id).single();
    if (profile?.role !== "admin") return json({ error: "No autorizado" }, 403);

    const { user_id, title, body, url } = await req.json() as {
      user_id?: string;
      title?: string;
      body?: string;
      url?: string;
    };
    if (!user_id || !title) return json({ error: "Faltan user_id y title" }, 400);

    webpush.setVapidDetails(
      "mailto:hola@linguabridge.academy",
      env("VAPID_PUBLIC_KEY"),
      env("VAPID_PRIVATE_KEY"),
    );

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: subscriptions } = await admin
      .from("push_subscriptions").select("*").eq("user_id", user_id);

    const payload = JSON.stringify({ title, body: body ?? "", url: url ?? "/app.html" });
    let sent = 0;

    for (const sub of subscriptions ?? []) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload,
        );
        sent++;
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await admin.from("push_subscriptions").delete().eq("id", sub.id);
        }
      }
    }

    return json({ sent });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Error inesperado";
    return json({ error: message }, 500);
  }
});
