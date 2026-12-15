// Crea una sesión de Stripe Checkout para una factura pendiente.
// El alumno puede pagar la suya; un admin puede generar el link de cualquiera.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { env, json, preflight } from "../_shared/cors.ts";

Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;

  try {
    const supabaseUrl = env("SUPABASE_URL");
    const anonKey = env("SUPABASE_ANON_KEY");
    const serviceKey = env("SUPABASE_SERVICE_ROLE_KEY");
    const stripeKey = env("STRIPE_SECRET_KEY");
    const appUrl = (Deno.env.get("APP_URL") ?? "http://localhost:3000").replace(/\/$/, "");

    const caller = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });

    const { data: { user }, error: userError } = await caller.auth.getUser();
    if (userError || !user) return json({ error: "No autenticado" }, 401);

    const { invoice_id } = await req.json();
    if (!invoice_id) return json({ error: "Falta invoice_id" }, 400);

    // RLS: el alumno solo ve sus facturas; el admin ve todas.
    const { data: invoice, error } = await caller
      .from("invoices")
      .select("id, number, amount_cents, currency, status, description, student_id")
      .eq("id", invoice_id)
      .single();

    if (error || !invoice) return json({ error: "Factura no encontrada" }, 404);
    if (invoice.status !== "open") return json({ error: "La factura no está pendiente de pago" }, 400);

    const { data: profile } = await caller
      .from("profiles").select("role").eq("id", user.id).single();
    if (invoice.student_id !== user.id && profile?.role !== "admin") {
      return json({ error: "No autorizado" }, 403);
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Factura de cortesía: se marca pagada sin pasar por Stripe.
    if (invoice.amount_cents === 0) {
      await admin.from("invoices")
        .update({ status: "paid", paid_at: new Date().toISOString() })
        .eq("id", invoice.id);
      return json({ free: true, message: "Factura marcada como pagada" });
    }

    const params = new URLSearchParams();
    params.set("mode", "payment");
    params.set("success_url", `${appUrl}/app.html#/pagos?checkout=success`);
    params.set("cancel_url", `${appUrl}/app.html#/pagos?checkout=cancel`);
    params.set("client_reference_id", invoice.id);
    params.set("metadata[invoice_id]", invoice.id);
    params.set("line_items[0][quantity]", "1");
    params.set("line_items[0][price_data][currency]", invoice.currency.toLowerCase());
    params.set("line_items[0][price_data][unit_amount]", String(invoice.amount_cents));
    params.set("line_items[0][price_data][product_data][name]", `Academia · Factura ${invoice.number}`);
    if (invoice.description) {
      params.set("line_items[0][price_data][product_data][description]", invoice.description);
    }
    if (user.email) params.set("customer_email", user.email);

    const stripeRes = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${stripeKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params,
    });

    const session = await stripeRes.json();
    if (!stripeRes.ok) {
      return json({ error: session?.error?.message ?? "Stripe rechazó la sesión" }, 502);
    }

    await admin.from("invoices")
      .update({ stripe_session_id: session.id })
      .eq("id", invoice.id);

    return json({ url: session.url, session_id: session.id });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Error inesperado";
    return json({ error: message }, 500);
  }
});
