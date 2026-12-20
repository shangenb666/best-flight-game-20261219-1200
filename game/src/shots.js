// shots.js — deterministic screenshot scenes for Cinder & Salt, reached with
// ?shot=flight|cockpit|chart|debrief&seed=7. Each scene puts the real game
// into a real mid-sortie state (same flight model, same renderer, no mock
// art) and holds it there, so the four screenshots are honest frames of play:
// chase over the coast at ember light, the lit cockpit, the chart table with
// the ledger, and a filed debrief.

import { ROUTES } from "./world.js";
import { CAMERA, PHASE, createSortie, gateBudget } from "./state.js";

/** Park the plane on final approach to a chosen gate, mid-sortie. */
function approachGate(state, routeIndex, gateIndex, back, speed) {
  const gate = ROUTES[routeIndex].gates[gateIndex];
  state.routeIndex = routeIndex;
  state.gateIndex = gateIndex;
  const p = state.plane;
  p.x = gate.x - Math.sin(gate.heading) * back;
  p.z = gate.z - Math.cos(gate.heading) * back;
  p.alt = gate.alt + 36;
  p.heading = gate.heading;
  p.pitch = 0.04;
  p.roll = 0.16;
  p.speed = speed;
  p.throttle = 0.78;
  p.gearDown = false;
  p.onGround = false;
  p.fuel = 71;
  p.hull = 93;
  p.cargo = 4;
  state.gateClock = Math.min(gateBudget(state), 41);
  state.time = 612;
  return gate;
}

export function applyShot(state, name) {
  if (name === "flight") {
    // Cover: chase view at ember light, an ember gate dead ahead, the
    // caldera coast below, HUD tapes and minimap all live.
    state.phase = PHASE.FLYING;
    state.camera = CAMERA.CHASE;
    state.dusk = true;
    state.dayPhase = 0.94;
    approachGate(state, 3, 2, 820, 96);
    state.score = 2840;
    state.gatesLit = 11;
    state.gatesDark = 1;
    state.emberGates = 3;
    state.dropsHit = 2;
    state.message = "Ember gate ahead — triple points in this light. Mind the caldera shoulder.";
    state.messageUntil = state.time + 30;
    state.ledger[0].score += 640;
  } else if (name === "cockpit") {
    // The office: six lit gauges, attitude ball banked, gate on the glass.
    state.phase = PHASE.FLYING;
    state.camera = CAMERA.COCKPIT;
    state.dusk = false;
    state.dayPhase = 0.38;
    approachGate(state, 0, 1, 1250, 88);
    state.plane.roll = -0.22;
    state.plane.pitch = 0.09;
    state.score = 1620;
    state.gatesLit = 6;
    state.message = "Gate 2 on the nose. Port Cinder tower wishes you a profitable dusk.";
    state.messageUntil = state.time + 30;
  } else if (name === "chart") {
    // The chart table mid-sortie: every route, the live one numbered,
    // cargo circles, runways and the twelve-rival ledger.
    state.phase = PHASE.CHART;
    state.camera = CAMERA.CHASE;
    state.dusk = true;
    approachGate(state, 3, 4, 900, 92);
    state.score = 3410;
    state.gatesLit = 14;
    state.gatesDark = 2;
    state.ledger.forEach((rival, i) => { rival.score += 420 - i * 18; });
  } else if (name === "debrief") {
    // A filed page: grade stamp, gate rate, cargo, landings, ledger place.
    state.phase = PHASE.DEBRIEF;
    state.camera = CAMERA.CHASE;
    state.dusk = true;
    state.dayPhase = 0.95;
    approachGate(state, 5, 6, 1700, 84);
    state.plane.alt += 160;
    state.score = 4375;
    state.gatesLit = 19;
    state.gatesDark = 2;
    state.emberGates = 5;
    state.dropsHit = 3;
    state.dropsMissed = 1;
    state.landings = 2;
    state.bestLanding = 420;
    state.plane.hull = 81;
    state.finished = "landed";
    state.log = [
      { t: 540, text: "Cargo delivered: Lantern Rock keeper +520." },
      { t: 701, text: "Landing (greased) +420 at Brinehaven Dock." },
      { t: 884, text: "Ember gate threaded dead centre over the salt pans." },
    ];
  } else {
    return false;
  }
  return true;
}

/** Read ?shot=…&seed=… once at boot; ordinary play has neither. */
export function shotFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const name = params.get("shot");
  if (!name) return null;
  const seed = Number(params.get("seed") || 7);
  const state = createSortie(Number.isFinite(seed) ? seed : 7);
  return applyShot(state, name) ? state : null;
}
