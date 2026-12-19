// Keep an interactive game session alive even after all assets have loaded.
function reportInput(event) {
  if (event.isTrusted && !event.repeat) import.meta.hot?.send("preview:input");
}

window.addEventListener("pointerdown", reportInput, true);
window.addEventListener("keydown", reportInput, true);
