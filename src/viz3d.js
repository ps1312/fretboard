import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { OPEN, NF } from "./models/fretboard.js";
import { IVCOL, INT } from "./models/notes.js";

const L = 13.5;
const STR_GAP = 0.62;
const BASE_Y = 0.24;
const PITCH_Y = 0.075;
const RAD = 0.19;
const BOARD_START = -0.6;
const Z_FRONT = 2.15;
const Z_BACK = -2.15;
const FIT_RADIUS = 6.6;

function wireX(n) {
  return L * (1 - Math.pow(2, -n / 12));
}

const BOARD_END = wireX(NF) + 0.35;

function noteX(f) {
  return f === 0 ? BOARD_START + 0.15 : (wireX(f - 1) + wireX(f)) / 2;
}

function stringZ(s) {
  return (s - 2.5) * STR_GAP;
}

function noteY(m) {
  return BASE_Y + (m - OPEN[5]) * PITCH_Y;
}

function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(64, 64, 2, 64, 64, 64);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.35, "rgba(255,255,255,0.55)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function labelAssets(text, color) {
  const pad = 14;
  const font = "700 64px Georgia, serif";
  const probe = document.createElement("canvas").getContext("2d");
  probe.font = font;
  const tw = Math.ceil(probe.measureText(text).width);
  const c = document.createElement("canvas");
  c.width = Math.max(16, tw + pad * 2);
  c.height = 92;
  const g = c.getContext("2d");
  g.font = font;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineWidth = 10;
  g.strokeStyle = "rgba(0,0,0,0.65)";
  g.strokeText(text, c.width / 2, c.height / 2 + 2);
  g.fillStyle = color;
  g.fillText(text, c.width / 2, c.height / 2 + 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  const mat = new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, depthTest: true, fog: false });
  return { mat, aspect: c.width / c.height };
}

function clearGroup(g, dispose) {
  for (let i = g.children.length - 1; i >= 0; i--) {
    const c = g.children[i];
    g.remove(c);
    if (!dispose || c.userData.cached) continue;
    if (c.geometry) c.geometry.dispose();
    if (c.material) {
      if (Array.isArray(c.material)) c.material.forEach((m) => m.dispose());
      else c.material.dispose();
    }
  }
}

export function createFretboard3D(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x1c1713, 16, 42);

  const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 500);
  camera.position.set(-2, 8, 10);

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(BOARD_END * 0.5, 1.5, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 8;
  controls.maxDistance = 32;
  controls.minPolarAngle = 0.18;
  controls.maxPolarAngle = 1.45;
  controls.autoRotate = true;
  controls.autoRotateSpeed = 0.55;
  controls.update();

  scene.add(new THREE.HemisphereLight(0xfff2dd, 0x2a1a10, 0.9));
  const keyLight = new THREE.DirectionalLight(0xfff1d0, 2.4);
  keyLight.position.set(6, 16, 10);
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0x8fb4ff, 0.7);
  fillLight.position.set(-10, 6, -8);
  scene.add(fillLight);
  const rimLight = new THREE.DirectionalLight(0xffb070, 0.5);
  rimLight.position.set(-4, 4, 14);
  scene.add(rimLight);

  const boardGroup = new THREE.Group();
  const boxGroup = new THREE.Group();
  const noteGroup = new THREE.Group();
  scene.add(boardGroup, boxGroup, noteGroup);

  const sphereGeo = new THREE.SphereGeometry(RAD, 24, 16);
  const stemGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
  const glowTex = glowTexture();
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const tmpDir = new THREE.Vector3();

  const noteMatCache = new Map();
  const outlineMatCache = new Map();
  const stemMatCache = new Map();
  const glowMatCache = new Map();
  const labelCache = new Map();

  let noteMeshes = [];
  let labelSprites = [];
  let cfg = null;
  let lastSig = null;
  let active = false;
  let raf = 0;
  let idleTimer = 0;
  let downX = 0;
  let downY = 0;
  let userZoomed = false;

  function noteMaterial(color, emissive, opacity) {
    const k = color + "|" + emissive + "|" + opacity;
    let m = noteMatCache.get(k);
    if (!m) {
      m = new THREE.MeshStandardMaterial({
        color: new THREE.Color(color),
        emissive: new THREE.Color(color),
        emissiveIntensity: emissive,
        roughness: 0.34,
        metalness: 0.22,
        transparent: opacity < 1,
        opacity,
      });
      noteMatCache.set(k, m);
    }
    return m;
  }

  function outlineMaterial(color) {
    let m = outlineMatCache.get(color);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
      outlineMatCache.set(color, m);
    }
    return m;
  }

  function stemMaterial(color, opacity) {
    const k = color + "|" + opacity;
    let m = stemMatCache.get(k);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity, depthWrite: false });
      stemMatCache.set(k, m);
    }
    return m;
  }

  function glowMaterial(color, opacity) {
    const k = color + "|" + opacity;
    let m = glowMatCache.get(k);
    if (!m) {
      m = new THREE.SpriteMaterial({
        map: glowTex,
        color: new THREE.Color(color),
        transparent: true,
        opacity,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      glowMatCache.set(k, m);
    }
    return m;
  }

  function label(text, color, worldH) {
    const k = text + "|" + color;
    let a = labelCache.get(k);
    if (!a) {
      a = labelAssets(text, color);
      labelCache.set(k, a);
    }
    const sp = new THREE.Sprite(a.mat);
    sp.scale.set(worldH * a.aspect, worldH, 1);
    sp.userData.cached = true;
    return sp;
  }

  function buildBoard() {
    const width = BOARD_END - BOARD_START;
    const depth = Z_FRONT - Z_BACK;
    const cx = BOARD_START + width / 2;
    const cz = (Z_FRONT + Z_BACK) / 2;

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(width, 0.34, depth),
      new THREE.MeshStandardMaterial({ color: 0x4a2c1d, roughness: 0.85, metalness: 0.05 })
    );
    body.position.set(cx, -0.17, cz);
    boardGroup.add(body);

    const top = new THREE.Mesh(
      new THREE.PlaneGeometry(width, depth),
      new THREE.MeshStandardMaterial({ color: 0x6b3d22, roughness: 0.8, metalness: 0.04 })
    );
    top.rotation.x = -Math.PI / 2;
    top.position.set(cx, 0.005, cz);
    boardGroup.add(top);

    const nut = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.38, depth),
      new THREE.MeshStandardMaterial({ color: 0xe8dcc4, roughness: 0.5, metalness: 0.1 })
    );
    nut.position.set(0, -0.15, cz);
    boardGroup.add(nut);

    const fretMat = new THREE.MeshStandardMaterial({ color: 0xcfc4ad, roughness: 0.3, metalness: 0.85 });
    const fretGeo = new THREE.BoxGeometry(0.035, 0.055, depth - 0.16);
    for (let n = 1; n <= NF; n++) {
      const f = new THREE.Mesh(fretGeo, fretMat);
      f.position.set(wireX(n), 0.03, cz);
      boardGroup.add(f);
    }

    const inlayMat = new THREE.MeshStandardMaterial({ color: 0xefe4cf, roughness: 0.55, emissive: 0x2a1d0e, emissiveIntensity: 0.25 });
    const inlayGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.016, 20);
    const inlays = [];
    for (const n of [3, 5, 7, 9, 15, 17, 19, 21]) inlays.push([wireX(n), 0]);
    inlays.push([wireX(12), -0.45], [wireX(12), 0.45]);
    for (const [x, z] of inlays) {
      const d = new THREE.Mesh(inlayGeo, inlayMat);
      d.position.set(x, 0.014, z);
      boardGroup.add(d);
    }

    const stringMat = new THREE.MeshStandardMaterial({ color: 0xd8cdb8, roughness: 0.22, metalness: 0.9 });
    const stringGeo = new THREE.CylinderGeometry(1, 1, 1, 10);
    for (let s = 0; s < 6; s++) {
      const r = 0.008 + s * 0.0026;
      const m = new THREE.Mesh(stringGeo, stringMat);
      m.scale.set(r, width - 0.1, r);
      m.rotation.z = Math.PI / 2;
      m.position.set(cx, 0.075, stringZ(s));
      boardGroup.add(m);
    }
  }

  function rebuildBoxes(secDefs) {
    clearGroup(boxGroup, true);
    for (const sec of secDefs || []) {
      const keys = Object.keys(sec.notes || {});
      if (!keys.length) continue;
      let minS = 9, maxS = -1;
      for (const k of keys) {
        const s = +k.split("|")[0];
        if (s < minS) minS = s;
        if (s > maxS) maxS = s;
      }
      const xa = sec.hasOpen ? BOARD_START + 0.08 : wireX(Math.max(0, sec.minF - 1)) + 0.06;
      const xb = wireX(sec.maxF) - 0.06;
      if (xb <= xa) continue;
      const za = stringZ(minS) - 0.26;
      const zb = stringZ(maxS) + 0.26;
      const w = xb - xa;
      const d = zb - za;

      const panel = new THREE.Mesh(
        new THREE.PlaneGeometry(w, d),
        new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false })
      );
      panel.rotation.x = -Math.PI / 2;
      panel.position.set((xa + xb) / 2, 0.022, (za + zb) / 2);
      boxGroup.add(panel);

      const pts = [
        new THREE.Vector3(xa, 0.03, za),
        new THREE.Vector3(xb, 0.03, za),
        new THREE.Vector3(xb, 0.03, zb),
        new THREE.Vector3(xa, 0.03, zb),
        new THREE.Vector3(xa, 0.03, za),
      ];
      const border = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.5 })
      );
      boxGroup.add(border);

      const sp = label(String(sec.label || ""), "#ffe6b0", 0.3);
      sp.position.set((xa + xb) / 2, 0.05, (za + zb) / 2);
      boxGroup.add(sp);
    }
  }

  function rebuildNotes(c) {
    clearGroup(noteGroup, false);
    noteMeshes = [];
    labelSprites = [];
    const { root, names, labels, pc, base, oth, vset, picked } = c;

    for (let s = 0; s < 6; s++) {
      for (let f = 0; f <= NF; f++) {
        const p = (OPEN[s] + f) % 12;
        const iv = (p - root + 12) % 12;
        if (pc.indexOf(iv) < 0) continue;
        const k = s + "|" + f;
        const pos = new THREE.Vector3(noteX(f), noteY(OPEN[s] + f), stringZ(s));

        const inB = base.indexOf(iv) >= 0;
        const inO = oth ? oth.indexOf(iv) >= 0 : true;
        const added = !!oth && inO && !inB;
        const removed = !!oth && inB && !inO;
        const isPicked = picked ? picked.indexOf(k) >= 0 : false;
        const inChord = vset ? !!vset[k] : false;
        const color = IVCOL[iv];

        let emissive = 0.28;
        if (inChord) emissive = 0.7;
        if (added) emissive = 0.55;
        if (removed) emissive = 0.12;
        if (isPicked) emissive = 1.0;
        let opacity = removed && !isPicked ? 0.5 : 1;
        if (vset && !inChord && !isPicked) opacity = Math.min(opacity, 0.35);

        const h = pos.y - RAD - 0.05;
        if (h > 0.02) {
          const stem = new THREE.Mesh(stemGeo, stemMaterial(color, iv === 0 ? 0.7 : 0.4));
          const sr = iv === 0 ? 0.03 : 0.015;
          stem.scale.set(sr, h, sr);
          stem.position.set(pos.x, 0.05 + h / 2, pos.z);
          noteGroup.add(stem);
        }

        const glow = new THREE.Sprite(glowMaterial(color, isPicked ? 0.85 : 0.55));
        glow.position.copy(pos);
        const gs = isPicked ? 1.7 : 1.3;
        glow.scale.set(gs, gs, 1);
        noteGroup.add(glow);

        const scale = iv === 0 ? 1.16 : 1;
        const sphere = new THREE.Mesh(sphereGeo, noteMaterial(color, emissive, opacity));
        sphere.position.copy(pos);
        sphere.scale.setScalar(scale);
        sphere.userData.key = k;
        noteGroup.add(sphere);
        noteMeshes.push(sphere);

        if (isPicked || inChord || added) {
          const oc = isPicked ? 0x4cc9f0 : added ? 0xb07be0 : 0xffffff;
          const outline = new THREE.Mesh(sphereGeo, outlineMaterial(oc));
          outline.position.copy(pos);
          outline.scale.setScalar(scale * 1.28);
          noteGroup.add(outline);
        }

        let txt = null;
        if (labels === "note") txt = names[p];
        else if (labels === "int" || labels === "both") txt = INT[iv];
        if (txt) {
          const sp = label(txt, "#ffffff", 0.27);
          labelSprites.push({ sprite: sp, pos: pos.clone() });
          noteGroup.add(sp);
        }
      }
    }
  }

  function signature(c) {
    const sd = (c.secDefs || [])
      .map((s) => [s.label, s.minF, s.maxF, s.hasOpen, Object.keys(s.notes || {}).sort().join(",")].join(":"))
      .join(";");
    const vs = c.vset ? Object.keys(c.vset).sort().join(",") : "";
    return [
      c.root,
      c.names.join(""),
      c.labels,
      c.pc.join(","),
      c.base.join(","),
      c.oth ? c.oth.join(",") : "-",
      (c.picked || []).join(","),
      vs,
      sd,
    ].join("|");
  }

  function applyTheme() {
    const css = getComputedStyle(document.documentElement);
    const bg = css.getPropertyValue("--bg").trim() || "#1c1713";
    const col = new THREE.Color(bg);
    scene.background = col;
    scene.fog.color.copy(col);
    scene.fog.near = 16;
    scene.fog.far = 42;
  }

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function fitCamera() {
    const vfov = (camera.fov * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    const minFov = Math.min(vfov, hfov);
    const d = Math.min(controls.maxDistance, Math.max(controls.minDistance, FIT_RADIUS / Math.sin(minFov / 2)));
    const dir = new THREE.Vector3().subVectors(camera.position, controls.target).normalize();
    camera.position.copy(controls.target).addScaledVector(dir, d);
    controls.update();
  }

  function updateLabels() {
    for (const l of labelSprites) {
      tmpDir.subVectors(camera.position, l.pos).normalize();
      l.sprite.position.copy(l.pos).addScaledVector(tmpDir, RAD * 1.25);
    }
  }

  function animate() {
    if (!active) return;
    raf = requestAnimationFrame(animate);
    controls.update();
    updateLabels();
    renderer.render(scene, camera);
  }

  function onDown(e) {
    downX = e.clientX;
    downY = e.clientY;
  }

  function onUp(e) {
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObjects(noteMeshes, false)[0];
    if (hit && cfg && cfg.onPick) cfg.onPick(hit.object.userData.key);
  }

  function onResize() {
    if (!active) return;
    resize();
    if (!userZoomed) fitCamera();
  }

  function onZoomWheel() {
    userZoomed = true;
  }

  function onTouchStart(e) {
    if (e.touches.length >= 2) userZoomed = true;
  }

  function onStart() {
    controls.autoRotate = false;
    clearTimeout(idleTimer);
  }

  function onEnd() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      controls.autoRotate = true;
    }, 2600);
  }

  buildBoard();
  controls.addEventListener("start", onStart);
  controls.addEventListener("end", onEnd);
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("wheel", onZoomWheel, { passive: true });
  canvas.addEventListener("touchstart", onTouchStart, { passive: true });
  window.addEventListener("resize", onResize);

  return {
    render(next) {
      cfg = next;
      applyTheme();
      if (!active) return;
      resize();
      const sig = signature(next);
      if (sig !== lastSig) {
        lastSig = sig;
        rebuildNotes(next);
        rebuildBoxes(next.secDefs);
        updateLabels();
      }
      renderer.render(scene, camera);
    },
    setActive(on) {
      if (on === active) return;
      active = on;
      if (on) {
        applyTheme();
        userZoomed = false;
        resize();
        fitCamera();
        if (cfg) {
          const sig = signature(cfg);
          if (sig !== lastSig) {
            lastSig = sig;
            rebuildNotes(cfg);
            rebuildBoxes(cfg.secDefs);
            updateLabels();
          }
        }
        controls.autoRotate = true;
        animate();
      } else {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    },
    destroy() {
      cancelAnimationFrame(raf);
      raf = 0;
      active = false;
      clearTimeout(idleTimer);
      window.removeEventListener("resize", onResize);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("wheel", onZoomWheel);
      canvas.removeEventListener("touchstart", onTouchStart);
      controls.removeEventListener("start", onStart);
      controls.removeEventListener("end", onEnd);
      controls.dispose();
      renderer.dispose();
    },
  };
}
