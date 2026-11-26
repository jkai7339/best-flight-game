// Sky Courier — particles: exhaust puffs, ring bursts, touchdown smoke and
// crash debris. One job: short-lived visual feedback for things that happen.

import * as THREE from 'three';
import { mulberry32 } from './rng.js';

export function createParticleSystem(scene, max = 400) {
  // Round soft sprites, so puffs read as smoke, not as squares.
  const spriteCanvas = document.createElement('canvas');
  spriteCanvas.width = 64;
  spriteCanvas.height = 64;
  const sg = spriteCanvas.getContext('2d');
  const grad = sg.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  sg.fillStyle = grad;
  sg.fillRect(0, 0, 64, 64);
  const sprite = new THREE.CanvasTexture(spriteCanvas);

  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(max * 3);
  const colours = new Float32Array(max * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  const mat = new THREE.PointsMaterial({
    size: 1.6,
    map: sprite,
    vertexColors: true,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);
  const particles = [];
  for (let i = 0; i < max; i++) {
    particles.push({
      alive: false,
      pos: new THREE.Vector3(0, -9999, 0),
      vel: new THREE.Vector3(),
      life: 0,
      maxLife: 1,
      colour: new THREE.Color(1, 1, 1),
      size: 1,
    });
  }
  const rnd = mulberry32(1234);
  return {
    spawn(pos, vel, life, colour, spread = 1) {
      const p = particles.find((q) => !q.alive);
      if (!p) return;
      p.alive = true;
      p.pos.copy(pos);
      p.vel.copy(vel);
      p.vel.x += (rnd() - 0.5) * spread;
      p.vel.y += (rnd() - 0.5) * spread;
      p.vel.z += (rnd() - 0.5) * spread;
      p.life = life;
      p.maxLife = life;
      p.colour.set(colour);
    },
    burst(pos, count, colour, speed = 12, life = 0.9) {
      for (let i = 0; i < count; i++) {
        const a = rnd() * Math.PI * 2;
        const b = (rnd() - 0.5) * Math.PI;
        this.spawn(
          pos,
          new THREE.Vector3(Math.cos(a) * Math.cos(b) * speed, Math.sin(b) * speed, Math.sin(a) * Math.cos(b) * speed),
          life * (0.6 + rnd() * 0.7),
          colour,
          2,
        );
      }
    },
    update(dt) {
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (!p.alive) {
          positions[i * 3 + 1] = -9999;
          continue;
        }
        p.life -= dt;
        if (p.life <= 0) {
          p.alive = false;
          positions[i * 3 + 1] = -9999;
          continue;
        }
        p.pos.addScaledVector(p.vel, dt);
        p.vel.multiplyScalar(Math.max(0, 1 - 1.6 * dt));
        p.vel.y += 1.2 * dt; // smoke drifts up a little
        positions[i * 3] = p.pos.x;
        positions[i * 3 + 1] = p.pos.y;
        positions[i * 3 + 2] = p.pos.z;
        const fade = p.life / p.maxLife;
        colours[i * 3] = p.colour.r * fade;
        colours[i * 3 + 1] = p.colour.g * fade;
        colours[i * 3 + 2] = p.colour.b * fade;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    },
  };
}
