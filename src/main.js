// View / controller: renders the fretboard and wires up the controls.
import { CIRCLE, PC, SHARP, FLAT, INT, INTFULL, IVCOL, IVSTK, IVTXT, noteNames } from "./models/notes.js";
import { PATS, pentShapes, scaleShapes } from "./models/scales.js";
import { CT, CHORD_INFO, voicings, pickVoicings, describeChordMorph, morphVoicingPair, cagedRegions, voicingForRegion } from "./models/chords.js";
import { OPEN, NF, NUT, END, TOP, GAP, fx, TUNINGS, getTuning, setTuning } from "./models/fretboard.js";
import { playFret, strumVoicing, startDrone, stopDrone } from "./audio.js";
import { track, getStats, resetStats } from "./analytics.js";
import { initPractice } from "./practice.js";

const STR_NAMES = ["e", "B", "G", "D", "A", "E"];
const state = {
  key: "C", pat: 0, chords: [], triads: false, pick: false, picked: [],
  bx: false, boxes: [], draft: null, allKey: "C", allPicked: [],
  sound: true, drone: false, harmonyTi: null, morphFrom: 0, cagedIdx: null,
};
let lastChipSig = null;
let lastHarmonyKey = null;
let activeMode = "explore";
let practiceKey = state.key;

const circle = document.getElementById("circle");
const tuningEl = document.getElementById("tuning");
const pat = document.getElementById("pat");
const cmp = document.getElementById("cmp");
const lab = document.getElementById("lab");
const triBtn = document.getElementById("tri");
const pickBtn = document.getElementById("pick");
const clrBtn = document.getElementById("clr");
const bxBtn = document.getElementById("bx");
const toolsBtn = document.getElementById("toolsBtn");
const toolsDrawer = document.getElementById("toolsDrawer");
const soundBtn = document.getElementById("soundBtn");
const droneBtn = document.getElementById("droneBtn");
const morphFromEl = document.getElementById("morphFrom");
const strumBtn = document.getElementById("strumBtn");
const arpBtn = document.getElementById("arpBtn");
const scaleStrumBtn = document.getElementById("scaleStrumBtn");
const scaleArpBtn = document.getElementById("scaleArpBtn");
const scaleChordBody = document.getElementById("scaleChordBody");
const inspectorTabs = [
  { id: "harmony", btn: document.getElementById("tabHarmony"), panel: document.getElementById("panelHarmony") },
  { id: "chords", btn: document.getElementById("tabChords"), panel: document.getElementById("panelChords") },
  { id: "info", btn: document.getElementById("tabInfo"), panel: document.getElementById("panelInfo") },
];
let activeVoicingFrets = null;

const drillBtn = document.getElementById("drill");
const drillModal = document.getElementById("drillModal");
const drillNoteEl = document.getElementById("drillNote");
const drillSubEl = document.getElementById("drillSub");
const drillMsEl = document.getElementById("drillMs");
const drillPlayBtn = document.getElementById("drillPlay");

const drill = { open: false, order: [], pos: 0, ms: 3000, playing: true, timer: null };

let restored = null;
try { restored = JSON.parse(localStorage.getItem("fretboard.save")); } catch {}
if (restored) {
  if (typeof restored.tuning === "string") setTuning(restored.tuning);
  if (CIRCLE.indexOf(restored.key) >= 0) state.key = restored.key;
  if (PATS[restored.pat]) state.pat = restored.pat;
  if (restored.triads) state.triads = true;
  if (Array.isArray(restored.chords)) state.chords = restored.chords.filter((x) => typeof x === "string");
  if (Array.isArray(restored.picked)) state.picked = restored.picked.filter((k) => /^[0-5]\|\d+$/.test(k));
  if (Array.isArray(restored.boxes)) state.boxes = restored.boxes.filter((b) => [b.s1, b.s2, b.f1, b.f2].every((n) => typeof n === "number" && n >= 0));
  if (+restored.drillMs >= 200) drill.ms = +restored.drillMs;
}
drillMsEl.value = drill.ms;

function droneMidiForKey(k) {
  return 36 + ((PC[k] - PC.C + 12) % 12);
}

function syncDrone() {
  droneBtn.setAttribute("aria-pressed", state.drone ? "true" : "false");
  droneBtn.textContent = "Drone: " + (state.drone ? "on" : "off");
  const key = activeMode === "practice" ? practiceKey : state.key;
  if (state.drone) startDrone(droneMidiForKey(key));
  else stopDrone();
}

soundBtn.onclick = () => {
  state.sound = !state.sound;
  soundBtn.setAttribute("aria-pressed", state.sound ? "true" : "false");
  soundBtn.textContent = "Sound: " + (state.sound ? "on" : "off");
};

droneBtn.onclick = () => {
  state.drone = !state.drone;
  track("Drone", { key: state.key });
  syncDrone();
};

morphFromEl.onchange = () => {
  state.morphFrom = +morphFromEl.value;
  track("Harmony: Compare from", { key: state.key });
  draw();
};

strumBtn.onclick = () => {
  if (activeVoicingFrets && state.sound) {
    track("Harmony: Strum", { key: state.key });
    strumVoicing(activeVoicingFrets, false);
  }
};

arpBtn.onclick = () => {
  if (activeVoicingFrets && state.sound) {
    track("Harmony: Arpeggiate", { key: state.key });
    strumVoicing(activeVoicingFrets, true);
  }
};

CIRCLE.forEach((k) => {
  const b = document.createElement("button");
  b.textContent = k;
  b.setAttribute("aria-pressed", "false");
  b.dataset.k = k;
  b.onclick = () => { state.key = k; track("Key change", { key: k }); if (state.drone) syncDrone(); draw(); };
  circle.appendChild(b);
});

TUNINGS.forEach((t) => {
  const o = document.createElement("option");
  o.value = t.id;
  o.textContent = t.name;
  tuningEl.appendChild(o);
});
tuningEl.value = getTuning().id;
tuningEl.onchange = () => {
  const t = setTuning(tuningEl.value);
  state.cagedIdx = null;
  track("Tuning", { item: t.name });
  drawAllNotes();
  draw();
};

PATS.forEach((p, i) => {
  const o = document.createElement("option");
  o.value = i;
  o.textContent = p[0];
  pat.appendChild(o);
});
PATS.forEach((p, i) => {
  const o = document.createElement("option");
  o.value = i;
  o.textContent = p[0];
  cmp.appendChild(o);
});

pat.value = state.pat;
lab.value = "both";
if (restored && ["note", "int", "both", "none"].indexOf(restored.lab) >= 0) lab.value = restored.lab;
cmp.value = restored && PATS[+restored.cmp] ? restored.cmp : "-1";

cmp.onchange = () => { track("Compare pattern", { item: +cmp.value >= 0 ? PATS[+cmp.value][0] : "None" }); draw(); };
pat.onchange = () => { state.pat = +pat.value; track("Scale / pattern", { key: state.key, item: PATS[state.pat][0] }); draw(); };
lab.onchange = () => { track("Labels", { item: lab.value }); draw(); };

triBtn.onclick = () => {
  state.triads = !state.triads;
  track("Triads toggle");
  draw();
};

pickBtn.onclick = () => {
  state.pick = !state.pick;
  if (state.pick) { state.bx = false; state.draft = null; }
  track("Highlight notes");
  draw();
};

clrBtn.onclick = () => {
  state.picked = [];
  draw();
};

bxBtn.onclick = () => {
  state.bx = !state.bx;
  if (state.bx) state.pick = false;
  state.draft = null;
  track("Custom boxes");
  draw();
};

function autoSave() {
  try {
    localStorage.setItem("fretboard.save", JSON.stringify({
      tuning: getTuning().id, key: state.key, pat: state.pat, cmp: +cmp.value, lab: lab.value,
      triads: state.triads, chords: state.chords, picked: state.picked, boxes: state.boxes,
      drillMs: drill.ms,
    }));
  } catch {}
}

toolsBtn.onclick = () => {
  const open = toolsDrawer.hidden;
  toolsDrawer.hidden = !open;
  toolsBtn.setAttribute("aria-expanded", open ? "true" : "false");
};

function setInspectorTab(id) {
  let changed = false;
  if (id === "harmony" && state.chords.length) {
    state.chords = [];
    state.cagedIdx = null;
    changed = true;
  } else if (id === "chords" && state.harmonyTi !== null) {
    state.harmonyTi = null;
    state.cagedIdx = null;
    changed = true;
  }
  inspectorTabs.forEach((t) => {
    const on = t.id === id;
    t.btn.setAttribute("aria-selected", on ? "true" : "false");
    t.panel.hidden = !on;
  });
  if (changed) draw();
}

inspectorTabs.forEach((t) => {
  t.btn.onclick = () => {
    setInspectorTab(t.id);
    track("Tab: " + t.id);
  };
});

scaleStrumBtn.onclick = () => {
  if (activeVoicingFrets && state.sound) {
    track("Scale chord: Strum", { key: state.key });
    strumVoicing(activeVoicingFrets, false);
  }
};

scaleArpBtn.onclick = () => {
  if (activeVoicingFrets && state.sound) {
    track("Scale chord: Arpeggiate", { key: state.key });
    strumVoicing(activeVoicingFrets, true);
  }
};

let tabModule = null;
let tabOpening = false;

const practiceCtl = initPractice(
  () => state.key,
  (mode) => {
    activeMode = mode;
    if (mode === "none") {
      if (state.drone) { state.drone = false; syncDrone(); }
    } else if (mode === "explore" && state.drone) {
      syncDrone();
    }
    // Leaving tab mode tears down the lazily-loaded tldraw/React tree. Defer
    // so we never unmount a React root from inside its own render/event.
    setTimeout(() => tabModule?.unmountTab(), 0);
  },
  (k) => {
    if (k === practiceKey) return;
    practiceKey = k;
    if (activeMode === "practice" && state.drone) syncDrone();
  }
);

// Notation mode: a full-screen, freehand-drawable music-staff page powered by
// tldraw. It is code-split so React and tldraw only load when the user opens it.
document.getElementById("tabMode").onclick = async () => {
  if (tabOpening) return;
  tabOpening = true;
  track("Mode: Notation · Draw");
  try {
    practiceCtl.showTab();
    if (!tabModule) tabModule = await import("./tab/mount.jsx");
    if (document.getElementById("tab").hidden) return;
    tabModule.mountTab(document.getElementById("tabRoot"), () => practiceCtl.setMode(false));
  } finally {
    tabOpening = false;
  }
};

// Note drill: cycle through the selected scale's notes one at a time so the
// names can be memorized.
function drillNotes() {
  const root = PC[state.key];
  const names = noteNames(state.key, PATS[state.pat][3] === "minor");
  return PATS[state.pat][1].map((iv) => ({ iv, name: names[(root + iv) % 12], color: IVCOL[iv] }));
}

// Shuffled order of the scale's notes, reshuffled each cycle without
// repeating the note that ended the previous cycle.
function newDrillOrder(prevLast) {
  const len = drillNotes().length;
  const order = Array.from({ length: len }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  if (len > 1 && order[0] === prevLast) {
    const j = 1 + Math.floor(Math.random() * (len - 1));
    [order[0], order[j]] = [order[j], order[0]];
  }
  return order;
}

function advanceDrill() {
  if (drill.pos + 1 >= drill.order.length) {
    drill.order = newDrillOrder(drill.order[drill.order.length - 1]);
    drill.pos = 0;
  } else {
    drill.pos++;
  }
}

function renderDrill() {
  const notes = drillNotes();
  if (!notes.length) return;
  if (drill.order.length !== notes.length) {
    drill.order = newDrillOrder(-1);
    drill.pos = 0;
  }
  const n = notes[drill.order[drill.pos]];
  drillNoteEl.textContent = n.name;
  drillNoteEl.style.color = n.color;
  drillSubEl.textContent = INTFULL[n.iv] + " - " + state.key + " " + PATS[state.pat][0].toLowerCase();
}

function stopDrill() {
  clearTimeout(drill.timer);
  drill.timer = null;
}

function scheduleDrill() {
  stopDrill();
  if (!drill.open || !drill.playing) return;
  drill.timer = setTimeout(() => {
    advanceDrill();
    renderDrill();
    scheduleDrill();
  }, Math.max(200, Number.isFinite(drill.ms) ? drill.ms : 3000));
}

function setDrillPlaying(p) {
  drill.playing = p;
  drillPlayBtn.textContent = p ? "Pause" : "Play";
  drillPlayBtn.setAttribute("aria-pressed", p ? "true" : "false");
  if (p) scheduleDrill(); else stopDrill();
}

function openDrill() {
  track("Note drill", { key: state.key });
  drill.open = true;
  drill.order = newDrillOrder(-1);
  drill.pos = 0;
  drillModal.hidden = false;
  renderDrill();
  setDrillPlaying(drill.playing);
}

function closeDrill() {
  drill.open = false;
  drillModal.hidden = true;
  stopDrill();
}

drillBtn.onclick = openDrill;
drillPlayBtn.onclick = () => setDrillPlaying(!drill.playing);
document.getElementById("drillPrev").onclick = () => {
  if (drill.pos > 0) drill.pos--;
  renderDrill();
  scheduleDrill();
};
document.getElementById("drillNext").onclick = () => {
  advanceDrill();
  renderDrill();
  scheduleDrill();
};
document.getElementById("drillClose").onclick = closeDrill;
drillMsEl.onchange = () => {
  const v = Math.max(200, Math.round(+drillMsEl.value || 3000));
  drill.ms = v;
  drillMsEl.value = v;
  scheduleDrill();
};
drillModal.addEventListener("click", (e) => { if (e.target === drillModal) closeDrill(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && drill.open) closeDrill(); });

function el(t, a, txt) {
  const e = document.createElementNS("http://www.w3.org/2000/svg", t);
  for (const k in a) e.setAttribute(k, a[k]);
  if (txt != null) e.textContent = txt;
  return e;
}

// One fretboard: frets/strings/notes and the highlighted section shapes,
// plus hover isolation. cfg = { root, names, labels, pc, base, oth, vset, secDefs, picked, dim, draft, free, onPick }
function renderBoard(svg, cfg) {
  const { root, names, labels, pc, base, oth, vset, secDefs, picked, dim, draft, free, onPick } = cfg;
  svg.innerHTML = "";
  let secHover = -1, secFocus = -1, noteIv = null, noteK = null;
  let rafId = 0, leaveTimer = null, noteLeaveTimer = null;
  const setAttr = (node, name, val) => {
    const s = String(val);
    if (node.getAttribute(name) !== s) node.setAttribute(name, s);
  };
  const scheduleHighlight = () => {
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      refreshSectionHighlight();
    });
  };
  const cancelLeave = () => {
    if (leaveTimer) { clearTimeout(leaveTimer); leaveTimer = null; }
  };
  const cancelNoteLeave = () => {
    if (noteLeaveTimer) { clearTimeout(noteLeaveTimer); noteLeaveTimer = null; }
  };
  const scheduleLeave = (fn) => {
    cancelLeave();
    leaveTimer = setTimeout(() => {
      leaveTimer = null;
      fn();
      scheduleHighlight();
    }, 60);
  };
  const scheduleNoteLeave = (fn) => {
    cancelNoteLeave();
    noteLeaveTimer = setTimeout(() => {
      noteLeaveTimer = null;
      fn();
      scheduleHighlight();
    }, 40);
  };
  svg.onmouseleave = () => {
    cancelLeave();
    cancelNoteLeave();
    secHover = -1;
    noteIv = null;
    noteK = null;
    scheduleHighlight();
  };
  const bottom = TOP + GAP * 5;

  svg.appendChild(el("rect", { x: NUT, y: TOP - 10, width: END - NUT, height: bottom - TOP + 20, fill: "#4a2c1d", rx: 3 }));
  svg.appendChild(el("rect", { x: NUT - 6, y: TOP - 10, width: 6, height: bottom - TOP + 20, fill: "#e8dcc4" }));
  [3, 5, 7, 9, 15, 17, 19, 21].forEach((n) => svg.appendChild(el("circle", { cx: (fx(n - 1) + fx(n)) / 2, cy: (TOP + bottom) / 2, r: 7, fill: "#e8dcc4", opacity: 0.35 })));
  [-1, 1].forEach((s) => svg.appendChild(el("circle", { cx: (fx(11) + fx(12)) / 2, cy: (TOP + bottom) / 2 + s * GAP, r: 6, fill: "#e8dcc4", opacity: 0.35 })));
  for (let n = 1; n <= NF; n++) svg.appendChild(el("line", { x1: fx(n), x2: fx(n), y1: TOP - 10, y2: bottom + 10, stroke: "#b9b2a6", "stroke-width": 2 }));
  for (let s = 0; s < 6; s++) svg.appendChild(el("line", { x1: NUT - 6, x2: END, y1: TOP + s * GAP, y2: TOP + s * GAP, stroke: "#d8d2c6", "stroke-width": 1 + s * 0.45 }));
  const openLabels = getTuning().labels;
  for (let s = 0; s < 6; s++) {
    const lbl = el("text", {
      x: 20, y: TOP + s * GAP + 5, "text-anchor": "middle",
      "font-size": 15, "font-weight": 700, fill: "var(--fg)", cursor: "pointer",
    }, openLabels[s]);
    lbl.appendChild(el("title", {}, "Open string " + openLabels[s] + " — tap to hear"));
    lbl.addEventListener("click", () => {
      if (state.sound) playFret(s, 0);
    });
    svg.appendChild(lbl);
  }
  [3, 5, 7, 9, 12, 15, 17, 19, 21, 23].forEach((n) => svg.appendChild(el("text", { x: (fx(n - 1) + fx(n)) / 2, y: bottom + 22, "text-anchor": "middle", "font-size": 14, fill: "var(--mut)" }, n)));

  const secEls = [];
  secDefs.forEach((sec, n) => {
    let top = 99, bot = -1;
    for (const k in sec.notes) { const si = +k.split("|")[0]; if (si < top) top = si; if (si > bot) bot = si; }
    const x1 = sec.hasOpen ? NUT - 54 : fx(sec.minF - 1) + 3, x2 = fx(sec.maxF) - 3, y1 = TOP + top * GAP - 14, hh = (bot - top) * GAP + 28;
    const g = el("g", {});
    const fill = el("rect", { x: x1, y: y1, width: x2 - x1, height: hh, rx: 9, fill: n % 2 ? "#ffd27a" : "#ffffff", opacity: 0.05, "pointer-events": "none" });
    const line = el("rect", { x: x1, y: y1, width: x2 - x1, height: hh, rx: 9, fill: "none", stroke: n % 2 ? "#ffd27a" : "#fff", "stroke-width": 1.2, "stroke-dasharray": "6 4", opacity: 0.4, "pointer-events": "none" });
    const label = el("text", { x: (x1 + x2) / 2, y: y1 - 6, "text-anchor": "middle", "font-size": 13, fill: "var(--fg)", "pointer-events": "none" }, sec.label || (n + 1));
    const hit = el("rect", { x: x1, y: y1, width: x2 - x1, height: hh, rx: 9, fill: "transparent", "pointer-events": "all", cursor: "pointer" });
    g.appendChild(fill); g.appendChild(line); g.appendChild(label); g.appendChild(hit);
    svg.appendChild(g);
    const idx = secEls.length;
    secEls.push({ fill, line, label, notes: sec.notes, id: sec.id });
    hit.addEventListener("mouseenter", () => {
      cancelLeave();
      if (secHover !== idx) { noteIv = null; noteK = null; }
      secHover = idx;
      scheduleHighlight();
    });
    hit.addEventListener("mouseleave", () => { scheduleLeave(() => { if (secHover === idx) secHover = -1; }); });
    hit.addEventListener("click", () => { cancelLeave(); noteIv = null; noteK = null; secFocus = secFocus === idx ? -1 : idx; secHover = -1; scheduleHighlight(); });
  });

  const noteEls = {};
  for (let s2 = 0; s2 < 6; s2++) {
    for (let f = 0; f <= NF; f++) {
      const p = (OPEN[s2] + f) % 12, iv = (p - root + 12) % 12;
      if (pc.indexOf(iv) < 0) continue;
      const x = f === 0 ? NUT - 30 : (fx(f - 1) + fx(f)) / 2, y = TOP + s2 * GAP, isRoot = iv === 0;
      const inCh = vset ? !!vset[s2 + "|" + f] : false;
      const isPicked = picked ? picked.indexOf(s2 + "|" + f) >= 0 : false;
      const g = el("g", {
        opacity: dim ? (isPicked ? 1 : vset && inCh ? 1 : 0.35) : vset ? (inCh ? 1 : 0.2) : 1,
        "pointer-events": "all",
        cursor: onPick ? "pointer" : undefined,
      });
      noteEls[s2 + "|" + f] = g;
      if (onPick) g.addEventListener("click", () => onPick(s2 + "|" + f));
      g.addEventListener("mouseenter", () => {
        cancelLeave();
        cancelNoteLeave();
        noteIv = iv;
        noteK = s2 + "|" + f;
        // Keep the currently hovered box locked if this note lives inside it.
        if (secHover >= 0 && !secEls[secHover]?.notes[noteK]) secHover = -1;
        scheduleHighlight();
      });
      g.addEventListener("mouseleave", () => {
        scheduleNoteLeave(() => {
          if (noteK === s2 + "|" + f) { noteIv = null; noteK = null; }
        });
      });
      let st = "same";
      let stk = IVSTK[iv];
      if (oth) { const inB = base.indexOf(iv) >= 0, inO = oth.indexOf(iv) >= 0; st = inB && inO ? "same" : inO ? "added" : "removed"; }
      const fo = st === "removed" ? 0.25 : null, fill = IVCOL[iv];
      stk = st === "removed" ? IVCOL[iv] : st === "added" ? "#4b2a85" : IVSTK[iv];
      const dash = st === "removed" ? "4 3" : "none";
      let sw = 1.5;
      if (isPicked) { stk = "#4cc9f0"; sw = 3.5; }
      else if (inCh) { stk = "#fff"; sw = 3.5; }
      const shp2 = { fill, stroke: stk, "stroke-width": sw, "stroke-dasharray": dash, ...(fo != null ? { "fill-opacity": fo } : {}) };
      if (labels === "both") g.appendChild(el("rect", { x: x - 23, y: y - 14, width: 46, height: 28, rx: 14, ...shp2 }));
      else g.appendChild(el("circle", { cx: x, cy: y, r: 15, ...shp2 }));
      const t = labels === "note" ? names[p] : labels === "int" ? INT[iv] : labels === "none" ? null : names[p] + "/" + INT[iv];
      if (t != null) g.appendChild(el("text", { x, y: y + 4, "text-anchor": "middle", "font-size": labels === "both" ? 10 : labels === "int" ? 12 : 14, "font-weight": 600, fill: st === "removed" ? "#f0e8dc" : IVTXT[iv] }, t));
      svg.appendChild(g);
    }
  }

  if (free && onPick) {
    for (let s = 0; s < 6; s++) {
      for (let f = 0; f <= NF; f++) {
        const k = s + "|" + f;
        if (noteEls[k]) continue;
        const x1 = f === 0 ? NUT - 44 : fx(f - 1) + 2;
        const x2 = f === 0 ? NUT - 6 : fx(f) - 2;
        const y = TOP + s * GAP;
        const r = el("rect", { x: x1, y: y - GAP / 2 + 3, width: x2 - x1, height: GAP - 6, fill: "transparent", "pointer-events": "all", cursor: "pointer" });
        r.addEventListener("mouseenter", () => r.setAttribute("fill", "rgba(255,255,255,0.12)"));
        r.addEventListener("mouseleave", () => r.setAttribute("fill", "transparent"));
        r.addEventListener("click", () => onPick(k));
        svg.appendChild(r);
      }
    }
  }

  if (draft) {
    const pr = draft.split("|"), ds = +pr[0], df = +pr[1];
    const dx = df === 0 ? NUT - 30 : (fx(df - 1) + fx(df)) / 2, dy = TOP + ds * GAP;
    svg.appendChild(el("rect", { x: dx - 22, y: dy - 13, width: 44, height: 26, rx: 6, fill: "none", stroke: "#4cc9f0", "stroke-width": 2, "stroke-dasharray": "5 3", "pointer-events": "none" }));
  }

  function refreshSectionHighlight() {
    let i = secHover >= 0 ? secHover : (secFocus >= 0 ? secFocus : -1);
    if (i >= secEls.length) i = -1;
    applySectionHighlight(i);
  }

  function applySectionHighlight(i) {
    const isPick = (k) => picked ? picked.indexOf(k) >= 0 : false;
    const finalize = (k, vis) => {
      if (isPick(k)) return 1;
      if (dim && !(vset && vset[k])) return Math.min(vis, 0.35);
      return vis;
    };
    if (noteIv != null) {
      let secIdx = (i >= 0 && secEls[i]?.notes[noteK]) ? i : null;
      if (secIdx == null) {
        for (let j = 0; j < secEls.length; j++) if (secEls[j].notes[noteK]) { secIdx = j; break; }
      }
      for (const k in noteEls) {
        let vis;
        if (secIdx != null && !secEls[secIdx].notes[k]) {
          if (vset) vis = vset[k] ? 1 : 0.2;
          else if (oth) { const pr = k.split("|"), s = +pr[0], f = +pr[1], iv = (OPEN[s] + f - root + 12) % 12; vis = oth.indexOf(iv) >= 0 ? 0.3 : 0.1; }
          else vis = 0.1;
        } else {
          const pr = k.split("|"), s = +pr[0], f = +pr[1], iv = (OPEN[s] + f - root + 12) % 12;
          vis = iv === noteIv ? 1 : 0.3;
        }
        setAttr(noteEls[k], "opacity", finalize(k, vis));
      }
    } else {
      for (const k in noteEls) {
        let vis;
        if (i < 0) {
          vis = vset ? (vset[k] ? 1 : 0.2) : 1;
        } else if (secEls[i].notes[k]) {
          vis = vset ? (vset[k] ? 1 : 0.2) : 1;
        } else if (!vset && oth) {
          const pr = k.split("|"), s = +pr[0], f = +pr[1], iv = (OPEN[s] + f - root + 12) % 12;
          vis = oth.indexOf(iv) >= 0 ? 1 : 0.1;
        } else {
          vis = vset && vset[k] ? 0.3 : 0.1;
        }
        setAttr(noteEls[k], "opacity", finalize(k, vis));
      }
    }
    secEls.forEach((s, j) => {
      const on = i < 0 ? null : j === i;
      setAttr(s.fill, "opacity", on === true ? 0.18 : on === false ? 0.03 : 0.05);
      setAttr(s.line, "opacity", on === true ? 1 : on === false ? 0.18 : 0.4);
      setAttr(s.line, "stroke-width", on === true ? 3 : 1.2);
      setAttr(s.label, "opacity", on === false ? 0.3 : 1);
    });
  }

  refreshSectionHighlight();
}

function draw() {
  const root = PC[state.key];
  const base = PATS[state.pat][1];
  const ci = +cmp.value;
  const oth = ci >= 0 ? PATS[ci][1] : null;
  const pc = oth ? base.concat(oth.filter((i) => base.indexOf(i) < 0)) : base;
  const names = noteNames(state.key, PATS[state.pat][3] === "minor");
  const labels = lab.value;

  Array.prototype.forEach.call(circle.children, (b) => {
    b.setAttribute("aria-pressed", b.dataset.k === state.key ? "true" : "false");
  });
  triBtn.setAttribute("aria-pressed", state.triads ? "true" : "false");
  triBtn.textContent = "Triads: " + (state.triads ? "on" : "off");
  pickBtn.setAttribute("aria-pressed", state.pick ? "true" : "false");
  pickBtn.textContent = "Highlight notes: " + (state.pick ? "on" : "off");
  clrBtn.type = "button";
  clrBtn.style.display = state.picked.length ? "" : "none";
  bxBtn.setAttribute("aria-pressed", state.bx ? "true" : "false");
  bxBtn.textContent = "Custom boxes: " + (state.bx ? "on" : "off");

  const chips = document.getElementById("chips"), chh = document.getElementById("chh");
  let list = [];
  if (pc.length <= 8) {
    pc.slice().sort((a, b) => a - b).forEach((rv) => {
      CT.forEach((ct, ti) => {
        const tones = ct[1].map((x) => (rv + x) % 12);
        if (tones.every((t) => pc.indexOf(t) >= 0)) list.push({ id: rv + "|" + ti, name: names[(root + rv) % 12] + ct[0], rv, tones, nw: !!oth && tones.some((t) => base.indexOf(t) < 0) });
      });
    });
  }
  state.chords = state.chords.filter((id) => list.some((c) => c.id === id));  chh.textContent = pc.length > 8 ? "Chords (not shown for this many notes)"
    : "Chords made only from these notes" + (oth ? " (purple border = uses an added note)" : "") + " - tap one to highlight it inside the scale boxes" + (state.triads ? " (triads: all inversions)" : "");
  const chipSig = state.key + "|" + state.pat + "|" + cmp.value + "|" + pc.join(",");
  const rebuild = chipSig !== lastChipSig;
  lastChipSig = chipSig;
  if (rebuild) chips.innerHTML = "";
  const chipEls = {};
  list.forEach((c, i) => {
    let b;
    if (rebuild) {
      b = document.createElement("button");
      b.className = "chip" + (c.nw ? " new" : "");
      b.innerHTML = c.name + "<small>" + INT[c.rv] + "</small>";
      b.onclick = () => {
        state.chords = state.chords[0] === c.id ? [] : [c.id];
        state.harmonyTi = null;
        if (state.chords.length) track("Scale chord", { key: state.key, item: c.name });
        draw();
        if (state.chords.length && state.sound && activeVoicingFrets) strumVoicing(activeVoicingFrets, false);
      };
      chips.appendChild(b);
    } else b = chips.children[i];
    b.setAttribute("aria-pressed", state.chords.indexOf(c.id) >= 0 ? "true" : "false");
    chipEls[c.id] = b;
  });
  const byId = {};
  list.forEach((c) => { byId[c.id] = c; });

  const board1 = document.getElementById("board1");

  // The boxes always come from the scale; a chord, when chosen, is shown as
  // highlighted notes inside those boxes, not as boxes of its own.
  function scaleSecDefs() {
    const [, intervals, ptype, anchor] = PATS[state.pat];
    return ptype ? pentShapes(root, ptype, 2) : scaleShapes(root, anchor, intervals, 2);
  }

  function boxSecDef(b, i) {
    const s1 = Math.min(b.s1, b.s2), s2 = Math.max(b.s1, b.s2);
    const f1 = Math.min(b.f1, b.f2), f2 = Math.max(b.f1, b.f2);
    const notes = {};
    for (let s = s1; s <= s2; s++) for (let f = f1; f <= f2; f++) notes[s + "|" + f] = true;
    return { label: "B" + (i + 1), notes, minF: f1, maxF: f2, hasOpen: f1 === 0 };
  }

  function chordVset(c) {
    const picked = pickVoicings(voicings(root, c.rv, c.tones, state.triads));
    const vset = {};
    picked.forEach((v) => {
      v.fr.forEach((f, si) => { if (f >= 0) vset[si + "|" + f] = true; });
    });
    return { vset, firstFrets: picked[0]?.fr || null };
  }

  // Harmony Lab: chord chips on the current key + morph comparison.
  const harmonyChips = document.getElementById("harmonyChips");
  const harmonyBody = document.getElementById("harmonyBody");
  const harmonyTitle = document.getElementById("harmonyTitle");
  harmonyTitle.textContent = "Harmony Lab · " + state.key + " Chords";
  if (lastHarmonyKey !== state.key) {
    lastHarmonyKey = state.key;
    harmonyChips.innerHTML = "";
    CT.forEach(([suffix, ivs], ti) => {
      const b = document.createElement("button");
      b.className = "chip";
      b.innerHTML = state.key + suffix + "<small>" + ivs.map((x) => INT[x]).join("·") + "</small>";
      b.onclick = () => {
        state.harmonyTi = state.harmonyTi === ti ? null : ti;
        state.chords = [];
        if (state.harmonyTi !== null) track("Harmony chord", { key: state.key, item: state.key + suffix });
        draw();
        if (state.harmonyTi !== null && state.sound && activeVoicingFrets) strumVoicing(activeVoicingFrets, false);
      };
      harmonyChips.appendChild(b);
    });
  }
  Array.prototype.forEach.call(harmonyChips.children, (b, ti) => {
    b.setAttribute("aria-pressed", state.harmonyTi === ti ? "true" : "false");
  });

  const chosenScale = byId[state.chords[0]];
  const harmonyActive = state.harmonyTi !== null;
  const cagedRow = document.getElementById("cagedRow");
  const cagedChips = document.getElementById("cagedChips");
  let vset = null;
  let boardPc = pc;
  let morphResult = null;
  activeVoicingFrets = null;

  const activeChordPc = harmonyActive ? root : chosenScale ? (root + chosenScale.rv) % 12 : null;
  const regions = activeChordPc !== null ? cagedRegions(activeChordPc) : [];
  if (activeChordPc !== null && (state.cagedIdx === null || state.cagedIdx >= regions.length)) {
    state.cagedIdx = 0;
  }

  if (activeChordPc !== null) {
    cagedRow.hidden = false;
    cagedChips.innerHTML = "";
    regions.forEach((reg, idx) => {
      const b = document.createElement("button");
      b.className = "chip";
      b.innerHTML = reg.shape + " shape<small>frets " + reg.lo + "&ndash;" + reg.hi + "</small>";
      b.setAttribute("aria-pressed", state.cagedIdx === idx ? "true" : "false");
      b.onclick = () => {
        state.cagedIdx = idx;
        track("CAGED region", { key: state.key, item: reg.shape + " shape" });
        draw();
        if (state.sound && activeVoicingFrets) strumVoicing(activeVoicingFrets, false);
      };
      cagedChips.appendChild(b);
    });
  } else {
    cagedRow.hidden = true;
    cagedChips.innerHTML = "";
  }

  const selRegion = activeChordPc !== null && state.cagedIdx !== null ? regions[state.cagedIdx] : null;

  if (harmonyActive) {
    const [suffix, ivs] = CT[state.harmonyTi];
    const chordTones = ivs.slice();
    boardPc = pc.concat(chordTones.filter((x) => pc.indexOf(x) < 0));
    const fromTi = state.morphFrom >= 0 && state.morphFrom !== state.harmonyTi ? state.morphFrom : state.harmonyTi;
    const rLo = selRegion ? selRegion.lo : 0;
    const rHi = selRegion ? selRegion.hi : 12;
    morphResult = morphVoicingPair(root, 0, CT[fromTi][1], ivs, rLo, rHi);
    const regionVoicing = selRegion ? voicingForRegion(root, 0, chordTones, selRegion.lo, selRegion.hi) : null;
    const chosenVoicing = regionVoicing || morphResult?.to || null;
    if (chosenVoicing) {
      vset = {};
      chosenVoicing.fr.forEach((f, s) => { if (f >= 0) vset[s + "|" + f] = true; });
      activeVoicingFrets = chosenVoicing.fr;
    }
    const info = CHORD_INFO[suffix] || { label: suffix, rule: "", vibe: "" };
    const pills = ivs.map((iv) => {
      const note = names[(root + iv) % 12];
      return `<span class="h-pill" style="background:${IVCOL[iv]};color:${IVTXT[iv]}">${note} (${INT[iv]})</span>`;
    }).join("");
    let shiftHtml = "";
    if (state.morphFrom >= 0 && state.morphFrom !== state.harmonyTi) {
      const [fromSuf, fromIvs] = CT[state.morphFrom];
      const diff = describeChordMorph(fromIvs, ivs);
      const parts = [];
      diff.shifts.forEach((sh) => {
        const dir = sh.delta > 0 ? `+${sh.delta}` : `${sh.delta}`;
        parts.push(`<b>${INT[sh.from]} → ${INT[sh.to]}</b> (${dir} fret${Math.abs(sh.delta) > 1 ? "s" : ""})`);
      });
      diff.added.forEach((iv) => parts.push(`<b>+${INT[iv]}</b> (${names[(root + iv) % 12]})`));
      diff.removed.forEach((iv) => parts.push(`<b>−${INT[iv]}</b>`));
      const moveList = morphResult?.moves?.length
        ? "<br>On the neck: " + morphResult.moves.map((m) =>
            `<b>${getTuning().labels[m.s]} string</b> fret ${m.from} → ${m.to} (${m.delta > 0 ? "+" : ""}${m.delta})`
          ).join(", ") + "."
        : "";
      shiftHtml = `<div class="h-shift"><b>${state.key}${fromSuf} → ${state.key}${suffix}</b>: ${parts.join(" · ") || "same tones"}${moveList}</div>`;
    }
    const regionTag = selRegion ? ` · <b>${selRegion.shape} shape</b> (frets ${selRegion.lo}–${selRegion.hi})` : "";
    harmonyBody.innerHTML =
      `<div class="h-formula"><b>${state.key}${suffix}</b> (${info.label}${regionTag}): ${pills}</div>` +
      `<div class="h-rule">${info.rule}</div>` +
      `<div class="h-vibe">${info.vibe}</div>` +
      shiftHtml;
  } else if (chosenScale) {
    if (selRegion) {
      const rv = voicingForRegion(root, chosenScale.rv, chosenScale.tones, selRegion.lo, selRegion.hi);
      if (rv) {
        vset = {};
        rv.fr.forEach((f, s) => { if (f >= 0) vset[s + "|" + f] = true; });
        activeVoicingFrets = rv.fr;
      }
    }
    if (!vset) {
      const res = chordVset(chosenScale);
      vset = res.vset;
      activeVoicingFrets = res.firstFrets;
    }
    const ti = +chosenScale.id.split("|")[1];
    const [suffix, ivs] = CT[ti];
    const info = CHORD_INFO[suffix] || { label: suffix, rule: "", vibe: "" };
    const pills = ivs.map((iv) => {
      const note = names[(root + chosenScale.rv + iv) % 12];
      return `<span class="h-pill" style="background:${IVCOL[iv]};color:${IVTXT[iv]}">${note} (${INT[iv]})</span>`;
    }).join("");
    const regionTag = selRegion ? ` · <b>${selRegion.shape} shape</b> (frets ${selRegion.lo}–${selRegion.hi})` : "";
    const detailHtml =
      `<div class="h-formula"><b>${chosenScale.name}</b> (${info.label}${regionTag}): ${pills}</div>` +
      `<div class="h-rule">${info.rule}</div>` +
      `<div class="h-vibe">${info.vibe}</div>`;
    scaleChordBody.innerHTML = detailHtml;
    harmonyBody.innerHTML = `<span style="color:var(--mut)">Showing scale chord <b>${chosenScale.name}</b>. Pick a ${state.key} chord above to compare shapes or morph.</span>`;
  } else {
    harmonyBody.innerHTML = `<span style="color:var(--mut)">Tap a chord above (try <b>${state.key} → ${state.key}m → ${state.key}7 → ${state.key}maj7</b>) to see its formula, hear it, and see which finger shifts.</span>`;
    scaleChordBody.innerHTML = `<span style="color:var(--mut)">Tap any diatonic chord above to highlight its voicings inside the scale boxes.</span>`;
  }
  if (harmonyActive) {
    scaleChordBody.innerHTML = `<span style="color:var(--mut)">Tap any diatonic chord above to highlight its voicings inside the scale boxes.</span>`;
  }
  strumBtn.disabled = !activeVoicingFrets;
  arpBtn.disabled = !activeVoicingFrets;
  scaleStrumBtn.disabled = !chosenScale || !activeVoicingFrets;
  scaleArpBtn.disabled = !chosenScale || !activeVoicingFrets;

  const activeTools = (oth ? 1 : 0) + (state.pick ? 1 : 0) + (state.bx ? 1 : 0);
  toolsBtn.textContent = activeTools ? `Tools (${activeTools}) ▾` : "Tools ▾";
  toolsBtn.setAttribute("aria-pressed", activeTools > 0 ? "true" : "false");

  {
    const secDefs = scaleSecDefs().concat(state.boxes.map(boxSecDef));
    const boardCfg = {
      root, names, labels, pc: boardPc, base, oth, vset, secDefs, picked: state.picked, dim: state.pick, draft: state.draft, free: state.bx,
      onPick: (k) => {
        track("Fretboard note tap", { key: state.key });
        if (state.sound) {
          const [s, f] = k.split("|").map(Number);
          playFret(s, f);
        }
        if (state.pick) {
          const j = state.picked.indexOf(k);
          if (j >= 0) state.picked.splice(j, 1); else state.picked.push(k);
          draw();
        } else if (state.bx) {
          if (!state.draft) state.draft = k;
          else if (state.draft === k) state.draft = null;
          else {
            state.boxes.push({ s1: +state.draft.split("|")[0], s2: +k.split("|")[0], f1: +state.draft.split("|")[1], f2: +k.split("|")[1] });
            state.draft = null;
          }
          draw();
        }
      },
    };
    renderBoard(document.getElementById("fb"), boardCfg);
  }

  const brow = document.getElementById("brow"), bchips = document.getElementById("bchips");
  brow.style.display = state.boxes.length ? "" : "none";
  bchips.innerHTML = "";
  state.boxes.forEach((b, i) => {
    const btn = document.createElement("button");
    btn.className = "chip";
    btn.innerHTML = "B" + (i + 1) + "<small>strings " + (Math.min(b.s1, b.s2) + 1) + "&ndash;" + (Math.max(b.s1, b.s2) + 1) + ", frets " + Math.min(b.f1, b.f2) + "&ndash;" + Math.max(b.f1, b.f2) + "</small>";
    btn.title = "Tap to remove this box";
    btn.onclick = () => { state.boxes.splice(i, 1); draw(); };
    bchips.appendChild(btn);
  });

  const baseNn = base.map((i) => names[(root + i) % 12]).join("  ");
  const nxt = CIRCLE[(CIRCLE.indexOf(state.key) + 1) % 12];
  const pickTxt = (state.pick ? " Highlight mode: tap notes on the board to add or remove them." : "") + (state.bx ? " Box mode: tap a note to start a box, tap another to finish (tap the same note to cancel)." : "");
  const uniq = [];
  state.picked.forEach((k) => {
    const name = names[(root + (OPEN[+k.split("|")[0]] + +k.split("|")[1])) % 12];
    if (uniq.indexOf(name) < 0) uniq.push(name);
  });
  const hlTxt = uniq.length ? "<br>Highlighted: <b>" + uniq.join(", ") + "</b>." : "";
  const cmpHtml = oth
    ? "<br>Compared with <b>" + PATS[ci][0].toLowerCase() + "</b>: <span style=\"color:#8e5bd6\"><b>added</b></span> " +
      (oth.filter((i) => base.indexOf(i) < 0).map((i) => names[(root + i) % 12] + " (" + INTFULL[i] + ")").join(", ") || "nothing") +
      "; <span style=\"color:#d97a7a\"><b>removed</b></span> " +
      (base.filter((i) => oth.indexOf(i) < 0).map((i) => names[(root + i) % 12] + " (" + INTFULL[i] + ")").join(", ") || "nothing") +
      ". Purple border = only in the compared pattern, dashed outline = only in the first."
    : "";
  document.getElementById("info").innerHTML =
    "<b>" + state.key + " " + PATS[state.pat][0].toLowerCase() + "</b>: " + baseNn +
    ".<br>Intervals: " + base.map((i) => "<span style=\"color:" + IVCOL[i] + "\"><b>" + INTFULL[i] + "</b></span>").join(", ") + "." +
    cmpHtml + hlTxt + "<br>Next key in the circle: <b>" + nxt + "</b>." + pickTxt;

  if (drill.open) renderDrill();
  autoSave();
}

const allCircle = document.getElementById("allCircle");
const allLab = document.getElementById("allLab");
const allClr = document.getElementById("allClr");
CIRCLE.forEach((k) => {
  const b = document.createElement("button");
  b.textContent = k;
  b.setAttribute("aria-pressed", "false");
  b.dataset.k = k;
  b.onclick = () => { state.allKey = k; drawAllNotes(); };
  allCircle.appendChild(b);
});
allLab.onchange = drawAllNotes;
allClr.onclick = () => { state.allPicked = []; drawAllNotes(); };

function drawAllNotes() {
  const root = PC[state.allKey];
  const names = noteNames(state.allKey);
  const labels = allLab.value;
  const pc = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  Array.prototype.forEach.call(allCircle.children, (b) => {
    b.setAttribute("aria-pressed", b.dataset.k === state.allKey ? "true" : "false");
  });
  renderBoard(document.getElementById("fbAll"), {
    root, names, labels, pc, base: pc, oth: null, vset: null, secDefs: [],
    picked: state.allPicked, dim: true, draft: null, free: false,
    onPick: (k) => {
      if (state.sound) {
        const [s, f] = k.split("|").map(Number);
        playFret(s, f);
      }
      const j = state.allPicked.indexOf(k);
      if (j >= 0) state.allPicked.splice(j, 1); else state.allPicked.push(k);
      drawAllNotes();
    },
  });
  allClr.style.display = state.allPicked.length ? "" : "none";
  const uniq = [];
  state.allPicked.forEach((k) => {
    const name = names[(root + (OPEN[+k.split("|")[0]] + +k.split("|")[1])) % 12];
    if (uniq.indexOf(name) < 0) uniq.push(name);
  });
  document.getElementById("allInfo").innerHTML = "<b>" + state.allKey + "</b> &mdash; all notes shown dimmed. Tap any note to highlight it." + (uniq.length ? "<br>Highlighted: <b>" + uniq.join(", ") + "</b>." : "");
}

document.getElementById("allNotesMode").onclick = () => {
  track("Mode: All notes");
  practiceCtl.hide();
  document.getElementById("allNotesView").hidden = false;
  document.getElementById("allNotesMode").setAttribute("aria-pressed", "true");
  drawAllNotes();
};

const statsBtn = document.getElementById("statsBtn");
const analyticsModal = document.getElementById("analyticsModal");
const analyticsMeta = document.getElementById("analyticsMeta");
const analyticsBody = document.getElementById("analyticsBody");

function renderAnalyticsSection(title, rows, limit = 10) {
  if (!rows.length) return "";
  const top = rows.slice(0, limit);
  const max = top[0][1] || 1;
  return `<div class="stats-sec"><h3>${title}</h3>` + top.map(([name, count]) =>
    `<div class="stat-row"><span>${name}</span><b>${count}</b>` +
    `<div class="stat-bar-wrap"><div class="stat-bar" style="width:${Math.round((count / max) * 100)}%"></div></div></div>`
  ).join("") + `</div>`;
}

function openAnalytics() {
  const s = getStats();
  const since = new Date(s.since).toLocaleDateString();
  analyticsMeta.textContent = `${s.total} total interactions recorded locally since ${since}.`;
  analyticsBody.innerHTML = s.total
    ? renderAnalyticsSection("Top Features", s.features, 12) +
      renderAnalyticsSection("Most-Used Keys", s.keys, 12) +
      renderAnalyticsSection("Top Chords, Scales & Shapes", s.items, 12)
    : `<p style="color:var(--mut)">No usage recorded yet. Click around the fretboard, Harmony Lab, or Practice to start tracking.</p>`;
  analyticsModal.hidden = false;
}

statsBtn.onclick = openAnalytics;
document.getElementById("analyticsClose").onclick = () => { analyticsModal.hidden = true; };
document.getElementById("analyticsReset").onclick = () => { resetStats(); openAnalytics(); };
analyticsModal.addEventListener("click", (e) => { if (e.target === analyticsModal) analyticsModal.hidden = true; });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !analyticsModal.hidden) analyticsModal.hidden = true; });

drawAllNotes();
draw();
