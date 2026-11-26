// Sky Courier — sky, sun and drifting clouds.
// One job: the air around the valley: a gradient dome, a warm sun and clouds
// that move slowly enough to read as weather, not as scenery on rails.

import * as THREE from 'three';
import { WORLD } from './config.js';
import { mulberry32, clamp } from './rng.js';
import { SEED, heightAt } from './terrain.js';

export function buildSkyDome() {
  const geo = new THREE.SphereGeometry(8800, 32, 18);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColour: { value: new THREE.Color(0x2a63b8) },
      horizonColour: { value: new THREE.Color(0xcfe4f7) },
      sunDir: { value: new THREE.Vector3(0.45, 0.55, 0.35).normalize() },
      sunColour: { value: new THREE.Color(0xfff0bd) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform vec3 topColour;
      uniform vec3 horizonColour;
      uniform vec3 sunDir;
      uniform vec3 sunColour;
      void main() {
        float h = clamp(vDir.y, -0.05, 1.0);
        vec3 col = mix(horizonColour, topColour, pow(max(h, 0.0), 0.62));
        float sun = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
        col += sunColour * (pow(sun, 350.0) * 1.4 + pow(sun, 18.0) * 0.22);
        // Below the horizon, fade to hazy ground mist.
        col = mix(vec3(0.78, 0.82, 0.86), col, smoothstep(-0.05, 0.02, vDir.y));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  return new THREE.Mesh(geo, mat);
}

export function buildClouds() {
  const group = new THREE.Group();
  const rnd = mulberry32(SEED + 77);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 1,
    transparent: true,
    opacity: 0.92,
    flatShading: true,
    emissive: 0xffffff,
    emissiveIntensity: 0.45,
  });
  const clouds = [];
  for (let i = 0; i < 34; i++) {
    const cloud = new THREE.Group();
    const puffs = 3 + Math.floor(rnd() * 3);
    for (let p = 0; p < puffs; p++) {
      const r = 14 + rnd() * 26;
      const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), mat);
      puff.position.set((rnd() - 0.5) * 70, (rnd() - 0.5) * 8, (rnd() - 0.5) * 30);
      puff.scale.y = 0.42;
      cloud.add(puff);
    }
    const x = (rnd() * 2 - 1) * (WORLD.half - 200);
    const z = (rnd() * 2 - 1) * (WORLD.half - 200);
    const y = 520 + rnd() * 320;
    cloud.position.set(x, y, z);
    cloud.userData.drift = 2.5 + rnd() * 3.5;
    group.add(cloud);
    clouds.push(cloud);
  }
  return { group, clouds };
}

export function driftClouds(clouds, dt) {
  for (const cloud of clouds) {
    cloud.position.x += cloud.userData.drift * dt;
    if (cloud.position.x > WORLD.half) cloud.position.x = -WORLD.half;
  }
}

// A small compass rose painted on the ground far from the strip, for scale.
export function buildCompassRose() {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 });
  const y = heightAt(-1500, -1500) + 1;
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Mesh(new THREE.PlaneGeometry(12, 90), mat);
    arm.rotation.x = -Math.PI / 2;
    arm.rotation.z = (i * Math.PI) / 2;
    arm.position.set(-1500, y, -1500);
    group.add(arm);
  }
  return group;
}
