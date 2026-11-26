// Sky Courier — deterministic scene posing for screenshots.
// One job: read ?scene= from the URL and put the plane somewhere photogenic
// with a steady hand, so a screenshot shows the game at its best.
// Scenes: menu | rings | landing | cockpit. Anything else plays normally.

import * as THREE from 'three';
import { WORLD } from './config.js';
import { heightAt } from './terrain.js';
import { wrapAngle } from './rng.js';

export function parseShotScene() {
  const params = new URLSearchParams(window.location.search);
  const scene = params.get('scene');
  const valid = ['menu', 'rings', 'landing', 'cockpit'];
  return valid.includes(scene) ? scene : null;
}

// Place the plane for a posed shot and return an autopilot that holds the
// pose steady (gentle hands on the stick, fixed throttle).
export function poseScene(scene, mission, cameraRig) {
  const state = mission.state;
  const autopilot = { active: false };

  if (scene === 'rings') {
    // Mid-course on the Ring Run, ring 4 ahead and off to the right, so the
    // plane never hides it: valley walls on both sides. The plane holds the
    // ring's own altitude, so the autopilot threads it, not flies over it.
    state.pos.set(-565, heightAt(-520, -400) + 85, -700);
    state.heading = 0.14; // roughly +Z, up the valley toward ring 4
    state.pitch = 0;
    state.roll = 0.06;
    state.speed = 68;
    state.vel.set(Math.sin(state.heading) * 68, 0, Math.cos(state.heading) * 68);
    state.throttle = 0.72;
    state.fuel = 78;
    mission.nextRing = 3;
    mission.ringsPassed = 3;
    mission.ringSet.rings.forEach((r, i) => {
      r.userData.passed = i < 3;
    });
    autopilot.active = true;
    autopilot.targetHeading = state.heading;
    autopilot.targetPitch = 0;
  } else if (scene === 'landing') {
    // On final for runway 09, gear down, the strip filling the view.
    // A slow approach: 45 m/s, 45 m up, just past the threshold — posed over
    // the flat bowl (ground here really is 55 m; west of it the valley floor
    // rises and a lower pose would start underground). The autopilot holds
    // 45 m/s on the throttle, so the touchdown is gentle and the rollout
    // fits on the strip.
    state.pos.set(WORLD.airfield.x - 350, WORLD.airfieldElevation + 45, WORLD.airfield.z + 8);
    state.heading = Math.PI / 2;
    state.pitch = -0.085;
    state.roll = 0;
    state.speed = 45;
    state.vel.set(45, -3.8, 0);
    state.throttle = 0.3;
    state.gearDown = true;
    state.flapTarget = 1;
    state.flapAmount = 1;
    state.fuel = 64;
    autopilot.active = true;
    autopilot.targetHeading = Math.PI / 2;
    autopilot.targetPitch = -0.085;
    autopilot.targetSpeed = 45;
  } else if (scene === 'cockpit') {
    // Cockpit view, level over the river with a gate ahead.
    state.pos.set(-420, heightAt(-420, -1050) + 110, -1050);
    state.heading = 0.06;
    state.pitch = 0.01;
    state.roll = 0.03;
    state.speed = 66;
    state.vel.set(Math.sin(state.heading) * 66, 0, Math.cos(state.heading) * 66);
    state.throttle = 0.68;
    state.fuel = 82;
    mission.nextRing = 1;
    mission.ringsPassed = 1;
    mission.ringSet.rings.forEach((r, i) => {
      r.userData.passed = i < 1;
    });
    cameraRig.mode = 'cockpit';
    autopilot.active = true;
    autopilot.targetHeading = state.heading;
    autopilot.targetPitch = 0.01;
  }
  return autopilot;
}

// The autopilot's hands: proportional nudges toward the posed attitude.
// Once the wheels are down it stands on the brakes, so the rollout stops
// on the strip.
export function autopilotControls(autopilot, state) {
  if (!autopilot.active) return null;
  const headingErr = wrapAngle(autopilot.targetHeading - state.heading);
  // Heading must increase to close a positive error, which is a left turn:
  // bank left (negative roll).
  const rollTarget = THREE.MathUtils.clamp(-headingErr * 1.2, -0.5, 0.5);
  // Hold the approach speed when one is set, so the touchdown stays gentle.
  // On the ground the throttle closes: the rollout is for the brakes, not
  // for holding speed.
  const throttle = state.onGround
    ? 0
    : autopilot.targetSpeed
      ? THREE.MathUtils.clamp(0.3 + (autopilot.targetSpeed - state.speed) * 0.04, 0, 0.6)
      : state.throttle;
  return {
    elevator: THREE.MathUtils.clamp((autopilot.targetPitch - state.pitch) * 3, -0.4, 0.4),
    aileron: THREE.MathUtils.clamp((rollTarget - state.roll) * 2.5, -0.5, 0.5),
    rudder: 0,
    throttle,
    brake: state.onGround,
  };
}
