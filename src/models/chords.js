// Chord model: chord types and movable chord voicings.
import { OPEN, NF } from "./fretboard.js";

// [suffix, intervals from the chord root]
export const CT = [
  ["", [0, 4, 7]],
  ["m", [0, 3, 7]],
  ["dim", [0, 3, 6]],
  ["7", [0, 4, 7, 10]],
  ["maj7", [0, 4, 7, 11]],
  ["m7", [0, 3, 7, 10]],
  ["m7b5", [0, 3, 6, 10]],
];

export const CHORD_INFO = {
  "": {
    label: "Major",
    rule: "Core 1 · 3M · 5 triad. The 3M (4 frets above root) gives it a bright, open sound.",
    vibe: "Bright, settled, home.",
  },
  m: {
    label: "Minor",
    rule: "Lower the 3M by 1 fret to 3m (1 · 3m · 5). One fret changes the whole mood.",
    vibe: "Sad, moody, introspective (Gilmour / Frusciante).",
  },
  dim: {
    label: "Diminished",
    rule: "Minor triad with a lowered 5th: 1 · 3m · 5dim. Tight, symmetrical tension.",
    vibe: "Tense, dramatic passing chord.",
  },
  7: {
    label: "Dominant 7",
    rule: "Plain '7' always means flat 7 (7m, 2 frets below root): 1 · 3M · 5 · 7m.",
    vibe: "Bluesy, restless — pulls strongly toward the I chord.",
  },
  maj7: {
    label: "Major 7",
    rule: "'maj' refers to the 7th, not the triad: Major triad + natural 7M (1 fret below root).",
    vibe: "Dreamy, floating, bittersweet (Mayer / Frusciante).",
  },
  m7: {
    label: "Minor 7",
    rule: "Minor triad + flat 7 (7m, 2 frets below root): 1 · 3m · 5 · 7m.",
    vibe: "Smooth, soulful, R&B / funk-rock (Shine On, Gravity).",
  },
  m7b5: {
    label: "Half-diminished",
    rule: "Minor 7 with a lowered 5th: 1 · 3m · 5dim · 7m.",
    vibe: "Dark, yearning bridge chord (classic minor ii–V).",
  },
};

// Playable shapes: one note per string, adjacent strings, fretted notes within
// 4 frets. Shapes with the root in the top voice are preferred, since that is
// how these chords are commonly voiced. With `inv`, inversions are allowed
// too: the top voice no longer has to be the root.
export function voicings(root, rv, tones, inv) {
  const res = [];
  for (let a = 0; a < 6; a++) for (let b = a + 2; b < 6; b++) (function (a, b) {
    const cur = [];
    (function dfs(s, lo, hi) {
      if (s > b) {
        if (hi > 4 && cur.indexOf(0) >= 0) return;
        if (!inv && ((OPEN[b] + cur[b - a]) % 12 - root + 12) % 12 !== rv) return;
        for (let i = 0; i < tones.length; i++) {
          let ok = false;
          for (let j = 0; j < cur.length; j++) if (((OPEN[a + j] + cur[j]) % 12 - root + 12) % 12 === tones[i]) ok = true;
          if (!ok) return;
        }
        const fr = [-1, -1, -1, -1, -1, -1];
        cur.forEach((f, j) => { fr[a + j] = f; });
        const op = cur.indexOf(0) >= 0, topRoot = ((OPEN[a] + cur[0]) % 12 - rv + 12) % 12 === 0;
        res.push({ fr, cnt: cur.length, op, topRoot, lo: op ? 0 : (lo === 99 ? 0 : lo), hi: hi < 0 ? 0 : hi });
        return;
      }
      for (let f = 0; f <= NF; f++) {
        if (tones.indexOf(((OPEN[s] + f) % 12 - root + 12) % 12) < 0) continue;
        let nl = lo, nh = hi;
        if (f > 0) { nl = Math.min(lo, f); nh = Math.max(hi, f); if (nh - nl > 3) continue; }
        cur[s - a] = f;
        dfs(s + 1, nl, nh);
      }
      cur.length = s - a;
    })(a, 99, -1);
  })(a, b);
  res.sort((x, y) => x.lo - y.lo || y.cnt - x.cnt || (x.hi - x.lo) - (y.hi - y.lo));
  return res;
}

// Pick a chain of shapes up the neck: shapes may overlap a little, each one
// favours more strings, a tighter span, and the root in the top voice.
export function pickVoicings(list) {
  let best = 0;
  list.forEach((v) => { if (v.cnt > best) best = v.cnt; });
  const minc = Math.min(4, best);
  const cs = list.filter((v) => v.cnt >= minc).sort((x, y) => x.lo - y.lo || x.hi - y.hi);
  const sc = [], pr = [];
  cs.forEach((v, i) => {
    let bj = -1, bs = 0;
    for (let j = 0; j < i; j++) if (v.lo >= cs[j].lo + 2 && v.hi > cs[j].hi && sc[j] > bs) { bs = sc[j]; bj = j; }
    sc[i] = v.cnt * 4 - (v.hi - v.lo) + (v.topRoot ? 6 : 0) + bs;
    pr[i] = bj;
  });
  let bi = -1, bm = -1;
  sc.forEach((x, i) => { if (x > bm) { bm = x; bi = i; } });
  const picked = [];
  while (bi >= 0) { picked.unshift(cs[bi]); bi = pr[bi]; }
  return picked;
}

// Compare two interval sets on the same root to explain what shifted (e.g. 3M -> 3m, or added 7m).
export function describeChordMorph(fromIvs, toIvs) {
  const kept = fromIvs.filter((iv) => toIvs.includes(iv));
  const removed = fromIvs.filter((iv) => !toIvs.includes(iv));
  const added = toIvs.filter((iv) => !fromIvs.includes(iv));
  const shifts = [];
  const usedAdded = new Set();

  for (const r of removed) {
    let bestA = null, bestDiff = 99;
    for (const a of added) {
      if (usedAdded.has(a)) continue;
      const diff = a - r;
      if (Math.abs(diff) <= 2 && Math.abs(diff) < Math.abs(bestDiff)) {
        bestA = a;
        bestDiff = diff;
      }
    }
    if (bestA != null) {
      usedAdded.add(bestA);
      shifts.push({ from: r, to: bestA, delta: bestDiff });
    }
  }
  return {
    kept,
    removed: removed.filter((r) => !shifts.some((s) => s.from === r)),
    added: added.filter((a) => !usedAdded.has(a)),
    shifts,
  };
}

// Pick two playable root-position voicings in [lo, hi] with minimal finger travel.
export function morphVoicingPair(root, rv, fromIvs, toIvs, lo = 0, hi = 12) {
  const filterRange = (list) => {
    const inRange = list.filter((v) => v.lo >= lo && v.hi <= hi);
    return inRange.length ? inRange : list;
  };
  const fromList = filterRange(voicings(root, rv, fromIvs.map((x) => (rv + x) % 12), false));
  const toList = filterRange(voicings(root, rv, toIvs.map((x) => (rv + x) % 12), false));
  if (!fromList.length || !toList.length) return null;

  let best = null;
  for (const a of fromList) {
    for (const b of toList) {
      let travel = 0;
      let sharedStrings = 0;
      for (let s = 0; s < 6; s++) {
        if ((a.fr[s] < 0) !== (b.fr[s] < 0)) {
          travel += 6;
        } else if (a.fr[s] >= 0) {
          sharedStrings++;
          travel += Math.abs(a.fr[s] - b.fr[s]);
        }
      }
      const fullness = a.cnt + b.cnt;
      const openBonus = (a.op ? 2 : 0) + (b.op ? 2 : 0);
      const score = travel * 10 - fullness * 3 - sharedStrings * 2 - openBonus + (a.lo + b.lo) * 0.25;
      if (!best || score < best.score) {
        best = { from: a, to: b, score };
      }
    }
  }
  if (!best) return null;
  const moves = [];
  for (let s = 0; s < 6; s++) {
    const ff = best.from.fr[s], tf = best.to.fr[s];
    if (ff >= 0 && tf >= 0 && ff !== tf) {
      moves.push({ s, from: ff, to: tf, delta: tf - ff });
    }
  }
  return { from: best.from, to: best.to, moves };
}

// Compute the 5 CAGED fret windows (plus octave repeats within NF) for a chord root pitch class.
export function cagedRegions(chordPc) {
  const fE = ((chordPc - OPEN[5]) % 12 + 12) % 12;
  const fA = ((chordPc - OPEN[4]) % 12 + 12) % 12;
  const fD = ((chordPc - OPEN[3]) % 12 + 12) % 12;
  const raw = [
    { shape: "C", lo: fA - 3, hi: fA },
    { shape: "A", lo: fA, hi: fA + 3 },
    { shape: "G", lo: fE - 3, hi: fE },
    { shape: "E", lo: fE, hi: fE + 3 },
    { shape: "D", lo: fD, hi: fD + 3 },
  ];
  const out = [];
  raw.forEach(({ shape, lo, hi }) => {
    let minF = lo, maxF = hi;
    if (minF < 0) { minF += 12; maxF += 12; }
    if (maxF <= NF) out.push({ shape, lo: minF, hi: maxF });
    if (maxF + 12 <= NF) out.push({ shape, lo: minF + 12, hi: maxF + 12 });
  });
  out.sort((a, b) => a.lo - b.lo || a.hi - b.hi);
  return out;
}

// Pick the best playable voicing inside a CAGED fret window [lo, hi].
export function voicingForRegion(root, rv, tones, lo, hi) {
  const inWin = (list) => list.filter((v) => {
    const fretted = v.fr.filter((f) => f > 0);
    if (!fretted.length) return lo === 0;
    const minF = Math.min(...fretted), maxF = Math.max(...fretted);
    if (lo === 0 && v.op) return maxF <= hi + 1;
    return minF >= lo && maxF <= hi;
  });

  let candidates = inWin(voicings(root, rv, tones, false));
  if (!candidates.length) candidates = inWin(voicings(root, rv, tones, true));
  if (!candidates.length) return null;

  candidates.sort((a, b) => b.cnt - a.cnt || (a.hi - a.lo) - (b.hi - b.lo) || a.lo - b.lo);
  return candidates[0];
}
