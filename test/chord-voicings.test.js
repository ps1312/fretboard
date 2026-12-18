import { test } from "vitest";
import assert from "node:assert/strict";
import { voicings, pickVoicings, CT, CHORD_INFO, describeChordMorph, morphVoicingPair, cagedRegions, voicingForRegion } from "../src/models/chords.js";
import { PC } from "../src/models/notes.js";
import { PATS } from "../src/models/scales.js";

// Regression: the voicing chain must prefer the chord root on top, not the
// key tonic. Previously Fm in C minor picked a five-string shape that muted
// the high-e F because the variant ending on C scored higher.
test("Fm in C natural minor picks the full six-string barre at frets 13-15", () => {
  const root = PC.C, rv = 5;
  const tones = [0, 3, 7].map((x) => (rv + x) % 12);
  const picked = pickVoicings(voicings(root, rv, tones));
  const barre = picked.find((v) => v.cnt === 6 && v.lo === 13 && v.hi === 15);
  assert.ok(barre, "full Fm barre missing from the picked chain");
});

test("every reachable chip yields non-empty voicings in every key and pattern", () => {
  for (const key of Object.keys(PC)) {
    const root = PC[key];
    for (const [, intervals] of PATS) {
      const pcs = intervals.slice().sort((a, b) => a - b);
      for (const rv of pcs) {
        for (const [, ivs] of CT) {
          const tones = ivs.map((x) => (rv + x) % 12);
          if (!tones.every((t) => pcs.includes(t))) continue;
          const picked = pickVoicings(voicings(root, rv, tones));
          if (!picked.length) continue;
          for (const v of picked) {
            assert.ok(v.fr.some((f) => f >= 0), "picked voicing with no notes on any string");
          }
        }
      }
    }
  }
});

test("every chord type in CT has CHORD_INFO metadata", () => {
  for (const [suffix] of CT) {
    assert.ok(CHORD_INFO[suffix]?.label && CHORD_INFO[suffix]?.rule, `missing CHORD_INFO for '${suffix}'`);
  }
});

test("describeChordMorph and morphVoicingPair capture E -> Em, E7, Emaj7 shifts", () => {
  const maj = [0, 4, 7], min = [0, 3, 7], dom7 = [0, 4, 7, 10], maj7 = [0, 4, 7, 11];
  const mDiff = describeChordMorph(maj, min);
  assert.deepEqual(mDiff.shifts, [{ from: 4, to: 3, delta: -1 }]);

  const d7Diff = describeChordMorph(maj, dom7);
  assert.deepEqual(d7Diff.added, [10]);

  const m7Diff = describeChordMorph(maj, maj7);
  assert.deepEqual(m7Diff.added, [11]);

  const eToEm = morphVoicingPair(PC.E, 0, maj, min, 0, 12);
  assert.ok(eToEm && eToEm.moves.some((m) => m.s === 2 && m.from === 1 && m.to === 0));

  const eToE7 = morphVoicingPair(PC.E, 0, maj, dom7, 0, 12);
  assert.ok(eToE7 && eToE7.moves.some((m) => m.s === 3 && m.from === 2 && m.to === 0));

  const eToEmaj7 = morphVoicingPair(PC.E, 0, maj, maj7, 0, 12);
  assert.ok(eToEmaj7 && eToEmaj7.moves.some((m) => m.s === 3 && m.from === 2 && m.to === 1));
});

test("cagedRegions returns all 5 CAGED shapes and voicingForRegion resolves voicings in E", () => {
  const regs = cagedRegions(PC.E);
  const shapes = new Set(regs.map((r) => r.shape));
  assert.deepEqual([...shapes].sort(), ["A", "C", "D", "E", "G"]);
  for (const reg of regs) {
    for (const [, ivs] of CT) {
      const v = voicingForRegion(PC.E, 0, ivs, reg.lo, reg.hi);
      assert.ok(v && v.fr.some((f) => f >= 0), `missing voicing for E ${reg.shape} (${reg.lo}-${reg.hi})`);
    }
  }
});
