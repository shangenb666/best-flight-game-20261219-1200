// render.js — every pixel of Cinder & Salt, drawn in code on one canvas:
// a heightfield Ember Coast projected from behind (or inside) the aircraft,
// ember gates, lit towns, runways, the HUD tapes, the chart table and the
// debrief ledger page. No images, no fonts beyond the system stack.

import { AIRFRAMES, DROP_ZONES, ISLANDS, ROUTES, RUNWAYS, SEASON, TOWNS, WORLD, biomeAt, terrainHeight } from "./world.js";
import { CAMERA, PHASE, airframe, currentGate, currentRoute, debrief } from "./state.js";

export const VIEW = { w: 1280, h: 720, focal: 640 };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, t) => a + (b - a) * t;

function mix(c1, c2, t) {
  return `rgb(${Math.round(lerp(c1[0], c2[0], t))},${Math.round(lerp(c1[1], c2[1], t))},${Math.round(lerp(c1[2], c2[2], t))})`;
}

// Two palettes — working daylight and ember dusk — lerped by dayPhase.
const DAY = {
  skyTop: [62, 122, 178], skyMid: [126, 184, 219], skyLow: [214, 233, 240],
  sea: [38, 102, 138], seaFar: [92, 150, 182], sun: [255, 244, 200],
  sand: [222, 199, 150], pasture: [112, 164, 92], fields: [172, 176, 92],
  pinewood: [66, 116, 78], ashrock: [112, 98, 92], snowcap: [238, 242, 246],
  saltpan: [240, 236, 224], fog: [196, 220, 233],
};
const DUSK = {
  skyTop: [38, 42, 86], skyMid: [150, 84, 96], skyLow: [248, 158, 92],
  sea: [30, 58, 92], seaFar: [112, 92, 116], sun: [255, 176, 92],
  sand: [196, 150, 116], pasture: [76, 104, 72], fields: [128, 116, 76],
  pinewood: [44, 76, 62], ashrock: [92, 72, 70], snowcap: [232, 204, 198],
  saltpan: [228, 196, 170], fog: [214, 150, 124],
};

export function palette(state) {
  const t = state.dusk ? 1 : clamp(Math.abs(state.dayPhase - 0.5) * 1.5, 0, 0.75);
  const out = {};
  for (const key of Object.keys(DAY)) out[key] = [lerp(DAY[key][0], DUSK[key][0], t), lerp(DAY[key][1], DUSK[key][1], t), lerp(DAY[key][2], DUSK[key][2], t)];
  out.duskAmount = t;
  return out;
}

/**
 * Camera rig: chase sits behind and above the tail, cockpit sits at the
 * pilot's eyes, tower watches from the home field. Returns a projector that
 * maps chart metres to screen pixels, or null behind the camera.
 */
export function makeCamera(state) {
  const p = state.plane;
  let cx = p.x, cz = p.z, calt = p.alt, heading = p.heading, pitch = p.pitch, roll = p.roll;
  if (state.camera === CAMERA.CHASE) {
    const back = 46 + p.speed * 0.12;
    cx -= Math.sin(heading) * back; cz -= Math.cos(heading) * back;
    calt += 13 + p.speed * 0.02;
    pitch *= 0.55; roll *= 0.62;
  } else if (state.camera === CAMERA.TOWER) {
    const home = RUNWAYS[WORLD.homeField];
    cx = home.x + 320; cz = home.z - 260; calt = home.elev + 150;
    heading = Math.atan2(p.x - cx, p.z - cz); pitch = clamp(Math.atan2(p.alt - calt, Math.hypot(p.x - cx, p.z - cz)), -0.4, 0.4); roll = 0;
  }
  const sinH = Math.sin(heading), cosH = Math.cos(heading);
  const horizon = VIEW.h * 0.46 + Math.tan(pitch) * VIEW.focal;
  return {
    x: cx, z: cz, alt: calt, heading, pitch, roll, horizon,
    project(x, z, alt) {
      const dx = x - cx, dz = z - cz;
      const fwd = dx * sinH + dz * cosH;
      if (fwd < 6) return null;
      const right = dx * cosH - dz * sinH;
      let sx = VIEW.w / 2 + (right / fwd) * VIEW.focal;
      let sy = horizon - ((alt - calt) / fwd) * VIEW.focal;
      // Roll the whole world around the view centre, as a banked wing does.
      const ox = sx - VIEW.w / 2, oy = sy - VIEW.h / 2;
      const cr = Math.cos(-roll), sr = Math.sin(-roll);
      sx = VIEW.w / 2 + ox * cr - oy * sr;
      sy = VIEW.h / 2 + ox * sr + oy * cr;
      return { x: sx, y: sy, fwd, scale: VIEW.focal / fwd };
    },
  };
}

function drawSky(ctx, state, cam, pal) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.h);
  grad.addColorStop(0, mix(pal.skyTop, pal.skyTop, 0));
  grad.addColorStop(0.42, mix(pal.skyMid, pal.skyMid, 0));
  grad.addColorStop(0.62, mix(pal.skyLow, pal.skyLow, 0));
  grad.addColorStop(1, mix(pal.seaFar, pal.seaFar, 0));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);

  // Sun: fixed on the western bearing, so turning toward it flares the view.
  const sunBearing = 4.35;
  let rel = Math.atan2(Math.sin(sunBearing - cam.heading), Math.cos(sunBearing - cam.heading));
  const sunX = VIEW.w / 2 + Math.tan(clamp(rel, -1.2, 1.2)) * VIEW.focal;
  const sunY = cam.horizon - lerp(210, 26, pal.duskAmount);
  if (Math.abs(rel) < 1.25) {
    const glow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 260);
    glow.addColorStop(0, "rgba(255,220,160,0.85)");
    glow.addColorStop(0.25, "rgba(255,190,120,0.35)");
    glow.addColorStop(1, "rgba(255,190,120,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 260, sunY - 260, 520, 520);
    ctx.fillStyle = mix(pal.sun, pal.sun, 0);
    ctx.beginPath(); ctx.arc(sunX, sunY, 26, 0, Math.PI * 2); ctx.fill();
  }
  drawClouds(ctx, state, cam, pal);
}

function drawClouds(ctx, state, cam, pal) {
  // Deterministic billboard puffs on a 2600 m lattice at two decks.
  const cell = 2600;
  const baseX = Math.floor(cam.x / cell), baseZ = Math.floor(cam.z / cell);
  for (let deck = 0; deck < 2; deck++) {
    const alt = deck === 0 ? 1250 : 1850;
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) {
      const gx = baseX + i, gz = baseZ + j;
      let h = Math.imul(gx * 31 + deck * 7, 2654435761) ^ Math.imul(gz * 17, 40503);
      h = ((h ^ (h >>> 13)) >>> 0) / 4294967296;
      if (h < 0.34) continue;
      const x = (gx + 0.2 + h * 0.6) * cell + state.time * (6 + deck * 4);
      const z = (gz + 0.3 + ((h * 7) % 1) * 0.5) * cell;
      const pt = cam.project(x, z, alt + h * 160);
      if (!pt || pt.fwd > 15000) continue;
      const wdt = clamp(900 * pt.scale, 30, 460);
      const alpha = clamp(1.15 - pt.fwd / 13000, 0.12, 0.8);
      ctx.fillStyle = pal.duskAmount > 0.5 ? `rgba(255,196,168,${alpha})` : `rgba(255,255,255,${alpha})`;
      for (let puff = 0; puff < 5; puff++) {
        const px = pt.x + (puff - 2) * wdt * 0.24;
        const py = pt.y + Math.sin(puff * 2.1 + h * 9) * wdt * 0.05;
        ctx.beginPath();
        ctx.ellipse(px, py, wdt * (0.3 - Math.abs(puff - 2) * 0.045), wdt * 0.11, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

/**
 * The coast as a projected heightfield: rows of quads from just ahead of the
 * nose to the horizon, coloured by biome, shaded by slope, hazed by distance.
 * Sea quads get a sun-glitter speckle so water never reads as flat paint.
 */
function drawTerrain(ctx, state, cam, pal) {
  const rows = [];
  for (let i = 0; i <= 36; i++) rows.push(80 * Math.pow(1.158, i));   // 80 m … ~14 km
  const cols = 41;
  const sinH = Math.sin(cam.heading), cosH = Math.cos(cam.heading);
  const grid = rows.map((fwd) => {
    const half = fwd * 1.35;
    const row = [];
    for (let c = 0; c < cols; c++) {
      const right = -half + (2 * half * c) / (cols - 1);
      const x = cam.x + sinH * fwd + cosH * right;
      const z = cam.z + cosH * fwd - sinH * right;
      const h = terrainHeight(x, z);
      row.push({ x, z, h, pt: cam.project(x, z, Math.max(h, 0)) });
    }
    return row;
  });
  for (let r = grid.length - 2; r >= 0; r--) {
    for (let c = 0; c < cols - 1; c++) {
      const a = grid[r][c], b = grid[r][c + 1], d = grid[r + 1][c + 1], e = grid[r + 1][c];
      if (!a.pt || !b.pt || !d.pt || !e.pt) continue;
      const midH = (a.h + b.h + d.h + e.h) / 4;
      const midX = (a.x + d.x) / 2, midZ = (a.z + d.z) / 2;
      const biome = biomeAt(midX, midZ, midH);
      let colour = pal[biome] || pal.pasture;
      if (biome === "sea") colour = midH > -14 ? [86, 156, 172] : pal.sea;
      const slope = clamp(((e.h + d.h) - (a.h + b.h)) / Math.max(40, rows[r] * 0.35), -0.5, 0.5);
      const shade = biome === "sea" ? 1 : 1 + slope * 0.55;
      const fogT = clamp(rows[r] / 12500, 0, 0.82);
      const rgb = [0, 1, 2].map((k) => clamp(colour[k] * shade, 0, 255));
      ctx.fillStyle = mix(rgb, pal.fog, fogT);
      ctx.beginPath();
      ctx.moveTo(a.pt.x, a.pt.y); ctx.lineTo(b.pt.x, b.pt.y);
      ctx.lineTo(d.pt.x, d.pt.y); ctx.lineTo(e.pt.x, e.pt.y);
      ctx.closePath(); ctx.fill();
      if (biome === "sea" && rows[r] < 4200) {
        // Sun glitter: a few deterministic sparkles per near quad.
        const seed = Math.abs(Math.sin(midX * 0.013 + midZ * 0.017)) ;
        if (seed > 0.55) {
          ctx.fillStyle = `rgba(255,240,205,${0.1 + seed * 0.22})`;
          const gx = (a.pt.x + d.pt.x) / 2, gy = (a.pt.y + d.pt.y) / 2;
          ctx.fillRect(gx - 7, gy - 1, 14, 2);
        }
      }
    }
  }
}

function drawRunwaysAndTowns(ctx, state, cam, pal) {
  const lit = pal.duskAmount;
  for (const town of TOWNS) {
    if (Math.hypot(town.x - cam.x, town.z - cam.z) > 9500) continue;
    for (const house of town.houses) {
      const base = cam.project(house.x, house.z, house.h);
      if (!base || base.fwd > 9000) continue;
      const wdt = clamp(26 * base.scale, 1.5, 26);
      const hgt = clamp(house.tall * base.scale, 2, 64);
      ctx.fillStyle = house.warm > 0.5 ? "#e6dcc8" : "#cbbfa8";
      if (lit > 0.4) ctx.fillStyle = "#8a7a68";
      ctx.fillRect(base.x - wdt / 2, base.y - hgt, wdt, hgt);
      ctx.fillStyle = "#9a4a34";
      ctx.beginPath();
      ctx.moveTo(base.x - wdt / 2 - 1, base.y - hgt);
      ctx.lineTo(base.x, base.y - hgt - wdt * 0.42);
      ctx.lineTo(base.x + wdt / 2 + 1, base.y - hgt);
      ctx.closePath(); ctx.fill();
      if (lit > 0.25 && base.fwd < 5200) {
        ctx.fillStyle = `rgba(255,196,96,${0.35 + lit * 0.6})`;
        const wins = 2 + Math.floor(house.warm * 4);
        for (let i = 0; i < wins; i++) {
          ctx.fillRect(base.x - wdt / 3 + (i % 3) * wdt / 3, base.y - hgt * (0.25 + 0.2 * Math.floor(i / 3)), Math.max(1.6, wdt * 0.14), Math.max(1.6, wdt * 0.14));
        }
      }
    }
  }
  for (const strip of RUNWAYS) {
    const dx = Math.sin(strip.heading), dz = Math.cos(strip.heading);
    const px = Math.cos(strip.heading), pz = -Math.sin(strip.heading);
    const half = strip.length / 2, wid = 26;
    const corners = [
      [strip.x - dx * half - px * wid, strip.z - dz * half - pz * wid],
      [strip.x - dx * half + px * wid, strip.z - dz * half + pz * wid],
      [strip.x + dx * half + px * wid, strip.z + dz * half + pz * wid],
      [strip.x + dx * half - px * wid, strip.z + dz * half - pz * wid],
    ].map(([x, z]) => cam.project(x, z, strip.elev + 2));
    if (corners.some((c) => !c)) continue;
    ctx.fillStyle = "#3c4148";
    ctx.beginPath();
    corners.forEach((c, i) => (i ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y)));
    ctx.closePath(); ctx.fill();
    // Centreline dashes and threshold bars.
    ctx.strokeStyle = "rgba(245,242,230,0.9)";
    ctx.lineWidth = clamp(3 * corners[0].scale, 1, 5);
    ctx.setLineDash([14, 12]);
    const c0 = cam.project(strip.x - dx * half * 0.92, strip.z - dz * half * 0.92, strip.elev + 3);
    const c1 = cam.project(strip.x + dx * half * 0.92, strip.z + dz * half * 0.92, strip.elev + 3);
    if (c0 && c1) { ctx.beginPath(); ctx.moveTo(c0.x, c0.y); ctx.lineTo(c1.x, c1.y); ctx.stroke(); }
    ctx.setLineDash([]);
    // Edge lights, always on: a strip should read from miles out.
    for (let i = 0; i <= 10; i++) {
      const t = -half + (strip.length * i) / 10;
      for (const side of [-1, 1]) {
        const pt = cam.project(strip.x + dx * t + px * wid * side, strip.z + dz * t + pz * wid * side, strip.elev + 3);
        if (!pt) continue;
        ctx.fillStyle = i === 0 || i === 10 ? "#7ee2a0" : "#ffd98a";
        ctx.beginPath(); ctx.arc(pt.x, pt.y, clamp(2.6 * pt.scale, 1.2, 4.5), 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  // Lantern Rock lighthouse: striped tower, rotating beam after dusk.
  const rock = ISLANDS[5];
  const base = cam.project(rock.x, rock.z, Math.max(0, terrainHeight(rock.x, rock.z)));
  const top = cam.project(rock.x, rock.z, Math.max(0, terrainHeight(rock.x, rock.z)) + 88);
  if (base && top && base.fwd < 11000) {
    const wdt = clamp(15 * base.scale, 2, 20);
    for (let band = 0; band < 5; band++) {
      ctx.fillStyle = band % 2 ? "#c8452c" : "#f2ead8";
      const y0 = lerp(base.y, top.y, band / 5), y1 = lerp(base.y, top.y, (band + 1) / 5);
      ctx.fillRect(top.x - wdt / 2, y1, wdt, y0 - y1);
    }
    if (lit > 0.2) {
      const ang = state.time * 0.55;
      ctx.fillStyle = `rgba(255,226,150,${0.16 + lit * 0.2})`;
      ctx.beginPath();
      ctx.moveTo(top.x, top.y);
      ctx.lineTo(top.x + Math.cos(ang) * 420, top.y + Math.sin(ang) * 60 - 26);
      ctx.lineTo(top.x + Math.cos(ang) * 420, top.y + Math.sin(ang) * 60 + 26);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = "#ffe9a8";
    ctx.beginPath(); ctx.arc(top.x, top.y, clamp(4 * base.scale, 2, 7), 0, Math.PI * 2); ctx.fill();
  }
}

function drawGates(ctx, state, cam) {
  const route = currentRoute(state);
  route.gates.forEach((gate, i) => {
    const isCurrent = i === state.gateIndex;
    const done = i < state.gateIndex;
    if (done) return;
    const centre = cam.project(gate.x, gate.z, gate.alt);
    if (!centre || centre.fwd > 16000) return;
    const ringR = gate.radius * centre.scale;
    if (ringR < 3) return;
    // Ring plane faces along the route heading; project its rim honestly.
    const px = Math.cos(gate.heading), pz = -Math.sin(gate.heading);
    ctx.beginPath();
    for (let s = 0; s <= 36; s++) {
      const a = (s / 36) * Math.PI * 2;
      const x = gate.x + px * Math.cos(a) * gate.radius;
      const z = gate.z + pz * Math.cos(a) * gate.radius;
      const pt = cam.project(x, z, gate.alt + Math.sin(a) * gate.radius);
      if (!pt) continue;
      if (s === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y);
    }
    const dark = gate.ember && !state.dusk;
    const colour = dark ? "rgba(120,120,130,0.55)"
      : gate.ember ? "#ffb35c" : isCurrent ? "#7ee2a0" : "rgba(160,220,255,0.75)";
    ctx.strokeStyle = colour;
    ctx.lineWidth = isCurrent ? clamp(ringR * 0.07, 2.5, 9) : clamp(ringR * 0.05, 1.5, 5);
    ctx.shadowColor = colour; ctx.shadowBlur = isCurrent ? 18 : 6;
    ctx.stroke(); ctx.shadowBlur = 0;
    if (isCurrent) {
      ctx.fillStyle = gate.ember ? "rgba(255,179,92,0.10)" : "rgba(126,226,160,0.10)";
      ctx.fill();
      // Burning clock arc + label: distance, gate number, seconds left.
      const frac = clamp(state.gateClock / 78, 0, 1);
      ctx.strokeStyle = state.gateClock < 12 ? "#ff6a5c" : "#ffe9a8";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(centre.x, centre.y, ringR + 10, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2);
      ctx.stroke();
      const distKm = (Math.hypot(state.plane.x - gate.x, state.plane.z - gate.z) / 1000).toFixed(1);
      label(ctx, centre.x, centre.y - ringR - 26,
        `${gate.ember ? "EMBER GATE" : "GATE"} ${i + 1}/8 · ${distKm} km · ${Math.ceil(state.gateClock)}s`,
        dark ? "#b9bec6" : "#eafff0");
      // Guide diamonds from nose to gate so the line is flyable at a glance.
      for (let s = 1; s <= 4; s++) {
        const t = s / 5;
        const gx = lerp(state.plane.x, gate.x, t), gz = lerp(state.plane.z, gate.z, t);
        const pt = cam.project(gx, gz, lerp(state.plane.alt, gate.alt, t));
        if (!pt) continue;
        ctx.fillStyle = "rgba(255,233,168,0.8)";
        ctx.save(); ctx.translate(pt.x, pt.y); ctx.rotate(Math.PI / 4);
        ctx.fillRect(-4, -4, 8, 8); ctx.restore();
      }
    }
  });
  // Drop zones: painted circle + crate parachutes already falling.
  for (const zone of DROP_ZONES) {
    const c = cam.project(zone.x, zone.z, zone.elev + 2);
    if (!c || c.fwd > 9000) continue;
    ctx.strokeStyle = "rgba(255,209,102,0.85)";
    ctx.lineWidth = clamp(2.4 * c.scale, 1, 4);
    ctx.beginPath();
    ctx.ellipse(c.x, c.y, zone.radius * c.scale, zone.radius * c.scale * 0.32, 0, 0, Math.PI * 2);
    ctx.stroke();
    if (c.fwd < 4200) label(ctx, c.x, c.y - 14, `DROP · ${zone.name}`, "#ffe9a8");
  }
  for (const crate of state.crates) {
    const pt = cam.project(crate.x, crate.z, crate.alt);
    if (!pt) continue;
    ctx.fillStyle = "#f2ead8";
    ctx.beginPath(); ctx.arc(pt.x, pt.y - 10, clamp(9 * pt.scale, 3, 14), Math.PI, 0); ctx.fill();
    ctx.fillStyle = "#8a5a34";
    const s = clamp(7 * pt.scale, 2.5, 10);
    ctx.fillRect(pt.x - s / 2, pt.y - 2, s, s);
  }
}

function label(ctx, x, y, text, colour) {
  ctx.font = "600 14px 'Avenir Next', system-ui, sans-serif";
  ctx.textAlign = "center";
  const w = ctx.measureText(text).width + 16;
  ctx.fillStyle = "rgba(8,20,30,0.62)";
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - 13, w, 22, 6); ctx.fill();
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y + 3);
}

/** The aircraft from behind: built, painted, banked, prop a blur disc. */
function drawAircraft(ctx, state, t) {
  const p = state.plane;
  const frame = airframe(state);
  const cx = VIEW.w / 2, cy = VIEW.h * 0.66 + Math.sin(t * 2.1) * 3 - p.pitch * 60;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(p.roll * 0.85);
  const s = 1.55;
  ctx.scale(s, s);
  // Shadow-side wing first, then the lit one, so bank reads in the paint.
  const wing = (side) => {
    ctx.fillStyle = side < 0 ? shade(frame.paint, 0.78) : frame.paint;
    ctx.beginPath();
    ctx.moveTo(side * 8, -2);
    ctx.lineTo(side * 118, 16 + Math.abs(p.roll) * side * -6);
    ctx.lineTo(side * 122, 26);
    ctx.lineTo(side * 10, 14);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = frame.trim;
    ctx.fillRect(side > 0 ? 96 : -122, side > 0 ? 19 : 20, 26, 6);
    // Aileron hinge line + registration stripes.
    ctx.strokeStyle = "rgba(20,30,40,0.35)"; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(side * 44, 8); ctx.lineTo(side * 112, 22); ctx.stroke();
  };
  wing(-1); wing(1);
  // Tailplane and fin with the company flash.
  ctx.fillStyle = shade(frame.paint, 0.9);
  ctx.beginPath();
  ctx.moveTo(-44, 34); ctx.lineTo(44, 34); ctx.lineTo(38, 44); ctx.lineTo(-38, 44);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = frame.trim;
  ctx.beginPath();
  ctx.moveTo(-4, 40); ctx.lineTo(0, -6); ctx.lineTo(7, -4); ctx.lineTo(6, 40);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#fff7e0";
  ctx.font = "700 9px system-ui, sans-serif"; ctx.textAlign = "center";
  ctx.fillText("C&S", 1, 22);
  // Fuselage: tapered body, canopy glass, mail pods, exhaust stubs.
  const body = ctx.createLinearGradient(-16, 0, 16, 0);
  body.addColorStop(0, shade(frame.paint, 0.72));
  body.addColorStop(0.5, frame.paint);
  body.addColorStop(1, shade(frame.paint, 0.86));
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -58);
  ctx.bezierCurveTo(15, -44, 17, -8, 13, 30);
  ctx.bezierCurveTo(10, 46, 5, 52, 0, 52);
  ctx.bezierCurveTo(-5, 52, -10, 46, -13, 30);
  ctx.bezierCurveTo(-17, -8, -15, -44, 0, -58);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = frame.trim;
  ctx.fillRect(-14, 8, 28, 7);
  const glass = ctx.createLinearGradient(0, -46, 0, -14);
  glass.addColorStop(0, "#bfe6f5"); glass.addColorStop(1, "#2e5a74");
  ctx.fillStyle = glass;
  ctx.beginPath(); ctx.ellipse(0, -30, 9.5, 17, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.65)"; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.ellipse(-3, -36, 3.4, 8, -0.3, 0, Math.PI * 2); ctx.stroke();
  // Cargo pods under each wing, one per crate still aboard.
  for (let i = 0; i < Math.min(4, p.cargo); i++) {
    const side = i % 2 ? 1 : -1, rank = Math.floor(i / 2);
    ctx.fillStyle = "#8a5a34";
    ctx.beginPath(); ctx.roundRect(side * (30 + rank * 26) - 8, 20, 16, 10, 3); ctx.fill();
    ctx.fillStyle = "#c8452c"; ctx.fillRect(side * (30 + rank * 26) - 8, 24, 16, 2.4);
  }
  // Gear legs when down; prop blur ahead of the nose.
  if (p.gearDown) {
    ctx.strokeStyle = "#2c343c"; ctx.lineWidth = 3;
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(side * 9, 16); ctx.lineTo(side * 15, 38); ctx.stroke();
      ctx.fillStyle = "#1c2229";
      ctx.beginPath(); ctx.ellipse(side * 16, 42, 5, 8, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (p.throttle > 0.03) {
    ctx.fillStyle = `rgba(30,38,46,${0.1 + p.throttle * 0.16})`;
    ctx.beginPath(); ctx.ellipse(0, -60, 34, 7, 0, 0, Math.PI * 2); ctx.fill();
  }
  // Nav lights: port red, starboard green, tail strobe.
  const blink = Math.sin(t * 6) > 0.55;
  ctx.fillStyle = "#ff5040"; ctx.beginPath(); ctx.arc(-121, 22, 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#3ce882"; ctx.beginPath(); ctx.arc(121, 22, 3.4, 0, Math.PI * 2); ctx.fill();
  if (blink) { ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(0, 52, 3, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(((n >> 16) & 255) * f, 0, 255), g = clamp(((n >> 8) & 255) * f, 0, 255), b = clamp((n & 255) * f, 0, 255);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

/** Cockpit: glareshield, six lit gauges, compass card, yoke that moves. */
function drawCockpit(ctx, state, t) {
  const p = state.plane;
  const frame = airframe(state);
  // Windshield pillars and roof.
  ctx.fillStyle = "#20262e";
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(210, 0); ctx.lineTo(120, 470); ctx.lineTo(0, 560); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(VIEW.w, 0); ctx.lineTo(1070, 0); ctx.lineTo(1160, 470); ctx.lineTo(VIEW.w, 560); ctx.closePath(); ctx.fill();
  ctx.fillRect(0, 0, VIEW.w, 44);
  // Mail reticle on the glass.
  ctx.strokeStyle = "rgba(126,226,160,0.85)"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(VIEW.w / 2, VIEW.h * 0.42, 30, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(VIEW.w / 2 - 46, VIEW.h * 0.42); ctx.lineTo(VIEW.w / 2 - 14, VIEW.h * 0.42);
  ctx.moveTo(VIEW.w / 2 + 14, VIEW.h * 0.42); ctx.lineTo(VIEW.w / 2 + 46, VIEW.h * 0.42);
  ctx.stroke();
  // Panel.
  const panelY = 468;
  const panel = ctx.createLinearGradient(0, panelY, 0, VIEW.h);
  panel.addColorStop(0, "#39424d"); panel.addColorStop(0.12, "#272f38"); panel.addColorStop(1, "#171d24");
  ctx.fillStyle = panel;
  ctx.beginPath();
  ctx.moveTo(0, VIEW.h); ctx.lineTo(0, panelY + 40);
  ctx.quadraticCurveTo(VIEW.w / 2, panelY - 58, VIEW.w, panelY + 40);
  ctx.lineTo(VIEW.w, VIEW.h); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "rgba(255,196,96,0.35)"; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, panelY + 40); ctx.quadraticCurveTo(VIEW.w / 2, panelY - 58, VIEW.w, panelY + 40); ctx.stroke();

  gauge(ctx, 300, 592, 74, "AIRSPEED kt", p.speed * 1.944, 0, 340, (v) => Math.round(v));
  attitude(ctx, 492, 592, 80, p.pitch, p.roll);
  gauge(ctx, 684, 592, 74, "ALTITUDE ft", p.alt * 3.281, 0, 9000, (v) => Math.round(v / 100) * 100);
  gauge(ctx, 876, 592, 62, "RPM x100", p.throttle * 27, 0, 30, (v) => v.toFixed(0));
  gauge(ctx, 1024, 592, 62, "FUEL", (p.fuel / frame.tank) * 100, 0, 100, (v) => `${Math.round(v)}%`);
  // Heading card + gate readout on the glareshield.
  const headingDeg = ((p.heading * 180) / Math.PI + 360) % 360;
  plate(ctx, VIEW.w / 2 - 150, 442, 300, 40, `HDG ${String(Math.round(headingDeg)).padStart(3, "0")}°   GATE ${state.gateIndex + 1}/8   ${Math.ceil(state.gateClock)}s`);
  plate(ctx, 96, 442, 250, 40, `${frame.name}`);
  plate(ctx, VIEW.w - 346, 442, 250, 40, `SCORE ${state.score.toLocaleString("en-US")}`);
  // Yoke, deflected by the actual controls.
  ctx.save();
  ctx.translate(VIEW.w / 2, 682);
  ctx.rotate(p.roll * 0.7);
  ctx.strokeStyle = "#11161c"; ctx.lineWidth = 15; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(-86, -34); ctx.quadraticCurveTo(0, 16, 86, -34); ctx.stroke();
  ctx.strokeStyle = "#2c343c"; ctx.lineWidth = 9;
  ctx.beginPath(); ctx.moveTo(-86, -34); ctx.quadraticCurveTo(0, 16, 86, -34); ctx.stroke();
  ctx.fillStyle = "#c8452c";
  ctx.beginPath(); ctx.arc(0, -2, 13, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#fff7e0"; ctx.font = "700 10px system-ui"; ctx.textAlign = "center";
  ctx.fillText("C&S", 0, 2);
  ctx.restore();
  if (Math.sin(t * 6) > 0.55 && state.warnings.length) {
    ctx.fillStyle = "#ff6a5c"; ctx.font = "800 20px system-ui"; ctx.textAlign = "center";
    ctx.fillText(state.warnings.join("   ·   "), VIEW.w / 2, 428);
  }
}

function plate(ctx, x, y, w, h, text) {
  ctx.fillStyle = "rgba(10,18,26,0.82)";
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 8); ctx.fill();
  ctx.strokeStyle = "rgba(255,196,96,0.5)"; ctx.lineWidth = 1.4; ctx.stroke();
  ctx.fillStyle = "#ffe9a8";
  ctx.font = "700 19px 'Avenir Next', system-ui, sans-serif"; ctx.textAlign = "center";
  ctx.fillText(text, x + w / 2, y + h / 2 + 7);
}

function gauge(ctx, cx, cy, r, name, value, lo, hi, fmt) {
  ctx.fillStyle = "#0d1319";
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = "#57636f"; ctx.lineWidth = 4; ctx.stroke();
  ctx.strokeStyle = "rgba(255,196,96,0.55)"; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(cx, cy, r - 5, 0, Math.PI * 2); ctx.stroke();
  const a0 = Math.PI * 0.75, a1 = Math.PI * 2.25;
  for (let i = 0; i <= 10; i++) {
    const a = a0 + ((a1 - a0) * i) / 10;
    ctx.strokeStyle = "#d9e6ee"; ctx.lineWidth = i % 5 === 0 ? 3 : 1.6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 14), cy + Math.sin(a) * (r - 14));
    ctx.lineTo(cx + Math.cos(a) * (r - 6), cy + Math.sin(a) * (r - 6));
    ctx.stroke();
  }
  const frac = clamp((value - lo) / (hi - lo), 0, 1);
  const a = a0 + (a1 - a0) * frac;
  ctx.strokeStyle = "#ffb35c"; ctx.lineWidth = 4; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * (r - 16), cy + Math.sin(a) * (r - 16)); ctx.stroke();
  ctx.fillStyle = "#e8eef2"; ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#ffe9a8"; ctx.font = "700 17px system-ui"; ctx.textAlign = "center";
  ctx.fillText(fmt(value), cx, cy + r * 0.52);
  ctx.fillStyle = "#9fb4c2"; ctx.font = "600 11px system-ui";
  ctx.fillText(name, cx, cy + r * 0.72);
}

function attitude(ctx, cx, cy, r, pitch, roll) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy); ctx.rotate(-roll);
  const off = clamp(pitch, -0.6, 0.6) * r * 1.15;
  ctx.fillStyle = "#4a90c2"; ctx.fillRect(-r, -r + off, r * 2, r - off);
  ctx.fillStyle = "#8a5a34"; ctx.fillRect(-r, off, r * 2, r);
  ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(-r, off); ctx.lineTo(r, off); ctx.stroke();
  ctx.lineWidth = 1.6;
  for (const d of [-0.4, -0.2, 0.2, 0.4]) {
    const y = off + d * r;
    ctx.beginPath(); ctx.moveTo(-r * 0.32, y); ctx.lineTo(r * 0.32, y); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = "#57636f"; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = "#ffd166"; ctx.lineWidth = 5; ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.62, cy); ctx.lineTo(cx - r * 0.18, cy); ctx.lineTo(cx, cy + 9);
  ctx.lineTo(cx + r * 0.18, cy); ctx.lineTo(cx + r * 0.62, cy);
  ctx.stroke();
  ctx.fillStyle = "#9fb4c2"; ctx.font = "600 11px system-ui"; ctx.textAlign = "center";
  ctx.fillText("ATTITUDE", cx, cy + r + 18);
}

/** HUD for chase/tower: compass tape, speed and altitude tapes, minimap,
 *  sortie ledger strip, message banner and flashing warnings. */
function drawHud(ctx, state, t) {
  const p = state.plane;
  const frame = airframe(state);
  const headingDeg = ((p.heading * 180) / Math.PI + 360) % 360;
  // Compass tape.
  ctx.fillStyle = "rgba(8,20,30,0.55)";
  ctx.beginPath(); ctx.roundRect(VIEW.w / 2 - 260, 14, 520, 40, 9); ctx.fill();
  ctx.font = "700 16px system-ui"; ctx.textAlign = "center";
  for (let d = -60; d <= 60; d += 15) {
    const deg = ((Math.round(headingDeg / 15) * 15 + d) % 360 + 360) % 360;
    const x = VIEW.w / 2 + (deg - headingDeg > 180 ? deg - headingDeg - 360 : deg - headingDeg < -180 ? deg - headingDeg + 360 : deg - headingDeg) * 4.2;
    if (x < VIEW.w / 2 - 250 || x > VIEW.w / 2 + 250) continue;
    const card = { 0: "N", 45: "NE", 90: "E", 135: "SE", 180: "S", 225: "SW", 270: "W", 315: "NW" }[deg];
    ctx.fillStyle = card ? "#ffe9a8" : "#b9d2e0";
    ctx.fillText(card || String(deg).padStart(3, "0"), x, 40);
  }
  ctx.fillStyle = "#7ee2a0";
  ctx.beginPath(); ctx.moveTo(VIEW.w / 2 - 8, 56); ctx.lineTo(VIEW.w / 2 + 8, 56); ctx.lineTo(VIEW.w / 2, 66); ctx.closePath(); ctx.fill();
  plate(ctx, VIEW.w / 2 - 62, 70, 124, 34, `HDG ${String(Math.round(headingDeg)).padStart(3, "0")}°`);

  tape(ctx, 26, 150, 92, 380, p.speed * 1.944, 40, "KT", "#7ee2a0");
  tape(ctx, VIEW.w - 118, 150, 92, 380, p.alt * 3.281, 400, "FT", "#ffd166");
  // Vertical speed + throttle arc beside the altitude tape.
  const vs = Math.sin(p.pitch) * p.speed * 196.85;
  plate(ctx, VIEW.w - 150, 544, 124, 34, `${vs >= 0 ? "▲" : "▼"} ${Math.abs(Math.round(vs / 50) * 50)} fpm`);

  // Sortie strip, top-left: route, gate, clock, score, ledger leader.
  const leader = [...state.ledger].sort((a, b) => b.score - a.score)[0];
  ctx.fillStyle = "rgba(8,20,30,0.62)";
  ctx.beginPath(); ctx.roundRect(18, 14, 372, 108, 10); ctx.fill();
  ctx.textAlign = "left";
  ctx.fillStyle = "#ffe9a8"; ctx.font = "800 19px system-ui";
  ctx.fillText(`${currentRoute(state).name}`, 34, 42);
  ctx.fillStyle = "#d9e6ee"; ctx.font = "600 15px system-ui";
  ctx.fillText(`Gate ${state.gateIndex + 1}/8 · ${Math.ceil(state.gateClock)}s · ${state.dusk ? "EMBER LIGHT" : "daylight"}`, 34, 66);
  ctx.fillText(`Score ${state.score.toLocaleString("en-US")} · gates ${state.gatesLit} lit / ${state.gatesDark} dark`, 34, 88);
  ctx.fillStyle = "#ffb35c";
  ctx.fillText(`Ledger: ${leader.name} ${Math.round(leader.score).toLocaleString("en-US")} · ${SEASON.label}`, 34, 110);

  // Bottom-right: fuel, hull, cargo, throttle as honest bars.
  const bx = VIEW.w - 302, by = VIEW.h - 138;
  ctx.fillStyle = "rgba(8,20,30,0.62)";
  ctx.beginPath(); ctx.roundRect(bx, by, 284, 120, 10); ctx.fill();
  bar(ctx, bx + 16, by + 16, 252, "FUEL", p.fuel / frame.tank, "#ffd166");
  bar(ctx, bx + 16, by + 46, 252, "HULL", p.hull / frame.hull, "#7ee2a0");
  bar(ctx, bx + 16, by + 76, 252, "THROTTLE", p.throttle, "#ffb35c");
  ctx.fillStyle = "#d9e6ee"; ctx.font = "600 14px system-ui"; ctx.textAlign = "left";
  ctx.fillText(`Cargo crates: ${p.cargo}  (Space drops)`, bx + 16, by + 112);

  drawMinimap(ctx, state, 18, VIEW.h - 218, 200);

  if (state.message && state.time < state.messageUntil) {
    ctx.font = "600 18px system-ui";
    const w = Math.min(880, ctx.measureText(state.message).width + 36);
    ctx.fillStyle = "rgba(8,20,30,0.72)";
    ctx.beginPath(); ctx.roundRect(VIEW.w / 2 - w / 2, VIEW.h - 64, w, 42, 10); ctx.fill();
    ctx.strokeStyle = "rgba(255,196,96,0.45)"; ctx.stroke();
    ctx.fillStyle = "#f4ecd8"; ctx.textAlign = "center";
    ctx.fillText(state.message, VIEW.w / 2, VIEW.h - 37);
  }
  if (state.warnings.length && Math.sin(t * 6) > -0.2) {
    ctx.fillStyle = "rgba(120,18,12,0.78)";
    const text = state.warnings.join("   ·   ");
    ctx.font = "800 19px system-ui";
    const w = ctx.measureText(text).width + 36;
    ctx.beginPath(); ctx.roundRect(VIEW.w / 2 - w / 2, 116, w, 40, 9); ctx.fill();
    ctx.fillStyle = "#ffe2dc"; ctx.textAlign = "center";
    ctx.fillText(text, VIEW.w / 2, 143);
  }
}

function tape(ctx, x, y, w, h, value, step, unit, colour) {
  ctx.fillStyle = "rgba(8,20,30,0.55)";
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill();
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.clip();
  ctx.font = "600 14px system-ui"; ctx.textAlign = "right";
  const base = Math.round(value / step) * step;
  for (let i = -6; i <= 6; i++) {
    const v = base + i * step;
    if (v < 0) continue;
    const yy = y + h / 2 - (v - value) * (h / (step * 7));
    ctx.strokeStyle = "rgba(217,230,238,0.6)"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(x + w - 18, yy); ctx.lineTo(x + w - 6, yy); ctx.stroke();
    ctx.fillStyle = "#d9e6ee";
    ctx.fillText(v.toLocaleString("en-US"), x + w - 24, yy + 5);
  }
  ctx.restore();
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(x + w - 2, y + h / 2 - 13); ctx.lineTo(x + w + 12, y + h / 2); ctx.lineTo(x + w - 2, y + h / 2 + 13);
  ctx.closePath(); ctx.fill();
  plate(ctx, x - 6, y + h / 2 - 19, w + 4, 38, `${Math.round(value).toLocaleString("en-US")} ${unit}`);
}

function bar(ctx, x, y, w, name, frac, colour) {
  ctx.fillStyle = "#b9d2e0"; ctx.font = "700 12px system-ui"; ctx.textAlign = "left";
  ctx.fillText(name, x, y + 4);
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.beginPath(); ctx.roundRect(x + 78, y - 8, w - 78, 13, 6); ctx.fill();
  ctx.fillStyle = frac < 0.18 ? "#ff6a5c" : colour;
  ctx.beginPath(); ctx.roundRect(x + 78, y - 8, Math.max(4, (w - 78) * clamp(frac, 0, 1)), 13, 6); ctx.fill();
}

function drawMinimap(ctx, state, x, y, size) {
  ctx.fillStyle = "rgba(10,32,48,0.78)";
  ctx.beginPath(); ctx.roundRect(x, y, size, size, 10); ctx.fill();
  ctx.strokeStyle = "rgba(255,196,96,0.5)"; ctx.lineWidth = 1.6; ctx.stroke();
  const sx = (wx) => x + (wx / WORLD.size) * size;
  const sy = (wz) => y + size - (wz / WORLD.size) * size;
  for (const isle of ISLANDS) {
    ctx.fillStyle = isle.kind === "volcano" ? "#a8765e" : "#7fae7a";
    ctx.beginPath();
    ctx.ellipse(sx(isle.x), sy(isle.z), (isle.radius / WORLD.size) * size, (isle.radius / WORLD.size) * size * 0.82, 0.4, 0, Math.PI * 2);
    ctx.fill();
  }
  const route = currentRoute(state);
  ctx.strokeStyle = "rgba(126,226,160,0.9)"; ctx.lineWidth = 2;
  ctx.beginPath();
  route.gates.forEach((g, i) => (i ? ctx.lineTo(sx(g.x), sy(g.z)) : ctx.moveTo(sx(g.x), sy(g.z))));
  ctx.stroke();
  route.gates.forEach((g, i) => {
    ctx.fillStyle = i === state.gateIndex ? "#ffe9a8" : g.ember ? "#ffb35c" : "#bfe6f5";
    ctx.beginPath(); ctx.arc(sx(g.x), sy(g.z), i === state.gateIndex ? 5 : 3.4, 0, Math.PI * 2); ctx.fill();
  });
  for (const zone of DROP_ZONES) {
    ctx.strokeStyle = "#ffd166"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(sx(zone.x), sy(zone.z), 4.4, 0, Math.PI * 2); ctx.stroke();
  }
  const p = state.plane;
  ctx.save();
  ctx.translate(sx(p.x), sy(p.z));
  ctx.rotate(p.heading);
  ctx.fillStyle = "#ffffff";
  ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = "#ffe9a8"; ctx.font = "700 12px system-ui"; ctx.textAlign = "left";
  ctx.fillText("EMBER COAST CHART · M", x + 10, y + 18);
}

/** The chart table: full coast, every route, ledger standings, legend. */
function drawChart(ctx, state) {
  ctx.fillStyle = "#0d2a3e";
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const mx = 36, my = 30, size = 660;
  const sx = (wx) => mx + (wx / WORLD.size) * size;
  const sy = (wz) => my + size - (wz / WORLD.size) * size;
  // Sea shading + graticule.
  const sea = ctx.createRadialGradient(mx + size / 2, my + size / 2, 60, mx + size / 2, my + size / 2, size * 0.72);
  sea.addColorStop(0, "#17506e"); sea.addColorStop(1, "#0b3049");
  ctx.fillStyle = sea; ctx.fillRect(mx, my, size, size);
  ctx.strokeStyle = "rgba(160,205,230,0.16)"; ctx.lineWidth = 1;
  for (let i = 0; i <= 13; i++) {
    ctx.beginPath(); ctx.moveTo(mx + (size * i) / 13, my); ctx.lineTo(mx + (size * i) / 13, my + size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(mx, my + (size * i) / 13); ctx.lineTo(mx + size, my + (size * i) / 13); ctx.stroke();
  }
  // Islands with contour rings so peaks read as peaks, not blobs.
  for (const isle of ISLANDS) {
    for (let ring = 4; ring >= 1; ring--) {
      const r = (isle.radius / WORLD.size) * size * (ring / 4);
      ctx.fillStyle = ["#5d8a5e", "#7fae7a", "#b3a06e", "#c9b489"][4 - ring] || "#7fae7a";
      if (isle.kind === "volcano" && ring <= 2) ctx.fillStyle = ring === 1 ? "#e8e2d4" : "#9a7a66";
      if (isle.kind === "salt") ctx.fillStyle = ["#bfa87e", "#d8c9a4", "#e6dcc0", "#f0e8d2"][4 - ring] || "#e9e2cc";
      ctx.beginPath();
      ctx.ellipse(sx(isle.x), sy(isle.z), r, r * 0.84, 0.35, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = "#f4ecd8"; ctx.font = "700 13px system-ui"; ctx.textAlign = "center";
    ctx.fillText(isle.name, sx(isle.x), sy(isle.z) - (isle.radius / WORLD.size) * size * 0.84 - 5);
    if (isle.kind === "volcano") {
      ctx.fillStyle = "#ff9a5c"; ctx.font = "700 11px system-ui";
      ctx.fillText(`▲ ${isle.peak} m`, sx(isle.x), sy(isle.z) + 4);
    }
  }
  // Every route faint, the live one bright with numbered gates.
  ROUTES.forEach((route, ri) => {
    const live = ri === state.routeIndex;
    ctx.strokeStyle = live ? "rgba(126,226,160,0.95)" : "rgba(160,205,230,0.28)";
    ctx.lineWidth = live ? 3 : 1.4;
    ctx.setLineDash(live ? [] : [5, 6]);
    ctx.beginPath();
    route.gates.forEach((g, i) => (i ? ctx.lineTo(sx(g.x), sy(g.z)) : ctx.moveTo(sx(g.x), sy(g.z))));
    ctx.stroke(); ctx.setLineDash([]);
    route.gates.forEach((g, i) => {
      ctx.fillStyle = live && i === state.gateIndex ? "#ffe9a8" : g.ember ? "#ffb35c" : "#bfe6f5";
      ctx.beginPath(); ctx.arc(sx(g.x), sy(g.z), live ? 6 : 3.4, 0, Math.PI * 2); ctx.fill();
      if (live) {
        ctx.fillStyle = "#0d2a3e"; ctx.font = "800 10px system-ui"; ctx.textAlign = "center";
        ctx.fillText(String(i + 1), sx(g.x), sy(g.z) + 3.5);
      }
    });
  });
  for (const strip of RUNWAYS) {
    ctx.save();
    ctx.translate(sx(strip.x), sy(strip.z));
    ctx.rotate(strip.heading);
    ctx.fillStyle = "#f4ecd8";
    ctx.fillRect(-2.4, -11, 4.8, 22);
    ctx.restore();
  }
  for (const zone of DROP_ZONES) {
    ctx.strokeStyle = "#ffd166"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(sx(zone.x), sy(zone.z), 8, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "#ffd166"; ctx.font = "700 11px system-ui"; ctx.textAlign = "left";
    ctx.fillText(zone.name, sx(zone.x) + 11, sy(zone.z) + 4);
  }
  const p = state.plane;
  ctx.save();
  ctx.translate(sx(p.x), sy(p.z)); ctx.rotate(p.heading);
  ctx.fillStyle = "#ffffff"; ctx.strokeStyle = "#c8452c"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(9, 10); ctx.lineTo(0, 5); ctx.lineTo(-9, 10); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.restore();
  // Compass rose.
  ctx.save(); ctx.translate(mx + size - 52, my + 52);
  ctx.strokeStyle = "#ffe9a8"; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(0, 0, 34, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = "#ffe9a8"; ctx.font = "800 15px system-ui"; ctx.textAlign = "center";
  ctx.fillText("N", 0, -40);
  ctx.beginPath(); ctx.moveTo(0, -32); ctx.lineTo(7, 0); ctx.lineTo(0, 32); ctx.lineTo(-7, 0); ctx.closePath(); ctx.fill();
  ctx.restore();

  // Side panel: title, live route, ledger, legend.
  const px = mx + size + 34;
  ctx.textAlign = "left";
  ctx.fillStyle = "#ffe9a8"; ctx.font = "800 30px Georgia, serif";
  ctx.fillText("The Ember Coast Chart", px, 66);
  ctx.fillStyle = "#b9d2e0"; ctx.font = "600 15px system-ui";
  ctx.fillText(`${SEASON.label} · ${ROUTES.length} routes · ${ROUTES.length * 8} gates`, px, 92);
  ctx.fillStyle = "#7ee2a0"; ctx.font = "700 17px system-ui";
  ctx.fillText(`Live: ${currentRoute(state).name} — gate ${state.gateIndex + 1}/8`, px, 126);
  ctx.fillStyle = "#d9e6ee"; ctx.font = "600 14px system-ui";
  ctx.fillText("Ember gates (orange) score triple in ember light — press L.", px, 150);
  ctx.fillText("Gold circles are cargo drops. White bars are runways.", px, 172);
  ctx.fillStyle = "#ffe9a8"; ctx.font = "800 19px Georgia, serif";
  ctx.fillText("Season ledger", px, 216);
  const rows = [...state.ledger].sort((a, b) => b.score - a.score);
  ctx.font = "600 15px system-ui";
  rows.forEach((rival, i) => {
    const y = 244 + i * 26;
    ctx.fillStyle = i === 0 ? "#ffb35c" : "#d9e6ee";
    ctx.fillText(`${String(i + 1).padStart(2, " ")}. ${rival.name}`, px, y);
    ctx.textAlign = "right";
    ctx.fillText(Math.round(rival.score).toLocaleString("en-US"), px + 430, y);
    ctx.textAlign = "left";
  });
  ctx.fillStyle = "#7ee2a0"; ctx.font = "800 16px system-ui";
  ctx.fillText(`You (this sortie): ${state.score.toLocaleString("en-US")} · gates ${state.gatesLit}/${state.gatesLit + state.gatesDark}`, px, 244 + rows.length * 26 + 12);
  ctx.fillStyle = "#8fb0c2"; ctx.font = "600 14px system-ui";
  ctx.fillText("M or Esc returns to the cockpit. The clock keeps burning.", px, VIEW.h - 34);
}

function drawMenu(ctx, state, t) {
  ctx.fillStyle = "rgba(6,16,26,0.42)";
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffe9a8";
  ctx.font = "800 76px Georgia, 'Times New Roman', serif";
  ctx.shadowColor = "rgba(0,0,0,0.55)"; ctx.shadowBlur = 18;
  ctx.fillText("CINDER & SALT", VIEW.w / 2, 128);
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#f4ecd8"; ctx.font = "600 21px Georgia, serif";
  ctx.fillText("the Ember Coast mail run — thread the gates before their lanterns burn out", VIEW.w / 2, 164);
  ctx.font = "600 16px system-ui"; ctx.fillStyle = "#b9d2e0";
  ctx.fillText(`${SEASON.label} · 12 islands · ${ROUTES.length} routes · ${ROUTES.length * 8} gates · 9 runways · 6 cargo drops · 12 rivals`, VIEW.w / 2, 194);

  // Airframe cards; number keys pick, the chosen one is ringed in ember.
  AIRFRAMES.forEach((frame, i) => {
    const x = 116 + i * 272, y = 392, w = 248, h = 172;
    const chosen = state.plane.frame === i;
    ctx.fillStyle = chosen ? "rgba(46,32,20,0.88)" : "rgba(10,24,38,0.82)";
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.fill();
    ctx.strokeStyle = chosen ? "#ffb35c" : "rgba(160,205,230,0.4)";
    ctx.lineWidth = chosen ? 3.4 : 1.6; ctx.stroke();
    // Mini profile of the airframe in its own paint.
    ctx.save(); ctx.translate(x + w / 2, y + 52);
    ctx.fillStyle = frame.paint;
    ctx.beginPath();
    ctx.moveTo(-72, 6); ctx.quadraticCurveTo(-20, -12, 38, -8); ctx.lineTo(76, 2);
    ctx.quadraticCurveTo(40, 12, -30, 12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = frame.trim;
    ctx.beginPath(); ctx.moveTo(-66, 4); ctx.lineTo(-84, -20); ctx.lineTo(-58, -18); ctx.lineTo(-48, 4); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(2, -8); ctx.lineTo(26, -30); ctx.lineTo(40, -28); ctx.lineTo(30, -6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#2e5a74";
    ctx.beginPath(); ctx.ellipse(34, -9, 13, 6, -0.15, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.fillStyle = "#ffe9a8"; ctx.font = "800 17px system-ui";
    ctx.fillText(`${i + 1} · ${frame.name}`, x + w / 2, y + 98);
    ctx.fillStyle = "#d9e6ee"; ctx.font = "600 13.5px system-ui";
    ctx.fillText(`top ${Math.round(frame.top * 1.944)} kt · climb ${frame.climb} m/s · turn ${frame.turn}`, x + w / 2, y + 122);
    ctx.fillText(`tank ${frame.tank} · hull ${frame.hull} · cargo ${frame.cargo} crates`, x + w / 2, y + 143);
  });

  const pulse = 0.72 + Math.sin(t * 3.2) * 0.28;
  ctx.fillStyle = `rgba(126,226,160,${pulse})`;
  ctx.font = "800 25px system-ui";
  ctx.fillText("Press Enter to roll from Port Cinder", VIEW.w / 2, 622);
  ctx.fillStyle = "#d9e6ee"; ctx.font = "600 15.5px system-ui";
  ctx.fillText("Arrows / WASD fly · mouse steers · R/F throttle · Space drops cargo · C camera · M chart · L ember light · G gear · P pause · H help", VIEW.w / 2, 652);
  ctx.fillStyle = "#ffb35c"; ctx.font = "600 15px system-ui";
  ctx.fillText("Vera Squall leads the ledger on 18,400. Every dark gate pays all twelve rivals 140.", VIEW.w / 2, 680);
}

function drawDebrief(ctx, state) {
  ctx.fillStyle = "rgba(6,14,24,0.55)";
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const d = debrief(state);
  const x = 190, y = 62, w = 900, h = 596;
  ctx.fillStyle = "rgba(244,236,216,0.97)";
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 16); ctx.fill();
  ctx.strokeStyle = "#b08a4e"; ctx.lineWidth = 3; ctx.stroke();
  ctx.strokeStyle = "rgba(176,138,78,0.45)"; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.roundRect(x + 14, y + 14, w - 28, h - 28, 12); ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = "#5a4326"; ctx.font = "800 21px Georgia, serif";
  ctx.fillText("EMBER COAST MAIL COMPANY · SORTIE DEBRIEF", VIEW.w / 2, y + 58);
  ctx.fillStyle = "#8a6a3e"; ctx.font = "600 15px Georgia, serif";
  ctx.fillText(`${SEASON.label} · ${airframe(state).name} · ${currentRoute(state).name}`, VIEW.w / 2, y + 84);
  // Grade stamp.
  ctx.save();
  ctx.translate(x + w - 128, y + 138); ctx.rotate(-0.14);
  ctx.strokeStyle = "#c8452c"; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(0, 0, 62, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = "#c8452c"; ctx.font = "800 74px Georgia, serif";
  ctx.fillText(d.grade, 0, 26);
  ctx.font = "800 13px system-ui"; ctx.fillText("GRADE", 0, 50);
  ctx.restore();

  const rows = [
    ["Final score", state.score.toLocaleString("en-US")],
    ["Gates threaded", `${state.gatesLit} (${d.gateRate}% of those attempted, ${state.emberGates} ember)`],
    ["Gates gone dark", `${state.gatesDark} — rivals collected ${state.gatesDark * 140} each`],
    ["Cargo delivered", `${state.dropsHit} in the circle · ${state.dropsMissed} lost to sea or scrub`],
    ["Landings", `${state.landings}${state.bestLanding ? ` · best touchdown bonus ${state.bestLanding}` : ""}`],
    ["Hull remaining", `${Math.round(state.plane.hull)} / ${airframe(state).hull}`],
    ["Ledger place", `${d.place} of 13 — Vera Squall still leads the season`],
  ];
  ctx.textAlign = "left";
  rows.forEach(([k, v], i) => {
    const yy = y + 128 + i * 44;
    ctx.fillStyle = "#8a6a3e"; ctx.font = "700 15px system-ui";
    ctx.fillText(k.toUpperCase(), x + 56, yy);
    ctx.fillStyle = "#2c2418"; ctx.font = "700 20px Georgia, serif";
    ctx.fillText(v, x + 56, yy + 24);
    ctx.strokeStyle = "rgba(176,138,78,0.35)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x + 56, yy + 33); ctx.lineTo(x + w - 250, yy + 33); ctx.stroke();
  });
  ctx.fillStyle = "#5a4326"; ctx.font = "italic 600 18px Georgia, serif"; ctx.textAlign = "center";
  ctx.fillText(d.verdict, VIEW.w / 2, y + h - 132);
  const last = state.log.slice(-3);
  ctx.fillStyle = "#6a5a42"; ctx.font = "600 14.5px system-ui";
  last.forEach((entry, i) => ctx.fillText(`· ${entry.text}`, VIEW.w / 2, y + h - 102 + i * 22));
  ctx.fillStyle = "#2e6f8e"; ctx.font = "800 19px system-ui";
  ctx.fillText("Enter flies the next sortie · M studies the chart", VIEW.w / 2, y + h - 22);
}

function drawHelp(ctx) {
  ctx.fillStyle = "rgba(6,16,26,0.78)";
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const lines = [
    ["CINDER & SALT — pilot's card", ""],
    ["↑ / W · ↓ / S", "nose down / nose up (stick, as the old hands fly)"],
    ["← → / A D", "bank left / right — bank is how she turns"],
    ["Mouse", "hold to steer toward the pointer; click drops cargo"],
    ["R / F or Shift / Ctrl", "throttle up / down"],
    ["Space", "drop a mail crate (below 400 m over a gold circle pays 520)"],
    ["C", "camera: chase → cockpit → tower"],
    ["M", "chart table (the gate clock keeps burning)"],
    ["L", "ember light: dusk, when ember gates score triple"],
    ["G", "landing gear (drag when down, dignity when up)"],
    ["Enter", "start sortie / file debrief after landing"],
    ["P · H", "pause · this card"],
    ["", "Thread gates before they burn out. Land gently on a strip to refuel"],
    ["", "and reload. Fuel, hull and Vera Squall are all clocks."],
  ];
  ctx.textAlign = "left";
  lines.forEach(([k, v], i) => {
    const y = 120 + i * 40;
    if (i === 0) {
      ctx.fillStyle = "#ffe9a8"; ctx.font = "800 32px Georgia, serif"; ctx.textAlign = "center";
      ctx.fillText(k, VIEW.w / 2, y); ctx.textAlign = "left";
      return;
    }
    ctx.fillStyle = "#7ee2a0"; ctx.font = "800 18px system-ui";
    ctx.fillText(k, 300, y);
    ctx.fillStyle = "#e8eef2"; ctx.font = "600 18px system-ui";
    ctx.fillText(v, 560, y);
  });
}

/** One frame. `t` is wall seconds for blinking lights and menu pulse. */
export function drawScene(ctx, state, t, showHelp = false) {
  const pal = palette(state);
  if (state.phase === PHASE.CHART) { drawChart(ctx, state); return; }
  const cam = makeCamera(state);
  drawSky(ctx, state, cam, pal);
  drawTerrain(ctx, state, cam, pal);
  drawRunwaysAndTowns(ctx, state, cam, pal);
  drawGates(ctx, state, cam);
  if (state.camera === CAMERA.CHASE && state.phase !== PHASE.MENU) drawAircraft(ctx, state, t);
  if (state.camera === CAMERA.CHASE && state.phase === PHASE.MENU) drawAircraft(ctx, state, t);
  if (state.phase === PHASE.MENU) { drawMenu(ctx, state, t); return; }
  if (state.phase === PHASE.DEBRIEF) { drawDebrief(ctx, state); return; }
  if (state.camera === CAMERA.COCKPIT) drawCockpit(ctx, state, t);
  else drawHud(ctx, state, t);
  if (state.phase === PHASE.PAUSED) {
    ctx.fillStyle = "rgba(6,16,26,0.55)"; ctx.fillRect(0, 0, VIEW.w, VIEW.h);
    ctx.fillStyle = "#ffe9a8"; ctx.font = "800 44px Georgia, serif"; ctx.textAlign = "center";
    ctx.fillText("PAUSED — the ledger waits, briefly", VIEW.w / 2, VIEW.h / 2);
    ctx.font = "600 18px system-ui"; ctx.fillStyle = "#d9e6ee";
    ctx.fillText("P resumes · H pilot's card · M chart", VIEW.w / 2, VIEW.h / 2 + 40);
  }
  if (showHelp) drawHelp(ctx);
}
