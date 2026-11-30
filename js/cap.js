// Create-a-Person: change someone's look on a turning 3D model, grouped like a modern life-sim creator.
import * as THREE from "../vendor/three.module.min.js";
import { RoomEnvironment } from "../vendor/RoomEnvironment.js";
import { OPTIONS, LABELS, OPTION_TEXT, COLOR_KEYS, LOOK_DEFAULTS } from "./avatar.js";
import { buildPerson, animatePerson, setMood } from "./models.js";
import { sfx } from "./sound.js";

const GROUPS = [
  ["Body", "🧍🏾", ["skin", "body", "height"]],
  ["Hair", "💇🏾", ["hair", "hairColor"]],
  ["Face", "🙂", ["facial", "glasses", "earrings"]],
  ["Outfit", "👕", ["top", "shirt", "pants", "shoes"]],
];
const el = html => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const nice = v => OPTION_TEXT[v] || (v === "none" ? "None" : v[0].toUpperCase() + v.slice(1));

// c = character, look = starting look, onDone(look | null)
export function openCreator(app, c, look, onDone) {
  look = { ...LOOK_DEFAULTS, ...look };
  const adult = c.age === "adult" || c.age === "elder";
  let group = 0, running = true;
  app.innerHTML = "";
  app.classList.add("cap-mode");
  const root = el(`<div class="cap">
    <div class="cap-stage"><canvas></canvas>
      <div class="cap-top"><button class="back glass" aria-label="Cancel">‹</button><div class="cap-name glass">${c.name}</div><button class="save-cap">Save</button></div>
      <div class="cap-hint">Drag to turn</div>
      <button class="glass round cap-dice" aria-label="Shuffle outfit">🎲</button>
    </div>
    <div class="cap-panel glass"><div class="cap-tabs">${GROUPS.map(([n, i], k) => `<button data-g="${k}">${i}<span>${n}</span></button>`).join("")}</div><div class="cap-opts"></div></div>
  </div>`);
  app.append(root);
  const canvas = root.querySelector("canvas"), stage = root.querySelector(".cap-stage"), opts = root.querySelector(".cap-opts");

  // ---- 3D preview ----
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
  scene.add(new THREE.HemisphereLight("#ffffff", "#c9b8a6", 0.7));
  const key = new THREE.DirectionalLight("#fff3e0", 2.2); key.position.set(2, 5, 4); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -2, right: 2, top: 3, bottom: -1 }); scene.add(key);
  const rim = new THREE.DirectionalLight("#cfe3ff", 1.1); rim.position.set(-3, 3, -3); scene.add(rim);
  const plat = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.8, 0.08, 48), new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.35 }));
  plat.position.y = -0.04; plat.receiveShadow = true; scene.add(plat);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.015, 8, 64), new THREE.MeshBasicMaterial({ color: "#3d7bf2" }));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.005; scene.add(ring);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  const view = { y: 1.0, dist: 4.2 }, goal = { y: 1.0, dist: 4.2 };
  let person = null, turn = 0.35, spin = 0;
  function rebuild() {
    if (person) scene.remove(person);
    person = buildPerson(look, { age: c.age, years: c.years });
    person.traverse(o => { if (o.isMesh) o.castShadow = true; });
    setMood(person, "happy");
    scene.add(person);
  }
  function frame() {
    // Hair and Face zoom in on the head; Body and Outfit show everyone head to toe
    const h = person ? new THREE.Box3().setFromObject(person).max.y : 1.8;
    if (group === 1 || group === 2) { goal.y = h - 0.32; goal.dist = 2.3; } else { goal.y = h * 0.5 - 0.05; goal.dist = 1.2 + h * 2.3; }
  }
  function resize() {
    const r = stage.getBoundingClientRect();
    renderer.setSize(r.width, r.height, false); camera.aspect = r.width / Math.max(1, r.height); camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(resize); ro.observe(stage);
  let drag = null;
  canvas.addEventListener("pointerdown", e => { drag = { x: e.clientX, t: turn }; canvas.setPointerCapture(e.pointerId); root.querySelector(".cap-hint").classList.add("gone"); });
  canvas.addEventListener("pointermove", e => { if (drag) { turn = drag.t + (e.clientX - drag.x) * 0.012; spin = 0; } });
  canvas.addEventListener("pointerup", () => drag = null);
  canvas.addEventListener("pointercancel", () => drag = null);
  const t0 = performance.now(); let last = t0;
  renderer.setAnimationLoop(() => {
    if (!running) return;
    const now = performance.now(), t = (now - t0) / 1000, k = 1 - Math.exp(-Math.min(0.5, (now - last) / 1000) * 7); last = now;
    view.y += (goal.y - view.y) * k; view.dist += (goal.dist - view.dist) * k;
    if (spin) { turn += spin; spin *= 0.94; if (Math.abs(spin) < 0.001) spin = 0; }
    camera.position.set(0, view.y + 0.15, view.dist); camera.lookAt(0, view.y, 0);
    if (person) { person.rotation.y = turn; animatePerson(person, "idle", t); }
    renderer.render(scene, camera);
  });

  // ---- options ----
  function drawOpts() {
    root.querySelectorAll(".cap-tabs button").forEach(b => b.classList.toggle("on", +b.dataset.g === group));
    opts.innerHTML = "";
    for (const k of GROUPS[group][2]) {
      if (k === "facial" && !adult) continue;
      const row = el(`<div class="cap-row"><label>${LABELS[k]}</label><div class="cap-choices"></div></div>`);
      const box = row.querySelector(".cap-choices");
      OPTIONS[k].forEach((val, i) => {
        const v = COLOR_KEYS.has(k) ? i : val;
        const b = el(COLOR_KEYS.has(k) ? `<button class="swatch" style="background:${val}" aria-label="${LABELS[k]} ${i + 1}"></button>` : `<button class="pill">${nice(val)}</button>`);
        if (look[k] === v) b.classList.add("on");
        b.onclick = () => { sfx("pick"); look[k] = v; box.querySelectorAll("button").forEach(x => x.classList.remove("on")); b.classList.add("on"); rebuild(); frame(); spin = 0.06; };
        box.append(b);
      });
      opts.append(row);
    }
  }
  root.querySelectorAll(".cap-tabs button").forEach(b => b.onclick = () => { group = +b.dataset.g; drawOpts(); frame(); });
  root.querySelector(".cap-dice").onclick = () => {
    sfx("present");
    const r = k => Math.floor(Math.random() * OPTIONS[k].length);
    look.top = OPTIONS.top[r("top")]; look.shirt = r("shirt"); look.pants = r("pants"); look.shoes = r("shoes");
    rebuild(); frame(); spin = 0.12; group = 3; drawOpts();
  };
  const close = result => { running = false; ro.disconnect(); renderer.setAnimationLoop(null); renderer.dispose(); pmrem.dispose(); app.classList.remove("cap-mode"); onDone(result); };
  root.querySelector(".back").onclick = () => close(null);
  root.querySelector(".save-cap").onclick = () => close(look);

  rebuild(); drawOpts(); resize(); frame(); view.y = goal.y; view.dist = goal.dist;
}
