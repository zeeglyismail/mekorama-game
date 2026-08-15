/* Robot service: hand-modeled dome-headed bot (our own design).
   Returns { group, joints } — the engine drives the walk gait,
   idle motion, and the wandering eye. */

import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export function buildRobot() {
  const white = new THREE.MeshStandardMaterial({ color: 0xf5f4ef, roughness: 0.22 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xe3a83e, roughness: 0.45 });
  const goldDark = new THREE.MeshStandardMaterial({ color: 0xc78f2e, roughness: 0.5 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.35 });
  const grey = new THREE.MeshStandardMaterial({ color: 0x84898f, roughness: 0.5, metalness: 0.35 });

  const robot = new THREE.Group();
  const bodyGroup = new THREE.Group(); // bobs & sways (body + head + arms)
  robot.add(bodyGroup);

  // body — small golden chest
  const body = new THREE.Mesh(new RoundedBoxGeometry(0.34, 0.26, 0.24, 4, 0.07), gold);
  body.position.y = 0.37;
  const panel = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.13, 0.03, 3, 0.015), goldDark);
  panel.position.set(0, 0.37, 0.125);
  bodyGroup.add(body, panel);

  // head — white dome with a big lens eye
  const headGroup = new THREE.Group();
  headGroup.position.y = 0.64;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.21, 24, 18), white);
  dome.scale.set(1, 0.94, 1);
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.115, 0.035, 24), dark);
  lens.rotation.x = Math.PI / 2;
  lens.position.set(0, 0.01, 0.165);
  const eye = new THREE.Group(); // pupil wanders inside the lens
  eye.position.set(0, 0.01, 0.185);
  const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 12),
    new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xbfefff, emissiveIntensity: 0.5 }));
  eye.add(pupil);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.09, 6), grey);
  antenna.position.y = 0.21;
  const antennaTip = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 10),
    new THREE.MeshStandardMaterial({ color: 0xff8c42, emissive: 0xff8c42, emissiveIntensity: 0.4 }));
  antennaTip.position.y = 0.26;
  headGroup.add(dome, lens, eye, antenna, antennaTip);
  bodyGroup.add(headGroup);

  // limbs with pivots at hip/shoulder so they swing
  function limb(x, y, len, r, mat) {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 10), mat);
    m.position.y = -(len / 2 + r);
    m.castShadow = true;
    pivot.add(m);
    return pivot;
  }
  const armL = limb(-0.21, 0.44, 0.1, 0.038, grey);
  const armR = limb(0.21, 0.44, 0.1, 0.038, grey);
  bodyGroup.add(armL, armR);

  const legL = limb(-0.085, 0.28, 0.1, 0.048, grey);
  const legR = limb(0.085, 0.28, 0.1, 0.048, grey);
  for (const [leg, side] of [[legL, -1], [legR, 1]]) {
    const foot = new THREE.Mesh(new RoundedBoxGeometry(0.12, 0.07, 0.18, 3, 0.03), gold);
    foot.position.set(0, -0.245, 0.03);
    foot.castShadow = true;
    leg.add(foot);
    void side;
  }
  robot.add(legL, legR);

  robot.traverse(o => { if (o.isMesh) o.castShadow = true; });

  return {
    group: robot,
    joints: { bodyGroup, headGroup, eye, legL, legR, armL, armR },
  };
}
