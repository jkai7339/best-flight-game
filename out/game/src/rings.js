// Sky Courier — sky rings and canyon gates.
// One job: the glowing rings the missions fly through: where they sit, which
// one is next, and whether the plane just passed through it.

import * as THREE from 'three';
import { COLOURS, WORLD } from './config.js';
import { heightAt, riverX } from './terrain.js';
import { clamp } from './rng.js';

// Waypoints for the Ring Run course: down the river valley, over the ridge,
// and back onto final for runway 09.
export const RING_COURSE = [
  { x: -480, z: -2500, above: 85 },
  { x: -620, z: -1800, above: 95 },
  { x: -380, z: -1100, above: 75 },
  { x: -520, z: -400, above: 85 },
  { x: -300, z: 300, above: 75 },
  { x: 50, z: 950, above: 110 },
  { x: 330, z: 1350, above: 100 },
  { x: 480, z: 950, above: 95 },
  { x: 350, z: 500, above: 120 },
  { x: 250, z: 300, above: 90 },
];

// The four canyon gates of the Courier Run.
export const GATE_COURSE = [
  { x: -560, z: -1800, above: 90 },
  { x: -420, z: -900, above: 80 },
  { x: -330, z: -100, above: 85 },
  { x: 60, z: 300, above: 100 },
];

export const RING_RADIUS = 26;

function ringWorldPosition(wp) {
  return new THREE.Vector3(wp.x, heightAt(wp.x, wp.z) + wp.above, wp.z);
}

export function buildRingSet(waypoints, radius = RING_RADIUS) {
  const group = new THREE.Group();
  const rings = [];
  const torusGeo = new THREE.TorusGeometry(radius, 1.6, 10, 40);
  const discGeo = new THREE.CircleGeometry(radius - 1.5, 32);
  for (let i = 0; i < waypoints.length; i++) {
    const pos = ringWorldPosition(waypoints[i]);
    const ring = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: COLOURS.ringIdle,
      emissive: COLOURS.ringIdle,
      emissiveIntensity: 0.9,
      roughness: 0.4,
    });
    const torus = new THREE.Mesh(torusGeo, mat);
    ring.add(torus);
    const discMat = new THREE.MeshBasicMaterial({
      color: COLOURS.ringIdle,
      transparent: true,
      opacity: 0.1,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const disc = new THREE.Mesh(discGeo, discMat);
    ring.add(disc);
    // Face the ring along the course direction: position first, then lookAt,
    // so the ring's +Z (its face normal) points down the course.
    const next = waypoints[Math.min(i + 1, waypoints.length - 1)];
    const prev = waypoints[Math.max(i - 1, 0)];
    const dir = new THREE.Vector3(next.x - prev.x, 0, next.z - prev.z).normalize();
    ring.position.copy(pos);
    ring.lookAt(pos.clone().add(dir));
    ring.userData = { index: i, mat, discMat, torus, disc, passed: false, baseY: pos.y };
    group.add(ring);
    rings.push(ring);
  }
  return { group, rings };
}

// Mark the next ring bright orange and the rest dim; passed rings go green.
export function updateRingHighlights(rings, nextIndex) {
  rings.forEach((ring, i) => {
    const u = ring.userData;
    if (u.passed) {
      u.mat.color.setHex(COLOURS.ringDone);
      u.mat.emissive.setHex(COLOURS.ringDone);
      u.discMat.color.setHex(COLOURS.ringDone);
      u.mat.emissiveIntensity = 0.5;
      u.discMat.opacity = 0.06;
    } else if (i === nextIndex) {
      u.mat.color.setHex(COLOURS.ringNext);
      u.mat.emissive.setHex(COLOURS.ringNext);
      u.discMat.color.setHex(COLOURS.ringNext);
      u.mat.emissiveIntensity = 1.6;
      u.discMat.opacity = 0.16;
    } else {
      u.mat.color.setHex(COLOURS.ringIdle);
      u.mat.emissive.setHex(COLOURS.ringIdle);
      u.discMat.color.setHex(COLOURS.ringIdle);
      u.mat.emissiveIntensity = 0.7;
      u.discMat.opacity = 0.08;
    }
  });
}

// Pulse the next ring and bob the idle ones gently.
export function animateRings(rings, nextIndex, timeSec) {
  rings.forEach((ring, i) => {
    const u = ring.userData;
    const pulse = i === nextIndex ? 1 + 0.06 * Math.sin(timeSec * 4) : 1;
    ring.scale.setScalar(pulse);
    if (!u.passed) {
      ring.position.y = u.baseY + Math.sin(timeSec * 0.8 + i * 1.3) * 1.5;
    }
  });
}

// Did the plane cross this ring's plane inside its radius? Call every frame
// with the previous and current positions; a fast plane can skip a point test.
export function checkRingPass(ring, prevPos, curPos, radius = RING_RADIUS) {
  const u = ring.userData;
  if (u.passed) return null;
  // Ring plane: normal is the ring's local +Z after lookAt.
  const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(ring.quaternion);
  const centre = ring.position;
  const dPrev = prevPos.clone().sub(centre).dot(normal);
  const dCur = curPos.clone().sub(centre).dot(normal);
  if (dPrev === 0 || Math.sign(dPrev) === Math.sign(dCur)) return null;
  // Crossing point on the plane.
  const t = dPrev / (dPrev - dCur);
  const cross = prevPos.clone().lerp(curPos, clamp(t, 0, 1));
  const offset = cross.clone().sub(centre);
  const radial = offset.length();
  if (radial > radius) return null;
  u.passed = true;
  // Centre bonus: the closer to the middle, the bigger the reward.
  const centrality = 1 - radial / radius;
  return { index: u.index, radial, centrality, perfect: centrality > 0.6 };
}

export function resetRings(rings) {
  for (const ring of rings) ring.userData.passed = false;
}
