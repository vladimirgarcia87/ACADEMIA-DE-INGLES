// Crea usuarios (admin, profesor o estudiante) con service_role.
// Solo un administrador autenticado puede invocarla.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { env, json, preflight } from "../_shared/cors.ts";

type Payload = {
  email?: string;
  password?: string;
  full_name?: string;
  role?: "admin" | "teacher" | "student";
  phone?: string | null;
  level?: string | null;
};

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

    const { data: { user }, error: userError } = await caller.auth.getUser();
    if (userError || !user) return json({ error: "No autenticado" }, 401);

    const { data: profile } = await caller
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .single();

    if (profile?.role !== "admin") {
      return json({ error: "Solo un administrador puede crear usuarios" }, 403);
    }

    const payload = (await req.json()) as Payload;
    const email = payload.email?.trim().toLowerCase();
    const password = payload.password ?? "";
    const role = payload.role ?? "student";

    if (!email || !payload.full_name?.trim()) {
      return json({ error: "Nombre y correo son obligatorios" }, 400);
    }
    if (password.length < 8) {
      return json({ error: "La contraseña debe tener al menos 8 caracteres" }, 400);
    }
    if (!["admin", "teacher", "student"].includes(role)) {
      return json({ error: "Rol inválido" }, 400);
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: payload.full_name.trim() },
    });
    if (error) return json({ error: error.message }, 400);

    const { error: profileError } = await admin
      .from("profiles")
      .update({
        full_name: payload.full_name.trim(),
        role,
        phone: payload.phone ?? null,
        level: payload.level ?? null,
      })
      .eq("id", data.user.id);

    if (profileError) return json({ error: profileError.message }, 400);

    return json({ id: data.user.id, email: data.user.email, role });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Error inesperado";
    return json({ error: message }, 500);
  }
});
