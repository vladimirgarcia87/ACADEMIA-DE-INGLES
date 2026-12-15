// Webhook de Stripe: verifica la firma y concilia el pago con la factura.
// Idempotente por stripe_event_id (Stripe puede reenviar el mismo evento).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { env, json } from "../_shared/cors.ts";

const encoder = new TextEncoder();

async function hmacHex(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return Array.from(new Uint8Array(signature))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  try {
    const payload = await req.text();
    const signature = req.headers.get("stripe-signature");
    const secret = env("STRIPE_WEBHOOK_SECRET");
    if (!signature) return new Response("Missing stripe-signature", { status: 400 });

    const parts: Record<string, string> = {};
    for (const part of signature.split(",")) {
      const [key, value] = part.split("=");
      if (key && value) parts[key] = value;
    }
    const timestamp = parts["t"];
    const expected = parts["v1"];
    if (!timestamp || !expected) return new Response("Malformed signature", { status: 400 });
    if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) {
      return new Response("Timestamp outside tolerance", { status: 400 });
    }

    const computed = await hmacHex(secret, `${timestamp}.${payload}`);
    if (!timingSafeEqual(computed, expected)) {
      return new Response("Invalid signature", { status: 400 });
    }

    const event = JSON.parse(payload) as {
      id: string;
      type: string;
      data: { object: Record<string, unknown> };
    };

    if (event.type === "checkout.session.completed") {
      const session = event.data.object as {
        id?: string;
        amount_total?: number;
        payment_intent?: string | null;
        metadata?: { invoice_id?: string };
      };
      const invoiceId = session.metadata?.invoice_id;

      if (invoiceId) {
        const admin = createClient(
          env("SUPABASE_URL"),
          env("SUPABASE_SERVICE_ROLE_KEY"),
          { auth: { persistSession: false, autoRefreshToken: false } },
        );

        const { data: invoice } = await admin
          .from("invoices")
          .select("id, status, amount_cents")
          .eq("id", invoiceId)
          .single();

        if (invoice) {
          await admin.from("payments").upsert(
            {
              invoice_id: invoiceId,
              amount_cents: session.amount_total ?? invoice.amount_cents,
              method: "stripe",
              status: "succeeded",
              reference: session.payment_intent ?? session.id ?? null,
              stripe_event_id: event.id,
            },
            { onConflict: "stripe_event_id", ignoreDuplicates: true },
          );

          if (invoice.status !== "paid") {
            await admin.from("invoices").update({
              status: "paid",
              paid_at: new Date().toISOString(),
              stripe_payment_intent: session.payment_intent ?? null,
              stripe_session_id: session.id ?? null,
            }).eq("id", invoiceId);
          }
        }
      }
    }

    return json({ received: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Error inesperado";
    return json({ error: message }, 500);
  }
});
