// Fretboard model: standard tuning, fret count, and fret geometry.
// Strings are ordered high e (index 0) to low E (index 5) unless noted.

export const OPEN = [64, 59, 55, 50, 45, 40];
export const NF = 23;

// Preset tunings ordered high string (index 0) -> low string (index 5), exact MIDI notes.
export const TUNINGS = [
  { id: "standard", name: "Standard (E A D G B E)", open: [64, 59, 55, 50, 45, 40], labels: ["e", "B", "G", "D", "A", "E"] },
  { id: "dropd", name: "Drop D (D A D G B E)", open: [64, 59, 55, 50, 45, 38], labels: ["e", "B", "G", "D", "A", "D"] },
  { id: "cstandard", name: "C Standard · Josh Homme (C F Bb Eb G C)", open: [60, 55, 51, 46, 41, 36], labels: ["C", "G", "Eb", "Bb", "F", "C"] },
  { id: "eb", name: "Eb Standard · Hendrix/SRV (Eb Ab Db Gb Bb Eb)", open: [63, 58, 54, 49, 44, 39], labels: ["Eb", "Bb", "Gb", "Db", "Ab", "Eb"] },
  { id: "dstandard", name: "D Standard (D G C F A D)", open: [62, 57, 53, 48, 43, 38], labels: ["D", "A", "F", "C", "G", "D"] },
  { id: "openg", name: "Open G (D G D G B D)", open: [62, 59, 55, 50, 43, 38], labels: ["D", "B", "G", "D", "G", "D"] },
];

let currentTuningId = "standard";

export function getTuning() {
  return TUNINGS.find((t) => t.id === currentTuningId) || TUNINGS[0];
}

export function setTuning(id) {
  const t = TUNINGS.find((x) => x.id === id) || TUNINGS[0];
  currentTuningId = t.id;
  OPEN.splice(0, 6, ...t.open);
  return t;
}

// SVG geometry: x of the nut, x of the last fret, y of the top string, gap between strings.
export const NUT = 98;
export const END = 1380;
export const TOP = 30;
export const GAP = 32;

// x of fret wire n, uniform spacing.
export function fx(n) {
  return NUT + (END - NUT) * n / NF;
}
