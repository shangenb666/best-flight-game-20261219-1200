// world.js — the Ember Coast itself: a deterministic volcanic island chain,
// its towns and runways, the ring routes strung between them, the airframes
// you can fly and the rival pilots who keep scoring while you do.
//
// Everything here is data plus pure functions of position. No canvas, no
// clock: the same seed always builds the same coast, which is what makes the
// screenshot scenes in shots.js reproducible.

export const WORLD = {
  size: 26000,          // the chart is a square this many metres across
  seaLevel: 0,
  ceiling: 2600,        // soft service ceiling, metres
  homeField: 0,         // index into RUNWAYS: Port Cinder, where sorties start
};

/** Small deterministic PRNG (mulberry32) so a seed rebuilds the same coast. */
export function makeRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hash-based value noise in [0,1): stable for a given lattice point. */
function lattice(ix, iz) {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothNoise(x, z, cell) {
  const gx = x / cell, gz = z / cell;
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = gx - ix, fz = gz - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = lattice(ix, iz), b = lattice(ix + 1, iz);
  const c = lattice(ix, iz + 1), d = lattice(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

// The chain runs south-west to north-east: home port, farming isles, the
// caldera twins, a lighthouse rock, then the far salt pans. Each island is a
// stack of cones; `peak` is metres above the sea, `radius` its footprint.
export const ISLANDS = [
  { name: "Port Cinder",   x: 4200,  z: 4600,  radius: 2600, peak: 420,  kind: "port" },
  { name: "Gullmarket",    x: 7600,  z: 3600,  radius: 1900, peak: 300,  kind: "town" },
  { name: "Wheatmere",     x: 9800,  z: 7200,  radius: 2300, peak: 360,  kind: "farm" },
  { name: "Ashfall Minor", x: 12800, z: 9800,  radius: 2100, peak: 980,  kind: "volcano" },
  { name: "Ashfall Major", x: 15600, z: 12400, radius: 2700, peak: 1480, kind: "volcano" },
  { name: "Lantern Rock",  x: 11200, z: 14200, radius: 900,  peak: 260,  kind: "lighthouse" },
  { name: "Brinehaven",    x: 18800, z: 8600,  radius: 2200, peak: 380,  kind: "town" },
  { name: "Salt Pan Flats",x: 21400, z: 15200, radius: 2800, peak: 150,  kind: "salt" },
  { name: "North Ember",   x: 19600, z: 19800, radius: 2400, peak: 1120, kind: "volcano" },
  { name: "Quietwater",    x: 6200,  z: 11800, radius: 2000, peak: 330,  kind: "farm" },
  { name: "Copper Cove",   x: 3800,  z: 16200, radius: 1800, peak: 520,  kind: "mine" },
  { name: "Far Anchorage", x: 9200,  z: 19600, radius: 2100, peak: 300,  kind: "port" },
];

/** Terrain height in metres at a chart position; below 0 is sea floor. */
export function terrainHeight(x, z) {
  let h = -38;
  for (const isle of ISLANDS) {
    const dx = x - isle.x, dz = z - isle.z;
    const d = Math.hypot(dx, dz) / isle.radius;
    if (d >= 1.6) continue;
    // Cone with a softened shoulder, plus a caldera bite on the volcanoes.
    let cone = Math.max(0, 1 - d);
    cone = cone * cone * (3 - 2 * cone);
    let lift = cone * isle.peak;
    if (isle.kind === "volcano" && d < 0.16) lift -= (0.16 - d) * isle.peak * 1.9;
    h = Math.max(h, lift - 26);
  }
  if (h > 2) {
    // Ridged detail only on land, so coasts stay clean and beaches read.
    const detail = smoothNoise(x, z, 620) * 0.65 + smoothNoise(x, z, 210) * 0.35;
    h += (detail - 0.42) * Math.min(190, h * 0.34);
  }
  return h;
}

/** Biome name for a height/slope pair; render.js maps these to colours. */
export function biomeAt(x, z, h) {
  if (h < 1.5) return "sea";
  if (h < 9) return "sand";
  const near = nearestIsland(x, z);
  if (near && near.kind === "salt" && h < 60) return "saltpan";
  if (h > 860) return "snowcap";
  if (h > 560) return "ashrock";
  if (near && near.kind === "farm" && h < 210) return "fields";
  if (h < 130) return "pasture";
  return "pinewood";
}

export function nearestIsland(x, z) {
  let best = null, bestD = Infinity;
  for (const isle of ISLANDS) {
    const d = Math.hypot(x - isle.x, z - isle.z) - isle.radius;
    if (d < bestD) { bestD = d; best = isle; }
  }
  return best;
}

// Runways sit on the flattest shoulder of their island. `heading` is the
// direction of the strip in radians (0 = north, clockwise), `length` metres.
export const RUNWAYS = [
  { name: "Port Cinder Intl", isle: 0,  dx: -300, dz: 500,  heading: 0.62, length: 1500 },
  { name: "Gullmarket Strip", isle: 1,  dx: 200,  dz: -350, heading: 1.85, length: 980 },
  { name: "Wheatmere Field",  isle: 2,  dx: -500, dz: 250,  heading: 0.18, length: 1120 },
  { name: "Ashfall Observatory", isle: 4, dx: -1150, dz: -700, heading: 2.44, length: 860 },
  { name: "Brinehaven Dock",  isle: 6,  dx: 350,  dz: 420,  heading: 1.12, length: 1040 },
  { name: "Salt Pan Municipal", isle: 7, dx: -200, dz: -300, heading: 0.05, length: 1640 },
  { name: "Quietwater Grass", isle: 9,  dx: 150,  dz: -500, heading: 2.90, length: 900 },
  { name: "Copper Cove Mine", isle: 10, dx: 420,  dz: 300,  heading: 0.94, length: 820 },
  { name: "Far Anchorage",    isle: 11, dx: -350, dz: -250, heading: 1.57, length: 1240 },
].map((r) => {
  const isle = ISLANDS[r.isle];
  const x = isle.x + r.dx, z = isle.z + r.dz;
  return { ...r, x, z, elev: Math.max(6, terrainHeight(x, z)) };
});

// Towns: clusters of lit windows around a harbour or a strip. Building seeds
// are pre-rolled so the chart and the 3D view agree house for house.
export const TOWNS = ISLANDS
  .filter((i) => ["port", "town", "farm", "mine"].includes(i.kind))
  .map((isle, ti) => {
    const rng = makeRng(9000 + ti * 131);
    const houses = [];
    const count = isle.kind === "port" ? 130 : isle.kind === "town" ? 95 : 55;
    for (let i = 0; i < count; i++) {
      const ang = rng() * Math.PI * 2;
      const rad = Math.pow(rng(), 0.6) * isle.radius * 0.52;
      const x = isle.x + Math.cos(ang) * rad;
      const z = isle.z + Math.sin(ang) * rad;
      const h = terrainHeight(x, z);
      if (h < 3 || h > 300) continue;
      houses.push({ x, z, h, tall: 9 + rng() * (isle.kind === "port" ? 46 : 24), warm: rng() });
    }
    return { name: isle.name, x: isle.x, z: isle.z, houses };
  });

// Ring routes: eight gates each, threaded between islands at honest flying
// heights. Every third gate is an "ember gate" — dark and worth triple, but
// only scoreable while the light is low (dusk, toggled with L).
const ROUTE_NAMES = [
  "Cinder Mail Run", "Gullmarket Circuit", "Wheatmere Ferry Trial",
  "Caldera Post", "Lantern Rock Dash", "Brinehaven Salt Run",
  "Quietwater Dawn Patrol", "Copper Cove Ledger Dash", "Far Anchorage Night Mail",
];

function buildRoutes() {
  const rng = makeRng(20261220);
  return ROUTE_NAMES.map((name, ri) => {
    // Walk a loose arc across the chain so routes cross different water.
    let x = 4200 + rng() * 1600, z = 4600 + rng() * 1600;
    const gates = [];
    for (let g = 0; g < 8; g++) {
      const heading = 0.5 + ri * 0.31 + Math.sin(g * 1.3 + ri) * 0.55;
      const leg = 2300 + rng() * 1500;
      x = Math.min(23800, Math.max(1800, x + Math.sin(heading) * leg));
      z = Math.min(23800, Math.max(1800, z + Math.cos(heading) * leg));
      const ground = Math.max(0, terrainHeight(x, z));
      gates.push({
        x, z,
        alt: ground + 240 + rng() * 420,
        radius: 95 - g * 4,               // gates tighten as a route goes on
        ember: g % 3 === 2,
        heading,
      });
    }
    return { name, gates, par: 300 - ri * 9 };  // par seconds for the route
  });
}
export const ROUTES = buildRoutes();
export const TOTAL_GATES = ROUTES.reduce((n, r) => n + r.gates.length, 0);

// Cargo drop zones: a painted circle on a shore or a pan; put the crate
// inside it from below 400 m and the harbourmaster pays on the spot.
export const DROP_ZONES = [
  { name: "Gullmarket quay", x: 7900, z: 4050 },
  { name: "Wheatmere barn roof", x: 9450, z: 7550 },
  { name: "Lantern Rock keeper", x: 11200, z: 14200 },
  { name: "Brinehaven cannery", x: 18450, z: 9050 },
  { name: "Salt Pan weighbridge", x: 21100, z: 14850 },
  { name: "Copper Cove pit office", x: 4150, z: 16550 },
].map((d) => ({ ...d, elev: Math.max(2, terrainHeight(d.x, d.z)), radius: 150 }));

// Airframes: speed, climb, turn, tank and hull are real trade-offs. The
// mailplane sips and hauls; the racer is a thirsty knife.
export const AIRFRAMES = [
  { name: "Kestrel Mail Mk.2", top: 118, climb: 17, turn: 0.62, tank: 100, hull: 100, cargo: 6, paint: "#e8e3d5", trim: "#c8452c" },
  { name: "Saltwind Racer",    top: 164, climb: 24, turn: 0.86, tank: 58,  hull: 72,  cargo: 2, paint: "#f2b13c", trim: "#27384a" },
  { name: "Brine Goose",       top: 96,  climb: 13, turn: 0.5,  tank: 140, hull: 128, cargo: 10, paint: "#7fae8e", trim: "#e8e3d5" },
  { name: "Ashfall Surveyor",  top: 132, climb: 21, turn: 0.72, tank: 84,  hull: 88,  cargo: 4, paint: "#dfe7ee", trim: "#2e6f8e" },
];

// The season ledger: twelve rival pilots flying other routes. They score
// while you fly, and collect a toll whenever one of your gates goes dark.
export const RIVALS = [
  ["Vera Squall", 18400], ["Tomas Brine", 17120], ["Ilya Ember", 16540],
  ["Mara Gullwing", 15210], ["Petr Ashdown", 14680], ["June Saltmarsh", 13990],
  ["Oskar Lindqvist", 13150], ["Ruth Copperfield", 12420], ["Hana Drift", 11760],
  ["Felix Northlight", 10930], ["Ada Weatherly", 10110], ["Casper Lowtide", 9340],
].map(([name, score], i) => ({ name, score, pace: 0.7 + (i % 5) * 0.16 }));

export const SEASON = { sortie: 1284, of: 2016, label: "Sortie 1,284 of 2,016" };

/** Chart name for a position: nearest island, or open water with a bearing. */
export function placeName(x, z) {
  const isle = nearestIsland(x, z);
  const d = Math.hypot(x - isle.x, z - isle.z);
  if (d < isle.radius * 1.15) return isle.name;
  const points = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
  const bearing = points[Math.round(((Math.atan2(isle.x - x, isle.z - z) * 180) / Math.PI + 360) / 45) % 8];
  return `open water, ${bearing} of ${isle.name}`;
}
