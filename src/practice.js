import "./practice.css";
import { CIRCLE, PC, INT, IVCOL, IVTXT, noteNames } from "./models/notes.js";
import { NF, OPEN } from "./models/fretboard.js";
import { cadencePairs, fixedTriads, nextKey, practiceArea, recordResult } from "./models/practice.js";
import { track } from "./analytics.js";

const strings = ["High E", "B", "G", "D", "A", "Low E"];
const $ = id => document.getElementById(id);
const choose = list => list[Math.floor(Math.random() * list.length)];
const position = cell => `${strings[cell.s]}, fret ${cell.f}`;
const distance = (a, b) => Math.hypot(a.s - b.s, a.f - b.f);

export function initPractice(getKey, onMode, onKey) {
  const exercise = $("exercise"), key = $("practiceKey"), scope = $("scope");
  const labels = $("practiceLabels"), pace = $("pace"), order = $("order");
  const low = $("lowFret"), high = $("highFret"), group = $("triadStrings");
  const instructionsModal = $("instructionsModal");
  const history = [];
  const storageKey = "fretboard.practice";
  let stats = {};
  try { stats = JSON.parse(localStorage.getItem(storageKey)) || {}; } catch {}
  let round, timer, remaining, paused;
  let attempts = 0, correct = 0, streak = 0;

  CIRCLE.forEach(k => key.add(new Option(k, k)));
  for (let f = 0; f <= NF; f++) {
    low.add(new Option(f, f));
    high.add(new Option(f, f));
  }
  low.value = "3";
  high.value = "8";
  for (let i = 1; i <= 5; i++) scope.add(new Option(`Major box ${i}`, `box${i}`));
  strings.forEach((name, s) => scope.add(new Option(`${name} string`, `string${s}`)));

  function setMode(open) {
    const tabOpen = !$("tab").hidden;
    if (!tabOpen && open === !$("practice").hidden) return;
    $("explore").hidden = open;
    $("practice").hidden = !open;
    $("tab").hidden = true;
    $("allNotesView").hidden = true;
    $("tabMode").setAttribute("aria-pressed", "false");
    $("allNotesMode").setAttribute("aria-pressed", "false");
    instructionsModal.hidden = true;
    $("practiceMode").setAttribute("aria-pressed", open);
    $("exploreMode").setAttribute("aria-pressed", !open);
    clearInterval(timer);
    if (open) {
      key.value = getKey();
      onKey?.(key.value);
    }
    onMode(open ? "practice" : "explore");
    if (open) start();
  }

  // Switch to the freehand tab view. Stops any running practice timer and
  // hides the other modes; main.js lazy-loads the tldraw editor.
  function showTab() {
    clearInterval(timer);
    $("explore").hidden = true;
    $("practice").hidden = true;
    $("allNotesView").hidden = true;
    $("tab").hidden = false;
    $("practiceMode").setAttribute("aria-pressed", "false");
    $("exploreMode").setAttribute("aria-pressed", "false");
    $("allNotesMode").setAttribute("aria-pressed", "false");
    $("tabMode").setAttribute("aria-pressed", "true");
  }

  // Hide Explore/Practice/Tab so an external mode (All notes) can take over.
  function hide() {
    clearInterval(timer);
    instructionsModal.hidden = true;
    $("explore").hidden = true;
    $("practice").hidden = true;
    $("tab").hidden = true;
    $("practiceMode").setAttribute("aria-pressed", "false");
    $("exploreMode").setAttribute("aria-pressed", "false");
    $("tabMode").setAttribute("aria-pressed", "false");
    onMode("none");
  }

  $("practiceMode").onclick = () => { track("Mode: Practice 5 -> 1"); setMode(true); };
  $("exploreMode").onclick = () => { track("Mode: Explore"); setMode(false); };

  function start(previous, playing = false) {
    clearInterval(timer);
    const mode = exercise.value, k = key.value;
    onKey?.(k);
    const region = mode === "region" ? { first: +group.value, lo: +low.value, hi: +high.value } : null;
    const chords = mode === "chords" || !!region, map = mode === "map";
    const { lo, hi, cells } = practiceArea(k, chords ? "neck" : scope.value, region);
    const from = mode === "fifth" ? 0 : 7;
    const starts = cells.filter(c => c.iv === from);
    // In fourths, the last tonic becomes the next fifth at the same fret.
    const source = starts.find(c => c.s === previous?.s && c.f === previous?.f) || choose(starts);
    const answers = cells.filter(c => c.iv === 0 || c.iv === 7)
      .filter(c => mode === "all" || c.iv !== from);
    round = { mode, k, cells, lo, hi, source, answers, found: new Set(), map, chords,
      quiz: !map && !chords, done: false, missed: false, names: noteNames(k) };
    if (region) round.pair = fixedTriads(k, region, previous);
    else if (chords) round.pair = choose(cadencePairs(k));
    round.region = region;
    const blocked = !!round.pair?.extra;
    $("regionControls").hidden = $("previous").hidden = !region;
    $("previous").disabled = !history.length;
    $("extend").hidden = !blocked;
    if (blocked) $("extend").textContent = `Use frets ${round.pair.lo}–${round.pair.hi}`;
    $("moves").hidden = true;
    $("neckScroll").hidden = blocked;
    $("practice").querySelector(".legend").hidden = !!region;
    scope.parentElement.hidden = pace.parentElement.hidden = !!region;
    scope.disabled = chords;
    $("connections").parentElement.hidden = chords || mode === "all";
    $("reveal").hidden = map || blocked;
    $("reveal").disabled = false;
    $("reveal").textContent = chords ? "Play I" : "Reveal";
    $("advance").textContent = round.quiz ? "Skip" : "Next";
    const fifth = round.names[(PC[k] + 7) % 12];
    const prompts = {
      map: `${fifth} → ${k} · 5 → 1`, root: `${fifth} → ? · Find the 1`,
      fifth: `${k} → ? · Find the 5`, all: `Find every 5 and 1 in ${k}`,
      chords: `${fifth}7 → ${k} · V7 → I`,
    };
    if (region) {
      if (blocked) {
        paintRegionHeader();
        $("feedback").textContent = `No complete V → I pair fits frets ${lo}–${hi}. Extend the range or skip this key.`;
        $("advance").textContent = "Skip";
        $("score").textContent = $("clock").textContent = "";
        $("pause").hidden = true;
        paused = true;
        return;
      }
      buildBoard();
      paint();
      resetClock(playing);
      return;
    }
    $("prompt").textContent = prompts[mode];
    $("feedback").textContent = map ? "Select a green fifth to see nearby roots."
      : chords ? `Play ${fifth}7 on the marked strings, then switch to ${k}.`
      : mode === "all" ? `0 of ${answers.length} found. Tap each fifth and root.`
      : `Start at ${position(source)}. Tap any ${from === 7 ? "root" : "fifth"} in ${k} major.`;
    buildBoard();
    paint();
    resetClock();
  }

  function advance() {
    if (round.region) {
      const carry = order.value === "cycle" && !round.pair.extra;
      history.push({ key: round.k, from: round.pair.extra ? null : round.pair.from });
      key.value = nextKey(round.k, order.value);
      start(carry ? round.pair.to : null, !paused);
      return;
    }
    const previous = order.value === "cycle" && round.mode === "root" ? round.last : null;
    key.value = nextKey(key.value, order.value);
    start(previous);
  }

  function finish(success) {
    if (round.done) return;
    round.done = true;
    if (round.quiz) {
      const firstTry = success && !round.missed;
      attempts++;
      if (firstTry) { correct++; streak++; } else streak = 0;
      recordResult(stats, round.k, scope.value, firstTry);
      try { localStorage.setItem(storageKey, JSON.stringify(stats)); } catch {}
      if ($("progress").open) showResults();
    }
    $("advance").textContent = "Next";
    $("reveal").disabled = !round.chords;
    if (round.chords) $("reveal").textContent = "Back to V7";
    if (pace.value !== "0") {
      remaining = 2;
      $("clock").textContent = "2s";
    }
  }

  function reveal() {
    if (round.region) {
      round.done = !round.done;
      paint();
      resetClock(!paused);
      return;
    }
    if (round.chords && round.done) {
      round.done = false;
      $("reveal").textContent = "Play I";
      $("feedback").textContent = "Play the dominant seventh on the marked strings.";
      resetClock();
    } else {
      finish(false);
      $("feedback").textContent = round.chords ? `Resolve to ${round.k} on the same four strings.`
        : round.mode === "all" ? `${round.found.size} of ${round.answers.length} found. All answers shown.`
        : `Answer: ${name(round.answers[0])}. All valid positions shown.`;
    }
    paint();
  }

  function name(c) { return round.names[(PC[round.k] + c.iv) % 12]; }

  function paintRegionHeader() {
    const { k, pair, region, names, done } = round;
    const fifth = names[(PC[k] + 7) % 12];
    const hidden = !done && $("hideTonic").checked;
    $("prompt").textContent = `${fifth} → ${hidden ? "?" : k} · V → I`;
    if (pair.extra) return;
    const bass = region.first + 2;
    const root = PC[k] + (done ? 0 : 7);
    const iv = (OPEN[bass] + (done ? pair.to : pair.from)[bass] - root) % 12;
    const inversion = { 0: "root position", 4: "1st inversion", 7: "2nd inversion" }[iv];
    $("feedback").textContent = `Play ${done ? k : fifth} · ${inversion} · frets ${region.lo}–${region.hi}`;
    $("reveal").textContent = done ? "Back to V" : hidden ? "Reveal I" : "Show I";
  }

  function paintMoves() {
    const { region, pair, done, names } = round;
    const show = $("voiceLeading").checked && (done || !$("hideTonic").checked);
    const moves = $("moves");
    moves.hidden = !show;
    moves.replaceChildren();
    if (!show) return;
    for (let s = region.first; s <= region.first + 2; s++) {
      const a = pair.from[s], b = pair.to[s];
      const note = f => names[(OPEN[s] + f) % 12];
      const move = document.createElement("span");
      move.textContent = `${strings[s]}: ${note(a)} ${a} → ${note(b)} ${b} · ${a === b ? "hold" : b > a ? `+${b-a}` : b-a}`;
      moves.append(move);
      if (a !== b) connect({ s, f: a }, { s, f: b });
    }
  }

  function pick(c) {
    if (paused || round.done) return;
    if (round.map) {
      round.source = c;
      $("feedback").textContent = `${name(c)} at ${position(c)}. Follow a line to a nearby ${round.k}.`;
    } else if (round.answers.includes(c)) {
      round.found.add(c);
      round.last = c;
      round.wrong = null;
      const complete = round.mode !== "all" || round.found.size === round.answers.length;
      $("feedback").textContent = complete ? `Correct! ${name(c)} at ${position(c)}.`
        : `${name(c)} · ${round.found.size} of ${round.answers.length} found.`;
      if (complete) finish(true);
    } else {
      round.missed = true;
      round.wrong = c;
      $("feedback").textContent = `${name(c)} at ${position(c)} is ${INT[c.iv]}. Try again.`;
    }
    paint();
  }

  function buildBoard() {
    const { cells, lo, hi, chords, map, mode } = round;
    const neck = $("practiceNeck"), cols = hi - lo + 1;
    neck.style.setProperty("--cols", cols);
    neck.style.setProperty("--width", `${cols * 100 + 34}px`);
    neck.style.setProperty("--minimum", `${cols * 45 + 34}px`);
    const rows = [...new Set(cells.map(c => c.s))];
    neck.innerHTML = `<div class="strings"></div><div><div class="frets"></div><div class="positions"></div></div>`;
    neck.querySelector(".strings").innerHTML = rows.map(s => ["e", "B", "G", "D", "A", "E"][s]).join("<br>");
    const frets = neck.querySelector(".frets"), board = neck.querySelector(".positions");
    for (let f = lo; f <= hi; f++) {
      const n = document.createElement([3,5,7,9,12,15,17,19,21].includes(f) ? "b" : "span");
      n.textContent = f;
      frets.append(n);
    }
    for (const c of cells) {
      const button = document.createElement("button");
      if (!c.f) button.className = "open";
      button.disabled = chords || (map && c.iv !== 7);
      button.onclick = () => pick(c);
      c.button = button;
      board.append(button);
    }
    round.lines = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    round.lines.setAttribute("aria-hidden", "true");
    board.append(round.lines);
    const focus = chords ? cells.find(c => round.pair.from[c.s] === c.f) : round.source;
    const scroll = $("neckScroll");
    scroll.scrollLeft = mode === "all" ? 0 : focus.button.offsetLeft - scroll.clientWidth / 2;
  }

  function connect(source, target) {
    const { lines, cells, lo, hi } = round;
    const line = document.createElementNS(lines.namespaceURI, "line");
    for (const [i, c] of [source, target].entries()) {
      line.setAttribute(`x${i+1}`, `${100 * (c.f - lo + 0.5) / (hi - lo + 1)}%`);
      line.setAttribute(`y${i+1}`, `${44 * (c.s - cells[0].s) + 22}`);
    }
    line.setAttribute("stroke", "#ffe7ad");
    line.setAttribute("stroke-width", "3");
    lines.append(line);
  }

  function paint() {
    const { cells, map, chords, mode, source, answers, done, pair, last, lines } = round;
    if (pair?.extra) return paintRegionHeader();
    const preview = round.region && $("voiceLeading").checked && (done || !$("hideTonic").checked);
    for (const c of cells) {
      const origin = !chords && mode !== "all" && c === source;
      const other = preview && (done ? pair.from : pair.to)[c.s] === c.f;
      const current = chords && (done ? pair.to : pair.from)[c.s] === c.f;
      const visible = chords ? current || other
        : origin || (map && c.iv === 7) || round.found.has(c) || ((map || done) && answers.includes(c));
      const wrong = !done && c === round.wrong;
      c.button.replaceChildren();
      c.button.setAttribute("aria-label", position(c) + (visible ? `, ${name(c)}, ${INT[c.iv]}` : ""));
      if (!visible && !wrong) continue;
      const dot = document.createElement("span");
      if (wrong) {
        dot.className = "wrong";
        dot.textContent = "×";
      } else {
        if (other && !current) dot.className = "preview";
        else {
          dot.style.background = IVCOL[c.iv];
          dot.style.color = IVTXT[c.iv];
          if (other) dot.className = "held";
        }
        if (origin || c === last) dot.className = "source";
        dot.textContent = { both: `${name(c)}/${INT[c.iv]}`, note: name(c), int: INT[c.iv], none: "" }[labels.value];
      }
      c.button.append(dot);
    }
    lines.replaceChildren();
    if (round.region) {
      paintRegionHeader();
      paintMoves();
      $("score").textContent = preview ? "Solid: play now · Outline: other chord · White ring: hold" : "Intervals relative to I";
      return;
    }
    if ($("connections").checked && !chords && mode !== "all" && (map || done)) {
      const nearby = last ? [last] : [...answers].sort((a,b) => distance(source,a) - distance(source,b)).slice(0,3);
      nearby.forEach(target => connect(source, target));
    }
    $("score").textContent = round.quiz ? `First try: ${correct}/${attempts} · Streak: ${streak}` : chords ? "Intervals relative to I" : "";
  }

  function resetClock(playing = false) {
    clearInterval(timer);
    paused = !!round.region && !playing;
    remaining = Number(round.region ? $("triadPace").value : pace.value);
    $("pause").hidden = !remaining;
    $("pause").textContent = paused ? "Play" : "Pause";
    $("clock").textContent = remaining ? `${remaining}s` : "";
    if (!remaining || paused) return;
    timer = setInterval(() => {
      if (paused || document.hidden) return;
      if (--remaining <= 0) {
        // The tonic is already the next dominant. Play it for one beat, not two.
        if (round.region && order.value === "cycle" && !round.done) {
          const next = nextKey(round.k, "cycle");
          if (fixedTriads(next, round.region, round.pair.to).extra) reveal();
          else advance();
        } else if (round.map || round.done) advance();
        else reveal();
        return;
      }
      $("clock").textContent = `${remaining}s`;
    }, 1000);
  }

  function showResults() {
    const areas = Array.from(scope.options);
    const rows = CIRCLE.map(k => {
      const cells = areas.map(area => {
        const result = stats[`${k}:${area.value}`];
        if (!result) return "<td>—</td>";
        const pct = Math.round(100 * result.correct / result.attempts);
        return `<td class="${pct >= 80 ? "strong" : "weak"}">${pct}% · ${Number(result.attempts)}</td>`;
      });
      return `<tr><th>${k}</th>${cells.join("")}</tr>`;
    });
    $("results").innerHTML = `<table><caption>Accuracy · completed quiz rounds</caption><tr><th>Key</th>${areas.map(a => `<th>${a.text}</th>`).join("")}</tr>${rows.join("")}</table>`;
  }

  function updateInstructions() {
    for (const guide of $("instructions").querySelectorAll("[data-guide]")) {
      guide.hidden = guide.dataset.guide !== exercise.value;
    }
    $("quizGuide").hidden = !["root", "fifth", "all"].includes(exercise.value);
  }
  exercise.addEventListener("change", updateInstructions);
  updateInstructions();

  $("instructionsOpen").onclick = () => { instructionsModal.hidden = false; };
  $("instructionsClose").onclick = () => { instructionsModal.hidden = true; };
  instructionsModal.addEventListener("click", (e) => {
    if (e.target === instructionsModal) instructionsModal.hidden = true;
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !instructionsModal.hidden) instructionsModal.hidden = true;
  });

  for (const control of [exercise, key, scope, group, low, high]) control.onchange = () => {
    if (+low.value > +high.value) {
      if (control === low) high.value = low.value;
      else low.value = high.value;
    }
    history.length = 0;
    start();
  };
  $("previous").onclick = () => {
    const prev = history.pop();
    key.value = prev.key;
    start(prev.from);
  };
  $("extend").onclick = () => {
    low.value = round.pair.lo;
    high.value = round.pair.hi;
    start(round.pair.from);
  };
  $("voiceLeading").onchange = $("hideTonic").onchange = paint;
  $("triadPace").onchange = () => { if (!round.pair.extra) resetClock(!paused); };
  labels.onchange = $("connections").onchange = paint;
  $("progress").ontoggle = showResults;
  pace.onchange = () => resetClock();
  $("pause").onclick = () => {
    if (round.region) return resetClock(paused);
    paused = !paused;
    $("pause").textContent = paused ? "Resume" : "Pause";
  };
  $("advance").onclick = advance;
  $("reveal").onclick = reveal;

  return { setMode, showTab, hide };
}
