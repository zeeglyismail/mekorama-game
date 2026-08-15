/* ============================================================
   StepBot — orchestrator.
   Levels live in a separate "levels" service and arrive as JSON
   (/api/levels/<id>.json). The engine services below never change
   when a level is added:
     js/grid.js  — world contract: heights, movement rules, pathfinding
     js/world.js — renders the grid + declarative entities
     js/robot.js — the rigged character
     js/sfx.js   — sound
   ============================================================ */

import * as THREE from "three";
import { sfx } from "./js/sfx.js";
import { Grid } from "./js/grid.js";
import { buildWorld } from "./js/world.js";
import { buildRobot } from "./js/robot.js";

const LEVEL_ID = new URLSearchParams(location.search).get("level") || "1";

async function loadLevel(id) {
  const res = await fetch(`api/levels/${id}.json`);
  if (!res.ok) throw new Error(`level service returned ${res.status}`);
  return res.json();
}

let data;
try {
  data = await loadLevel(LEVEL_ID);
} catch (err) {
  document.querySelector(".hud p").textContent = `Could not load level ${LEVEL_ID} — is the levels service up? (${err.message})`;
  throw err;
}
document.querySelector(".hud p").textContent = `Level ${LEVEL_ID} — ${data.name}`;

const grid = new Grid(data);
const START = grid.start;
const GOAL = grid.goal;

// ---------- Renderer / scene ----------
const app = document.getElementById("app");
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(0x000000, 0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.outputColorSpace = THREE.SRGBColorSpace;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();

// In-canvas sky gradient (matches the page CSS). The water's refraction
// pass samples the scene render — a DOM-only background would refract black.
{
  const cv = document.createElement("canvas");
  cv.width = 2; cv.height = 512;
  const g = cv.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, "#b8dce8");
  grad.addColorStop(0.55, "#dff0ee");
  grad.addColorStop(1, "#f4f7ef");
  g.fillStyle = grad;
  g.fillRect(0, 0, 2, 512);
  const bg = new THREE.CanvasTexture(cv);
  bg.colorSpace = THREE.SRGBColorSpace;
  scene.background = bg;
}

const CENTER = new THREE.Vector3(grid.size / 2 - 0.5, 2.6, grid.size / 2 - 0.5);
let azimuth = Math.PI * 0.25;
let polar = Math.atan(Math.SQRT2); // drag up/down orbits the whole world
let viewSize = grid.size * 0.8;

const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
function updateCamera() {
  const aspect = innerWidth / innerHeight;
  camera.left = -viewSize * aspect;
  camera.right = viewSize * aspect;
  camera.top = viewSize;
  camera.bottom = -viewSize;
  const r = grid.size * 3.5;
  camera.position.set(
    CENTER.x + r * Math.sin(polar) * Math.sin(azimuth),
    CENTER.y + r * Math.cos(polar),
    CENTER.z + r * Math.sin(polar) * Math.cos(azimuth)
  );
  camera.lookAt(CENTER);
  camera.updateProjectionMatrix();
}
function onResize() {
  renderer.setSize(innerWidth, innerHeight);
  updateCamera();
}
addEventListener("resize", onResize);

scene.add(new THREE.HemisphereLight(0xbfdcff, 0xd8cbb0, 0.9));
const sun = new THREE.DirectionalLight(0xfff0d8, 2.0);
sun.position.set(11, 18, 6);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
const sr = grid.size * 1.4;
sun.shadow.camera.left = -sr; sun.shadow.camera.right = sr;
sun.shadow.camera.top = sr; sun.shadow.camera.bottom = -sr;
sun.shadow.bias = -0.0002;
sun.shadow.normalBias = 0.02;
scene.add(sun);
const fill = new THREE.DirectionalLight(0xcfe4ff, 0.35);
fill.position.set(-6, 8, -9);
scene.add(fill);

// ---------- World + robot ----------
const clickTargets = [];
const { star, water, spinners } = buildWorld(scene, grid, data, clickTargets);

const marker = new THREE.Mesh(
  new THREE.RingGeometry(0.28, 0.36, 32),
  new THREE.MeshBasicMaterial({ color: 0xff8c42, transparent: true, opacity: 0, side: THREE.DoubleSide })
);
marker.rotation.x = -Math.PI / 2;
marker.renderOrder = 3;
scene.add(marker);
let markerT = 1;

const { group: robot, joints } = buildRobot();
scene.add(robot);

// soft contact shadow that follows him — grounds the character visually
const blob = (() => {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 128;
  const g = cv.getContext("2d");
  const grad = g.createRadialGradient(64, 64, 6, 64, 64, 62);
  grad.addColorStop(0, "rgba(20,30,35,0.55)");
  grad.addColorStop(0.7, "rgba(20,30,35,0.22)");
  grad.addColorStop(1, "rgba(20,30,35,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(cv);
  const m = new THREE.Mesh(
    new THREE.CircleGeometry(0.36, 24),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false })
  );
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 1;
  scene.add(m);
  return m;
})();
let shadowY = grid.standY(START.x, START.z);

// the eye glances at random spots while he stands around
const gaze = { x: 0, y: 0, next: 0 };
let winAt = -1;

// ---------- Walk controller (velocity-based, re-routable) ----------
const VMAX = 2.4;   // cells/s cruise
const ACCEL = 6;    // cells/s^2 spin-up
const DECEL = 2.4;  // cells/s^2 — long human glide-down to a stop
const VMIN = 0.1;   // creep speed at the very end of the brake

const state = { cell: { ...START }, won: false, targetRot: Math.PI };
let walk = null; // { nodes:[{pos,cell}], cum:[], total, s, v, seg }
let strideS = 0;

robot.position.set(START.x, grid.standY(START.x, START.z), START.z);
robot.rotation.y = Math.PI;

const nodeFor = (cell) => ({
  pos: new THREE.Vector3(cell.x, grid.standY(cell.x, cell.z), cell.z),
  cell: { x: cell.x, z: cell.z },
});

function buildWalk(cells, keepV) {
  const nodes = [
    { pos: robot.position.clone(), cell: { ...state.cell } },
    ...cells.map(nodeFor),
  ];
  const cum = [0];
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1].pos, b = nodes[i].pos;
    cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.z - a.z));
  }
  walk = { nodes, cum, total: cum[cum.length - 1], s: 0, v: keepV && walk ? walk.v : 0, seg: 0 };
  if (walk.total < 1e-4) walk = null;
}

function goTo(target) {
  const tc = grid.cellAt(target.x, target.z);
  if (!tc || tc.blocked || state.won) return false;
  if (walk) {
    // re-route mid-stride from the node we're currently heading to — no snap
    const upcoming = walk.nodes[Math.min(walk.seg + 1, walk.nodes.length - 1)];
    const path = grid.findPath(upcoming.cell, target);
    if (!path) return false;
    state.cell = { ...upcoming.cell };
    buildWalk(path, true); // keep momentum
  } else {
    const path = grid.findPath(state.cell, target);
    if (!path || path.length < 2) return false;
    buildWalk(path.slice(1), false);
  }
  return true;
}

// ---------- Input ----------
const raycaster = new THREE.Raycaster();
const pointer = { down: false, moved: false, x: 0, y: 0 };

renderer.domElement.addEventListener("pointerdown", (e) => {
  sfx.ambient(); // browsers allow audio only after a gesture — start the
                 // flowing-water + wind loop on the first interaction
  pointer.down = true;
  pointer.moved = false;
  pointer.x = e.clientX;
  pointer.y = e.clientY;
});

addEventListener("pointermove", (e) => {
  if (!pointer.down) return;
  const dx = e.clientX - pointer.x;
  const dy = e.clientY - pointer.y;
  if (!pointer.moved && Math.hypot(dx, dy) < 6) return;
  pointer.moved = true;
  azimuth -= dx * 0.008;
  // full vertical orbit: swing high over the top or right under the world
  polar = Math.min(Math.PI - 0.12, Math.max(0.12, polar - dy * 0.006));
  pointer.x = e.clientX;
  pointer.y = e.clientY;
  updateCamera();
});

addEventListener("pointerup", (e) => {
  if (!pointer.down) return;
  pointer.down = false;
  if (pointer.moved || state.won) return;
  const ndc = new THREE.Vector2(
    (e.clientX / innerWidth) * 2 - 1,
    -(e.clientY / innerHeight) * 2 + 1
  );
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(clickTargets, false);
  if (!hits.length) return;
  const hit = hits[0];
  const clamp = (v) => Math.max(0, Math.min(grid.size - 1, Math.round(v)));
  const { x, z } = hit.object.userData.water
    ? { x: clamp(hit.point.x), z: clamp(hit.point.z) } // water volume → floor cell
    : hit.object.userData.cell;
  if (goTo({ x, z })) {
    sfx.tap();
    // in water, float the marker ring on the surface instead of the floor
    const submerged = grid.water && grid.inWater(x, z) && grid.standY(x, z) < grid.water.top;
    marker.position.set(x, submerged ? grid.water.top + 0.02 : grid.standY(x, z) + 0.03, z);
    markerT = 0;
  }
});

addEventListener("wheel", (e) => {
  viewSize = Math.min(grid.size * 1.4, Math.max(3.5, viewSize + e.deltaY * 0.005));
  updateCamera();
}, { passive: true });

function resetGame() {
  walk = null;
  state.cell = { ...START };
  state.won = false;
  state.targetRot = Math.PI;
  strideS = 0;
  robot.position.set(START.x, grid.standY(START.x, START.z), START.z);
  robot.rotation.y = Math.PI;
  winAt = -1;
  document.getElementById("win").style.display = "none";
}
document.getElementById("replay").addEventListener("click", resetGame);

// ---------- Animation ----------
const clock = new THREE.Clock();
let lastStepIdx = 0;

function lerpAngle(a, b, t) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

const smoothstep = (k) => k * k * (3 - 2 * k);

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;

  if (markerT < 1) {
    markerT = Math.min(1, markerT + dt * 2.5);
    marker.scale.setScalar(0.6 + markerT * 0.8);
    marker.material.opacity = 0.55 * (1 - markerT);
  } else marker.material.opacity = 0;

  if (star) {
    star.rotation.y += dt * (state.won ? 6 : 1.2);
    star.position.y = grid.standY(GOAL.x, GOAL.z) + 0.65 + Math.sin(t * 2) * 0.05;
  }

  if (water) {
    // drift the side-face ripple, and roll real 3D waves across the surface
    water.volume.material.normalMap.offset.set(t * 0.045, t * 0.028);
    const pos = water.surface.geometry.attributes.position;
    const base = water.basePositions;
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3], y = base[i * 3 + 1];
      pos.setZ(i,
        Math.sin(x * 1.8 + t * 1.4) * 0.028 +
        Math.sin(y * 2.2 - t * 1.1) * 0.024 +
        Math.sin((x + y) * 1.1 + t * 0.7) * 0.018
      );
    }
    pos.needsUpdate = true;
    water.surface.geometry.computeVertexNormals();
  }

  // windmill spins with gusty wind speed
  for (const s of spinners) s.rotation.z += dt * (1.4 + Math.sin(t * 0.23) * 0.6);

  if (walk) {
    // ramp up, cruise, brake so remaining distance is exactly enough
    const remaining = walk.total - walk.s;
    walk.v = Math.min(walk.v + ACCEL * dt, VMAX, Math.max(VMIN, Math.sqrt(2 * DECEL * remaining)));
    walk.s = Math.min(walk.s + walk.v * dt, walk.total);
    strideS += walk.v * dt;

    while (walk.seg < walk.nodes.length - 2 && walk.cum[walk.seg + 1] <= walk.s) walk.seg++;
    const i = walk.seg;
    const segLen = walk.cum[i + 1] - walk.cum[i];
    const k = segLen > 1e-6 ? (walk.s - walk.cum[i]) / segLen : 1;
    const a = walk.nodes[i].pos, b = walk.nodes[i + 1].pos;
    robot.position.lerpVectors(a, b, k);
    const dy = b.y - a.y;
    shadowY = robot.position.y; // ground height, before any hop arc
    if (dy !== 0) {
      // climbing/descending: ease the rise and arc over the step edge
      shadowY = a.y + dy * smoothstep(k);
      robot.position.y = shadowY + Math.sin(k * Math.PI) * 0.07;
    }
    if (Math.hypot(b.x - a.x, b.z - a.z) > 1e-4)
      state.targetRot = Math.atan2(b.x - a.x, b.z - a.z);

    // gait: limbs swing from ground distance — stride shrinks as he slows
    const phase = strideS * Math.PI * 2 * 1.6;
    const amp = Math.min(1, walk.v / VMAX + 0.25);
    joints.legL.rotation.x = Math.sin(phase) * 0.7 * amp;
    joints.legR.rotation.x = -Math.sin(phase) * 0.7 * amp;
    joints.armL.rotation.x = -Math.sin(phase) * 0.5 * amp;
    joints.armR.rotation.x = Math.sin(phase) * 0.5 * amp;
    joints.bodyGroup.position.y = Math.abs(Math.sin(phase)) * 0.04 * amp;
    joints.bodyGroup.rotation.z = Math.sin(phase) * 0.05 * amp;
    joints.bodyGroup.rotation.x = 0.05 * amp;

    // footstep sounds from distance walked — splashes while in the water
    const stepIdx = Math.floor(phase / Math.PI);
    if (stepIdx !== lastStepIdx) {
      lastStepIdx = stepIdx;
      const submerged = grid.water &&
        grid.inWater(Math.round(robot.position.x), Math.round(robot.position.z)) &&
        robot.position.y < grid.water.top - 0.05;
      sfx.step(submerged);
    }

    if (walk.s >= walk.total - 1e-4) {
      const last = walk.nodes[walk.nodes.length - 1];
      robot.position.copy(last.pos);
      state.cell = { ...last.cell };
      walk = null;
      if (state.cell.x === GOAL.x && state.cell.z === GOAL.z) {
        state.won = true;
        sfx.win();
        winAt = t; // celebration hops handled below
        document.getElementById("win").style.display = "flex";
      }
    }
  } else {
    // idle: settle limbs, breathe, sway a little — he's never a statue
    for (const j of [joints.legL, joints.legR, joints.armL, joints.armR])
      j.rotation.x *= 0.85;
    joints.bodyGroup.rotation.x *= 0.85;
    joints.bodyGroup.position.y = Math.sin(t * 2.1) * 0.014 + 0.014;
    joints.bodyGroup.rotation.z = Math.sin(t * 1.3) * 0.018;
    robot.position.y = grid.standY(state.cell.x, state.cell.z);
    shadowY = robot.position.y;
    // victory: a couple of decaying hops
    if (winAt >= 0) {
      const dtw = t - winAt;
      if (dtw < 1.2)
        robot.position.y += Math.abs(Math.sin(dtw * Math.PI * 3.3)) * 0.13 * (1 - dtw / 1.2);
    }
  }

  // the wandering eye: random glances while standing, locked ahead while walking
  if (t > gaze.next) {
    gaze.next = t + 1.2 + Math.random() * 2.2;
    gaze.x = (Math.random() * 2 - 1) * 0.05;
    gaze.y = (Math.random() * 2 - 1) * 0.03;
  }
  const ex = walk ? 0 : gaze.x, ey = walk ? 0 : gaze.y;
  joints.eye.position.x += (ex - joints.eye.position.x) * Math.min(1, dt * 6);
  joints.eye.position.y += (0.01 + ey - joints.eye.position.y) * Math.min(1, dt * 6);
  joints.headGroup.rotation.y += ((walk ? 0 : gaze.x * 3.5) - joints.headGroup.rotation.y) * Math.min(1, dt * 4);

  robot.rotation.y = lerpAngle(robot.rotation.y, state.targetRot, Math.min(1, dt * 10));

  // contact shadow tracks his feet; lifts shrink and fade it
  blob.position.set(robot.position.x, shadowY + 0.02, robot.position.z);
  const lift = Math.max(0, robot.position.y - shadowY);
  blob.scale.setScalar(Math.max(0.55, 1 - lift * 0.9));
  blob.material.opacity = Math.max(0.35, 1 - lift * 1.6);

  renderer.render(scene, camera);
}

onResize();
animate();

// Debug/test handle (harmless in production)
window.__stepbot = {
  state, goTo, START, GOAL,
  findPath: (a, b) => grid.findPath(a, b),
  canStep: (ax, az, bx, bz) => grid.canStep(ax, az, bx, bz),
  get walking() { return !!walk; },
};
