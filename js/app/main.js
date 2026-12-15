import { supabase, isConfigured } from "../lib/supabase.js";
import { icon, toast } from "../lib/ui.js";
import { registerPWA } from "../pwa.js";
import { renderAuth } from "./auth.js";
import { renderShell } from "./shell.js";
import { createRouter } from "./router.js";

const root = document.getElementById("app-root");
const loader = document.getElementById("app-loader");

let profile = null;
let router = null;
let destroyShell = null;
let recovering = false;
let entering = false;

const AUTH_HASHES = ["#/registro", "#/login", "#/recuperar", "#/nueva-clave"];

function renderSetupNotice() {
  if (loader) loader.hidden = true;
  root.hidden = false;
  root.innerHTML = `
    <div class="setup-screen">
      <div class="setup-card card">
        <a class="brand" href="index.html">
          <span class="brand-mark">lb</span>
          <span class="brand-name">LinguaBridge<span>Academy</span></span>
        </a>
        <h1>Conecta tu Supabase</h1>
        <p>Esta plantilla está lista. Para activar el portal:</p>
        <ol>
          <li>Edita <code>js/config.js</code> con la URL y la anon key de tu proyecto.</li>
          <li>Aplica las migraciones <code>supabase/migrations</code> en orden.</li>
          <li>Regístrate y eleva tu usuario a admin con el SQL del README.</li>
        </ol>
        <pre><code>export const SUPABASE_URL = "https://tu-proyecto.supabase.co";
export const SUPABASE_ANON_KEY = "tu-anon-key";</code></pre>
        <a class="btn btn-primary" href="index.html">${icon("arrow-right", 16)} Volver al sitio</a>
      </div>
    </div>`;
}

async function refreshProfile() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return null;
  const { data } = await supabase.from("profiles").select("*").eq("id", session.user.id).maybeSingle();
  if (data) profile = data;
  return profile;
}

async function logout() {
  await supabase.auth.signOut();
}

function teardown() {
  router?.destroy();
  router = null;
  destroyShell?.();
  destroyShell = null;
  profile = null;
  root.innerHTML = "";
}

async function enterApp(session) {
  if (entering) return;
  if (!recovering && profile && root.querySelector(".app-shell")) return;

  entering = true;
  if (loader) loader.hidden = false;
  root.hidden = true;

  try {
    const profileQuery = supabase
      .from("profiles")
      .select("*")
      .eq("id", session.user.id)
      .maybeSingle();

    const timeout = new Promise((_, reject) => {
      setTimeout(() => reject(new Error("La conexión con la academia tardó demasiado. Revisa tu internet y vuelve a intentarlo.")), 15000);
    });

    const { data, error } = await Promise.race([profileQuery, timeout]);

    if (error) throw error;

    if (!data) {
      await supabase.auth.signOut();
      renderAuth(root, {
        mode: "login",
        message: "No encontramos tu perfil. Contacta a la academia para que lo creen.",
      });
      return;
    }

    if (!data.is_active) {
      await supabase.auth.signOut();
      renderAuth(root, {
        mode: "login",
        message: "Tu cuenta está desactivada. Escríbenos para reactivarla.",
      });
      return;
    }

    profile = data;
    recovering = false;

    if (AUTH_HASHES.includes(location.hash)) {
      history.replaceState(null, "", "#/dashboard");
    }

    root.innerHTML = "";
    if (loader) loader.hidden = true;
    root.hidden = false;

    const shell = renderShell(root, {
      profile,
      session,
      onLogout: logout,
    });
    destroyShell = shell.destroy;

    router = createRouter({
      profile,
      session,
      outlet: shell.outlet,
      onLogout: logout,
      refreshProfile,
    });
  } catch (error) {
    console.error(error);
    if (loader) loader.hidden = true;
    root.hidden = false;

    // Si ya hay un portal montado, no lo destruimos por un fallo secundario.
    if (root.querySelector(".app-shell")) {
      toast(error.message ?? "Ocurrió un error inesperado", "error");
    } else {
      renderAuth(root, {
        mode: "login",
        message: `No se pudo cargar tu perfil: ${error.message ?? "error inesperado"}`,
      });
    }
  } finally {
    entering = false;
  }
}

async function boot() {
  registerPWA();

  if (!isConfigured() || !supabase) {
    renderSetupNotice();
    return;
  }

  const recoveryLink = /type=recovery/.test(location.hash) || location.hash.includes("nueva-clave");
  if (recoveryLink) recovering = true;

  const { data: { session } } = await supabase.auth.getSession();

  if (recovering) {
    renderAuth(root, { mode: "new-password" });
    return;
  }
  if (session) {
    await enterApp(session);
  } else {
    if (loader) loader.hidden = true;
    renderAuth(root);
  }
}

if (supabase) {
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === "PASSWORD_RECOVERY") {
      recovering = true;
      if (loader) loader.hidden = true;
      renderAuth(root, { mode: "new-password" });
      return;
    }
    if (event === "SIGNED_OUT") {
      recovering = false;
      teardown();
      if (loader) loader.hidden = true;
      renderAuth(root);
      return;
    }
    if (event === "SIGNED_IN" && session && !recovering) {
      // Se difiere para no ejecutar consultas dentro del lock de auth.
      setTimeout(() => { enterApp(session); }, 0);
    }
  });
}

boot();
