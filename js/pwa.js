// Registro del service worker + instalación de la PWA.

export function registerPWA() {
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {
        // Sin service worker la app sigue funcionando online.
      });
    });
  }

  let deferredPrompt = null;
  const buttons = [...document.querySelectorAll("[data-install]")];

  const hide = () => buttons.forEach((button) => { button.hidden = true; });

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event;
    buttons.forEach((button) => { button.hidden = false; });
  });

  buttons.forEach((button) => {
    button.addEventListener("click", async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
      hide();
    });
  });

  window.addEventListener("appinstalled", hide);
}
