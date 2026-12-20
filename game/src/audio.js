// audio.js — Cinder & Salt sounded entirely in WebAudio: a puttering mail
// engine whose note follows the throttle, wind that rises with airspeed,
// a harbour bell for a threaded gate and a low thud for arrivals. Nothing
// loads, nothing samples; the first keypress wakes the context.

export function createAudio() {
  let ctx = null;
  let engine = null;   // { osc, sub, gain, filter }
  let wind = null;     // { source, gain, filter }
  let muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === "suspended") ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();

    // Engine: sawtooth fundamental + square sub, low-passed into a putter.
    const osc = ctx.createOscillator(); osc.type = "sawtooth"; osc.frequency.value = 62;
    const sub = ctx.createOscillator(); sub.type = "square"; sub.frequency.value = 31;
    const filter = ctx.createBiquadFilter(); filter.type = "lowpass"; filter.frequency.value = 420;
    const gain = ctx.createGain(); gain.gain.value = 0;
    osc.connect(filter); sub.connect(filter); filter.connect(gain); gain.connect(ctx.destination);
    osc.start(); sub.start();
    engine = { osc, sub, gain, filter };

    // Wind: looped filtered noise, gain follows airspeed.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource(); source.buffer = buffer; source.loop = true;
    const wFilter = ctx.createBiquadFilter(); wFilter.type = "bandpass"; wFilter.frequency.value = 700; wFilter.Q.value = 0.6;
    const wGain = ctx.createGain(); wGain.gain.value = 0;
    source.connect(wFilter); wFilter.connect(wGain); wGain.connect(ctx.destination);
    source.start();
    wind = { source, gain: wGain, filter: wFilter };
    return true;
  }

  /** Called every frame with the plane's state; cheap ramps, no clicks. */
  function update(plane, flying) {
    if (!ctx || !engine) return;
    const t = ctx.currentTime;
    const rpm = flying ? 0.18 + plane.throttle * 0.82 : 0;
    engine.osc.frequency.setTargetAtTime(48 + rpm * 118, t, 0.08);
    engine.sub.frequency.setTargetAtTime(24 + rpm * 59, t, 0.08);
    engine.filter.frequency.setTargetAtTime(300 + rpm * 900, t, 0.1);
    engine.gain.gain.setTargetAtTime(muted || !flying ? 0 : 0.015 + plane.throttle * 0.05, t, 0.12);
    const windAmt = flying ? Math.min(0.11, Math.max(0, (plane.speed - 30) / 900)) : 0;
    wind.gain.gain.setTargetAtTime(muted ? 0 : windAmt, t, 0.2);
    wind.filter.frequency.setTargetAtTime(500 + plane.speed * 5, t, 0.2);
  }

  function tone(freq, seconds, type = "sine", volume = 0.12, slideTo = null) {
    if (!ensure() || muted) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator(); osc.type = type; osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + seconds);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + seconds);
    osc.connect(gain); gain.connect(ctx.destination);
    osc.start(t); osc.stop(t + seconds + 0.02);
  }

  return {
    wake: ensure,
    update,
    gate(ember) { tone(ember ? 880 : 659, 0.5, "sine", 0.14); tone(ember ? 1318 : 988, 0.7, "sine", 0.1); },
    dark() { tone(196, 0.6, "triangle", 0.13, 147); },
    drop() { tone(520, 0.35, "sine", 0.07, 260); },
    paid() { tone(784, 0.4, "triangle", 0.12); setTimeout(() => tone(1046, 0.55, "triangle", 0.12), 110); },
    thud() { tone(72, 0.4, "sine", 0.2, 44); },
    warn() { tone(1174, 0.14, "square", 0.035); },
    toggleMute() { muted = !muted; return muted; },
    get muted() { return muted; },
  };
}
