// 3D version of the playable house. Same rules as the 2D version (sim.js), drawn with Three.js.
import * as THREE from "../vendor/three.module.min.js";
import { HOUSEHOLDS, CHARACTERS, byId, relLabel } from "./characters.js";
import { avatarSvg } from "./avatar.js";
import { NEEDS, CATALOG, ROOM_COLORS, info, ACTIONS, SOCIALS, canDo, availableSocials,
  resolveSocial, chooseAutonomous, moodOf, favoriteOf } from "./sim.js";
import { buildPerson, animatePerson, setMood, buildFurniture, useSpot, mat, thumbOf } from "./models.js";
import { RoomEnvironment } from "../vendor/RoomEnvironment.js";
import { RoundedBoxGeometry } from "../vendor/RoundedBoxGeometry.js";
import { FLOOR_STYLE, floorTexture, wallpaper, siding, grass, stone } from "./textures.js";
import { save } from "./state.js";
import { planOf, layoutObjects } from "./plans.js";
import { sfx, babble, music, stopMusic, soundPrefs, setSfx, setMusic } from "./sound.js";
import { EMOTIONS, AFTER, addMoodlet, socialFeelings, tickMoodlets, emotionOf, emotionText, socialBonus, isGood,
  SKILLS, skillFor, practice, skillLevel, xpNeeded, WEEKDAYS, CAREERS, PAY, shiftFor, endShift, gradeOf, goesToSchool,
  fillWants, wantInfo, checkWants, REWARDS, aspirationEvent, aspirationOf, goalDone, goalText, friendLabel, romanceLabel, isCouple, partnerOf, lifeOf } from "./life.js";

// The open house's floor plan (see plans.js). Only one house is open at a time.
let W = 360, H = 560, DOOR = { x: 270, y: 548 }, ROOMS = [];
const U = 20;                      // 20 logical px = 1 world unit
const GAME_MIN_PER_SEC = 2, WALK_SPEED = 80, SELL_BACK = 0.8;
const toW = (x, y) => new THREE.Vector3(x / U - W / U / 2, 0, y / U - H / U / 2);
const fromW = (v) => ({ x: (v.x + W / U / 2) * U, y: (v.z + H / U / 2) * U });

function fmtTime(t) {
  const d = Math.floor(t / 1440), m = Math.floor(t % 1440);
  const h24 = Math.floor(m / 60), mm = String(m % 60).padStart(2, "0");
  return `${WEEKDAYS[d % 7]} · Day ${d + 1} · ${((h24 + 11) % 12) + 1}:${mm} ${h24 < 12 ? "AM" : "PM"}`;
}
const fmtHour = h => `${((h + 11) % 12) + 1} ${h % 24 < 12 ? "AM" : "PM"}`;
const pickR = arr => arr[Math.floor(Math.random() * arr.length)];
const ALL_IDS = CHARACTERS.map(c => c.id);
const TABS = [["needs", "Needs"], ["mood", "Mood"], ["wants", "Goals"], ["skills", "Skills"], ["job", "Job"], ["people", "People"]];
const clamp = v => Math.max(0, Math.min(100, v));
const money = v => "$" + Math.floor(v).toLocaleString();
const el = html => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const homeOf = id => HOUSEHOLDS.find(h => h.members.includes(id));
// The real calendar drives the holidays: snow all December, presents under the tree Dec 24-26. (#xmas in the URL previews it.)
const TODAY = new Date();
const DECEMBER = TODAY.getMonth() === 11 || location.hash.includes("xmas");
const XMAS = (DECEMBER && TODAY.getDate() >= 24 && TODAY.getDate() <= 26) || location.hash.includes("xmas");
const GIFT_YEAR = TODAY.getFullYear();
const GIFTS = ["A cozy robe", "New sneakers", "A fancy perfume", "Wireless earbuds", "A spa day voucher", "A designer bag", "A smart watch", "Matching family PJs", "A cookbook", "Concert tickets"];
const KID_GIFTS = ["A new game", "A remote-control car", "A huge art set", "A scooter", "A plush unicorn", "A building kit", "A new bike", "A karaoke mic"];

export function openHouse3d(app, state, hid, onExit) {
  const h = HOUSEHOLDS.find(x => x.id === hid);
  const saved = state.houses[hid] ||= {};
  saved.time ??= 8 * 60;
  const plan = planOf(saved, hid);
  W = plan.w; H = plan.h; DOOR = { x: plan.door, y: H - 12 }; ROOMS = plan.rooms;
  saved.objects ||= layoutObjects(plan);
  saved.rooms ||= ROOMS.map(r => r.floor);
  saved.pos ||= {};
  let objIndex = {};
  const reindex = () => { objIndex = Object.fromEntries(saved.objects.map(o => [o.id, o])); };
  reindex();

  let sims = [], simById = {}, selected = null;
  let mode = "live", pending = null;
  let speed = 1, running = true, lastFrame = performance.now(), lastSave = 0, lastPanel = 0, clockT = 0;

  // ---------- Page ----------
  app.innerHTML = "";
  // Full-screen 3D with a floating game HUD on top (original layout, modern life-sim feel).
  app.classList.add("play3d");
  const view = el(`<div class="view3d"><canvas></canvas><div class="labels"></div>
    <div class="hud-top"><button class="back glass" aria-label="Leave house">‹</button><div class="hname glass" style="--hc:${h.color}"><span class="dot"></span>${h.name}</div></div>
    <div class="hud-time glass"><div class="clock"></div><div class="speeds">${[0, 1, 2, 3].map(s => `<button data-s="${s}" aria-label="Speed ${s}">${s === 0 ? "❚❚" : "▶".repeat(s)}</button>`).join("")}</div><div class="funds"></div></div>
    <div class="hud-fam"></div>
    <div class="hud-side"><button class="glass round" data-tool="build" aria-label="Build and buy">🔨</button><button class="glass round" data-tool="invite" aria-label="Phone">📱</button>
      <button class="glass round follow" data-tool="follow" aria-label="Follow">🎯</button><button class="glass round" data-r="-1" aria-label="Rotate left">⟲</button><button class="glass round" data-r="1" aria-label="Rotate right">⟳</button><button class="glass round snd" data-tool="sound" aria-label="Sound"></button></div>
    <div class="build-tip hidden"></div><div class="toasts"></div><div class="pie hidden"></div></div>`);
  const clock = view.querySelector(".clock"), fundsEl = view.querySelector(".hud-time .funds"), fam = view.querySelector(".hud-fam"), pie = view.querySelector(".pie");
  view.querySelector(".back").onclick = () => leave();
  view.querySelectorAll(".speeds button").forEach(b => b.onclick = () => { if (mode === "live") setSpeed(+b.dataset.s); });
  const setSpeed = s => { speed = s; view.querySelectorAll(".speeds button").forEach(b => b.classList.toggle("on", +b.dataset.s === s)); };
  const canvas = view.querySelector("canvas"), labels = view.querySelector(".labels"), tip = view.querySelector(".build-tip"), toasts = view.querySelector(".toasts");
  // little news popups, like "Von got promoted!"
  function toast(text) {
    const n = el(`<div class="toast"></div>`); n.textContent = text; toasts.prepend(n); sfx("toast");
    while (toasts.children.length > 3) toasts.lastElementChild.remove();
    setTimeout(() => n.classList.add("out"), 4200); setTimeout(() => n.remove(), 4800);
  }
  const panel = el(`<section class="panel glass"></section>`);
  const sheet = el(`<div class="sheet hidden"></div>`);
  view.append(panel);
  app.append(view, sheet);

  // ---------- Three.js scene ----------
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#a7d3ee");
  // soft "room" reflections make the materials read as real surfaces
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  const hemi = new THREE.HemisphereLight("#ffffff", "#6b8f4e", 0.5); scene.add(hemi);
  const sun = new THREE.DirectionalLight("#fff1d6", 2.2);
  sun.position.set(-8, 16, 10); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 18, bottom: -18, near: 1, far: 50 });
  scene.add(sun);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ map: grass(), roughness: 1, envMapIntensity: 0.3 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.06; ground.receiveShadow = true; scene.add(ground);
  // December: snow on the lawn and flakes drifting down
  let snow = null;
  if (DECEMBER) {
    ground.material.color.set("#ffffff"); ground.material.map = snowTex(); ground.material.needsUpdate = true;
    const N = 700, pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { pos[i * 3] = Math.random() * 40 - 20; pos[i * 3 + 1] = Math.random() * 14; pos[i * 3 + 2] = Math.random() * 40 - 20; }
    const geom = new THREE.BufferGeometry(); geom.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    snow = new THREE.Points(geom, new THREE.PointsMaterial({ color: "#ffffff", size: 0.09, transparent: true, opacity: 0.9, depthWrite: false }));
    scene.add(snow);
  }
  function snowTex() {
    const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d");
    x.fillStyle = "#eef3f8"; x.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 400; i++) { x.fillStyle = Math.random() < 0.5 ? "#ffffff" : "#dde6f0"; x.fillRect(Math.random() * 128, Math.random() * 128, 2, 2); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(30, 30); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  // a little path to the front door
  const pathTex = stone().clone(); pathTex.repeat.set(1, 4);
  const path = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 6), new THREE.MeshStandardMaterial({ map: pathTex, roughness: 0.95 })); path.rotation.x = -Math.PI / 2;
  path.position.copy(toW(DOOR.x, DOOR.y + 60)); path.position.y = -0.05; path.receiveShadow = true; scene.add(path);

  // textured floors: wood planks, tile or carpet, tinted with the room's paint color
  saved.floors ||= {};   // room index -> chosen floor style
  const styleOf = i => saved.floors[i] || ROOMS[i].style || FLOOR_STYLE[ROOMS[i].name] || "wood";
  const roughOf = st => st === "tile" ? 0.35 : st === "carpet" ? 1 : 0.6;
  function floorMap(i) {
    const r = ROOMS[i], style = styleOf(i);
    const t = floorTexture(style, saved.rooms[i]).clone();
    const size = style === "tile" ? 1.6 : style === "carpet" ? 3 : 4;
    t.repeat.set(r.w / U / size, r.h / U / size); t.needsUpdate = true;
    return t;
  }
  const floors = ROOMS.map((r, i) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(r.w / U, 0.1, r.h / U),
      new THREE.MeshStandardMaterial({ map: floorMap(i), envMapIntensity: 0.3, roughness: roughOf(styleOf(i)) }));
    m.position.copy(toW(r.x + r.w / 2, r.y + r.h / 2)); m.position.y = -0.05; m.receiveShadow = true; m.userData.room = i;
    scene.add(m); return m;
  });

  // Walls: a doorway in the middle of every wall two rooms share, solid outside walls except the front door.
  // Far-side outside walls stand tall, near ones drop low so you can see in.
  const walls = [], doors = [];
  const PAPER = "#efe6d8", SIDING = "#d9cdb8";
  const baseMat = mat("#f7f3ec", { roughness: 0.5 });
  const frameMat = mat("#fbfbf8", { roughness: 0.4 });
  const glassMat = new THREE.MeshStandardMaterial({ color: "#bfe3f7", roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.55, emissive: "#5f8fb0", emissiveIntensity: 0.25 });
  function texMat(base, len) { const t = base.clone(); t.needsUpdate = true; const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.85, envMapIntensity: 0.3 }); m.userData.len = len; return m; }
  const DOOR_GAP = 30;   // logical px
  function addWallSeg(x1, y1, x2, y2, exterior, gapAt) {
    const horiz = y1 === y2;
    const lo = horiz ? x1 : y1, hi = horiz ? x2 : y2;
    const pieces = gapAt == null ? [[lo, hi]] : [[lo, gapAt - DOOR_GAP / 2], [gapAt + DOOR_GAP / 2, hi]];
    for (const [a, b] of pieces) {
      if (b - a < 1) continue;
      const len = (b - a) / U;
      const nx = horiz ? 0 : (x1 === 0 ? -1 : 1), nz = horiz ? (y1 === 0 ? -1 : 1) : 0;
      const inner = texMat(wallpaper(PAPER), len), outer = exterior ? texMat(siding(SIDING), len) : texMat(wallpaper(PAPER), len);
      const cap = mat("#e7dccb");
      // box faces: +x, -x, +y, -y, +z, -z
      const mats = horiz ? [cap, cap, cap, cap, nz > 0 ? outer : inner, nz > 0 ? inner : outer]
                         : [nx > 0 ? outer : inner, nx > 0 ? inner : outer, cap, cap, cap, cap];
      const g = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mats);
      g.castShadow = true; g.receiveShadow = true;
      const pos = horiz ? toW((a + b) / 2, y1) : toW(x1, (a + b) / 2);
      g.position.copy(pos);
      g.userData = { horiz, len, exterior, nx, nz, maps: [inner.map, outer.map], windows: [] };
      // baseboard
      const bb = new THREE.Mesh(new THREE.BoxGeometry(horiz ? len : 0.16, 0.1, horiz ? 0.16 : len), baseMat);
      bb.position.set(pos.x, 0.05, pos.z); bb.receiveShadow = true; scene.add(bb);
      // windows on longer outside walls (shown when that wall stands tall)
      if (exterior && len > 2.4) {
        const count = Math.max(1, Math.floor(len / 4));
        for (let k = 0; k < count; k++) {
          const off = -len / 2 + (k + 0.5) * len / count;
          const win = new THREE.Group();
          win.add(new THREE.Mesh(new RoundedBoxGeometry(1.15, 0.95, 0.18, 2, 0.03), frameMat));
          const glass = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.78, 0.19), glassMat); win.add(glass);
          win.add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.78, 0.2), frameMat));
          win.add(new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.04, 0.2), frameMat));
          win.position.set(pos.x + (horiz ? off : 0), 1.3, pos.z + (horiz ? 0 : off));
          if (!horiz) win.rotation.y = Math.PI / 2;
          scene.add(win); g.userData.windows.push(win);
        }
      }
      scene.add(g); walls.push(g);
    }
  }
  // plans name which rooms connect; the rest share a solid wall
  const doorOK = (i, j) => !plan.doors || plan.doors.some(([a, b]) => (ROOMS[i].name === a && ROOMS[j].name === b) || (ROOMS[i].name === b && ROOMS[j].name === a));
  ROOMS.forEach((A, i) => ROOMS.forEach((B, j) => {
    if (j <= i) return;
    for (const [y, ok] of [[A.y + A.h, A.y + A.h === B.y], [A.y, A.y === B.y + B.h]]) if (ok) {
      const lo = Math.max(A.x, B.x), hi = Math.min(A.x + A.w, B.x + B.w);
      if (hi - lo > 0) { const gap = hi - lo >= 40 && doorOK(i, j) ? (lo + hi) / 2 : null; addWallSeg(lo, y, hi, y, false, gap); if (gap != null) doors.push({ a: i, b: j, x: gap, y, horiz: true }); }
    }
    for (const [x, ok] of [[A.x + A.w, A.x + A.w === B.x], [A.x, A.x === B.x + B.w]]) if (ok) {
      const lo = Math.max(A.y, B.y), hi = Math.min(A.y + A.h, B.y + B.h);
      if (hi - lo > 0) { const gap = hi - lo >= 40 && doorOK(i, j) ? (lo + hi) / 2 : null; addWallSeg(x, lo, x, hi, false, gap); if (gap != null) doors.push({ a: i, b: j, x, y: gap, horiz: false }); }
    }
  }));
  const roomAt = (x, y) => ROOMS.findIndex(r => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
  const frontRoom = roomAt(DOOR.x, H - 1);
  doors.push({ a: frontRoom, b: -1, x: DOOR.x, y: H, horiz: true });
  ROOMS.forEach(r => {
    if (r.y === 0) addWallSeg(r.x, 0, r.x + r.w, 0, true);
    if (r.y + r.h === H) addWallSeg(r.x, H, r.x + r.w, H, true, DOOR.x > r.x && DOOR.x < r.x + r.w ? DOOR.x : null);
    if (r.x === 0) addWallSeg(0, r.y, 0, r.y + r.h, true);
    if (r.x + r.w === W) addWallSeg(W, r.y, W, r.y + r.h, true);
  });

  // Route through doorways: breadth-first search over rooms, then step through each doorway in turn.
  const roomCenter = i => i < 0 ? { x: DOOR.x, y: H + 100 } : { x: ROOMS[i].x + ROOMS[i].w / 2, y: ROOMS[i].y + ROOMS[i].h / 2 };
  function pathTo(x0, y0, x1, y1) {
    const from = roomAt(x0, y0), to = roomAt(x1, y1);
    if (from === to) return [];
    const prev = new Map([[from, null]]), queue = [from];
    while (queue.length) {
      const r = queue.shift();
      if (r === to) break;
      for (const d of doors) {
        const next = d.a === r ? d.b : d.b === r ? d.a : undefined;
        if (next === undefined || prev.has(next)) continue;
        prev.set(next, { r, d }); queue.push(next);
      }
    }
    if (!prev.has(to)) return [];
    const steps = [];
    for (let r = to; prev.get(r); r = prev.get(r).r) steps.unshift(prev.get(r));
    const pts = [];
    for (const { r, d } of steps) {
      const c = roomCenter(r), side = d.horiz ? Math.sign(c.y - d.y) : Math.sign(c.x - d.x);
      pts.push(d.horiz ? { x: d.x, y: d.y + side * 16 } : { x: d.x + side * 16, y: d.y });
      pts.push(d.horiz ? { x: d.x, y: d.y - side * 16 } : { x: d.x - side * 16, y: d.y });
    }
    return pts;
  }

  function updateWalls() {
    const dx = Math.sin(cam.az), dz = Math.cos(cam.az);   // camera direction on the ground
    for (const w of walls) {
      const d = w.userData;
      const far = d.exterior && (d.nx * dx + d.nz * dz) < 0;
      const ht = far ? 2.2 : d.exterior ? 0.45 : 0.3;
      w.scale.set(d.horiz ? d.len : 0.12, ht, d.horiz ? 0.12 : d.len);
      w.position.y = ht / 2;
      for (const t of d.maps) t.repeat.set(d.len * 0.7, ht * 0.7);
      for (const win of d.windows) win.visible = far;
    }
  }
  // front door frame
  const doorFrame = new THREE.Group();
  for (const s of [-1, 1]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.6, 0.16), mat("#8b5a2b")); p.position.set(s * 0.72, 0.3, 0); doorFrame.add(p); }
  const mat_ = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.02, 0.5), mat("#a0522d")); mat_.position.set(0, 0.01, 0.4); doorFrame.add(mat_);
  doorFrame.position.copy(toW(DOOR.x, H)); scene.add(doorFrame);

  // warm ceiling light in each room, brighter at night
  const lamps = ROOMS.map(r => {
    const l = new THREE.PointLight("#ffd9a0", 0, 9, 1.6);
    l.position.copy(toW(r.x + r.w / 2, r.y + r.h / 2)); l.position.y = 2.4;
    scene.add(l); return l;
  });

  // ---------- Yard: trees, bushes, flowers and a picket fence ----------
  const yard = new THREE.Group(); scene.add(yard);
  const leafM = [mat("#4f8f3a", { roughness: 0.9 }), mat("#5fa046", { roughness: 0.9 }), mat("#3f7c33", { roughness: 0.9 })];
  const barkM = mat("#7a5634", { roughness: 0.95 });
  function tree(x, z, s = 1) {
    const t = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 1.4, 10), barkM); trunk.position.y = 0.7; t.add(trunk);
    for (let i = 0; i < 6; i++) {
      const a = i * 1.1, r = i ? 0.55 : 0;
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(i ? 0.65 : 0.85, 1), leafM[i % 3]);
      b.position.set(Math.cos(a) * r, 1.9 + (i % 2) * 0.35 + (i ? 0 : 0.4), Math.sin(a) * r); t.add(b);
    }
    t.position.set(x, 0, z); t.scale.setScalar(s);
    t.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    yard.add(t);
  }
  function bush(x, z, s = 1) {
    const b = new THREE.Group();
    for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 1), leafM[(i + 1) % 3]); m.position.set((i - 1) * 0.3, 0.28, (i % 2) * 0.12); b.add(m); }
    b.position.set(x, 0, z); b.scale.setScalar(s);
    b.traverse(o => { if (o.isMesh) o.castShadow = true; });
    yard.add(b);
  }
  function flowers(x, z) {
    const colors = ["#ff6b8b", "#ffd166", "#ffffff", "#c77dff"];
    for (let i = 0; i < 9; i++) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), mat(colors[i % 4], { roughness: 0.6 }));
      f.position.set(x + (i % 3) * 0.22 - 0.22, 0.12, z + Math.floor(i / 3) * 0.22 - 0.22); yard.add(f);
      const st = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 4), leafM[0]); st.position.set(f.position.x, 0.06, f.position.z); yard.add(st);
    }
  }
  const HX = W / U / 2, HZ = H / U / 2;   // house half-size in world units
  tree(-HX - 3, -HZ + 3, 1.2); tree(HX + 3.2, -HZ + 6, 1); tree(-HX - 2.5, HZ - 4, 0.9); tree(HX + 2.8, HZ + 2, 1.1); tree(-HX - 4, 2, 1.3);
  const doorW = toW(DOOR.x, H);
  for (let x = -HX + 1; x < HX - 0.5; x += 1.2) if (Math.abs(x - doorW.x) > 1.4) bush(x, HZ + 0.55, 0.8);
  flowers(doorW.x - 1.6, HZ + 2.2); flowers(doorW.x + 1.6, HZ + 2.2); flowers(-HX - 1.2, -HZ - 1.2);
  // picket fence around the yard
  const fenceM = mat("#fbf8f2", { roughness: 0.6 });
  const FX = HX + 6, FZ = HZ + 5;
  function fenceRun(x1, z1, x2, z2, skipAt) {
    const len = Math.hypot(x2 - x1, z2 - z1), n = Math.floor(len / 0.3);
    for (let i = 0; i <= n; i++) {
      const x = x1 + (x2 - x1) * i / n, z = z1 + (z2 - z1) * i / n;
      if (skipAt && Math.hypot(x - skipAt.x, z - skipAt.z) < 1) continue;
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.6, 0.05), fenceM); p.position.set(x, 0.3, z); p.castShadow = true; yard.add(p);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, 0.05), fenceM);
    rail.position.set((x1 + x2) / 2, 0.42, (z1 + z2) / 2); rail.rotation.y = -Math.atan2(z2 - z1, x2 - x1); yard.add(rail);
  }
  fenceRun(-FX, -FZ, FX, -FZ); fenceRun(-FX, FZ, FX, FZ, { x: doorW.x, z: FZ }); fenceRun(-FX, -FZ, -FX, FZ); fenceRun(FX, -FZ, FX, FZ);

  // ---------- Camera ----------
  // Perspective camera like a modern life sim: close and low when zoomed in, high overview when zoomed out.
  // The HUD panel covers the bottom of the screen, so the view is shifted up to keep the action centered above it.
  const FOV = 30, ZMIN = 0.8, ZMAX = 4;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 300);
  const cam = { az: Math.PI / 4, el: 0.62, zoom: 2.2, follow: true, target: new THREE.Vector3(0, 0, 0) };
  const clampZoom = z => Math.max(ZMIN, Math.min(ZMAX, z));
  let viewH = 1;   // world height visible at the target, for panning
  function placeCamera() {
    const rect = view.getBoundingClientRect();
    const aspect = rect.width / Math.max(1, rect.height);
    const base = aspect < 0.8 ? 12.5 / aspect * 0.62 : 16;   // fit the whole house on a phone at zoom 1
    viewH = 2 * base / cam.zoom;
    const t = (cam.zoom - ZMIN) / (ZMAX - ZMIN);
    cam.el = 0.86 - t * 0.38;
    const r = viewH / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    camera.position.set(cam.target.x + Math.sin(cam.az) * Math.cos(cam.el) * r, Math.sin(cam.el) * r, cam.target.z + Math.cos(cam.az) * Math.cos(cam.el) * r);
    camera.lookAt(cam.target);
    camera.aspect = aspect;
    const ph = mode === "build" ? 0 : Math.min(rect.height * 0.45, panel.offsetHeight || 0);
    camera.setViewOffset(rect.width, rect.height, 0, ph / 2, rect.width, rect.height);
    camera.updateProjectionMatrix();
    updateWalls();
  }
  function resize() {
    const r = view.getBoundingClientRect();
    renderer.setSize(r.width, r.height, false);
    placeCamera();
  }
  const ro = new ResizeObserver(resize); ro.observe(view); ro.observe(panel);
  // sound button cycles: everything on -> music off -> silent
  const sndBtn = view.querySelector(".snd");
  const showSound = () => { sndBtn.textContent = !soundPrefs.sfx ? "🔇" : soundPrefs.music ? "🔊" : "🔈"; };
  function cycleSound() {
    if (soundPrefs.sfx && soundPrefs.music) { setMusic(false); toast("🎵 Music off"); }
    else if (soundPrefs.sfx) { setSfx(false); toast("🔇 Sound off"); }
    else { setSfx(true); setMusic(true); toast("🔊 Sound and music on"); }
    showSound();
  }
  showSound();
  // a soft tick on every HUD button
  view.addEventListener("click", e => { if (e.target.closest("button") && !e.target.closest(".pie-item")) sfx("tap"); }, true);
  const setFollow = on => { cam.follow = on; view.querySelector(".follow").classList.toggle("on", on); };

  view.querySelectorAll(".hud-side button").forEach(b => b.onclick = e => {
    e.stopPropagation(); closePie();
    if (b.dataset.r) cam.azTarget = (cam.azTarget ?? cam.az) + Math.PI / 2 * +b.dataset.r;
    if (b.dataset.tool === "build") return setMode(mode === "build" ? "live" : "build");
    if (b.dataset.tool === "invite") { const r = b.getBoundingClientRect(); lastTap = { x: r.left - 60, y: r.top + 20 }; return phoneMenu(); }
    if (b.dataset.tool === "sound") { cycleSound(); return; }
    if (b.dataset.tool === "follow") { if (cam.follow) setFollow(false); else if (selected) focusOn(selected); }
    placeCamera();
  });

  // Touch/mouse: tap = act, one-finger drag = pan, two fingers = pinch zoom + twist rotate, wheel = zoom.
  const pointers = new Map();
  let drag = null;
  canvas.addEventListener("pointerdown", e => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    drag = { x: e.clientX, y: e.clientY, moved: false, multi: pointers.size > 1 };
    if (pointers.size === 2) drag.pinch = pinchInfo();
  });
  canvas.addEventListener("pointermove", e => {
    if (!pointers.has(e.pointerId) || !drag) return;
    const prev = pointers.get(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8) drag.moved = true;
    if (pointers.size === 2 && drag.pinch) {
      const p = pinchInfo();
      cam.zoom = clampZoom(cam.zoom * p.d / drag.pinch.d);
      cam.az -= (p.a - drag.pinch.a); cam.azTarget = undefined;
      drag.pinch = p; drag.moved = true; placeCamera();
    } else if (pointers.size === 1 && drag.moved) {
      const k = viewH / canvas.clientHeight;
      const dx = (e.clientX - prev.x) * k, dy = (e.clientY - prev.y) * k / Math.sin(cam.el);
      setFollow(false);
      const right = new THREE.Vector3(Math.cos(cam.az), 0, -Math.sin(cam.az));
      const fwd = new THREE.Vector3(Math.sin(cam.az), 0, Math.cos(cam.az));
      cam.target.addScaledVector(right, -dx).addScaledVector(fwd, -dy);
      cam.target.x = Math.max(-12, Math.min(12, cam.target.x)); cam.target.z = Math.max(-16, Math.min(16, cam.target.z));
      placeCamera();
    }
  });
  const endPointer = e => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (drag && !drag.moved && !drag.multi && pointers.size === 0) tap(e.clientX, e.clientY);
    if (pointers.size === 0) drag = null;
  };
  canvas.addEventListener("pointerup", endPointer);
  canvas.addEventListener("pointercancel", e => { pointers.delete(e.pointerId); drag = null; });
  canvas.addEventListener("wheel", e => { e.preventDefault(); cam.zoom = clampZoom(cam.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12)); placeCamera(); }, { passive: false });
  function pinchInfo() {
    const [a, b] = [...pointers.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, a: Math.atan2(b.y - a.y, b.x - a.x) };
  }

  // ---------- Picking ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(cx, cy, list) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray.intersectObjects(list, true);
  }
  function ownerOf(o) { while (o && !o.userData.simId && !o.userData.objId && o.userData.room === undefined) o = o.parent; return o; }
  function floorPoint(cx, cy) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const p = new THREE.Vector3();
    return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p) ? p : null;
  }

  let lastTap = { x: 0, y: 0 };
  function tap(cx, cy) {
    closeSheet(); closePie();
    lastTap = { x: cx, y: cy };
    const fp = floorPoint(cx, cy);
    const lp = fp && fromW(fp);
    const inside = lp && lp.x >= 0 && lp.x <= W && lp.y >= 0 && lp.y <= H;
    if (mode === "build") {
      if (pending) { if (inside) buildPlace(lp.x, lp.y); return; }
      const hit = pick(cx, cy, objGroup.children)[0];
      if (hit) return buildObjectMenu(objIndex[ownerOf(hit.object).userData.objId]);
      if (inside) { const i = ROOMS.findIndex(r => lp.x >= r.x && lp.x < r.x + r.w && lp.y >= r.y && lp.y < r.y + r.h); if (i >= 0) paintMenu(i); }
      return;
    }
    const hitSim = pick(cx, cy, simGroup.children.filter(m => m.visible))[0];
    if (hitSim) { const s = simById[ownerOf(hitSim.object).userData.simId]; if (s) return simTapped(s); }
    // rugs, counters and other decor don't open a menu: tapping them just walks there
    const hitObj = pick(cx, cy, objGroup.children).find(x => info(objIndex[ownerOf(x.object).userData.objId]).actions.length);
    if (hitObj) return objectMenu(objIndex[ownerOf(hitObj.object).userData.objId]);
    if (selected && inside && !selected.life.shift) command(selected, { type: "walk", x: lp.x, y: lp.y });
  }

  // ---------- Furniture ----------
  const objGroup = new THREE.Group(); scene.add(objGroup);
  function drawObjects() {
    objGroup.clear();
    for (const o of saved.objects) {
      const g = buildFurniture(o.type);
      g.position.copy(toW(o.x, o.y)); g.position.y = o.lift || 0;
      g.rotation.y = -(o.rot || 0) * Math.PI / 2;
      g.userData.objId = o.id;
      if (pending?.obj === o) g.traverse(m => { if (m.isMesh) { m.material = m.material.clone(); m.material.transparent = true; m.material.opacity = 0.45; } });
      objGroup.add(g);
    }
    floors.forEach((f, i) => { const key = saved.rooms[i] + styleOf(i); if (f.userData.key !== key) { f.userData.key = key; f.material.map = floorMap(i); f.material.roughness = roughOf(styleOf(i)); f.material.needsUpdate = true; } });
  }
  const twinkle = () => objGroup.traverse(m => { if (m.userData.twinkle !== undefined) m.visible = Math.sin(clockT * 3 + m.userData.twinkle) > -0.3; });

  // Where a person goes to use an object, in logical coords, plus their pose and facing.
  function spotFor(o, action, s) {
    const u = useSpot(o.type, action);
    const users = sims.filter(x => x !== s && x.task?.obj === o.id).length;
    const rot = -(o.rot || 0) * Math.PI / 2;
    const lx = u.at[0] + (u.pose === "lie" ? (users ? 0.35 : -0.25) * (o.type === "bed" ? 1 : 0) : users * 0.5), lz = u.at[1];
    const wx = lx * Math.cos(rot) + lz * Math.sin(rot), wz = -lx * Math.sin(rot) + lz * Math.cos(rot);
    const c = toW(o.x, o.y);
    const p = fromW(new THREE.Vector3(c.x + wx, 0, c.z + wz));
    const faceAngle = u.face === "out" ? rot : rot + Math.PI;
    return { x: p.x, y: p.y, pose: u.pose, lift: u.y, faceAngle };
  }

  // ---------- People ----------
  const simGroup = new THREE.Group(); scene.add(simGroup);
  const ringGeo = new THREE.TorusGeometry(0.42, 0.05, 8, 32);
  function presentIds() {
    const members = h.members.filter(id => !state.away[id]);
    const visitors = Object.entries(state.away).filter(([, at]) => at === hid).map(([id]) => id);
    return [...members, ...visitors];
  }
  // first visit: spread people around the house instead of piling them on the doormat
  function spawn(i) {
    const open = ROOMS.filter(r => !/Bath|Hall/.test(r.name)).reverse();
    const r = open[i % open.length];
    return { x: r.x + r.w * (0.3 + 0.4 * ((i * 0.37) % 1)), y: r.y + r.h * (0.35 + 0.3 * ((i * 0.61) % 1)) };
  }
  function syncSims() {
    const ids = presentIds();
    sims = sims.filter(s => { if (ids.includes(s.id)) return true; simGroup.remove(s.model); s.label.remove(); return false; });
    for (const id of ids) {
      if (sims.some(s => s.id === id)) continue;
      const c = byId[id], p = saved.pos[id];
      const s = { id, c, visitor: !h.members.includes(id),
        needs: state.needs[id] ||= Object.fromEntries(Object.keys(NEEDS).map(n => [n, 70 + Math.random() * 25])),
        x: p?.x ?? spawn(sims.length).x, y: p?.y ?? spawn(sims.length).y, task: null, idle: Math.random() * 6, bubble: null, mood: "happy", heading: 0, phase: Math.random() * 10,
        life: lifeOf(state, id), queue: [] };
      s.em = emotionOf(s.life, s.needs, c);
      fillWants(c, s.life, { hasPartner: !!partnerOf(id, ALL_IDS) });
      buildModel(s);
      s.label = el(`<div class="tag3d"><div class="bubble" data-who="${c.name}"></div><span class="nm">${c.name}</span></div>`);
      labels.append(s.label);
      sims.push(s);
    }
    simById = Object.fromEntries(sims.map(s => [s.id, s]));
    // hand out beds up front so the couple gets the main bedroom, then the kids, then everyone else
    const order = s => partnerOf(s.id, h.members) ? 0 : goesToSchool(s.c) ? 1 : 2;
    sims.filter(s => !s.visitor).sort((a, b) => order(a) - order(b)).forEach(bedFor);
    if (!selected || !simById[selected.id]) selected = sims.find(s => s.c.player && !s.life.shift) || sims.find(s => !s.visitor && !s.life.shift) || sims[0] || null;
    renderPanel();
  }
  function buildModel(s) {
    if (s.model) simGroup.remove(s.model);
    const g = new THREE.Group();
    s.person = buildPerson(state.looks[s.id], { age: s.c.age, years: s.c.years });
    g.add(s.person);
    s.ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: "#2ecc71", transparent: true, opacity: 0.9 }));
    s.ring.rotation.x = Math.PI / 2; s.ring.position.y = 0.03; g.add(s.ring);
    g.userData.simId = s.id;
    s.model = g; simGroup.add(g);
  }

  // ---------- Sheets ----------
  function openSheet(title, items, extraClass = "") {
    sheet.innerHTML = `<div class="sheet-card ${extraClass}"><div class="sheet-title">${title}</div></div>`;
    const card = sheet.firstElementChild;
    for (const it of items) {
      if (it.html) { const n = el(it.html); it.bind?.(n); card.append(n); continue; }
      const b = el(`<button class="sheet-item" ${it.disabled ? "disabled" : ""}><span>${it.label}</span>${it.note ? `<small>${it.note}</small>` : ""}</button>`);
      b.onclick = () => { closeSheet(); it.run(); };
      card.append(b);
    }
    const cancel = el(`<button class="sheet-item cancel">Close</button>`); cancel.onclick = closeSheet; card.append(cancel);
    sheet.classList.remove("hidden");
    sheet.onclick = e => { if (e.target === sheet) closeSheet(); };
  }
  function closeSheet() { sheet.classList.add("hidden"); }

  // Radial menu that opens where you tapped, like a modern life sim. Long lists page with "More…".
  function pieMenu(title, items, sub = "", who = null) {
    const PER = 7, pages = [];
    for (let i = 0; i < items.length; i += PER) pages.push(items.slice(i, i + PER));
    let page = 0;
    const draw = () => {
      const r = view.getBoundingClientRect();
      const list = [...(pages[page] || [])];
      if (pages.length > 1) list.push({ label: page < pages.length - 1 ? "More…" : "‹ Back", more: true });
      // two arcs of choices hugging a center card: first choices at the top, right side first
      const n = list.length, CW = 124, GAP = 10, ROW = 46, rows = Math.ceil(n / 2);
      const top = 70, bottom = r.height - (panel.offsetHeight || 0) - 12, half = rows * ROW / 2 + 10;
      const cx = Math.max(CW / 2 + 150, Math.min(r.width - CW / 2 - 150, lastTap.x - r.left));
      const cy = Math.max(top + half, Math.min(bottom - half, lastTap.y - r.top));
      const face = who ? `<span class="pie-face">${avatarSvg(state.looks[who.id], { age: who.c.age, years: who.c.years, size: 34 })}</span>` : "";
      pie.innerHTML = `<div class="pie-center" style="left:${cx}px;top:${cy}px;width:${CW}px">${face}<b>${title}</b>${sub}</div>` + list.map((it, i) => {
        const right = n === 1 || i % 2 === 0, row = n === 1 ? 0 : Math.floor(i / 2);
        const off = row - (rows - 1) / 2, bulge = 14 - Math.abs(off) * 9;
        const y = cy + off * ROW, x = right ? cx + CW / 2 + GAP + bulge : cx - CW / 2 - GAP - bulge;
        return `<button class="pie-item${it.main ? " main" : ""}${it.more ? " more" : ""}" data-i="${i}" style="left:${x}px;top:${y}px;max-width:${Math.round(right ? r.width - x - 6 : x - 6)}px;--tx:${right ? "0%" : "-100%"};--d:${i * 22}ms;--sx:${cx - x}px;--sy:${cy - y}px" ${it.disabled ? "disabled" : ""}>${it.label}${it.note ? `<small>${it.note}</small>` : ""}</button>`;
      }).join("");
      pie.querySelectorAll(".pie-item").forEach(b => b.onclick = e => {
        e.stopPropagation();
        const it = list[+b.dataset.i];
        if (it.more) { page = (page + 1) % pages.length; return draw(); }
        sfx("pick"); closePie(); it.run();
      });
    };
    draw(); sfx("open");
    pie.classList.remove("hidden");
    pie.onclick = e => { if (e.target === pie) closePie(); };
  }
  function closePie() { pie.classList.add("hidden"); pie.innerHTML = ""; }

  function objectMenu(o) {
    if (!o || !selected) return;
    const it = info(o);
    if (selected.life.shift) { toast(`${selected.c.name} is ${selected.life.shift.kind === "school" ? "at school" : "at work"} right now.`); return; }
    if (!it.actions.length) { say(selected, `Nice ${it.label.toLowerCase()} ✨`); return; }
    const fav = favoriteOf(selected.c, state.custom[selected.id]);
    const wants = new Set(selected.life.wants);
    const items = it.actions.filter(a => (a !== "homework" || canDo(selected.c, a)) && (a !== "presents" || (XMAS && selected.life.gifted !== GIFT_YEAR))).map(a => ({
      label: ACTIONS[a].label + (a === fav ? " ❤️" : "") + (wants.has(a) ? " ✨" : ""), disabled: !canDo(selected.c, a),
      note: !canDo(selected.c, a) ? (ACTIONS[a].adultsOnly ? "Grown-ups only" : "Kids only") : wants.has(a) ? "They want this" : "",
      run: () => order(selected, { type: "action", obj: o.id, action: a }),
    }));
    if (o.type === "computer" && !goesToSchool(selected.c)) items.push({ label: selected.life.job ? "💼 Look for a new job" : "💼 Find a job", run: () => jobMenu(selected) });
    pieMenu(`${it.icon} ${it.label}`, items);
  }
  // ---------- Relationships ----------
  state.rom ||= {};
  const romKey = (a, b) => [a, b].sort().join("|");
  const romOf = (a, b) => state.rom[romKey(a, b)] ??= 75;
  function socialCtx(a, b) {
    return { romance: isCouple(a.id, b.id) ? romOf(a.id, b.id) : 0, actorEmotion: a.em.emotion, targetEmotion: b.em.emotion };
  }
  function relBars(a, b) {
    const rel = state.rel[`${a.id}|${b.id}`];
    let html = `<div class="relbar"><span>${friendLabel(rel)}</span><span class="meter"><i style="width:${rel}%;background:#2ecc71"></i></span></div>`;
    if (isCouple(a.id, b.id)) { const r = romOf(a.id, b.id); html += `<div class="relbar"><span>💕 ${romanceLabel(r)}</span><span class="meter"><i style="width:${r}%;background:#ff6fb5"></i></span></div>`; }
    return html;
  }
  function simTapped(s) {
    if (s === selected) return;
    if (selected.life.shift) { selected = s; renderPanel(); return; }
    const rel = state.rel[`${selected.id}|${s.id}`];
    const em = selected.em.emotion;
    const items = [];
    for (const t of availableSocials(selected.c, s.c, rel, socialCtx(selected, s))) {
      const boost = socialBonus(em, t) > 0;
      items.push({ label: SOCIALS[t].label + (boost ? ` ${EMOTIONS[em].icon}` : ""), note: boost ? `${EMOTIONS[em].label} boost` : "",
        run: () => order(selected, { type: "social", target: s.id, social: t }) });
    }
    items.push({ label: `▶ Play as ${s.c.name}`, main: true, run: () => { selected = s; renderPanel(); } });
    if (s.visitor) items.push({ label: `👋 Send home`, run: () => sendHome(s.id) });
    pieMenu(s.c.name, items, `<small>${relLabel(selected.id, s.id)} · ${EMOTIONS[s.em.emotion].icon} ${emotionText(s.em)}</small>${relBars(selected, s)}`, s);

  }

  // ---------- Jobs, wants and rewards ----------
  const today = () => Math.floor(saved.time / 1440);
  function jobMenu(s) {
    openSheet(`💼 Jobs for ${s.c.name} <small>(weekdays)</small>`, Object.entries(CAREERS).map(([k, c]) => ({
      label: `${c.icon} ${c.label}: ${c.levels[0]}`, note: `${fmtHour(c.start)}–${fmtHour(c.end)} · $${PAY[0]}/hr`,
      run: () => {
        s.life.job = { track: k, level: 0, perf: 30 };
        (s.life.lastShift ||= {})[hid] = today();   // first day is tomorrow
        say(s, "I got the job! 🎉"); track(s, "job"); toast(`💼 ${s.c.name} is now a ${c.levels[0].toLowerCase()}. Work starts next weekday at ${fmtHour(c.start)}.`);
        renderPanel(); persist();
      },
    })), "tall");
  }
  function rewardsMenu(s) {
    const pts = s.life.points;
    openSheet(`🎁 Rewards for ${s.c.name} <small>(${pts} points)</small>`, REWARDS.map(r => ({
      label: r.label, note: `${r.note} · ${r.cost} pts`, disabled: pts < r.cost, run: () => buyReward(s, r),
    })));
  }
  function buyReward(s, r) {
    s.life.points -= r.cost;
    if (r.id === "energy") s.needs.energy = 100;
    else if (r.id === "clean") s.needs.hygiene = 100;
    else if (r.id === "allneeds") for (const n of Object.keys(NEEDS)) s.needs[n] = 100;
    else if (r.id === "learn") {
      const ks = Object.keys(SKILLS).filter(k => skillLevel(s.life, k) < 10).sort((a, b) => skillLevel(s.life, b) - skillLevel(s.life, a));
      if (ks[0]) { const sk = (s.life.skills[ks[0]] ||= { lvl: 0, xp: 0 }); sk.lvl++; levelUp(s, ks[0], sk.lvl); }
    } else addMoodlet(s.life, r.label, r.id, 3, 480);
    say(s, "✨ Ooh, I feel that!"); renderPanel(); persist();
  }
  function wantsDone(s, list) {
    for (const w of list) { say(s, `✨ ${w.icon} ${w.text}! +100`); if (s === selected) toast(`✨ ${s.c.name}: "${w.text}" done. +100 points`); }
    if (list.length) setTimeout(() => fillWants(s.c, s.life, { hasPartner: !!partnerOf(s.id, ALL_IDS) }), 4000);
  }
  // Something happened: check wants and the person's life goal.
  function aspCtx(s) {
    return { skill: k => skillLevel(s.life, k), friends: CHARACTERS.filter(o => o.id !== s.id && (state.rel[`${s.id}|${o.id}`] ?? 0) >= 65).length,
      job: s.life.job ? s.life.job.level : null, grade: s.life.school ? gradeOf(s.life.school.perf) : null };
  }
  function track(s, kind, detail, extra = {}) {
    wantsDone(s, checkWants(s.life, kind, detail, extra));
    const r = aspirationEvent(s.c, s.life, state.custom[s.id]?.asp, kind, detail, extra, aspCtx(s));
    if (!r) return;
    sfx("goal");
    if (r.done) { say(s, `🌟 I did it! ${r.asp.label}!`, 5); toast(`🌟 ${s.c.name} completed "${r.asp.label}"! +1,000 points`); }
    else { say(s, `🏅 Milestone ${r.milestone}!`); toast(`🏅 ${s.c.name}: ${r.asp.label} milestone ${r.milestone} of 4. +250 points`); }
    if (s === selected) renderPanel();
  }
  function levelUp(s, k, lv) {
    say(s, `⭐ ${SKILLS[k].label} level ${lv}!`); if (s === selected) sfx("level");
    toast(`⭐ ${s.c.name} reached ${SKILLS[k].label} level ${lv}`);
    addMoodlet(s.life, "Leveled up!", "confident", 1, 180);
    track(s, "levelup");
  }

  // ---------- Visiting ----------
  function inviteMenu() {
    const here = new Set(presentIds());
    openSheet("Invite someone over", CHARACTERS.filter(c => !here.has(c.id)).map(c => {
      const at = state.away[c.id], mine = h.members.includes(c.id);
      return { label: `${mine ? "🏠 Call home: " : ""}${c.name}`, note: at ? `At ${HOUSEHOLDS.find(x => x.id === at).name}` : homeOf(c.id).name, run: () => invite(c.id) };
    }), "tall");
  }
  function invite(id) {
    if (h.members.includes(id)) delete state.away[id]; else state.away[id] = hid;
    delete saved.pos[id];
    syncSims();
    const s = simById[id];
    if (selected && selected.id !== id) track(selected, "invite");
    if (s) { s.x = DOOR.x; s.y = DOOR.y + 30; command(s, { type: "walk", x: DOOR.x + (Math.random() * 60 - 30), y: DOOR.y - 50 }); say(s, s.visitor ? "Hey y'all! 👋" : "I'm home!"); sfx("door"); }
    persist();
  }
  function sendHome(id) { delete state.away[id]; delete saved.pos[id]; syncSims(); persist(); }

  // ---------- Build mode ----------
  function setMode(m) {
    mode = m; pending = null;
    sfx(m === "build" ? "build" : "live"); music(m, { holiday: DECEMBER });
    view.classList.toggle("building", m === "build");
    setSpeed(m === "build" ? 0 : 1);
    simGroup.visible = m !== "build"; labels.style.display = m === "build" ? "none" : "";
    if (m === "build") { setFollow(false); cam.zoom = Math.min(cam.zoom, 1.3); cam.target.set(0, 0, 0); } else if (selected) focusOn(selected);
    closePie(); drawObjects(); renderPanel(); updateTip(); placeCamera();
  }
  function updateTip() {
    if (mode !== "build") { tip.classList.add("hidden"); return; }
    tip.classList.remove("hidden");
    tip.textContent = pending?.kind === "buy" ? `Tap where to put the ${CATALOG[pending.type].label.toLowerCase()}`
      : pending?.kind === "move" ? `Tap where to move the ${info(pending.obj).label.toLowerCase()}`
      : "Tap furniture to move, turn or sell it. Tap a floor to paint it.";
  }
  function buildPlace(x, y) {
    if (pending.kind === "buy") {
      const it = CATALOG[pending.type];
      if (state.funds[hid] >= it.price) { sfx("buy"); state.funds[hid] -= it.price; saved.objects.push({ id: `${pending.type}-${Date.now().toString(36)}`, type: pending.type, x, y, rot: 0 }); }
    } else { pending.obj.x = x; pending.obj.y = y; pending.obj.lift = 0; delete pending.obj.on; }
    pending = null; reindex(); drawObjects(); renderPanel(); updateTip(); persist();
  }
  function paintMenu(i) {
    const FL = [["wood", "🪵 Wood"], ["tile", "🔲 Tile"], ["carpet", "🧶 Carpet"]];
    openSheet(`Redo the ${ROOMS[i].name.toLowerCase()} floor`, [{
      html: `<div class="buy-tabs">${FL.map(([k, l]) => `<button class="${styleOf(i) === k ? "on" : ""}" data-f="${k}">${l}</button>`).join("")}</div>`,
      bind: n => n.querySelectorAll("button").forEach(b => b.onclick = () => { saved.floors[i] = b.dataset.f; drawObjects(); persist(); paintMenu(i); }),
    }, {
      html: `<div class="paints">${ROOM_COLORS.map(c => `<button class="swatch${saved.rooms[i] === c ? " on" : ""}" style="background:${c}" data-c="${c}" aria-label="Color ${c}"></button>`).join("")}</div>`,
      bind: n => n.querySelectorAll("button").forEach(b => b.onclick = () => { saved.rooms[i] = b.dataset.c; drawObjects(); closeSheet(); persist(); }),
    }]);
  }
  function buildObjectMenu(o) {
    const it = info(o), refund = Math.round(it.price * SELL_BACK);
    pieMenu(`${it.icon} ${it.label}`, [
      { label: "Move it", run: () => { pending = { kind: "move", obj: o }; drawObjects(); updateTip(); } },
      { label: "Turn it ⟳", run: () => { o.rot = ((o.rot || 0) + 1) % 4; drawObjects(); persist(); } },
      { label: "Sell it", note: `+${money(refund)}`, run: () => {
        sfx("sell"); state.funds[hid] += refund; saved.objects = saved.objects.filter(x => x !== o);
        for (const s of sims) if (s.task?.obj === o.id) s.task = null;
        reindex(); drawObjects(); renderPanel(); persist();
      } },
    ]);
  }
  // Buy catalog: category tabs and a grid of little 3D pictures of each piece.
  let buyCat = null;
  function catalogMenu() {
    const cats = [...new Set(Object.values(CATALOG).map(c => c.cat))].filter(c => c !== "Hidden");
    buyCat ||= cats[0];
    const list = Object.entries(CATALOG).filter(([, v]) => v.cat === buyCat);
    openSheet(`🛒 Buy <small>· you have ${money(state.funds[hid])}</small>`, [{
      html: `<div class="buy"><div class="buy-tabs">${cats.map(c => `<button class="${c === buyCat ? "on" : ""}" data-c="${c}">${c}</button>`).join("")}</div>
        <div class="buy-grid">${list.map(([type, it]) => `<button class="buy-item" data-t="${type}" ${state.funds[hid] < it.price ? "disabled" : ""}>
          <span class="thumb"><img alt="" src="${thumbOf(type)}"></span><b>${it.label}</b><small>${money(it.price)}</small></button>`).join("")}</div></div>`,
      bind: n => {
        n.querySelectorAll(".buy-tabs button").forEach(b => b.onclick = () => { buyCat = b.dataset.c; catalogMenu(); });
        n.querySelectorAll(".buy-item").forEach(b => b.onclick = () => { closeSheet(); pending = { kind: "buy", type: b.dataset.t }; updateTip(); });
      },
    }], "tall buy-sheet");
  }

  // ---------- Commands ----------
  function command(s, task) {
    s.idle = 0;
    if (task.type === "action") {
      const o = objIndex[task.obj]; if (!o) return;
      const sp = spotFor(o, task.action, s);
      task = { ...task, ...sp, phase: "walk", remaining: ACTIONS[task.action].mins };
    } else task = { ...task, phase: "walk" };
    task.path = task.type === "social" ? [] : pathTo(s.x, s.y, task.x, task.y);
    s.task = task;
  }
  // Player orders line up behind what they're doing (up to 5), like a modern life sim. Free-will stuff gets replaced.
  function order(s, task) {
    if (s.life.shift) return;
    if (!s.task || s.task.auto) { command(s, task); return; }
    if (s.queue.length >= 5) { say(s, "One thing at a time! 😤"); return; }
    s.queue.push(task);
  }
  function finish(s) {
    s.task = null;
    while (s.queue.length && !s.task) {
      const nx = s.queue.shift();
      if (nx.type === "social" && !simById[nx.target]) continue;
      if (nx.type === "action" && !objIndex[nx.obj]) continue;
      command(s, nx);
    }
  }
  function cancelQueued(s, i) {
    if (i === 0) { finish(s); s.idle = -20; } else s.queue.splice(i - 1, 1);
    updatePanel();
  }
  const voiceSeed = id => [...id].reduce((a, ch) => a + ch.charCodeAt(0), 0);
  function say(s, text, secs = 3.8) {
    s.bubble = { text, until: performance.now() + secs * 1000 };
    if (/[A-Za-z]/.test(text) && !s.life.shift) babble(voiceSeed(s.id) + (goesToSchool(s.c) ? 5 : 0), { mood: s.mood });
  }
  function finishSocial(s, t) {
    const target = simById[t.target]; if (!target) return;
    const keyA = `${s.id}|${target.id}`, keyB = `${target.id}|${s.id}`;
    const skill = skillFor(t.social);
    const bonus = socialBonus(s.em.emotion, t.social) + skillLevel(s.life, skill === "comedy" ? "comedy" : "charisma") * 0.015;
    const res = resolveSocial(t.social, s.c, target.c, state.rel[keyA], state.custom[s.id]?.phrases || [], bonus);
    socialFeelings(t.social, res.ok, s.life, target.life);
    if (SOCIALS[t.social].romance) { const k = romKey(s.id, target.id); state.rom[k] = clamp(romOf(s.id, target.id) + (res.ok ? SOCIALS[t.social].romance : -SOCIALS[t.social].romance)); }
    const lv = practice(s.life, skill, 20, s.em.emotion); if (lv) levelUp(s, skill, lv);
    track(s, "social", t.social, { ok: res.ok });
    state.rel[keyA] = clamp(state.rel[keyA] + res.delta); state.rel[keyB] = clamp(state.rel[keyB] + res.delta);
    const soc = SOCIALS[t.social];
    s.needs.social = clamp(s.needs.social + soc.social);
    target.needs.social = clamp(target.needs.social + (res.ok ? soc.social : soc.social / 3));
    if (soc.fun && res.ok) { s.needs.fun = clamp(s.needs.fun + soc.fun); target.needs.fun = clamp(target.needs.fun + soc.fun); }
    s.heading = Math.atan2(target.x - s.x, target.y - s.y);
    if (!target.task) target.heading = Math.atan2(s.x - target.x, s.y - target.y);
    say(s, res.line); setTimeout(() => say(target, res.reply, 3), 1200);
    s.gesture = { kind: ["hug", "kiss", "cheer"].includes(t.social) ? "hug" : "talk", until: performance.now() + 1800 };
    target.idle = -4; s.idle = -3;
  }

  // ---------- Simulation ----------
  function step(dt) {
    const gmin = dt * GAME_MIN_PER_SEC * speed;
    saved.time += gmin;
    const hour = Math.floor(saved.time % 1440 / 60), day = today();
    houseTick(gmin, day, hour);
    for (const s of sims) {
      tickMoodlets(s.life, gmin);
      if (s.life.shift) { shiftTick(s, gmin); continue; }
      if (checkShift(s, day, hour)) continue;
      if (s.life.wants.length < 3 && Math.random() < gmin / 90) fillWants(s.c, s.life, { hasPartner: !!partnerOf(s.id, ALL_IDS) });
      const t = s.task, doing = t?.phase === "do" ? ACTIONS[t.action] : null;
      for (const [n, inf] of Object.entries(NEEDS)) {
        if (doing?.gain[n] > 0) continue;
        s.needs[n] = clamp(s.needs[n] - inf.decay * gmin * (doing?.until === "energy" ? 0.3 : 1));
      }
      if (s.needs.bladder <= 0) { s.needs.bladder = 100; s.needs.hygiene = 0; say(s, "Oops… 😳"); }
      if (!t) {
        s.idle += gmin;
        if (s.idle > 12) {
          s.idle = 0;
          const others = sims.filter(o => o !== s && !o.life.shift && o.task?.action !== "sleep");
          const night = hour >= 22 || hour < 6, fav = favoriteOf(s.c, state.custom[s.id]);
          if (night && s.needs.energy < 85 && s.visitor) { say(s, "It's late, I'm heading home! 👋"); command(s, { type: "walk", x: DOOR.x, y: DOOR.y + 40, leaving: true, auto: true }); continue; }
          const pk = night && s.needs.energy < 85 ? { kind: "action", obj: bedFor(s), action: "sleep" } : wantPick(s, hour, day) || cleanPick(s) || ownBed(s, chooseAutonomous(s.c, s, others, saved.objects, fav));
          if (pk?.kind === "action" && pk.obj) command(s, { type: "action", obj: pk.obj, action: pk.action, auto: true });
          if (pk?.kind === "social") command(s, { type: "social", target: pk.target.id, social: autoSocial(s, pk.target), auto: true });
        }
        continue;
      }
      if (t.phase === "walk") {
        let tx = t.x, ty = t.y;
        if (t.type === "social") {
          const o = simById[t.target]; if (!o || o.life.shift) { finish(s); continue; }
          tx = o.x + (s.x < o.x ? -22 : 22); ty = o.y;
          if (!t.path.length && roomAt(s.x, s.y) !== roomAt(o.x, o.y)) t.path = pathTo(s.x, s.y, o.x, o.y);
        }
        const via = t.path[0];
        if (via) { tx = via.x; ty = via.y; }
        const dx = tx - s.x, dy = ty - s.y, d = Math.hypot(dx, dy), stepLen = WALK_SPEED * dt * speed;
        if (d > 0.5) s.heading = Math.atan2(dx, dy);
        if (via && d <= stepLen + 0.5) { s.x = tx; s.y = ty; t.path.shift(); continue; }
        if (d <= stepLen + 0.5) {
          s.x = tx; s.y = ty;
          if (t.type === "walk") { if (t.shift) startShift(s); else if (t.leaving) { s.task = null; sendHome(s.id); } else finish(s); }
          else if (t.type === "social") { finishSocial(s, t); finish(s); }
          else { t.phase = "do"; s.heading = t.faceAngle; if (t.action === favoriteOf(s.c, state.custom[s.id])) say(s, "❤️ My favorite!"); }
        } else { s.x += dx / d * stepLen; s.y += dy / d * stepLen; }
      } else if (t.phase === "do") {
        const a = ACTIONS[t.action];
        const fav = t.action === favoriteOf(s.c, state.custom[s.id]);
        const skill = skillFor(t.action), boost = 1 + skillLevel(s.life, skill) * 0.05;
        for (const [n, g] of Object.entries(a.gain)) s.needs[n] = clamp(s.needs[n] + g * gmin * (g > 0 ? boost : 1));
        if (fav) s.needs.fun = clamp(s.needs.fun + 0.5 * gmin);
        if (a.pay) state.funds[s.visitor ? homeOf(s.id).id : hid] += a.pay * gmin / 60;
        const lv = practice(s.life, skill, gmin, s.em.emotion); if (lv) levelUp(s, skill, lv);
        t.remaining -= gmin;
        if (t.remaining <= 0 || (a.until && s.needs[a.until] >= 100)) { completeAction(s, t); s.idle = 6; nudgeOff(s); finish(s); }
      }
      updateEmotion(s);
    }
  }
  // step off furniture after using it
  function nudgeOff(s) {
    const a = s.heading, r = roomAt(s.x, s.y);
    const nx = Math.max(12, Math.min(W - 12, s.x + Math.sin(a) * 24)), ny = Math.max(12, Math.min(H - 12, s.y + Math.cos(a) * 24));
    if (roomAt(nx, ny) === r) { s.x = nx; s.y = ny; }
  }
  // naps and sleep on their own bed, not whichever one free will grabbed
  const ownBed = (s, pk) => pk?.kind === "action" && (pk.action === "sleep" || pk.action === "nap") && isBed(objIndex[pk.obj]) ? { ...pk, obj: bedFor(s) || pk.obj } : pk;
  // Everyone who lives here gets their own bed: couples share a double, kids take single beds.
  saved.beds ||= {};
  const isBed = o => o && (o.type === "bed" || o.type === "singlebed");
  function bedFor(s) {
    if (isBed(objIndex[saved.beds[s.id]])) return saved.beds[s.id];
    if (!s.visitor) {
      const takenBy = id => Object.entries(saved.beds).filter(([p, b]) => b === id && p !== s.id && isBed(objIndex[b])).map(([p]) => p);
      const partner = partnerOf(s.id, h.members);
      const free = saved.objects.filter(isBed).filter(b => { const t = takenBy(b.id); return !t.length || (b.type === "bed" && t.length === 1 && t[0] === partner); });
      const kid = goesToSchool(s.c);
      const choice = (partner && free.find(b => takenBy(b.id)[0] === partner)) || free.find(b => b.type === (kid ? "singlebed" : "bed") && !takenBy(b.id).length) || free[0];
      if (choice) { saved.beds[s.id] = choice.id; return choice.id; }
    }
    const beds = saved.objects.filter(o => isBed(o) || o.type === "couch"); if (!beds.length) return null;
    const load = b => sims.filter(o => o !== s && o.task?.obj === b.id).length;
    beds.sort((a, b) => load(a) - load(b) || (isBed(a) ? -1 : 1));
    return beds[0].id;
  }
  // Free will reads the room: cheer up sad people, flirt with bae, and emotions push certain moves.
  function autoSocial(s, target) {
    const opts = availableSocials(s.c, target.c, state.rel[`${s.id}|${target.id}`], socialCtx(s, target));
    const has = x => opts.includes(x), em = s.em.emotion;
    if (has("cheer") && Math.random() < 0.6) return "cheer";
    if (has("vent") && Math.random() < 0.5) return "vent";
    if (isCouple(s.id, target.id) && Math.random() < 0.4) { const r = ["flirt", "kiss", "love"].filter(has); if (r.length) return pickR(r); }
    if (s.c.traits.includes("sassy") && Math.random() < (em === "angry" ? 0.8 : 0.5)) {
      if (has("roast") && (Math.random() < 0.5 || em === "playful" || em === "angry")) return "roast";
      if (has("blunt")) return "blunt";
    }
    const boosted = opts.filter(o => socialBonus(em, o) > 0);
    if (boosted.length && Math.random() < 0.5) return pickR(boosted);
    const plain = opts.filter(o => !SOCIALS[o].couples);
    return pickR(plain.length ? plain : opts);
  }
  // Sometimes they go after one of their wants (or homework) on their own.
  function wantPick(s, hour, day) {
    const findObj = a => saved.objects.filter(o => info(o).actions.includes(a));
    if (goesToSchool(s.c) && !s.life.school?.homework && day % 7 < 5 && hour >= 15 && hour < 21 && Math.random() < 0.35) {
      const os = findObj("homework"); if (os.length) return { kind: "action", obj: pickR(os).id, action: "homework" };
    }
    if (Math.random() < 0.3) {
      for (const id of s.life.wants) {
        if (!ACTIONS[id] || !canDo(s.c, id)) continue;
        const os = findObj(id); if (os.length) return { kind: "action", obj: pickR(os).id, action: id };
      }
    }
    return null;
  }
  function updateEmotion(s) {
    const prev = s.em?.emotion;
    s.em = emotionOf(s.life, s.needs, s.c);
    s.mood = EMOTIONS[s.em.emotion].face;
    if (s.em.emotion !== prev && isGood(s.em.emotion) && s.em.level >= 2) track(s, "emotion", s.em.emotion);
  }
  function completeAction(s, t) {
    const aft = AFTER[t.action];
    if (aft && (t.action !== "sleep" || s.needs.energy >= 95)) {
      let { label, power } = aft;
      if ((t.action === "cook" || t.action === "grill") && skillLevel(s.life, "cooking") >= 4) { label = "Delicious meal"; power = 2; }
      addMoodlet(s.life, label, aft.emotion, power, aft.mins);
    }
    if (t.action === "homework") { (s.life.school ||= { perf: 55 }).homework = true; say(s, "Homework done! ✏️"); }
    afterChore(s, t);
    track(s, "action", t.action);
  }

  // ---------- Household life: dishes, pizza, bills, parties and the holidays ----------
  const SURFACE = { table: 0.79, counter: 0.91, coffeetable: 0.46 };
  const newId = type => `${type}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  // Put something on the nearest free table or counter in the room, or on the floor if there isn't one.
  function spawnObj(type, near, extra = {}) {
    const room = roomAt(near.x, near.y);
    const tops = saved.objects.filter(o => SURFACE[o.type] && roomAt(o.x, o.y) === room && !saved.objects.some(x => x.on === o.id))
      .sort((a, b) => Math.hypot(a.x - near.x, a.y - near.y) - Math.hypot(b.x - near.x, b.y - near.y));
    const on = tops[0];
    const o = { id: newId(type), type, x: on ? on.x + Math.random() * 8 - 4 : near.x + 12, y: on ? on.y + Math.random() * 6 - 3 : near.y + 6, rot: 0, lift: on ? SURFACE[on.type] : 0, on: on?.id, ...extra };
    saved.objects.push(o); reindex(); drawObjects(); return o;
  }
  function removeObj(o) {
    saved.objects = saved.objects.filter(x => x !== o);
    for (const x of sims) if (x.task?.obj === o.id) x.task = null;
    reindex(); drawObjects();
  }
  const dishCount = () => saved.objects.filter(o => o.type === "dishes").length;
  function afterChore(s, t) {
    const o = objIndex[t.obj];
    if (["cook", "grill", "snack"].includes(t.action) && dishCount() < 6) spawnObj("dishes", { x: s.x, y: s.y });
    if (t.action === "clean" && o) removeObj(o);
    if (t.action === "pizza" && o && --o.slices <= 0) { removeObj(o); if (dishCount() < 6) spawnObj("dishes", o); }
    if (t.action === "presents") {
      s.life.gifted = GIFT_YEAR; s.life.points = (s.life.points || 0) + 100; sfx("present");
      const gift = pickR(goesToSchool(s.c) ? KID_GIFTS : GIFTS);
      say(s, `🎁 ${gift}!`, 5); toast(`🎁 ${s.c.name} unwrapped ${gift.toLowerCase()}. +100 points`);
    }
  }
  // Somebody notices a mess and takes care of it (not every time).
  function cleanPick(s) {
    const mess = saved.objects.filter(o => o.type === "dishes" && !sims.some(x => x.task?.obj === o.id));
    if (!mess.length || Math.random() > 0.12 * mess.length) return null;
    return { kind: "action", obj: pickR(mess).id, action: "clean" };
  }
  function houseTick(gmin, day, hour) {
    // dirty dishes start to bother people
    if (dishCount() >= 3) for (const s of sims) if (!s.life.shift && Math.random() < gmin / 60 && !s.life.moodlets.some(m => m.label === "Messy house")) addMoodlet(s.life, "Messy house", "uncomfortable", 1, 120);
    if (DECEMBER) for (const s of sims) if (!s.life.moodlets.some(m => m.label === "Holiday season")) addMoodlet(s.life, XMAS ? "It's Christmas!" : "Holiday season", "happy", XMAS ? 2 : 1, 600);
    // pizza delivery
    if (saved.pizzaAt && saved.time >= saved.pizzaAt) {
      delete saved.pizzaAt;
      spawnObj("pizza", { x: DOOR.x, y: DOOR.y - 50 }, { slices: 6 }); sfx("door");
      toast("🍕 Pizza's here! Tap it to grab a slice."); if (selected) say(selected, "Pizza's here! 🍕");
    }
    // bills come every Monday morning and pay themselves after three days if nobody gets to them
    const week = Math.floor(day / 7);
    if (day > 0 && day % 7 === 0 && hour >= 9 && saved.billWeek !== week) {
      saved.billWeek = week;
      const worth = saved.objects.reduce((a, o) => a + (CATALOG[o.type]?.price || 0), 0);
      saved.bill = { amount: Math.max(40, Math.round(worth * 0.012 / 5) * 5), due: day + 3 };
      toast(`📬 The bills came: ${money(saved.bill.amount)}. Pay them from the 📱 phone.`);
    }
    if (saved.bill && day >= saved.bill.due) { payBills(true); }
  }
  function payBills(auto) {
    if (!saved.bill) return;
    const amt = Math.min(saved.bill.amount, Math.max(0, state.funds[hid]));
    state.funds[hid] -= amt; delete saved.bill; sfx("cash");
    toast(auto ? `💸 Bills paid automatically (${money(amt)}).` : `✅ Bills paid (${money(amt)}). Nice and responsible!`);
    if (!auto && selected) addMoodlet(selected.life, "Bills are paid", "confident", 1, 240);
    updatePanel(); persist();
  }
  function phoneMenu() {
    if (!selected) return inviteMenu();
    const items = [
      { label: "👋 Invite someone", run: inviteMenu },
      { label: "🎉 Throw a party", note: "Invites 4 close friends", run: throwParty },
      { label: "🍕 Order pizza", note: saved.pizzaAt ? "On its way…" : "$40", disabled: !!saved.pizzaAt || state.funds[hid] < 40, run: () => {
        state.funds[hid] -= 40; saved.pizzaAt = saved.time + 45; say(selected, "Yes, a large pepperoni please! 📞"); toast("🍕 Pizza ordered. It'll be here in about 45 minutes."); updatePanel(); persist(); } },
    ];
    if (saved.bill) items.push({ label: `💸 Pay bills`, note: `${money(saved.bill.amount)} · due ${WEEKDAYS[saved.bill.due % 7]}`, run: () => payBills(false), main: true });
    pieMenu("📱 Phone", items);
  }
  function throwParty() {
    const here = new Set(presentIds());
    const guests = CHARACTERS.filter(c => !here.has(c.id)).sort((a, b) => (state.rel[`${selected.id}|${b.id}`] ?? 0) - (state.rel[`${selected.id}|${a.id}`] ?? 0)).slice(0, 4);
    for (const g of guests) invite(g.id);
    for (const s of sims) addMoodlet(s.life, "Party time!", "playful", 2, 240);
    sfx("party");
    const stereo = saved.objects.find(o => o.type === "stereo");
    if (stereo) for (const s of sims.filter(x => x.visitor).slice(0, 2)) s.queue.push({ type: "action", obj: stereo.id, action: "dance", auto: true });
    say(selected, "Y'all, it's a PARTY! 🎉", 4); toast(`🎉 Party at ${h.name}! ${guests.map(g => g.name).join(", ")} ${guests.length === 1 ? "is" : "are"} coming over.`);
    track(selected, "party");
    persist();
  }

  // ---------- Work and school ----------
  function checkShift(s, day, hour) {
    const sh = shiftFor(s.c, s.life); if (!sh) return false;
    const last = s.life.lastShift ||= {};
    if (last[hid] === undefined) last[hid] = day;   // never rush out the moment you first open a house
    if (day % 7 >= 5 || last[hid] >= day || hour < sh.start || hour >= sh.end - 1) return false;
    last[hid] = day;
    s.queue = [];
    say(s, sh.kind === "school" ? "Bye! Off to school 🎒" : "Off to work! 💼");
    command(s, { type: "walk", x: DOOR.x, y: DOOR.y + 40, shift: true });
    return true;
  }
  function startShift(s) {
    const sh = shiftFor(s.c, s.life); s.task = null;
    if (!sh) return;
    s.life.shift = { kind: sh.kind, left: Math.max(30, sh.end * 60 - saved.time % 1440), back: sh.end };
    s.needs.hunger = Math.max(s.needs.hunger, 60);   // grabbed breakfast on the way out; lunch happens there
    s.queue = [];
    if (selected === s) { const nx = sims.find(o => !o.life.shift && !o.visitor) || sims.find(o => !o.life.shift); if (nx) selected = nx; }
    renderPanel();
  }
  function shiftTick(s, gmin) {
    const n = s.needs;
    n.hunger = clamp(n.hunger - 0.05 * gmin); n.energy = clamp(n.energy - 0.04 * gmin); n.fun = clamp(n.fun - 0.05 * gmin);
    n.hygiene = clamp(n.hygiene - 0.03 * gmin); n.social = clamp(n.social + 0.03 * gmin);
    s.life.shift.left -= gmin;
    if (s.life.shift.left <= 0) backFromShift(s);
  }
  function backFromShift(s) {
    const r = endShift(s.c, s.life, s.em.emotion);
    delete s.life.shift;
    s.x = DOOR.x; s.y = DOOR.y + 30; s.queue = [];
    command(s, { type: "walk", x: DOOR.x + (Math.random() * 60 - 30), y: DOOR.y - 50 });
    if (!r) return;
    track(s, "shift", r.kind);
    s.needs.hunger = Math.max(s.needs.hunger, 45);
    if (r.kind === "work") {
      state.funds[homeOf(s.id).id] += r.pay; sfx("cash");
      if (r.promoted) { addMoodlet(s.life, "Got promoted!", "confident", 2, 480); say(s, "I GOT PROMOTED!! 🎉"); toast(`🎉 ${s.c.name} got promoted to ${r.title}!`); }
      else { addMoodlet(s.life, r.good ? "Good day at work" : "Rough day at work", r.good ? "happy" : "tense", 1, 180); say(s, r.good ? "Work was good today!" : "What a day… 😮‍💨"); toast(`💼 ${s.c.name} is home from work. +${money(r.pay)}`); }
    } else {
      addMoodlet(s.life, r.good ? "Good day at school" : "Tough day at school", r.good ? "happy" : "tense", 1, 180);
      say(s, r.good ? "School was fun!" : "Ugh, school 😩"); toast(`🎒 ${s.c.name} is home from school. Grade: ${r.grade}`);
    }
    renderPanel(); persist();
  }

  // ---------- Draw ----------
  const tmp = new THREE.Vector3();
  let lastRender = performance.now();
  function render(now) {
    const rdt = Math.min(0.5, (now - lastRender) / 1000); lastRender = now;
    clockT += 1 / 60;
    if (cam.azTarget !== undefined) {
      const d = cam.azTarget - cam.az;
      if (Math.abs(d) < 0.01) { cam.az = cam.azTarget; cam.azTarget = undefined; } else cam.az += d * 0.18;
      placeCamera();
    }
    // camera glides after the active person
    if (cam.follow && mode === "live" && selected && !selected.life.shift) {
      const w = toW(selected.x, selected.y), dx = w.x - cam.target.x, dz = w.z - cam.target.z;
      if (dx * dx + dz * dz > 0.0004) { const k = 1 - Math.exp(-rdt * 5); cam.target.x += dx * k; cam.target.z += dz * k; placeCamera(); }
    }
    if (snow) { const p = snow.geometry.attributes.position; for (let i = 0; i < p.count; i++) { let y = p.getY(i) - rdt * 1.2; if (y < 0) y += 14; p.setY(i, y); p.setX(i, p.getX(i) + Math.sin(clockT + i) * rdt * 0.2); } p.needsUpdate = true; }
    clock.textContent = fmtTime(saved.time);
    // daylight follows the clock
    const hr = (saved.time % 1440) / 60, day = Math.max(0, Math.min(1, Math.sin((hr - 6) / 12 * Math.PI) * 1.6));
    sun.intensity = 0.15 + day * 1.9; hemi.intensity = 0.15 + day * 0.3;
    renderer.toneMappingExposure = 0.62 + day * 0.2;
    for (const l of lamps) l.intensity = (1 - day) * 6;
    scene.background.setHSL(0.57, 0.55, 0.18 + day * 0.55);
    twinkle();

    const vr = canvas.getBoundingClientRect();
    const shown = [];
    for (const s of sims) {
      const out = !!s.life.shift;
      s.model.visible = !out; s.label.style.display = out ? "none" : "";
      if (out) { s.labelPos = null; continue; }
      const t = s.task;
      let pose = "idle", lift = 0;
      if (t?.phase === "walk") pose = "walk";
      else if (t?.phase === "do") { pose = t.pose; lift = t.lift || 0; }
      if (s.gesture && now < s.gesture.until && pose === "idle") pose = s.gesture.kind === "hug" ? "use" : "talk";
      setMood(s.person, s.mood);
      // standing around with nothing to do: after a moment, turn toward the camera so you can see faces
      if (!t && !(s.gesture && now < s.gesture.until)) {
        s.idleReal = (s.idleReal || 0) + 1 / 60;
        if (s.idleReal > 3.5) s.heading = cam.az + Math.sin(s.phase) * 0.35;
      } else s.idleReal = 0;
      const w = toW(s.x, s.y);
      s.model.position.set(w.x, lift, w.z);
      // turn smoothly toward heading
      let d = s.heading - s.person.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
      s.person.rotation.y += d * Math.min(1, 0.25 * speed + 0.15);
      animatePerson(s.person, speed === 0 && pose === "walk" ? "idle" : pose, clockT * Math.max(1, speed) + s.phase);
      s.ring.visible = s === selected;
      s.ring.material.color.set(EMOTIONS[s.em.emotion].color);
      s.ring.position.y = 0.03 - lift;
      // label above head
      tmp.set(w.x, lift + (pose === "lie" ? 1.2 : 2.15) * s.person.scale.y, w.z).project(camera);
      const sx = (tmp.x + 1) / 2 * vr.width, sy = (1 - tmp.y) / 2 * vr.height;
      s.label.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -100%)`;
      s.labelPos = { sx, sy };
      s.label.classList.toggle("sel", s === selected);
      s.label.style.setProperty("--mood", EMOTIONS[s.em.emotion].color);
      const b = s.label.querySelector(".bubble");
      const zzz = t?.phase === "do" && (t.action === "sleep" || t.action === "nap") ? "💤" : "";
      // a thought bubble when a need gets low, so you can read the household at a glance
      let thought = "";
      if (!zzz && !(t?.phase === "do")) { const k = Object.keys(NEEDS).reduce((a, b) => s.needs[a] <= s.needs[b] ? a : b); if (s.needs[k] < 22) thought = `💭 ${NEEDS[k].icon}`; }
      const txt = s.bubble && now < s.bubble.until ? s.bubble.text : zzz || thought;
      if (txt) {
        if (b.dataset.t !== txt) { b.dataset.t = txt; b.textContent = txt; }
        b.classList.add("show");
        shown.push({ s, b, sx, sy });
      } else { b.classList.remove("show"); s.bubbleLift = 0; b.style.setProperty("--lift", "0px"); }
    }
    spreadBubbles(shown);
    shown.length = 0;
    renderer.render(scene, camera);
    if (now - lastPanel > 250) { updatePanel(); lastPanel = now; }
  }

  // Keep speech bubbles from covering each other: the one nearest the front stays put, others stack upward.
  function spreadBubbles(list) {
    const NAME_H = 16, GAP = 4, EDGE = 6, vw = labels.clientWidth;
    // name tags are obstacles too, so a bubble never hides someone's name
    const placed = sims.filter(x => x.labelPos).map(x => {
      const w = x.label.querySelector(".nm").offsetWidth;
      return { left: x.labelPos.sx - w / 2, right: x.labelPos.sx + w / 2, top: x.labelPos.sy - NAME_H, bottom: x.labelPos.sy, owner: x };
    });
    list.sort((a, b) => b.sy - a.sy);
    const crowd = list.length > 1;   // name the speaker whenever more than one person is talking
    for (const it of list) it.b.classList.toggle("lifted", crowd);
    for (const it of list) {
      const w = it.b.offsetWidth, h = it.b.offsetHeight;
      // keep the bubble on screen sideways
      let left = it.sx - w / 2;
      const dx = Math.max(EDGE - left, Math.min(0, vw - EDGE - (left + w)));
      left += dx;
      const right = left + w;
      const baseTop = it.sy - NAME_H - GAP - h;
      let top = baseTop, moved = true, guard = 0;
      while (moved && guard++ < 16) {
        moved = false;
        for (const p of placed) {
          if (p.owner === it.s) continue;
          if (right + GAP > p.left && left - GAP < p.right && top + h + GAP > p.top && top - GAP < p.bottom) { top = p.top - h - GAP; moved = true; }
        }
      }
      placed.push({ left, right, top, bottom: top + h });
      it.s.bubbleLift = baseTop - top;
      it.b.style.setProperty("--lift", `${Math.round(it.s.bubbleLift)}px`);
      it.b.style.setProperty("--dx", `${Math.round(dx)}px`);
    }
  }

  // ---------- Panel ----------
  let tab = "needs";
  function renderPanel() {
    if (mode === "build") {
      panel.innerHTML = `<div class="build-panel"><div class="funds">${money(state.funds[hid])}</div><button class="btn buy">🛒 Buy</button><button class="btn ghost done">Done</button></div>`;
      panel.querySelector(".buy").onclick = catalogMenu;
      panel.querySelector(".done").onclick = () => setMode("live");
      return;
    }
    const kid = selected && goesToSchool(selected.c);
    panel.innerHTML = `
      <button class="grip" aria-label="Show or hide details"></button>
      <div class="who"><button class="pface" aria-label="Find them"></button><div class="pinfo"><b class="pname"></b><small class="pstatus"></small></div><div class="queue"></div></div>
      <div class="drawer"><div class="tabs">${TABS.map(([k, l]) => `<button data-tab="${k}" class="${tab === k ? "on" : ""}">${k === "job" && kid ? "School" : l}</button>`).join("")}</div>
      <div class="tabbody"></div></div>`;
    // household portraits float down the left edge
    fam.innerHTML = sims.map(s => `<button data-id="${s.id}" class="glass${s === selected ? " on" : ""}${s.visitor ? " vis" : ""}${s.life.shift ? " out" : ""}" style="--ec:${EMOTIONS[s.em.emotion].color}" aria-label="Play as ${s.c.name}">${avatarSvg(state.looks[s.id], { age: s.c.age, years: s.c.years, size: 34 })}${s.life.shift ? `<em>${s.life.shift.kind === "school" ? "🎒" : "💼"}</em>` : ""}</button>`).join("");
    fam.querySelectorAll("button").forEach(b => b.onclick = () => {
      closePie();
      const s = simById[b.dataset.id];
      if (s === selected && !s.life.shift) { focusOn(s); return; }   // tap the same face again to find them
      selected = s; if (!s.life.shift) focusOn(s); renderPanel();
    });
    panel.querySelector(".grip").onclick = () => { panel.classList.toggle("collapsed"); placeCamera(); };
    panel.querySelector(".pface").onclick = () => { if (selected && !selected.life.shift) focusOn(selected); };
    panel.querySelectorAll(".tabs button").forEach(b => b.onclick = () => {
      if (tab === b.dataset.tab) { panel.classList.toggle("collapsed"); placeCamera(); return; }
      tab = b.dataset.tab; panel.classList.remove("collapsed"); renderPanel(); placeCamera();
    });
    // buttons inside the tab body and queue are redrawn often, so listen once on the panel
    panel.onclick = e => {
      const q = e.target.closest("[data-q]"); if (q && selected) return cancelQueued(selected, +q.dataset.q);
      const a = e.target.closest("[data-act]"); if (!a || !selected) return;
      const s = selected, act = a.dataset.act;
      if (act === "rewards") rewardsMenu(s);
      else if (act === "findjob") jobMenu(s);
      else if (act === "dayoff") { (s.life.lastShift ||= {})[hid] = nextShiftDay(s); toast(`${s.c.name} is taking the next ${goesToSchool(s.c) ? "school" : "work"} day off.`); s.life.dayOff = true; updatePanel(); }
      else if (act === "quit") { delete s.life.job; say(s, "I quit! ✌🏾"); renderPanel(); persist(); }
      else if (act === "rel") { const o = simById[a.dataset.id]; if (o && o !== s && !o.life.shift) simTapped(o); }
    };
    if (selected) panel.querySelector(".pface").innerHTML = avatarSvg(state.looks[selected.id], { age: selected.c.age, years: selected.c.years, size: 52 });
    updatePanel();
  }
  // the next weekday shift that hasn't happened yet
  function nextShiftDay(s) {
    const sh = shiftFor(s.c, s.life), hr = (saved.time % 1440) / 60;
    let d = today(); if (!sh || hr >= sh.start - 1 || d % 7 >= 5) d++;
    while (d % 7 >= 5) d++;
    return d;
  }
  const setHTML = (n, html) => { if (n && n.dataset.sig !== html) { n.dataset.sig = html; n.innerHTML = html; } };
  const left = mins => mins >= 60 ? `${Math.round(mins / 60)}h` : `${Math.max(1, Math.round(mins))}m`;
  function taskIcon(t) {
    if (t.type === "walk") return t.shift ? "🚪" : "🚶🏾";
    if (t.type === "social") return SOCIALS[t.social].couples ? "💕" : "💬";
    return info(objIndex[t.obj] || { type: "plant" }).icon;
  }
  function tabHTML(s) {
    const L = s.life;
    if (tab === "needs") return `<div class="needs">${Object.entries(NEEDS).map(([k, n]) => `<div class="need" data-n="${k}"><span>${n.icon} ${n.label}</span><span class="meter"><i></i></span></div>`).join("")}</div>`;
    if (tab === "mood") {
      const e = EMOTIONS[s.em.emotion];
      const list = s.em.list.map(m => `<span class="ml" style="--ec:${EMOTIONS[m.emotion].color}">${EMOTIONS[m.emotion].icon} ${m.label}${m.power > 1 ? ` +${m.power}` : ""}${m.left ? ` <small>${left(m.left)}</small>` : ""}</span>`).join("");
      return `<div class="emo" style="--ec:${e.color}">${e.icon} <b>${emotionText(s.em)}</b></div><div class="mls">${list || `<span class="ml">Nothing special going on</span>`}</div>`;
    }
    if (tab === "wants") {
      const ws = L.wants.map(wantInfo).filter(Boolean);
      const { a, asp } = aspirationOf(s.c, L, state.custom[s.id]?.asp), ctx = aspCtx(s);
      const steps = asp.steps.length, cur = asp.steps[Math.min(a.step, steps - 1)];
      const aspHtml = `<div class="asp"><div class="asp-head"><b>${asp.icon} ${asp.label}</b><span class="asp-dots">${asp.steps.map((_, i) => `<i class="${i < a.step ? "on" : i === a.step ? "now" : ""}"></i>`).join("")}</span></div>
        ${a.step >= steps ? `<div class="goal done">🌟 Dream come true!</div>` : cur.map(g => `<div class="goal${goalDone(g, a, ctx) ? " done" : ""}">${goalDone(g, a, ctx) ? "✓" : "○"} ${goalText(g, a)}</div>`).join("")}</div>`;
      return aspHtml + `<div class="wants">${ws.map(w => `<div class="want">${w.icon}<span>${w.text}</span></div>`).join("") || `<div class="want">✨<span>Thinking…</span></div>`}</div>
        <div class="pts"><span>✨ ${L.points} points</span><button class="tool" data-act="rewards">🎁 Rewards</button></div>`;
    }
    if (tab === "skills") {
      const ks = Object.entries(SKILLS).filter(([k]) => !(goesToSchool(s.c) && k === "cooking"));
      return `<div class="skills">${ks.map(([k, sk]) => { const v = L.skills[k] || { lvl: 0, xp: 0 };
        return `<div class="skill"><span>${sk.icon} ${sk.label}</span><b>${v.lvl}</b><span class="meter"><i style="width:${v.lvl >= 10 ? 100 : v.xp / xpNeeded(v.lvl) * 100}%;background:#3d7bf2"></i></span></div>`; }).join("")}</div>`;
    }
    if (tab === "job") {
      const sh = shiftFor(s.c, L);
      const off = L.lastShift?.[hid] >= nextShiftDay(s) && L.dayOff;
      const skip = sh ? `<button class="tool" data-act="dayoff" ${off ? "disabled" : ""}>${off ? "Day off set ✓" : "Take a day off"}</button>` : "";
      if (goesToSchool(s.c)) {
        const sc = L.school || { perf: 55 };
        return `<div class="job"><div><b>🎒 School</b> · weekdays ${fmtHour(sh.start)}–${fmtHour(sh.end)}</div>
          <div class="relbar"><span>Grade: <b>${gradeOf(sc.perf)}</b></span><span class="meter"><i style="width:${sc.perf}%;background:#a66cff"></i></span></div>
          <div class="jrow"><span>${sc.homework ? "Homework done ✓" : "📝 Homework not done yet (computer or table)"}</span>${skip}</div></div>`;
      }
      if (!L.job) return `<div class="job"><div>No job yet. Get one to earn money and promotions.</div><div class="jrow"><span></span><button class="tool" data-act="findjob">💼 Find a job</button></div></div>`;
      const k = CAREERS[L.job.track];
      return `<div class="job"><div><b>${k.icon} ${k.levels[L.job.level]}</b> · ${k.label}, level ${L.job.level + 1}/5</div>
        <div><small>Weekdays ${fmtHour(k.start)}–${fmtHour(k.end)} · $${PAY[L.job.level]}/hr · helps: ${SKILLS[k.skill].label}, good moods</small></div>
        <div class="relbar"><span>Performance</span><span class="meter"><i style="width:${L.job.perf}%;background:#2ecc71"></i></span></div>
        <div class="jrow">${skip}<button class="tool" data-act="quit">Quit</button></div></div>`;
    }
    // people
    const rows = CHARACTERS.filter(c => c.id !== s.id).map(c => ({ c, v: state.rel[`${s.id}|${c.id}`] ?? 0 })).sort((a, b) => b.v - a.v);
    return `<div class="rels">${rows.map(({ c, v }) => `<button class="rel" data-act="rel" data-id="${c.id}"><span>${c.name}${isCouple(s.id, c.id) ? " 💕" : ""}</span><small>${relLabel(s.id, c.id)} · ${friendLabel(v)}</small><span class="meter"><i style="width:${v}%;background:#2ecc71"></i></span></button>`).join("")}</div>`;
  }
  function updatePanel() {
    fundsEl.textContent = money(state.funds[hid]);
    if (mode === "build") return;
    const s = selected;
    if (!s) { panel.querySelector(".pname").textContent = "Nobody's home"; panel.querySelector(".pstatus").textContent = "Tap the 📱 phone to call someone over."; return; }
    panel.querySelector(".pname").textContent = s.c.name + (s.visitor ? " (visiting)" : "");
    const t = s.task, e = EMOTIONS[s.em.emotion];
    const status = s.life.shift ? `${s.life.shift.kind === "school" ? "At school" : "At work"} · back around ${fmtHour(s.life.shift.back)}`
      : !t ? "Free time" : t.type === "walk" ? (t.shift ? "Heading out" : "Walking") : t.type === "social"
      ? `Going to ${SOCIALS[t.social].label.replace(/^[^A-Za-z]+/, "").toLowerCase()} with ${simById[t.target]?.c.name || "someone"}`
      : t.phase === "walk" ? `Heading to the ${info(objIndex[t.obj] || { type: "plant" }).label.toLowerCase()}` : ACTIONS[t.action].verb;
    panel.querySelector(".pface").style.setProperty("--ec", e.color);
    fam.querySelectorAll("button").forEach(b => { const x = simById[b.dataset.id]; if (x) b.style.setProperty("--ec", EMOTIONS[x.em.emotion].color); });
    panel.querySelector(".pstatus").innerHTML = `<span class="epill" style="--ec:${e.color}">${e.icon} ${emotionText(s.em)}</span> ${status}`;
    // action queue: what they're doing now, then what's lined up. Tap one to cancel it.
    const q = s.life.shift ? [] : [t, ...s.queue].filter(Boolean);
    setHTML(panel.querySelector(".queue"), q.map((x, i) => `<button class="qchip${i === 0 ? " now" : ""}${x.auto ? " auto" : ""}" data-q="${i}" aria-label="Cancel">${taskIcon(x)}<i>✕</i></button>`).join(""));
    const body = panel.querySelector(".tabbody");
    setHTML(body, tabHTML(s));
    if (tab === "needs") for (const [n, v] of Object.entries(s.needs)) {
      const i = body.querySelector(`.need[data-n="${n}"] i`); if (!i) continue;
      i.style.width = `${v}%`; i.style.background = v >= 60 ? "#2ecc71" : v >= 30 ? "#f1c40f" : "#e74c3c";
    }
  }

  function focusOn(s) { cam.zoom = Math.max(cam.zoom, 2); setFollow(true); placeCamera(); }
  function persist() { for (const s of sims) saved.pos[s.id] = { x: s.x, y: s.y }; save(state); }
  function leave() { persist(); running = false; stopMusic(); app.classList.remove("play3d"); ro.disconnect(); renderer.setAnimationLoop(null); renderer.dispose(); onExit(); }
  document.addEventListener("visibilitychange", () => { if (document.hidden && running) persist(); });

  drawObjects();
  syncSims();
  setSpeed(1);
  setFollow(true);
  music("live", { holiday: DECEMBER });
  // first time playing: a few quick tips
  let tipsSeen = false; try { tipsSeen = localStorage.getItem("kfam-tips") === "1"; } catch (e) {}
  if (!tipsSeen) {
    ["👆 Tap a person or a thing to see what you can do", "🤏 Pinch to zoom, twist to turn, drag to look around", "📱 Phone: invite people, order pizza, throw a party", "🎯 lost them? Tap their face on the left"]
      .forEach((t, i) => setTimeout(() => running && toast(t), 1200 + i * 4600));
    try { localStorage.setItem("kfam-tips", "1"); } catch (e) {}
  }
  if (selected) { const w = toW(selected.x, selected.y); cam.target.set(w.x, 0, w.z); }
  resize();
  if (location.hash.includes("debug")) window.__house = { get sims() { return sims; }, get simById() { return simById; }, get selected() { return selected; }, roomAt, doors, cam, camera, placeCamera, objIndex: () => objIndex, objGroup, toW, saved, state, order, command, setSpeed, step, renderPanel, setTab: t => { tab = t; renderPanel(); } };
  renderer.setAnimationLoop(() => {
    if (!running) return;
    const now = performance.now(), dt = Math.min(0.1, (now - lastFrame) / 1000);
    lastFrame = now;
    if (speed > 0) step(dt);
    render(now);
    if (now - lastSave > 5000) { persist(); lastSave = now; }
  });
}
