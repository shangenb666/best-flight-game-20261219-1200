// input.js — keyboard and mouse intentions for Cinder & Salt. Held keys are
// polled each frame; one-shot keys (camera, chart, cargo…) queue as actions
// for main.js to apply, so a keypress is never eaten by a slow frame.

export function createInput(canvas) {
  const held = new Set();
  const actions = [];
  const mouse = { x: 0, y: 0, down: false, seen: false };

  const ACTION_KEYS = {
    Enter: "confirm", KeyC: "camera", KeyM: "chart", KeyL: "dusk", KeyN: "mute",
    KeyG: "gear", KeyP: "pause", KeyH: "help", Escape: "chart",
    Space: "drop", Digit1: "frame1", Digit2: "frame2", Digit3: "frame3", Digit4: "frame4",
  };

  window.addEventListener("keydown", (event) => {
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(event.code)) event.preventDefault();
    if (!event.repeat && ACTION_KEYS[event.code]) actions.push(ACTION_KEYS[event.code]);
    held.add(event.code);
  });
  window.addEventListener("keyup", (event) => held.delete(event.code));
  window.addEventListener("blur", () => held.clear());

  canvas.addEventListener("pointermove", (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    mouse.seen = true;
  });
  canvas.addEventListener("pointerdown", (event) => {
    mouse.down = true;
    if (event.button === 0) actions.push("drop");
  });
  window.addEventListener("pointerup", () => { mouse.down = false; });

  /** Intentions in [-1, 1]. Stick convention: pull (S / Down) climbs. */
  function poll() {
    let pitch = 0, roll = 0, throttleDelta = 0;
    if (held.has("ArrowDown") || held.has("KeyS")) pitch += 1;
    if (held.has("ArrowUp") || held.has("KeyW")) pitch -= 1;
    if (held.has("ArrowRight") || held.has("KeyD")) roll += 1;
    if (held.has("ArrowLeft") || held.has("KeyA")) roll -= 1;
    if (held.has("KeyR") || held.has("ShiftLeft") || held.has("ShiftRight")) throttleDelta += 1;
    if (held.has("KeyF") || held.has("ControlLeft") || held.has("ControlRight")) throttleDelta -= 1;
    // Mouse steering only while held down, so reading the HUD never banks her.
    if (mouse.down && mouse.seen) {
      roll += Math.max(-1, Math.min(1, mouse.x * 1.6));
      pitch += Math.max(-1, Math.min(1, -mouse.y * 1.4));
    }
    return {
      pitch: Math.max(-1, Math.min(1, pitch)),
      roll: Math.max(-1, Math.min(1, roll)),
      throttleDelta,
    };
  }

  function drainActions() {
    const out = actions.slice();
    actions.length = 0;
    return out;
  }

  return { poll, drainActions };
}
