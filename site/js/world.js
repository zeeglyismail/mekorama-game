/* World service: renders a Grid into meshes — terrain blocks, stairs,
   water, platforms, and declarative entities (house, star).
   All textures are drawn procedurally on canvases — no external assets. */

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

// ---------- procedural textures ----------
function makeTex(draw, size = 128) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = size;
  draw(cv.getContext("2d"), size);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

const rnd = (a, b) => a + Math.random() * (b - a);

const dirtTex = () => makeTex((g, s) => {
  // tan cobble courses with mortar lines
  g.fillStyle = "#c99b6b";
  g.fillRect(0, 0, s, s);
  const rows = 4, cols = 3;
  const rh = s / rows;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (s / cols / 2);
    for (let c = -1; c < cols + 1; c++) {
      const x = c * (s / cols) + off, y = r * rh;
      g.fillStyle = `hsl(28, ${rnd(38, 48)}%, ${rnd(56, 64)}%)`;
      g.fillRect(x + 2, y + 2, s / cols - 4, rh - 4);
    }
  }
  g.strokeStyle = "rgba(120,85,50,0.5)";
  g.lineWidth = 5;
  g.strokeRect(0, 0, s, s);
});

const grassTex = () => makeTex((g, s) => {
  g.fillStyle = "#5cb04a";
  g.fillRect(0, 0, s, s);
  // leafy blobs in a few greens
  const tones = ["#6fc75c", "#4d9e3e", "#7ed168", "#57aa46"];
  for (let i = 0; i < 90; i++) {
    g.fillStyle = tones[i % tones.length];
    const x = Math.random() * s, y = Math.random() * s;
    g.beginPath();
    g.ellipse(x, y, rnd(4, 9), rnd(3, 6), Math.random() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = "rgba(40,90,30,0.45)";
  g.lineWidth = 5;
  g.strokeRect(0, 0, s, s);
});

const stoneTex = () => makeTex((g, s) => {
  g.fillStyle = "#aeb2b8";
  g.fillRect(0, 0, s, s);
  const img = g.getImageData(0, 0, s, s);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = rnd(-10, 10);
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  g.strokeStyle = "rgba(70,75,85,0.4)";
  g.lineWidth = 5;
  g.strokeRect(0, 0, s, s);
});

const metalTex = () => makeTex((g, s) => {
  // 2x2 riveted panels with a soft sheen
  for (let px = 0; px < 2; px++) {
    for (let py = 0; py < 2; py++) {
      const x = px * s / 2, y = py * s / 2;
      const grad = g.createLinearGradient(x, y, x + s / 2, y + s / 2);
      grad.addColorStop(0, "#d3d8df");
      grad.addColorStop(0.5, "#bfc5cd");
      grad.addColorStop(1, "#cdd2d9");
      g.fillStyle = grad;
      g.fillRect(x, y, s / 2, s / 2);
      g.strokeStyle = "rgba(130,138,148,0.8)";
      g.lineWidth = 3;
      g.strokeRect(x + 1.5, y + 1.5, s / 2 - 3, s / 2 - 3);
    }
  }
  g.strokeStyle = "rgba(100,108,118,0.9)";
  g.lineWidth = 4;
  g.strokeRect(0, 0, s, s);
});

const brickTex = () => makeTex((g, s) => {
  g.fillStyle = "#9aa0a6"; // mortar
  g.fillRect(0, 0, s, s);
  const rows = 4;
  const rh = s / rows;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (s / 4);
    for (let c = -1; c < 3; c++) {
      g.fillStyle = `hsl(8, ${rnd(48, 58)}%, ${rnd(42, 50)}%)`;
      g.fillRect(c * (s / 2) + off + 3, r * rh + 3, s / 2 - 6, rh - 6);
    }
  }
});

const tileTex = () => makeTex((g, s) => {
  // cream plate with inset square and corner rivets
  g.fillStyle = "#d6c3a0";
  g.fillRect(0, 0, s, s);
  g.fillStyle = "#e4d5b6";
  const m = 14;
  g.beginPath();
  g.roundRect(m, m, s - 2 * m, s - 2 * m, 18);
  g.fill();
  g.strokeStyle = "rgba(150,125,90,0.7)";
  g.lineWidth = 3;
  g.stroke();
  g.fillStyle = "#a8916c";
  for (const [x, y] of [[8, 8], [s - 8, 8], [8, s - 8], [s - 8, s - 8]]) {
    g.beginPath();
    g.arc(x, y, 4, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = "rgba(150,125,90,0.8)";
  g.lineWidth = 4;
  g.strokeRect(0, 0, s, s);
});

const slatTex = () => makeTex((g, s) => {
  // dark doorway with horizontal slats
  g.fillStyle = "#241f1b";
  g.fillRect(0, 0, s, s);
  for (let y = 10; y < s; y += 22) {
    g.fillStyle = "#4d4237";
    g.fillRect(6, y, s - 12, 9);
    g.fillStyle = "rgba(255,255,255,0.08)";
    g.fillRect(6, y, s - 12, 2);
  }
});

const jitter = (x, z, i) => Math.abs(Math.sin(x * 12.7 + z * 3.1 + i * 7.3)) * 0.10;

// Seamlessly tiling ripple normal map for the water surface
function waterNormalTex() {
  const s = 128;
  const H = (x, y) =>
    Math.sin((2 * Math.PI * 3 * x) / s) +
    Math.sin((2 * Math.PI * 2 * y) / s) +
    Math.sin((2 * Math.PI * 4 * (x + y)) / s) * 0.6 +
    Math.sin((2 * Math.PI * 5 * (x - y)) / s) * 0.4;
  const cv = document.createElement("canvas");
  cv.width = cv.height = s;
  const g = cv.getContext("2d");
  const img = g.createImageData(s, s);
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const dx = H(x + 1, y) - H(x - 1, y);
      const dy = H(x, y + 1) - H(x, y - 1);
      const i = (y * s + x) * 4;
      img.data[i] = 128 + dx * 28;
      img.data[i + 1] = 128 + dy * 28;
      img.data[i + 2] = 255;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

function gableGeometry(w, h, d) {
  // plain triangular prism that fills the roof volume (end caps visible)
  const p = [
    [-w/2,0,0],[w/2,0,0],[0,h,0],
    [-w/2,0,d],[0,h,d],[w/2,0,d],
    [-w/2,0,0],[0,h,0],[0,h,d], [-w/2,0,0],[0,h,d],[-w/2,0,d],
    [w/2,0,0],[w/2,0,d],[0,h,d], [w/2,0,0],[0,h,d],[0,h,0],
    [-w/2,0,0],[-w/2,0,d],[w/2,0,d], [-w/2,0,0],[w/2,0,d],[w/2,0,0],
  ];
  const pos = new Float32Array(p.flat());
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.translate(0, 0, -d / 2);
  geo.computeVertexNormals();
  return geo;
}

const stairRotation = { "+x": 0, "-x": Math.PI, "+z": -Math.PI / 2, "-z": Math.PI / 2 };

// ---------- build ----------
export function buildWorld(scene, grid, data, clickTargets) {
  const tex = {
    dirt: dirtTex(), grass: grassTex(), stone: stoneTex(),
    metal: metalTex(), brick: brickTex(), tile: tileTex(),
  };
  const roundedCube = new RoundedBoxGeometry(1, 1, 1, 3, 0.06);

  function blockMaterial(type, x, z, i) {
    const shade = 0.98 - jitter(x, z, i) * 0.5;
    return new THREE.MeshStandardMaterial({
      map: tex[type] || tex.stone,
      color: new THREE.Color(shade, shade, shade),
      roughness: type === "metal" ? 0.5 : type === "tile" ? 0.55 : 0.9,
      metalness: type === "metal" ? 0.3 : 0,
    });
  }

  const blockGroup = new THREE.Group();
  scene.add(blockGroup);

  function addBlock(geo, mat, x, y, z, cellRef) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.cell = cellRef;
    blockGroup.add(mesh);
    clickTargets.push(mesh);
    return mesh;
  }

  const pillarGeo = new THREE.CylinderGeometry(0.055, 0.055, 1, 8);
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x958c80, roughness: 0.6 });

  for (let x = 0; x < grid.size; x++) {
    for (let z = 0; z < grid.size; z++) {
      const cell = grid.cellAt(x, z);
      const ref = { x, z };
      for (let i = 0; i < cell.h; i++) {
        const isTop = i === cell.h - 1;
        if (cell.platform && i >= 2 && !isTop) continue; // open water under the slab
        const type = isTop ? cell.top : "dirt";
        if (isTop && cell.stair) {
          // staircase of small foot-sized steps ascending in local +x.
          // Each column overlaps its neighbor and sinks into the block
          // below, so no face is coplanar (no z-fight flicker).
          const STEPS = 4;
          const group = new THREE.Group();
          group.position.set(x, i + 0.5, z);
          group.rotation.y = stairRotation[cell.stair];
          const mat = blockMaterial(type, x, z, i);
          const w = 1 / STEPS;
          for (let s = 0; s < STEPS; s++) {
            const hgt = (s + 1) * (1 / STEPS);
            const m = new THREE.Mesh(
              new RoundedBoxGeometry(w + 0.02, hgt + 0.02, 1.02, 2, 0.02), mat);
            m.position.set(-0.5 + w * (s + 0.5), -0.5 + hgt / 2 - 0.01, 0);
            m.castShadow = true;
            m.receiveShadow = true;
            m.userData.cell = ref;
            group.add(m);
            clickTargets.push(m);
          }
          blockGroup.add(group);
        } else {
          addBlock(roundedCube, blockMaterial(type, x, z, i), x, i + 0.5, z, ref);
        }
      }
      if (cell.platform) {
        for (const [ox, oz] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) {
          const p = new THREE.Mesh(pillarGeo, pillarMat);
          p.position.set(x + ox, 2.5, z + oz);
          p.castShadow = true;
          blockGroup.add(p);
        }
      }
    }
  }

  // ---- water: glassy refractive volume + a real 3D wave surface ----
  let water = null;
  if (grid.water) {
    const [x0, z0, x1, z1] = grid.water.rect;
    const bottom = 2 - 0.5; // sink into the floor to avoid coplanar faces
    const sx = x1 - x0 + 1, sz = z1 - z0 + 1;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const surfaceY = grid.water.top - 0.04;
    const ripple = waterNormalTex();
    ripple.repeat.set(sx / 2.5, sz / 2.5);

    // body of the water — sides and depth tint
    const depth = surfaceY - bottom;
    const volume = new THREE.Mesh(
      new THREE.BoxGeometry(sx, depth, sz),
      new THREE.MeshPhysicalMaterial({
        color: 0xa5e8f2,
        transmission: 0.96,          // real glass-like refraction
        thickness: 1.6,
        ior: 1.33,
        roughness: 0.08,
        attenuationColor: new THREE.Color(0x1a9cc0),
        attenuationDistance: 2.2,    // deeper = more teal (depth cue)
        normalMap: ripple,
        normalScale: new THREE.Vector2(0.3, 0.3),
      })
    );
    volume.position.set(cx, bottom + depth / 2, cz);
    volume.userData.water = true; // click maps hit-point -> cell
    scene.add(volume);
    clickTargets.push(volume);

    // the surface — a subdivided sheet whose vertices ripple in 3D
    const surfGeo = new THREE.PlaneGeometry(sx, sz, 40, 40);
    const surface = new THREE.Mesh(
      surfGeo,
      new THREE.MeshPhysicalMaterial({
        color: 0xc4eef6,
        transmission: 0.9,
        thickness: 0.35,
        ior: 1.33,
        roughness: 0.05,
        clearcoat: 1,
        clearcoatRoughness: 0.15,
      })
    );
    surface.rotation.x = -Math.PI / 2;
    surface.position.set(cx, surfaceY, cz);
    surface.userData.water = true;
    scene.add(surface);
    clickTargets.push(surface);

    water = { volume, surface, basePositions: surfGeo.attributes.position.array.slice() };
  }

  // ---- entities ----
  let star = null;
  const spinners = [];

  const builders = {
    windmill(e) {
      const [x, z] = e.at;
      const baseY = grid.cellAt(x, z).h;
      const g = new THREE.Group();
      g.position.set(x, baseY, z);
      const cream = new THREE.MeshStandardMaterial({ color: 0xece6da, roughness: 0.6 });
      const dark = new THREE.MeshStandardMaterial({ color: 0x5c5650, roughness: 0.5 });
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.17, 2.1, 10), cream);
      tower.position.y = 1.05;
      tower.castShadow = true;
      const nacelle = new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.22, 0.32, 2, 0.05), dark);
      nacelle.position.y = 2.18;
      nacelle.castShadow = true;
      const rotor = new THREE.Group();
      rotor.position.set(0, 2.18, 0.22);
      const hub = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 10), cream);
      rotor.add(hub);
      for (let i = 0; i < 4; i++) {
        const blade = new THREE.Mesh(new RoundedBoxGeometry(0.07, 0.78, 0.03, 2, 0.015), cream);
        blade.position.y = 0; // pivot at hub; offset via group
        const arm = new THREE.Group();
        blade.position.y = 0.42;
        blade.castShadow = true;
        arm.add(blade);
        arm.rotation.z = (i * Math.PI) / 2;
        rotor.add(arm);
      }
      g.add(tower, nacelle, rotor);
      spinners.push(rotor);
      return g;
    },

    house(e) {
      const g = new THREE.Group();
      const metalMat = new THREE.MeshStandardMaterial({ map: tex.metal, roughness: 0.5, metalness: 0.3 });
      const brickMat = new THREE.MeshStandardMaterial({ map: tex.brick, roughness: 0.85 });
      const wallGeo = new RoundedBoxGeometry(1, 2, 1, 3, 0.04);
      const brickSet = new Set((e.brick || []).map(([x, z]) => x + "," + z));
      let baseTop = 4;
      for (const [x, z] of e.walls) {
        const m = new THREE.Mesh(wallGeo, brickSet.has(x + "," + z) ? brickMat : metalMat);
        baseTop = grid.cellAt(x, z).h;
        // sink 3cm into the ground block — coplanar faces z-fight when the camera moves
        m.position.set(x, baseTop + 1 - 0.03, z);
        m.castShadow = true;
        m.receiveShadow = true;
        g.add(m);
      }
      if (e.roof) {
        const { x, z, w, d, h } = e.roof;
        const roofBase = baseTop + 2 - 0.06;
        // plain prism fills the volume (visible gable ends)…
        const gable = new THREE.Mesh(gableGeometry(w - 0.12, h - 0.04, d - 0.1),
          new THREE.MeshStandardMaterial({ color: 0x8f979f, roughness: 0.55, metalness: 0.25 }));
        gable.position.set(x, roofBase, z);
        gable.castShadow = true;
        g.add(gable);
        // …and two textured panel slabs lie on the slopes
        const slope = Math.hypot(w / 2, h);
        const ang = Math.atan2(h, w / 2);
        for (const side of [-1, 1]) {
          const slab = new THREE.Mesh(
            new RoundedBoxGeometry(slope + 0.1, 0.09, d + 0.16, 2, 0.03), metalMat);
          slab.position.set(x + side * (w / 4), roofBase + h / 2 + 0.02, z);
          slab.rotation.z = -side * ang;
          slab.castShadow = true;
          g.add(slab);
        }
      }
      if (e.chimney) {
        const chimney = new THREE.Mesh(
          new THREE.CylinderGeometry(0.16, 0.16, 0.75, 12),
          new THREE.MeshStandardMaterial({ color: 0xdcdcdc, roughness: 0.45 })
        );
        chimney.position.set(e.chimney[0], baseTop + 2 + 0.75, e.chimney[1]);
        chimney.castShadow = true;
        g.add(chimney);
      }
      if (e.door) {
        // dark slatted panel recessed in the doorway
        const panel = new THREE.Mesh(
          new RoundedBoxGeometry(0.86, 1.5, 0.06, 2, 0.02),
          new THREE.MeshStandardMaterial({ map: slatTex(), roughness: 0.9 })
        );
        panel.position.set(e.door[0], baseTop + 0.78, e.door[1]);
        g.add(panel);
      }
      return g;
    },

    star() {
      const shape = new THREE.Shape();
      const R = 0.26, r = 0.11;
      for (let i = 0; i < 10; i++) {
        const rad = i % 2 === 0 ? R : r;
        const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const px = Math.cos(a) * rad, py = Math.sin(a) * rad;
        i === 0 ? shape.moveTo(px, py) : shape.lineTo(px, py);
      }
      shape.closePath();
      const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.09, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02 });
      geo.center();
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
        color: 0xffc93c, emissive: 0xffaa00, emissiveIntensity: 0.35, roughness: 0.3, metalness: 0.4,
      }));
      m.castShadow = true;
      m.position.set(grid.goal.x, grid.standY(grid.goal.x, grid.goal.z) + 0.65, grid.goal.z);
      star = m;
      return m;
    },
  };

  for (const e of data.entities || []) {
    const build = builders[e.type];
    if (build) scene.add(build(e));
  }

  return { star, water, spinners };
}
