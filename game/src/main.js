// main.js — Cinder & Salt boot and heartbeat: owns the sortie state, routes
// input actions to the simulation, keeps a fixed-step flight model under a
// requestAnimationFrame renderer, and turns score events into sound.

import { AIRFRAMES } from "./world.js";
import { CAMERA, PHASE, createSortie, dropCargo, finish, startSortie, stepSortie } from "./state.js";
import { VIEW, drawScene } from "./render.js";
import { createInput } from "./input.js";
import { createAudio } from "./audio.js";
import { shotFromUrl } from "./shots.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
canvas.width = VIEW.w;
canvas.height = VIEW.h;
document.getElementById("fallback").hidden = true;

const shotState = shotFromUrl();
const state = shotState || createSortie(7);
const input = createInput(canvas);
const audio = createAudio();
let showHelp = false;
let lastScore = state.score;
let lastDark = state.gatesDark;
let lastDrops = state.dropsHit;
let warnCooldown = 0;

function applyAction(action) {
  audio.wake();
  const p = state.plane;
  if (action.startsWith("frame") && state.phase === PHASE.MENU) {
    p.frame = Number(action.slice(5)) - 1;
    p.fuel = AIRFRAMES[p.frame].tank;
    p.hull = AIRFRAMES[p.frame].hull;
    p.cargo = AIRFRAMES[p.frame].cargo;
    return;
  }
  switch (action) {
    case "confirm":
      if (state.phase === PHASE.MENU || state.phase === PHASE.DEBRIEF) {
        const frame = p.frame;
        startSortie(state);
        state.plane.frame = frame;
        state.plane.fuel = AIRFRAMES[frame].tank;
        state.plane.hull = AIRFRAMES[frame].hull;
        state.plane.cargo = AIRFRAMES[frame].cargo;
        lastScore = 0; lastDark = 0; lastDrops = 0;
      } else if (state.phase === PHASE.FLYING && p.onGround && p.speed < 6) {
        finish(state, "landed", "Filed the debrief at the strip, mail intact.");
      }
      break;
    case "camera": {
      const order = [CAMERA.CHASE, CAMERA.COCKPIT, CAMERA.TOWER];
      state.camera = order[(order.indexOf(state.camera) + 1) % order.length];
      break;
    }
    case "chart":
      if (state.phase === PHASE.FLYING || state.phase === PHASE.PAUSED) state.phase = PHASE.CHART;
      else if (state.phase === PHASE.CHART) state.phase = PHASE.FLYING;
      break;
    case "dusk":
      state.dusk = !state.dusk;
      if (state.dusk) state.dayPhase = 0.94;
      state.message = state.dusk
        ? "Ember light. Ember gates are lit and worth triple; towns light their windows."
        : "Daylight again. Ember gates go dark until dusk.";
      state.messageUntil = state.time + 4;
      break;
    case "gear":
      p.gearDown = !p.gearDown;
      state.message = p.gearDown ? "Gear down — three greens, drag and dignity." : "Gear up. She slips through the air now.";
      state.messageUntil = state.time + 3;
      break;
    case "pause":
      if (state.phase === PHASE.FLYING) state.phase = PHASE.PAUSED;
      else if (state.phase === PHASE.PAUSED) state.phase = PHASE.FLYING;
      break;
    case "help":
      showHelp = !showHelp;
      break;
    case "mute":
      state.message = audio.toggleMute() ? "Sound off. The coast flies quiet." : "Sound on — engine, wind and harbour bell.";
      state.messageUntil = state.time + 3;
      break;
    case "drop":
      if (state.phase === PHASE.FLYING) { dropCargo(state); audio.drop(); }
      break;
  }
}

// Fixed-step simulation (120 Hz) under a free-running renderer: the flight
// model feels identical on a 60 Hz and a 144 Hz screen.
const STEP = 1 / 120;
let accumulator = 0;
let previous = performance.now();

function frame(now) {
  const wall = now / 1000;
  let dt = Math.min(0.1, (now - previous) / 1000);
  previous = now;

  for (const action of input.drainActions()) applyAction(action);

  if (!shotState) {
    accumulator += dt;
    const intentions = input.poll();
    while (accumulator >= STEP) {
      stepSortie(state, intentions, STEP);
      accumulator -= STEP;
    }
  }

  // Sound follows events the simulation already decided.
  if (state.score > lastScore) {
    if (state.dropsHit > lastDrops) audio.paid(); else audio.gate(state.dusk);
    lastScore = state.score; lastDrops = state.dropsHit;
  }
  if (state.gatesDark > lastDark) { audio.dark(); lastDark = state.gatesDark; }
  warnCooldown -= dt;
  if (state.warnings.length && warnCooldown <= 0 && state.phase === PHASE.FLYING) {
    audio.warn();
    warnCooldown = 1.6;
  }
  audio.update(state.plane, state.phase === PHASE.FLYING);

  drawScene(ctx, state, wall, showHelp);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
