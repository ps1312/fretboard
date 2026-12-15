import { OPEN, NF } from "./fretboard.js";
import { CIRCLE, PC } from "./notes.js";
import { pentShapes } from "./scales.js";
import { voicings } from "./chords.js";

export function nextKey(key, order) {
  if (order === "fixed") return key;
  const step = order === "random" ? 1 + Math.floor(Math.random() * 11) : 1;
  return CIRCLE[(CIRCLE.indexOf(key) + step) % CIRCLE.length];
}

// Use one complete occurrence of each position, avoiding shapes cut off at the nut.
export function practiceArea(key, scope, region) {
  const root = PC[key];
  let { lo = 0, hi = NF } = region || {};
  if (scope.startsWith("box")) {
    const boxes = pentShapes(root, "major", 2).filter(b => b.label === Number(scope.slice(3)));
    const box = boxes.find(b => Object.keys(b.notes).length === 12) || boxes[0];
    lo = box.minF;
    hi = box.maxF;
  }
  const cells = [];
  OPEN.forEach((open, s) => {
    if (region && (s < region.first || s > region.first + 2)) return;
    if (scope.startsWith("string") && scope !== `string${s}`) return;
    for (let f = lo; f <= hi; f++) {
      cells.push({ s, f, iv: (open + f - root) % 12 });
    }
  });
  return { lo, hi, cells };
}

// V and I each need all three tones on the same adjacent strings. Rank range
// extensions first, then total fret travel, keeping the prior I when cycling.
export function fixedTriads(key, { first, lo, hi }, previous) {
  const shapes = root => voicings(root, 0, [0, 4, 7], true)
    .filter(v => v.cnt === 3 && v.fr[first] >= 0 && v.fr[first + 2] >= 0)
    .map(v => v.fr);
  const dominant = previous ? [previous] : shapes((PC[key] + 7) % 12);
  const tonic = shapes(PC[key]);
  let best;
  for (const from of dominant) {
    for (const to of tonic) {
      const frets = [...from, ...to].filter(f => f >= 0);
      const low = Math.min(lo, ...frets), high = Math.max(hi, ...frets);
      const extra = lo - low + high - hi;
      const travel = from.reduce((sum, f, s) => sum + Math.abs(f - to[s]), 0);
      if (!best || extra < best.extra || (extra === best.extra && travel < best.travel)) {
        best = { from, to, extra, travel, lo: low, hi: high };
      }
    }
  }
  return best;
}

// Match a four-note dominant seventh to a nearby tonic on the same strings.
export function cadencePairs(key) {
  const root = PC[key];
  const tonic = voicings(root, 0, [0, 4, 7], true).filter(v => v.cnt === 4);
  return voicings(root, 7, [7, 11, 2, 5], true).filter(v => v.cnt === 4).map(v => {
    let best, cost = Infinity;
    for (const t of tonic) {
      const moves = t.fr.map((f, s) => (f < 0) === (v.fr[s] < 0) ? Math.abs(f - v.fr[s]) : Infinity);
      const distance = moves.reduce((a, b) => a + b) + Math.max(...moves);
      if (distance < cost) { best = t; cost = distance; }
    }
    return { from: v.fr, to: best.fr };
  });
}

export function recordResult(stats, key, scope, correct) {
  const id = `${key}:${scope}`;
  const entry = stats[id] ||= { attempts: 0, correct: 0 };
  entry.attempts++;
  if (correct) entry.correct++;
}
