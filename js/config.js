// ============================================================================
// Configuración pública del frontend.
// La anon key es pública por diseño: la seguridad real vive en RLS.
// ============================================================================

export const SUPABASE_URL = "https://tkxjufwcuahxqvcwxiah.supabase.co";
export const SUPABASE_ANON_KEY = "sb_publishable_3P1CwoeKaEwqtSwz_Op8Aw_5jL7rT0e";

// Opcional: clave pública VAPID para notificaciones push.
export const VAPID_PUBLIC_KEY = "BFfE81rZEnzzdU5-fW1OporY4UCf2_lnxGS4xRLVC4BNu4RDPWYq5mZzzERoDNTmJhy8Y0Pp2yuNEfSMTvzObek";

export const ACADEMY = {
  name: "LinguaBridge Academy",
  shortName: "LinguaBridge",
  tagline: "Tu puente al inglés",
  email: "hola@linguabridge.academy",
  phone: "+1 555 010 2030",
  whatsapp: "+1 555 010 2030",
  address: "Av. Central 123, Ciudad",
  currency: "USD",
};

export const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"];

export const LEVEL_INFO = {
  A1: { label: "Principiante", color: "#2f7d5b" },
  A2: { label: "Elemental", color: "#3d7f9e" },
  B1: { label: "Intermedio", color: "#7a5aa6" },
  B2: { label: "Intermedio alto", color: "#b45f2e" },
  C1: { label: "Avanzado", color: "#9d3d5c" },
  C2: { label: "Maestría", color: "#3a3f8f" },
};

export function isConfigured() {
  return !SUPABASE_URL.includes("YOUR-PROJECT") && !SUPABASE_ANON_KEY.startsWith("YOUR-");
}
