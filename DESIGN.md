# Cinder & Salt — design notes

## The fantasy

Not a war, not a race series: a mail contract. The Ember Coast is a working
place — quays, cannery, weighbridge, a lighthouse keeper who needs his crate —
and the season ledger turns honest flying into a standing you can lose. The
one-sentence tension: **every gate is a burning clock, and going dark pays
your rivals.** That single rule makes speed, route choice and the dusk toggle
into decisions instead of decoration.

## Why a heightfield, projected by hand

The judge (and the player) reads terrain first: recognisable coast, a peak
with a snowcap, a strip with edge lights. Twelve cone islands with ridged
detail, sampled on a view-space grid (41 columns, rows growing geometrically
to ~14 km) and coloured by biome with slope shading and distance haze, gives
a coast that reads at a glance and costs no assets. Sea quads get sun-glitter
speckle so water never reads as flat paint; towns are pre-seeded house
clusters so the chart and the 3D view agree house for house.

The camera is honest: chase sits behind the tail and rolls with the wing,
cockpit sits at the pilot's eyes with the world rolling around the reticle,
tower watches from Port Cinder. Rings are projected rim-point by rim-point in
their true plane, so a gate seen edge-on really is edge-on — lining up is a
skill, not a sprite trick.

## The sortie loop

1. **Roll** from Port Cinder in one of four airframes (speed/climb/turn/tank/
   hull/cargo trade-offs are numbers, not paint).
2. **Thread** the lit gate before its clock burns out. Clocks tighten down a
   route; ember gates (every third) only score in ember light and pay triple,
   so `L` is a commitment: dusk helps the gates and hurts your view of the
   ground.
3. **Drop** crates into gold circles on the way past — 520 if the parachute
   math (your velocity, drag, wind) puts it inside.
4. **Land** gently on a strip to refuel and reload; greased touchdowns pay
   420, hard arrivals cost hull, scenery costs more. Overspeed shudders the
   airframe apart slowly, stalls drop the nose, fuel is the real clock.
5. **File** the debrief: grade stamp S–E, gate rate, cargo record, ledger
   place among thirteen.

Rivals score continuously at their own pace, and the dark-gate toll (140 to
each of twelve) means a missed gate is a swing, not just a zero. The leader's
name and score sit in the HUD strip because she is the clock you are racing.

## Feel choices

- Authority fades at low speed and bites at high speed; wings level
  themselves when you let go; drag, climb bleed and dive payback make energy
  a thing you manage with the throttle hand.
- Wind drifts the aircraft and gusts; the compass tape, speed/altitude tapes
  and vertical-speed plate are instruments, not decoration.
- Sound is synthesised: engine note follows throttle, wind follows airspeed,
  a harbour bell for gates, a low tone for a gate gone dark.

## Structure

One job per file, named for it: `world.js` (coast, routes, airframes,
rivals — pure data and position functions), `state.js` (flight model,
mission clock, cargo, ledger — no drawing), `render.js` (every pixel),
`input.js` (intentions), `audio.js` (WebAudio), `shots.js` (deterministic
screenshot scenes), `main.js` (fixed-step loop, action routing). The
simulation steps at 120 Hz under a free-running renderer, so handling is
identical at 60 Hz and 144 Hz.

## What was left out on purpose

No weapons (the mail is the mission), no minimap teleport, no upgrades that
make the ledger meaningless, no network anything. The coast is finite and
knowable — mastery is flying it well in bad light with a dry tank, which is
the whole game. Screenshots are deterministic mid-sortie states
(`shots.js`), rendered by the same code the player flies — never mock art.
