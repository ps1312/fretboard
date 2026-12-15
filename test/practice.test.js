import { test, expect } from "vitest";
import { OPEN } from "../src/models/fretboard.js";
import { CIRCLE, PC } from "../src/models/notes.js";
import { cadencePairs, fixedTriads, nextKey, practiceArea } from "../src/models/practice.js";

test("fixed position keeps each exact destination through a full circle and wraparound", () => {
  const region = { first: 0, lo: 3, hi: 8 };
  let previous;
  for (const key of [...CIRCLE, "C"]) {
    const pair = fixedTriads(key, region, previous);
    expect(pair.extra).toBe(0);
    expect(pair.from.slice(0, 3)).toEqual(previous?.slice(0, 3) ?? [3, 3, 4]);
    if (!previous) expect(pair.to.slice(0, 3)).toEqual([3, 5, 5]);
    previous = pair.to;
  }
});

test("a tight C position suggests just the missing fret, including with a carried G", () => {
  const region = { first: 0, lo: 3, hi: 4 };
  for (const previous of [undefined, [3, 3, 4, -1, -1, -1]]) {
    const pair = fixedTriads("C", region, previous);
    expect(pair).toMatchObject({ lo: 3, hi: 5, extra: 1 });
    expect(fixedTriads("C", { ...region, hi: 5 }, previous).extra).toBe(0);
  }
});

for (let first = 0; first <= 3; first++) {
  test(`fixed triads on group ${first + 1} stay playable across the neck`, () => {
    for (const lo of [0, 3, 6, 9, 12, 15, 18]) {
      const region = { first, lo, hi: lo + 5 };
      for (const key of CIRCLE) {
        const pair = fixedTriads(key, region);
        for (const [frets, intervals] of [[pair.from, [7, 11, 2]], [pair.to, [0, 4, 7]]]) {
          const tones = new Set();
          frets.forEach((f, s) => {
            if (s < first || s > first + 2) return expect(f).toBe(-1);
            expect(f >= pair.lo && f <= pair.hi).toBe(true);
            tones.add((OPEN[s] + f - PC[key]) % 12);
          });
          expect(tones).toEqual(new Set(intervals));
        }
      }
    }
  });
}

test("each tonic becomes the next fifth, including Gb to B", () => {
  let key = "C";
  const seen = new Set();
  for (let step = 0; step < 12; step++) {
    seen.add(key);
    const next = nextKey(key, "cycle");
    expect((PC[next] + 7) % 12).toBe(PC[key]);
    key = next;
  }
  expect(seen.size).toBe(12);
  expect(key).toBe("C");
});

for (const key of CIRCLE) {
  test(`${key}: every practice area is solvable in both directions`, () => {
    const areas = ["neck", "box1", "box2", "box3", "box4", "box5", ...OPEN.map((_, s) => `string${s}`)];
    for (const scope of areas) {
      const { cells } = practiceArea(key, scope);
      for (const degree of [0, 7]) {
        const matches = cells.filter(c => c.iv === degree);
        expect(matches.length).toBeGreaterThan(0);
        for (const c of matches) expect((OPEN[c.s] + c.f) % 12).toBe((PC[key] + degree) % 12);
        if (scope.startsWith("string")) {
          expect(matches.length).toBe(2);
          expect(matches.every(c => `string${c.s}` === scope)).toBe(true);
        }
      }
    }
  });

  test(`${key}: complete V7 and I voicings use the same four strings`, () => {
    const pairs = cadencePairs(key);
    expect(pairs.length).toBeGreaterThan(0);
    const tones = frets => new Set(frets.flatMap((f,s) => f < 0 ? [] : [(OPEN[s] + f - PC[key]) % 12]));
    for (const { from, to } of pairs) {
      expect(from.map(f => f >= 0)).toEqual(to.map(f => f >= 0));
      expect(tones(from)).toEqual(new Set([7, 11, 2, 5]));
      expect(tones(to)).toEqual(new Set([0, 4, 7]));
    }
  });
}
