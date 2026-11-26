// Sky Courier — terrain: the valley, the river, the airfield and its props.
// One job: build the ground the plane flies over and answer heightAt(x, z)
// with the exact function the mesh was built from.

import * as THREE from 'three';
import { WORLD, COLOURS } from './config.js';
import { fbm, mulberry32, clamp, lerp, smoothstep, valueNoise } from './rng.js';

export const SEED = 7;

// The river meanders north-south, west of the airfield.
export function riverX(z) {
  return -700 + 450 * Math.sin(z * 0.00045) + 200 * Math.sin(z * 0.0013 + 1.7);
}

// Analytic ground height. The mesh, the physics and the rings all call this.
export function heightAt(x, z) {
  // Rolling base hills.
  let h = 120 + fbm(x * 0.00035, z * 0.00035, SEED) * 150;
  h += fbm(x * 0.0016, z * 0.0016, SEED + 55) * 26;
  // Mountains rise toward the map edges.
  const edge = Math.max(Math.abs(x), Math.abs(z)) / WORLD.half;
  h += Math.pow(Math.max(0, edge - 0.55) / 0.45, 2) * 260;
  // Carve the river valley down to the water.
  const dRiver = Math.abs(x - riverX(z));
  const valley = smoothstep(120, 850, dRiver);
  h = lerp(46, h, valley);
  // Flatten the airfield bowl so the runway sits level.
  const dx = x - WORLD.airfield.x;
  const dz = z - WORLD.airfield.z;
  const dField = Math.sqrt(dx * dx + dz * dz);
  const flat = smoothstep(340, 680, dField);
  h = lerp(WORLD.airfieldElevation, h, flat);
  return h;
}

function groundColour(x, z, h, slope) {
  const c = new THREE.Color();
  const n = valueNoise(x * 0.004, z * 0.004, SEED + 91);
  if (h > 330) c.setHex(COLOURS.snow);
  else if (slope > 0.55 || h > 250) c.setHex(COLOURS.rock);
  else if (h < 62 && Math.abs(x - riverX(z)) < 130) c.setHex(COLOURS.sand);
  else if (n > 0.25) c.setHex(COLOURS.forest);
  else if (n > -0.1) c.setHex(COLOURS.grass);
  else c.setHex(COLOURS.grassDry);
  // Gentle mottling so the ground never reads flat.
  const m = 0.92 + 0.08 * valueNoise(x * 0.02, z * 0.02, SEED + 7);
  c.multiplyScalar(m);
  return c;
}

export function buildTerrainMesh() {
  const size = WORLD.size;
  const segs = 150;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colours = new Float32Array(pos.count * 3);
  const up = new THREE.Vector3(0, 1, 0);
  const normal = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = heightAt(x, z);
    pos.setY(i, h);
    // Slope from a small forward-difference sample.
    const hx = heightAt(x + 6, z) - h;
    const hz = heightAt(x, z + 6) - h;
    normal.set(-hx / 6, 1, -hz / 6).normalize();
    const slope = 1 - normal.dot(up);
    const c = groundColour(x, z, h, slope);
    colours[i * 3] = c.r;
    colours[i * 3 + 1] = c.g;
    colours[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 1,
    metalness: 0,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = false;
  return mesh;
}

export function buildRiverMesh() {
  // A ribbon of water following the river's meander, just under the valley floor.
  const pts = [];
  const step = 100;
  for (let z = -WORLD.half; z <= WORLD.half; z += step) {
    pts.push(new THREE.Vector3(riverX(z), WORLD.waterLevel, z));
  }
  const positions = [];
  const halfWidth = 55;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    // Ribbon runs along z; width across x, with a slight taper at the ends.
    const w = halfWidth * (0.7 + 0.3 * Math.sin((i / pts.length) * Math.PI));
    positions.push(p.x - w, p.y, p.z, p.x + w, p.y, p.z);
  }
  const indices = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({
    color: COLOURS.water,
    roughness: 0.15,
    metalness: 0.1,
    transparent: true,
    opacity: 0.92,
  });
  return new THREE.Mesh(geo, mat);
}

function runwayTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 64;
  const g = canvas.getContext('2d');
  g.fillStyle = '#33363b';
  g.fillRect(0, 0, 512, 64);
  // Edge lines.
  g.fillStyle = '#e8e8e8';
  g.fillRect(0, 3, 512, 3);
  g.fillRect(0, 58, 512, 3);
  // Centreline dashes.
  for (let x = 16; x < 512; x += 64) g.fillRect(x, 29, 32, 6);
  // Threshold bars at both ends.
  for (let i = 0; i < 4; i++) {
    g.fillRect(6, 10 + i * 13, 22, 7);
    g.fillRect(484, 10 + i * 13, 22, 7);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 4;
  return tex;
}

export function buildAirfield() {
  const group = new THREE.Group();
  const y = WORLD.airfieldElevation;
  const cx = WORLD.airfield.x;
  const cz = WORLD.airfield.z;
  const rw = WORLD.runway;

  // Runway strip, laid flat just above the ground.
  const strip = new THREE.Mesh(
    new THREE.PlaneGeometry(rw.length, rw.width),
    new THREE.MeshStandardMaterial({ map: runwayTexture(), roughness: 0.9 }),
  );
  strip.rotation.x = -Math.PI / 2;
  strip.position.set(cx, y + 0.25, cz);
  group.add(strip);

  // Grass apron beside the strip.
  const apron = new THREE.Mesh(
    new THREE.PlaneGeometry(220, 160),
    new THREE.MeshStandardMaterial({ color: 0x6b7a45, roughness: 1 }),
  );
  apron.rotation.x = -Math.PI / 2;
  apron.position.set(cx - 60, y + 0.15, cz + 130);
  group.add(apron);

  // Two hangars with curved roofs.
  const hangarMat = new THREE.MeshStandardMaterial({ color: 0x9aa3a8, roughness: 0.7 });
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x3d6b5a, roughness: 0.8 });
  for (const [hx, hz, rot] of [
    [cx - 120, cz + 120, 0],
    [cx - 40, cz + 150, 0],
  ]) {
    const hangar = new THREE.Group();
    const walls = new THREE.Mesh(new THREE.BoxGeometry(46, 12, 34), hangarMat);
    walls.position.y = 6;
    hangar.add(walls);
    const roof = new THREE.Mesh(
      new THREE.CylinderGeometry(17, 17, 46, 12, 1, false, 0, Math.PI),
      new THREE.MeshStandardMaterial({ color: 0x7d8489, roughness: 0.7 }),
    );
    roof.rotation.z = Math.PI / 2;
    roof.rotation.y = Math.PI / 2;
    roof.position.y = 12;
    hangar.add(roof);
    const door = new THREE.Mesh(new THREE.BoxGeometry(30, 9, 1), doorMat);
    door.position.set(0, 4.5, -17.2);
    hangar.add(door);
    hangar.position.set(hx, y, hz);
    hangar.rotation.y = rot;
    group.add(hangar);
  }

  // Control tower.
  const tower = new THREE.Group();
  const shaft = new THREE.Mesh(
    new THREE.BoxGeometry(8, 26, 8),
    new THREE.MeshStandardMaterial({ color: 0xb8b0a0, roughness: 0.8 }),
  );
  shaft.position.y = 13;
  tower.add(shaft);
  const cab = new THREE.Mesh(
    new THREE.BoxGeometry(14, 6, 14),
    new THREE.MeshStandardMaterial({ color: 0x2e4a5a, roughness: 0.3, metalness: 0.4 }),
  );
  cab.position.y = 29;
  tower.add(cab);
  const cabRoof = new THREE.Mesh(
    new THREE.ConeGeometry(10, 4, 4),
    new THREE.MeshStandardMaterial({ color: 0x8a4a2a, roughness: 0.8 }),
  );
  cabRoof.position.y = 34;
  cabRoof.rotation.y = Math.PI / 4;
  tower.add(cabRoof);
  tower.position.set(cx + 180, y, cz + 110);
  group.add(tower);

  // Windsock: pole + orange cone that the wind turns (animated in scenery).
  const sock = new THREE.Group();
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.45, 12, 8),
    new THREE.MeshStandardMaterial({ color: 0xd8d8d8, roughness: 0.5, metalness: 0.6 }),
  );
  pole.position.y = 6;
  sock.add(pole);
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(1.4, 5, 10, 1, true),
    new THREE.MeshStandardMaterial({
      color: 0xff6a1a,
      roughness: 0.6,
      side: THREE.DoubleSide,
    }),
  );
  cone.rotation.z = Math.PI / 2;
  cone.position.set(2.6, 11.4, 0);
  sock.add(cone);
  sock.userData.cone = cone;
  sock.position.set(cx + 120, y, cz - 60);
  group.add(sock);
  group.userData.windsock = sock;

  // Fuel drums and crates near the apron.
  const drumMat = new THREE.MeshStandardMaterial({ color: 0xb03a2a, roughness: 0.6 });
  const drumGeo = new THREE.CylinderGeometry(1.1, 1.1, 2.4, 12);
  const rnd = mulberry32(SEED + 3);
  for (let i = 0; i < 8; i++) {
    const drum = new THREE.Mesh(drumGeo, drumMat);
    drum.position.set(cx - 160 + rnd() * 24, y + 1.2, cz + 90 + rnd() * 30);
    group.add(drum);
  }
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x8a6f3f, roughness: 0.9 });
  for (let i = 0; i < 5; i++) {
    const s = 2 + rnd() * 2;
    const crate = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), crateMat);
    crate.position.set(cx - 150 + rnd() * 40, y + s / 2, cz + 60 + rnd() * 20);
    crate.rotation.y = rnd() * Math.PI;
    group.add(crate);
  }
  return group;
}

export function buildForestAndRocks() {
  const group = new THREE.Group();
  const rnd = mulberry32(SEED + 21);
  const spots = [];
  let tries = 0;
  while (spots.length < 900 && tries < 20000) {
    tries++;
    const x = (rnd() * 2 - 1) * (WORLD.half - 120);
    const z = (rnd() * 2 - 1) * (WORLD.half - 120);
    const h = heightAt(x, z);
    if (h < 58 || h > 230) continue;
    if (Math.abs(x - riverX(z)) < 90) continue;
    const dx = x - WORLD.airfield.x;
    const dz = z - WORLD.airfield.z;
    if (dx * dx + dz * dz < 700 * 700) continue;
    const slope = Math.abs(heightAt(x + 8, z) - h) + Math.abs(heightAt(x, z + 8) - h);
    if (slope > 5) continue;
    spots.push({ x, z, h, s: 0.8 + rnd() * 0.9 });
  }
  const trunkGeo = new THREE.CylinderGeometry(0.35, 0.55, 3.2, 6);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5a4128, roughness: 1 });
  const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);
  const coneGeo = new THREE.ConeGeometry(2.6, 7.5, 7);
  const coneMat = new THREE.MeshStandardMaterial({ color: 0x2f5d2a, roughness: 1, flatShading: true });
  const coneMesh = new THREE.InstancedMesh(coneGeo, coneMat, spots.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const pos = new THREE.Vector3();
  spots.forEach((t, i) => {
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * Math.PI * 2);
    sc.set(t.s, t.s, t.s);
    pos.set(t.x, t.h + 1.6 * t.s, t.z);
    m.compose(pos, q, sc);
    trunkMesh.setMatrixAt(i, m);
    pos.set(t.x, t.h + (3.2 + 3.4) * t.s, t.z);
    m.compose(pos, q, sc);
    coneMesh.setMatrixAt(i, m);
  });
  group.add(trunkMesh, coneMesh);

  // Boulders on the high, steep ground.
  const rockSpots = [];
  tries = 0;
  while (rockSpots.length < 220 && tries < 12000) {
    tries++;
    const x = (rnd() * 2 - 1) * (WORLD.half - 100);
    const z = (rnd() * 2 - 1) * (WORLD.half - 100);
    const h = heightAt(x, z);
    if (h < 180) continue;
    rockSpots.push({ x, z, h, s: 1.5 + rnd() * 3.5 });
  }
  const rockGeo = new THREE.DodecahedronGeometry(1, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8a8578, roughness: 1, flatShading: true });
  const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, rockSpots.length);
  rockSpots.forEach((r, i) => {
    q.setFromEuler(new THREE.Euler(rnd() * 3, rnd() * 3, rnd() * 3));
    sc.set(r.s, r.s * 0.75, r.s);
    pos.set(r.x, r.h + r.s * 0.3, r.z);
    m.compose(pos, q, sc);
    rockMesh.setMatrixAt(i, m);
  });
  group.add(rockMesh);
  return group;
}

// Is this point over the runway strip (for landing checks)?
export function overRunway(x, z) {
  const cx = WORLD.airfield.x;
  const cz = WORLD.airfield.z;
  return (
    Math.abs(x - cx) <= WORLD.runway.length / 2 &&
    Math.abs(z - cz) <= WORLD.runway.width / 2
  );
}

// Distance from the runway centreline, metres.
export function centrelineOffset(x, z) {
  return Math.abs(z - WORLD.airfield.z);
}

export function clampToWorld(x, z) {
  return {
    x: clamp(x, -WORLD.half + 50, WORLD.half - 50),
    z: clamp(z, -WORLD.half + 50, WORLD.half - 50),
  };
}
