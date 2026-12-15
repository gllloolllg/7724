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
function promptUpdate() {
  if (playing || !waiting || document.querySelector(".upgrade")) return;
  const button = document.createElement("button");
  button.className = "upgrade";
  button.textContent = "新しいバージョンに更新";
  button.onclick = () => waiting.postMessage("activate");
  document.body.append(button);
}
export function phaseChanged(phase) {
  playing = ["hide", "seek", "loading"].includes(phase);
  if (playing) document.querySelector(".upgrade")?.remove();
  else promptUpdate();
  wake();
}
if ("serviceWorker" in navigator && !location.search.includes("emulator")) {
  const active = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (active && !playing) location.reload();
  });
  navigator.serviceWorker
    .register("./sw.js")
    .then((reg) => {
      waiting = reg.waiting;
      promptUpdate();
      reg.onupdatefound = () => {
        const sw = reg.installing;
        sw.onstatechange = () => {
          if (sw.state === "installed" && active) {
            waiting = sw;
            promptUpdate();
          }
        };
      };
    })
    .catch(console.warn);
}
