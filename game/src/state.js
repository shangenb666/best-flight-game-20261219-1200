// state.js — one sortie of Cinder & Salt: the flight model, the mission
// clock, gates that burn down, cargo, fuel, hull, weather and the ledger.
// Rendering reads this; input writes intentions into it; nothing here draws.

import { AIRFRAMES, DROP_ZONES, RIVALS, ROUTES, RUNWAYS, WORLD, placeName, terrainHeight } from "./world.js";

export const PHASE = { MENU: "menu", FLYING: "flying", CHART: "chart", PAUSED: "paused", DEBRIEF: "debrief" };
export const CAMERA = { CHASE: "chase", COCKPIT: "cockpit", TOWER: "tower" };

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function createSortie(seed = 7) {
  const home = RUNWAYS[WORLD.homeField];
  return {
    seed,
    phase: PHASE.MENU,
    camera: CAMERA.CHASE,
    time: 0,                 // seconds into the sortie
    dayPhase: 0.32,          // 0 dawn … 0.5 noon … 1 dusk; L jumps to ember light
    dusk: false,
    weather: { windDir: 0.8, windSpeed: 6, gust: 0, front: 0.35 },
    plane: {
      x: home.x - Math.sin(home.heading) * 420,
      z: home.z - Math.cos(home.heading) * 420,
      alt: home.elev + 3,
      heading: home.heading,
      pitch: 0, roll: 0,
      speed: 0,              // m/s along the nose
      throttle: 0,
      gearDown: true,
      onGround: true,
      frame: 0,              // index into AIRFRAMES
      fuel: AIRFRAMES[0].tank,
      hull: AIRFRAMES[0].hull,
      cargo: AIRFRAMES[0].cargo,
    },
    routeIndex: 0,
    gateIndex: 0,
    gateClock: 0,            // seconds left on the lit gate
    gatesLit: 0, gatesDark: 0, emberGates: 0,
    dropsHit: 0, dropsMissed: 0,
    landings: 0, bestLanding: null,
    score: 0,
    ledger: RIVALS.map((r) => ({ ...r })),
    crates: [],              // falling cargo: {x,z,alt,vx,vz,vy}
    message: "", messageUntil: 0,
    warnings: [],
    log: [],                 // debrief lines, newest last
    finished: null,          // "landed" | "ditched" | "fuel" | "hull"
  };
}

export function airframe(state) { return AIRFRAMES[state.plane.frame]; }
export function currentRoute(state) { return ROUTES[state.routeIndex % ROUTES.length]; }
export function currentGate(state) {
  const route = currentRoute(state);
  return route.gates[state.gateIndex % route.gates.length];
}

function say(state, text, seconds = 4) {
  state.message = text;
  state.messageUntil = state.time + seconds;
}

function logLine(state, text) { state.log.push({ t: state.time, text }); }

/** Gate clock: generous early, tight late; ember gates burn fastest. */
export function gateBudget(state) {
  const gate = currentGate(state);
  return Math.max(26, 78 - state.gateIndex * 5 - (gate.ember ? 14 : 0));
}

export function startSortie(state) {
  const fresh = createSortie(state.seed);
  Object.assign(state, fresh, { phase: PHASE.FLYING });
  state.plane.frame = fresh.plane.frame;
  state.gateClock = gateBudget(state);
  say(state, "Port Cinder tower: wind calm, runway yours. Thread the lit gates, mind the ledger.", 6);
  logLine(state, "Rolled from Port Cinder with a full mail sack.");
}

/**
 * Advance the sortie by dt seconds. `input` carries intentions in [-1,1]:
 * pitch, roll, throttleDelta, plus edge-triggered flags the caller clears.
 */
export function stepSortie(state, input, dt) {
  if (state.phase !== PHASE.FLYING) return;
  const p = state.plane;
  const frame = airframe(state);
  state.time += dt;

  // --- light and weather drift; dusk is a held ember glow, not a timer ---
  if (!state.dusk) state.dayPhase = clamp(state.dayPhase + dt / 1500, 0.08, 0.92);
  const w = state.weather;
  w.gust = Math.sin(state.time * 0.7) * 0.5 + Math.sin(state.time * 1.9) * 0.3;
  w.front = clamp(w.front + Math.sin(state.time * 0.013) * dt * 0.01, 0.1, 0.9);

  // --- controls: authority fades at low speed, bites at high speed ---
  p.throttle = clamp(p.throttle + (input.throttleDelta || 0) * dt * 0.55, 0, 1);
  const authority = clamp(p.speed / 55, 0.25, 1.15);
  p.roll = clamp(p.roll + (input.roll || 0) * dt * 2.4 * authority, -1.25, 1.25);
  if (!input.roll) p.roll *= Math.pow(0.35, dt);            // wings level themselves
  p.pitch = clamp(p.pitch + (input.pitch || 0) * dt * 1.5 * authority, -0.62, 0.62);
  if (!input.pitch) p.pitch *= Math.pow(0.5, dt);

  // --- energy: throttle pushes, drag and climbing bleed, diving pays back ---
  const thrust = p.throttle * (frame.top * 0.5);
  const drag = p.speed * p.speed * 0.005 + (p.gearDown ? p.speed * 0.05 : 0);
  const gravityAlong = -Math.sin(p.pitch) * 9.8;
  p.speed = clamp(p.speed + (thrust - drag + gravityAlong) * dt * 0.55, 0, frame.top * 1.35);
  const stallSpeed = 34;
  const lift = clamp((p.speed - stallSpeed) / 30, 0, 1);

  // --- integrate position with wind drift ---
  const turnRate = Math.sin(p.roll) * frame.turn * authority;
  p.heading = wrapAngle(p.heading + turnRate * dt);
  const climb = Math.sin(p.pitch) * p.speed * lift - (1 - lift) * 14;
  const ground = Math.max(0, terrainHeight(p.x, p.z));
  if (!p.onGround || p.speed > stallSpeed) {
    p.alt += climb * dt;
    p.onGround = false;
  }
  const vx = Math.sin(p.heading) * p.speed + Math.sin(w.windDir) * w.windSpeed * (1 + w.gust * 0.4);
  const vz = Math.cos(p.heading) * p.speed + Math.cos(w.windDir) * w.windSpeed * (1 + w.gust * 0.4);
  p.x = clamp(p.x + vx * dt, 300, WORLD.size - 300);
  p.z = clamp(p.z + vz * dt, 300, WORLD.size - 300);
  p.alt = Math.min(p.alt, WORLD.ceiling);

  // --- fuel and hull: the sortie's real clock ---
  if (p.throttle > 0.02) p.fuel = Math.max(0, p.fuel - dt * (0.045 + p.throttle * 0.21) * (100 / frame.tank));
  if (p.fuel <= 0 && p.throttle > 0) { p.throttle = 0; say(state, "Tanks dry. Glide for a strip, or the sea takes the mail."); logLine(state, "Fuel exhaustion — gliding."); }
  if (p.speed > frame.top * 1.22) p.hull = Math.max(0, p.hull - dt * 3.2);   // overspeed shudder
  if (p.hull <= 0) return finish(state, "hull", "The airframe gave up before the coast did.");

  // --- ground contact: landing, ditching or arrival-by-scenery ---
  if (p.alt <= ground + 2.5 && !p.onGround) {
    const sink = -climb;
    const nearStrip = RUNWAYS.some((r) => Math.hypot(p.x - r.x, p.z - r.z) < r.length * 0.62);
    if (ground <= 1 && sink < 9 && p.speed < 72) return finish(state, "ditched", "Ditched in the swell. The mail floats; pride does not.");
    if (sink > 11 || Math.abs(p.roll) > 0.55 || (p.speed > 88 && !nearStrip)) {
      p.hull = Math.max(0, p.hull - 34);
      if (p.hull <= 0) return finish(state, "hull", "Arrived by scenery. The ledger records it plainly.");
      say(state, "Hard arrival! Hull complaining. Climb away or put her down gently.");
      p.alt = ground + 26; p.pitch = Math.max(p.pitch, 0.18); p.speed *= 0.82;
    } else {
      p.alt = ground + 2.5; p.onGround = true; p.pitch = 0; p.roll *= 0.4;
      state.landings += 1;
      const grade = sink < 2.2 ? "greased" : sink < 5 ? "firm" : "arrived";
      const bonus = nearStrip ? (grade === "greased" ? 420 : grade === "firm" ? 260 : 120) : 60;
      state.score += bonus;
      if (!state.bestLanding || bonus > state.bestLanding) state.bestLanding = bonus;
      say(state, `${grade === "greased" ? "Greased it" : grade === "firm" ? "Firm touchdown" : "Down, somehow"} — +${bonus}. Throttle up to roll again, Enter to file the debrief.`);
      logLine(state, `Landing (${grade}) at ${placeName(p.x, p.z)} +${bonus}.`);
      if (nearStrip) { p.fuel = Math.min(frame.tank, p.fuel + frame.tank * 0.45); p.cargo = frame.cargo; }
    }
  }
  if (p.onGround) { p.alt = Math.max(0, terrainHeight(p.x, p.z)) + 2.5; if (p.speed < 4) p.throttle = Math.min(p.throttle, 0.25); }

  stepGates(state, dt);
  stepCrates(state, dt);
  stepLedger(state, dt);
  state.warnings = collectWarnings(state, stallSpeed, ground);
}

function stepGates(state, dt) {
  const p = state.plane;
  const gate = currentGate(state);
  state.gateClock -= dt;
  const dist = Math.hypot(p.x - gate.x, p.z - gate.z);
  const altErr = Math.abs(p.alt - gate.alt);
  if (dist < gate.radius && altErr < gate.radius * 0.95 && !p.onGround) {
    if (gate.ember && !state.dusk) {
      say(state, "Ember gate is dark in daylight — press L for ember light, or let it burn.");
    } else {
      const centre = 1 - Math.min(1, Math.hypot(dist, altErr) / gate.radius);
      const points = Math.round((gate.ember ? 900 : 320) * (0.55 + centre * 0.7) + state.gateClock * 4);
      state.score += points;
      state.gatesLit += 1;
      if (gate.ember) state.emberGates += 1;
      say(state, `${gate.ember ? "Ember gate" : "Gate"} ${state.gateIndex + 1} threaded — +${points}${centre > 0.8 ? " (dead centre)" : ""}.`);
      logLine(state, `${currentRoute(state).name} gate ${state.gateIndex + 1} +${points}.`);
      advanceGate(state);
      return;
    }
  }
  if (state.gateClock <= 0) {
    state.gatesDark += 1;
    for (const rival of state.ledger) rival.score += 140;   // the toll for a dark gate
    say(state, "Gate went dark. Every rival collects 140 from the ledger toll.");
    logLine(state, "A gate burned out; rivals collected the toll.");
    advanceGate(state);
  }
}

function advanceGate(state) {
  state.gateIndex += 1;
  if (state.gateIndex >= currentRoute(state).gates.length) {
    state.gateIndex = 0;
    state.routeIndex = (state.routeIndex + 1) % ROUTES.length;
    const bonus = 650;
    state.score += bonus;
    say(state, `Route complete — +${bonus}. Next: ${currentRoute(state).name}.`, 6);
    logLine(state, `Route complete +${bonus}; now ${currentRoute(state).name}.`);
  }
  state.gateClock = gateBudget(state);
}

/** Drop one crate; it falls with the plane's velocity and a little drag. */
export function dropCargo(state) {
  const p = state.plane;
  if (state.phase !== PHASE.FLYING || p.onGround) return;
  if (p.cargo <= 0) { say(state, "Hold is empty — land at a strip to reload mail."); return; }
  p.cargo -= 1;
  state.crates.push({
    x: p.x, z: p.z, alt: p.alt - 4,
    vx: Math.sin(p.heading) * p.speed * 0.92,
    vz: Math.cos(p.heading) * p.speed * 0.92,
    vy: 0,
  });
  say(state, `Crate away (${p.cargo} left in the hold).`);
}

function stepCrates(state, dt) {
  for (const crate of state.crates) {
    crate.vy -= 9.8 * dt * 0.55;                       // parachute drag
    crate.vy = Math.max(crate.vy, -23);
    crate.vx *= Math.pow(0.55, dt); crate.vz *= Math.pow(0.55, dt);
    crate.x += crate.vx * dt; crate.z += crate.vz * dt; crate.alt += crate.vy * dt;
    const ground = Math.max(0, terrainHeight(crate.x, crate.z));
    if (crate.alt <= ground + 1 && !crate.landed) {
      crate.landed = true;
      const zone = DROP_ZONES.find((d) => Math.hypot(crate.x - d.x, crate.z - d.z) < d.radius);
      if (zone) {
        state.dropsHit += 1; state.score += 520;
        say(state, `Crate in the ${zone.name} circle — +520, harbourmaster pays cash.`);
        logLine(state, `Cargo delivered: ${zone.name} +520.`);
      } else {
        state.dropsMissed += 1;
        say(state, ground <= 1 ? "Crate in the sea. The gulls send thanks." : "Crate down outside the circle. No pay, only paperwork.");
        logLine(state, "Cargo missed its circle.");
      }
    }
  }
  state.crates = state.crates.filter((c) => !c.landed || state.time % 1 < 0.5);
}

function stepLedger(state, dt) {
  // Rivals fly their own routes at their own pace; the leader is the clock
  // you are really racing, so she never quite stops.
  for (const rival of state.ledger) rival.score += dt * rival.pace * 2.1;
}

function collectWarnings(state, stallSpeed, ground) {
  const p = state.plane;
  const out = [];
  if (!p.onGround && p.speed < stallSpeed + 8) out.push("STALL");
  if (!p.onGround && p.alt - ground < 90 && p.pitch < -0.05) out.push("TERRAIN");
  if (p.fuel < airframe(state).tank * 0.16) out.push("FUEL LOW");
  if (p.hull < 32) out.push("HULL");
  if (state.gateClock < 12) out.push("GATE BURNING");
  return out;
}

export function finish(state, how, line) {
  state.finished = how;
  state.phase = PHASE.DEBRIEF;
  logLine(state, line);
}

/** Debrief arithmetic: grade, ledger place and the one-line verdict. */
export function debrief(state) {
  const place = 1 + state.ledger.filter((r) => r.score > state.score + 9000).length;
  const total = state.gatesLit + state.gatesDark;
  const grade = state.score >= 5200 ? "S" : state.score >= 3900 ? "A" : state.score >= 2600 ? "B"
    : state.score >= 1500 ? "C" : state.score >= 700 ? "D" : "E";
  return {
    grade, place,
    gateRate: total ? Math.round((state.gatesLit / total) * 100) : 0,
    verdict: grade === "S" ? "The harbourmaster frames this page of the ledger."
      : grade === "A" ? "A sortie the rivals will talk about at the bar."
      : grade === "B" ? "Honest mail flying. The coast respects it."
      : grade === "C" ? "Delivered, mostly. The gulls kept the rest."
      : "The ledger is kind: it only writes the number, not the story.",
  };
}
