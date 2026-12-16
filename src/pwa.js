let playing = false,
  lock,
  waiting;
async function wake() {
  if (playing && navigator.wakeLock && !document.hidden && !lock) {
    try {
      lock = await navigator.wakeLock.request("screen");
      lock.addEventListener("release", () => (lock = null));
    } catch {}
  } else if (!playing && lock) await lock.release();
}
document.addEventListener("visibilitychange", wake);
let screen, registration, manual = false, changed = false, reloading = false;
function reloadTitle() {
  if (reloading) return;
  reloading = true;
  const field = document.querySelector("main.home #name");
  if (field) localStorage.name = field.value;
  location.reload();
}
function promptUpdate() {
  const button = document.querySelector(".upgrade");
  if (playing || screen === "joining" || screen === "title") {
    button?.remove();
    if (screen === "title") {
      if (changed) reloadTitle();
      else waiting?.postMessage("activate");
    }
    return;
  }
  if (!waiting || button || !screen) return;
  const update = document.createElement("button");
  update.className = "upgrade";
  update.textContent = "新しいバージョンに更新";
  update.onclick = () => {
    manual = true;
    waiting?.postMessage("activate");
  };
  document.body.append(update);
}
export function phaseChanged(phase) {
  screen = phase;
  playing = ["hide", "seek", "loading"].includes(phase);
  if (playing || phase === "joining") manual = false;
  promptUpdate();
  wake();
}
if ("serviceWorker" in navigator && !location.search.includes("emulator")) {
  let controlled = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    waiting = null;
    document.querySelector(".upgrade")?.remove();
    if (controlled) {
      changed = true;
      if (screen === "title" || manual) reloadTitle();
    }
    controlled = true;
  });
  function checkTitle() {
    if (screen === "title" && !document.hidden && navigator.onLine)
      registration?.update().catch(console.warn);
  }
  document.addEventListener("visibilitychange", checkTitle);
  window.addEventListener("online", checkTitle);
  setInterval(checkTitle, 60000);
  navigator.serviceWorker
    .register("./sw.js", { updateViaCache: "none" })
    .then((reg) => {
      registration = reg;
      function watch() {
        const sw = reg.installing;
        if (!sw) return;
        sw.onstatechange = () => {
          if (sw.state === "installed" && controlled) {
            waiting = sw;
            promptUpdate();
          }
        };
      }
      reg.onupdatefound = watch;
      watch();
      waiting = reg.waiting;
      promptUpdate();
    })
    .catch(console.warn);
}
