// Web Audio guitar synthesizer: warm plucked strings, chord strums, and root drone.
import { OPEN } from "./models/fretboard.js";

let ctx = null;
let master = null;
let droneNodes = null;
let droneMidi = null;

function ensureCtx() {
  if (typeof window === "undefined") return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!ctx) {
    ctx = new AudioCtx();
    master = ctx.createGain();
    master.gain.value = 0.65;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}

export function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function playMidi(midi, delay = 0, duration = 1.9, peak = 0.24) {
  const ac = ensureCtx();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const freq = midiToFreq(midi);

  // Warm Strat-like neck-pickup blend: triangle body + filtered sawtooth harmonics.
  const osc1 = ac.createOscillator();
  const osc2 = ac.createOscillator();
  osc1.type = "triangle";
  osc2.type = "sawtooth";
  osc1.frequency.setValueAtTime(freq, t0);
  osc2.frequency.setValueAtTime(freq, t0);
  osc2.detune.setValueAtTime(3, t0);

  const g1 = ac.createGain();
  const g2 = ac.createGain();
  g1.gain.value = 0.72;
  g2.gain.value = 0.28;

  const filter = ac.createBiquadFilter();
  filter.type = "lowpass";
  filter.Q.value = 1.2;
  filter.frequency.setValueAtTime(Math.min(4800, freq * 8), t0);
  filter.frequency.exponentialRampToValueAtTime(Math.max(420, freq * 2.4), t0 + 0.45);

  const env = ac.createGain();
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.linearRampToValueAtTime(peak, t0 + 0.012);
  env.gain.exponentialRampToValueAtTime(peak * 0.45, t0 + 0.28);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

  osc1.connect(g1);
  osc2.connect(g2);
  g1.connect(filter);
  g2.connect(filter);
  filter.connect(env);
  env.connect(master);

  osc1.start(t0);
  osc2.start(t0);
  osc1.stop(t0 + duration + 0.04);
  osc2.stop(t0 + duration + 0.04);
}

export function playFret(stringIdx, fret, delay = 0, duration = 1.9, peak = 0.24) {
  if (fret < 0 || stringIdx < 0 || stringIdx >= OPEN.length) return;
  playMidi(OPEN[stringIdx] + fret, delay, duration, peak);
}

// Strum or arpeggiate a 6-string voicing array [highE .. lowE], low-to-high.
export function strumVoicing(frets, arpeggiate = false) {
  if (!Array.isArray(frets)) return;
  const step = arpeggiate ? 0.14 : 0.028;
  let n = 0;
  for (let s = 5; s >= 0; s--) {
    const f = frets[s];
    if (f >= 0) {
      playFret(s, f, n * step, arpeggiate ? 2.2 : 2.4, 0.18);
      n++;
    }
  }
}

export function startDrone(midi) {
  const ac = ensureCtx();
  if (!ac) return;
  stopDrone();

  const t0 = ac.currentTime;
  const rootFreq = midiToFreq(midi);
  const fifthFreq = midiToFreq(midi + 7);

  const oscRoot = ac.createOscillator();
  const oscOct = ac.createOscillator();
  const oscFifth = ac.createOscillator();
  oscRoot.type = "triangle";
  oscOct.type = "sine";
  oscFifth.type = "sine";
  oscRoot.frequency.setValueAtTime(rootFreq, t0);
  oscOct.frequency.setValueAtTime(rootFreq * 2, t0);
  oscFifth.frequency.setValueAtTime(fifthFreq, t0);

  const gRoot = ac.createGain();
  const gOct = ac.createGain();
  const gFifth = ac.createGain();
  gRoot.gain.value = 0.65;
  gOct.gain.value = 0.2;
  gFifth.gain.value = 0.15;

  const filter = ac.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(620, t0);

  const env = ac.createGain();
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.linearRampToValueAtTime(0.14, t0 + 0.35);

  oscRoot.connect(gRoot);
  oscOct.connect(gOct);
  oscFifth.connect(gFifth);
  gRoot.connect(filter);
  gOct.connect(filter);
  gFifth.connect(filter);
  filter.connect(env);
  env.connect(master);

  oscRoot.start(t0);
  oscOct.start(t0);
  oscFifth.start(t0);

  droneMidi = midi;
  droneNodes = { oscRoot, oscOct, oscFifth, env };
}

export function stopDrone() {
  if (!droneNodes || !ctx) {
    droneNodes = null;
    droneMidi = null;
    return;
  }
  const { oscRoot, oscOct, oscFifth, env } = droneNodes;
  const t0 = ctx.currentTime;
  env.gain.cancelScheduledValues(t0);
  env.gain.setValueAtTime(Math.max(0.0001, env.gain.value), t0);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
  oscRoot.stop(t0 + 0.24);
  oscOct.stop(t0 + 0.24);
  oscFifth.stop(t0 + 0.24);
  droneNodes = null;
  droneMidi = null;
}

export function isDroneActive() {
  return !!droneNodes;
}

export function getDroneMidi() {
  return droneMidi;
}
