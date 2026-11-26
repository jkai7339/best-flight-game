// Sky Courier — chase and cockpit cameras.
// One job: keep the camera behind the plane (or in the pilot's seat) without
// ever fighting the pilot: smooth, lagged, and clear of the ground.

import * as THREE from 'three';
import { clamp } from './rng.js';
import { heightAt } from './terrain.js';
import { forwardVector } from './aircraft.js';

export function createCameraRig(camera) {
  const rig = {
    mode: 'chase', // 'chase' | 'cockpit'
    chaseDistance: 10.5,
    chaseHeight: 2.8,
    smoothedPos: new THREE.Vector3(0, 100, 0),
    smoothedLook: new THREE.Vector3(),
    initialised: false,

    toggle() {
      this.mode = this.mode === 'chase' ? 'cockpit' : 'chase';
      return this.mode;
    },

    update(state, planeModel, dt) {
      const f = forwardVector(state.heading, state.pitch);
      const up = new THREE.Vector3(0, 1, 0);
      const right = new THREE.Vector3().crossVectors(f, up).normalize();

      if (this.mode === 'cockpit') {
        // Pilot's head: just behind the canopy, looking down the nose.
        const head = state.pos
          .clone()
          .addScaledVector(f, 0.9)
          .addScaledVector(up, 0.95);
        camera.position.copy(head);
        const look = state.pos.clone().addScaledVector(f, 60);
        camera.up.set(0, 1, 0);
        camera.lookAt(look);
        camera.fov = 72;
        camera.updateProjectionMatrix();
        return;
      }

      // Chase: behind and above, easing toward the ideal spot.
      const ideal = state.pos
        .clone()
        .addScaledVector(f, -this.chaseDistance)
        .addScaledVector(up, this.chaseHeight)
        .addScaledVector(right, -state.roll * 2.5);
      // Never clip the terrain.
      const groundY = heightAt(ideal.x, ideal.z);
      ideal.y = Math.max(ideal.y, groundY + 2.5);
      if (!this.initialised) {
        this.smoothedPos.copy(ideal);
        this.initialised = true;
      }
      const k = 1 - Math.exp(-dt * 5.5);
      this.smoothedPos.lerp(ideal, k);
      camera.position.copy(this.smoothedPos);
      // Look slightly ahead of the plane, with a hint of the bank.
      const lookIdeal = state.pos.clone().addScaledVector(f, 26);
      this.smoothedLook.lerp(lookIdeal, 1 - Math.exp(-dt * 7));
      camera.up.set(0, 1, 0);
      camera.lookAt(this.smoothedLook);
      camera.fov = 62 + clamp(state.speed / 120, 0, 1) * 10;
      camera.updateProjectionMatrix();
    },
  };
  return rig;
}
