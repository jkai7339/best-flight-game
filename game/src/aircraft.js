// Sky Courier — the aeroplane: its low-poly model and its flight model.
// One job: turn stick, rudder and throttle into motion that feels like flying.

import * as THREE from 'three';
import { PLANE, COLOURS } from './config.js';
import { clamp, wrapAngle } from './rng.js';
import { heightAt, overRunway, riverX } from './terrain.js';
import { WORLD } from './config.js';

const G = 9.81;

// ---------------------------------------------------------------------------
// The model: a cream-and-teal bush plane with an orange stripe, built from
// primitives. It faces +Z in local space; the nose is at +Z.
// ---------------------------------------------------------------------------

function buildPlaneModel() {
  const group = new THREE.Group();
  const cream = new THREE.MeshStandardMaterial({ color: COLOURS.liveryCream, roughness: 0.55, metalness: 0.15 });
  const teal = new THREE.MeshStandardMaterial({ color: COLOURS.liveryTeal, roughness: 0.5, metalness: 0.2 });
  const orange = new THREE.MeshStandardMaterial({ color: COLOURS.liveryOrange, roughness: 0.5, metalness: 0.1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x22262b, roughness: 0.7, metalness: 0.3 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fd4e8, roughness: 0.12, metalness: 0.5 });

  // Fuselage: a tapered tube along Z.
  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.55, 5.4, 12), cream);
  fuselage.rotation.x = Math.PI / 2;
  fuselage.position.set(0, 0, 0);
  group.add(fuselage);
  // Nose cap.
  const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.85, 0.9, 12), teal);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 0, 3.0);
  group.add(nose);
  // Tail cone.
  const tailCone = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.12, 1.6, 10), cream);
  tailCone.rotation.x = Math.PI / 2;
  tailCone.position.set(0, 0.12, -3.4);
  group.add(tailCone);
  // Orange cheatline along each side.
  for (const side of [-1, 1]) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 4.6), orange);
    stripe.position.set(side * 0.82, 0.05, 0.1);
    group.add(stripe);
  }

  // Canopy: a flattened glass bubble.
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.72, 16, 12), glass);
  canopy.scale.set(0.95, 0.62, 1.5);
  canopy.position.set(0, 0.62, 0.9);
  group.add(canopy);

  // Main wing, high on the fuselage, with orange tips.
  const wing = new THREE.Mesh(new THREE.BoxGeometry(11, 0.28, 2.1), teal);
  wing.position.set(0, 0.55, 0.6);
  group.add(wing);
  for (const side of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.3, 2.1), orange);
    tip.position.set(side * 5.35, 0.55, 0.6);
    group.add(tip);
    // Wing struts down to the fuselage.
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.6, 6), dark);
    strut.position.set(side * 2.4, -0.35, 0.6);
    strut.rotation.z = side * 0.7;
    group.add(strut);
  }

  // Tailplane and fin.
  const tailplane = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.2, 1.15), teal);
  tailplane.position.set(0, 0.25, -3.9);
  group.add(tailplane);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.7, 1.5), teal);
  fin.position.set(0, 0.95, -3.9);
  group.add(fin);
  const finTip = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.35, 1.0), orange);
  finTip.position.set(0, 1.75, -3.9);
  group.add(finTip);

  // Propeller: hub + two blades, spins around the forward axis. The blades
  // are hidden in cockpit view (they would fill the windscreen); a faint
  // translucent disc reads as the spinning prop instead.
  const prop = new THREE.Group();
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.5, 10), dark);
  hub.rotation.x = Math.PI / 2;
  prop.add(hub);
  const bladeGeo = new THREE.BoxGeometry(0.34, 2.5, 0.12);
  const blades = [];
  for (const angle of [0, Math.PI]) {
    const blade = new THREE.Mesh(bladeGeo, dark);
    blade.rotation.z = angle;
    blade.position.y = angle === 0 ? 1.1 : -1.1;
    prop.add(blade);
    blades.push(blade);
  }
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(2.6, 24),
    new THREE.MeshBasicMaterial({
      color: 0x222222,
      transparent: true,
      opacity: 0.1,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  prop.add(disc);
  prop.position.set(0, 0, 3.55);
  group.add(prop);
  group.userData.prop = prop;
  group.userData.blades = blades;

  // Fixed landing gear: two mains and a tail wheel.
  const gearMat = dark;
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.1, 6), gearMat);
    leg.position.set(side * 0.85, -0.95, 0.9);
    leg.rotation.z = side * 0.25;
    group.add(leg);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.28, 12), dark);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(side * 1.05, -1.45, 0.9);
    group.add(wheel);
  }
  const tailWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.14, 10), dark);
  tailWheel.rotation.z = Math.PI / 2;
  tailWheel.position.set(0, -0.55, -3.6);
  group.add(tailWheel);

  // Navigation lights: red port, green starboard, white tail strobe.
  const lights = {};
  const lightDefs = [
    ['port', 0xff2a2a, -5.6, 0.55, 0.6],
    ['starboard', 0x2aff5a, 5.6, 0.55, 0.6],
    ['tail', 0xffffff, 0, 0.3, -4.6],
  ];
  for (const [name, colour, x, y, z] of lightDefs) {
    const mat = new THREE.MeshStandardMaterial({
      color: colour,
      emissive: colour,
      emissiveIntensity: 1.6,
    });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), mat);
    lamp.position.set(x, y, z);
    group.add(lamp);
    lights[name] = mat;
  }
  group.userData.lights = lights;
  group.userData.tailLight = lights.tail;
  return group;
}

// ---------------------------------------------------------------------------
// Cockpit panel: a canvas texture of lit gauges, drawn fresh every frame.
// ---------------------------------------------------------------------------

function buildCockpitPanel() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 320;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  const group = new THREE.Group();
  const panelMat = new THREE.MeshStandardMaterial({
    map: texture,
    emissive: 0xffffff,
    emissiveMap: texture,
    emissiveIntensity: 0.85,
    roughness: 0.6,
  });
  const panel = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.15, 0.22), panelMat);
  panel.position.set(0, 0.15, 0);
  group.add(panel);
  // Glareshield above the panel.
  const shield = new THREE.Mesh(
    new THREE.BoxGeometry(3.7, 0.18, 0.7),
    new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.9 }),
  );
  shield.position.set(0, 0.8, -0.2);
  shield.rotation.x = 0.25;
  group.add(shield);
  // Side pillars of the windscreen frame.
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.8 });
  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.5, 0.16), frameMat);
    pillar.position.set(side * 1.8, 1.3, 0.1);
    pillar.rotation.z = -side * 0.18;
    group.add(pillar);
  }
  group.userData.canvas = canvas;
  group.userData.texture = texture;
  return group;
}

function drawGauge(g, cx, cy, r, label, valueText, frac, warn) {
  g.save();
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fillStyle = '#10141a';
  g.fill();
  g.lineWidth = 5;
  g.strokeStyle = warn ? '#ff4444' : '#3a4a5a';
  g.stroke();
  // Tick marks.
  g.strokeStyle = '#c8d4e0';
  g.lineWidth = 2;
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    const x1 = cx + Math.cos(a) * (r - 8);
    const y1 = cy + Math.sin(a) * (r - 8);
    const x2 = cx + Math.cos(a) * (r - 18);
    const y2 = cy + Math.sin(a) * (r - 18);
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
  }
  // Needle.
  const na = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  g.strokeStyle = warn ? '#ff5544' : '#ffd34d';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(cx, cy);
  g.lineTo(cx + Math.cos(na) * (r - 24), cy + Math.sin(na) * (r - 24));
  g.stroke();
  g.fillStyle = '#e8f0f8';
  g.font = 'bold 20px monospace';
  g.textAlign = 'center';
  g.fillText(label, cx, cy + r - 14);
  g.font = 'bold 26px monospace';
  g.fillText(valueText, cx, cy + 8);
  g.restore();
}

// ---------------------------------------------------------------------------
// Flight state and physics.
// ---------------------------------------------------------------------------

export function createAircraftState() {
  return {
    pos: new THREE.Vector3(WORLD.airfield.x - 1200, 420, WORLD.airfield.z),
    vel: new THREE.Vector3(0, 0, 0),
    heading: Math.PI / 2, // facing +X (east, runway 09)
    pitch: 0,
    roll: 0,
    speed: 0,
    vspeed: 0,
    throttle: 0,
    fuel: PLANE.fuelCapacity,
    damage: 0,
    gearDown: true,
    flapTarget: 0,
    flapAmount: 0,
    stalled: false,
    gForce: 1,
    crashed: false,
    landed: false,
    onGround: false,
    engineOn: true,
    distanceFlown: 0,
  };
}

export function forwardVector(heading, pitch) {
  return new THREE.Vector3(
    Math.sin(heading) * Math.cos(pitch),
    Math.sin(pitch),
    Math.cos(heading) * Math.cos(pitch),
  );
}

// One physics step. `ctrl` carries elevator (-1..1, + pulls up), aileron
// (-1..1, + rolls right), rudder (-1..1), throttle (0..1) and brake (bool).
// Returns an event object when something notable happens, else null.
export function stepFlight(state, ctrl, dt) {
  if (state.crashed || state.landed) return null;
  const stallSpeed = state.flapAmount > 0.5 ? PLANE.stallSpeedFlaps : PLANE.stallSpeed;

  // --- Attitude ------------------------------------------------------------
  const pitchRate = ctrl.elevator * PLANE.pitchRate;
  state.pitch += pitchRate * dt;
  state.pitch = clamp(state.pitch, -0.65, 0.75);
  const rollRate = ctrl.aileron * PLANE.rollRate;
  state.roll += rollRate * dt;
  state.roll = clamp(state.roll, -1.25, 1.25);
  // Gentle self-levelling when the stick is centred.
  if (Math.abs(ctrl.aileron) < 0.05) state.roll *= Math.max(0, 1 - 0.55 * dt);
  if (Math.abs(ctrl.elevator) < 0.05 && !state.onGround) {
    state.pitch *= Math.max(0, 1 - 0.25 * dt);
  }
  // Coordinated turn: bank pulls the nose around. Heading decreases when
  // banked right: forward = (sin h, 0, cos h), so a right bank (roll > 0)
  // swings the nose toward decreasing h.
  const speedForTurn = Math.max(state.speed, 18);
  const turnRate = (G * Math.tan(state.roll)) / speedForTurn;
  state.heading -= (turnRate + ctrl.rudder * 0.12) * dt;

  // --- Speed ---------------------------------------------------------------
  const f = forwardVector(state.heading, state.pitch);
  let speed = state.vel.dot(f);
  if (speed < 0) speed = 0;
  state.engineOn = state.fuel > 0 && state.damage < PLANE.maxDamage;
  const thrust = state.engineOn ? state.throttle * PLANE.maxThrustAccel : 0;
  const drag =
    PLANE.dragK * speed * speed * (1 + 1.8 * Math.abs(Math.sin(state.roll))) +
    state.flapAmount * 1.4;
  const gravityAlong = G * f.y;
  speed += (thrust - drag - gravityAlong) * dt;
  speed = clamp(speed, 0, 135);

  // Stall: below flying speed the wing stops holding the plane up.
  state.stalled = speed < stallSpeed && !state.onGround;
  let sink = 0;
  if (state.stalled) {
    sink = (stallSpeed - speed) * 1.1;
    // The nose drops on its own when stalled.
    state.pitch -= 0.25 * dt;
  }

  // --- Velocity and position ----------------------------------------------
  state.vel.copy(f).multiplyScalar(speed);
  state.vel.y -= sink;
  state.vspeed = state.vel.y;
  const prevPos = state.pos.clone();
  state.pos.addScaledVector(state.vel, dt);
  state.distanceFlown += state.pos.distanceTo(prevPos);
  state.speed = speed;

  // --- Fuel and stress ------------------------------------------------------
  state.fuel = Math.max(0, state.fuel - (PLANE.fuelBurnBase + PLANE.fuelBurnThrottle * state.throttle) * dt);
  state.gForce = 1 / Math.max(0.35, Math.cos(state.roll)) + Math.abs(pitchRate) * speed * 0.012;
  if (state.gForce > 3.6) {
    state.damage += (state.gForce - 3.6) * 6 * dt;
  }
  state.flapAmount += (state.flapTarget - state.flapAmount) * Math.min(1, dt * 2);

  // --- Ground, water and world edge ----------------------------------------
  const clamped = { x: state.pos.x, z: state.pos.z };
  const c = { x: clamp(state.pos.x, -WORLD.half + 40, WORLD.half - 40), z: clamp(state.pos.z, -WORLD.half + 40, WORLD.half - 40) };
  clamped.x = c.x;
  clamped.z = c.z;
  state.pos.x = clamped.x;
  state.pos.z = clamped.z;

  const groundY = heightAt(state.pos.x, state.pos.z);
  const wheelY = state.pos.y - PLANE.gearHeight;
  const inWater = Math.abs(state.pos.x - riverX(state.pos.z)) < 48 && groundY < WORLD.waterLevel + 1;

  if (wheelY <= groundY + 0.02) {
    const onStrip = overRunway(state.pos.x, state.pos.z);
    const vImpact = -state.vspeed;
    const gentle = vImpact < 4.5 && Math.abs(state.roll) < 0.3 && Math.abs(state.pitch) < 0.25;

    // Already rolling out (including past the strip's end, onto the grass):
    // stay on the ground and keep decelerating, no new drama.
    if (state.onGround) {
      state.pos.y = groundY + PLANE.gearHeight;
      state.pitch = 0;
      state.roll = 0;
      state.vel.y = 0;
      const braking = ctrl.brake ? 9 : 2.2;
      speed = Math.max(0, speed - braking * dt);
      state.speed = speed;
      state.vel.copy(f).multiplyScalar(speed);
      state.vel.y = 0;
      if (speed < 2) {
        state.landed = true;
        return { type: 'landed', speed, centreline: Math.abs(state.pos.z - WORLD.airfield.z) };
      }
      return null;
    }

    if (onStrip && state.gearDown && gentle) {
      // Touchdown on the runway: roll out.
      state.onGround = true;
      state.pos.y = groundY + PLANE.gearHeight;
      state.pitch = 0;
      state.roll = 0;
      state.vel.y = 0;
      const braking = ctrl.brake ? 9 : 2.2;
      speed = Math.max(0, speed - braking * dt);
      state.speed = speed;
      state.vel.copy(f).multiplyScalar(speed);
      state.vel.y = 0;
      if (speed < 2) {
        state.landed = true;
        return { type: 'landed', speed, centreline: Math.abs(state.pos.z - WORLD.airfield.z) };
      }
      return { type: 'touchdown', speed, centreline: Math.abs(state.pos.z - WORLD.airfield.z) };
    }
    if (inWater) {
      state.crashed = true;
      return { type: 'crashed', reason: 'ditched in the river' };
    }
    if (vImpact > 7 || !state.gearDown) {
      state.crashed = true;
      return { type: 'crashed', reason: vImpact > 7 ? 'hit the ground too hard' : 'belly landing at speed' };
    }
    if (onStrip && state.gearDown) {
      // Fast or firm arrival on the strip: it holds together, barely.
      state.damage += 22;
      state.pos.y = groundY + PLANE.gearHeight + 1.2;
      state.vel.y = Math.abs(state.vspeed) * 0.25;
      state.speed = Math.max(0, speed * 0.6);
      if (state.damage >= PLANE.maxDamage) {
        state.crashed = true;
        return { type: 'crashed', reason: 'airframe gave out after a hard runway arrival' };
      }
      return { type: 'rough-landing', damage: state.damage };
    }
    if (speed > 55) {
      state.crashed = true;
      return { type: 'crashed', reason: 'hit the ground at speed' };
    }
    // A rough but survivable field landing: damage and a bounce.
    state.damage += 18;
    state.pos.y = groundY + PLANE.gearHeight + 1.5;
    state.vel.y = Math.abs(state.vspeed) * 0.3;
    state.speed = Math.max(0, speed * 0.55);
    if (state.damage >= PLANE.maxDamage) {
      state.crashed = true;
      return { type: 'crashed', reason: 'airframe gave out after a hard field landing' };
    }
    return { type: 'rough-landing', damage: state.damage };
  }
  state.onGround = false;
  if (state.damage >= PLANE.maxDamage) {
    state.crashed = true;
    return { type: 'crashed', reason: 'airframe failure' };
  }
  return null;
}

// Sync the visible model with the flight state.
export function syncPlaneModel(model, state, dt, timeSec) {
  model.position.copy(state.pos);
  model.rotation.order = 'YXZ';
  model.rotation.set(-state.pitch, state.heading, state.roll);
  const prop = model.userData.prop;
  if (prop) {
    const rpm = state.engineOn ? 6 + state.throttle * 42 : 0.5;
    prop.rotation.z += rpm * dt;
  }
  // Strobe blink: a short double flash every second.
  const tail = model.userData.tailLight;
  if (tail) {
    const phase = timeSec % 1;
    tail.emissiveIntensity = phase < 0.06 || (phase > 0.15 && phase < 0.21) ? 3.5 : 0.15;
  }
}

export function drawCockpitPanel(panelGroup, state) {
  const canvas = panelGroup.userData.canvas;
  const g = canvas.getContext('2d');
  g.fillStyle = '#1a2129';
  g.fillRect(0, 0, 1024, 320);
  // Soft panel glow.
  const grad = g.createLinearGradient(0, 0, 0, 320);
  grad.addColorStop(0, 'rgba(90,140,190,0.12)');
  grad.addColorStop(1, 'rgba(0,0,0,0.25)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 1024, 320);

  // Artificial horizon (centre-left).
  const hx = 190;
  const hy = 150;
  const hr = 105;
  g.save();
  g.beginPath();
  g.arc(hx, hy, hr, 0, Math.PI * 2);
  g.clip();
  g.translate(hx, hy);
  g.rotate(-state.roll);
  g.translate(0, state.pitch * 220);
  g.fillStyle = '#3f7ec2';
  g.fillRect(-hr, -hr * 2, hr * 2, hr * 2);
  g.fillStyle = '#7a5a34';
  g.fillRect(-hr, 0, hr * 2, hr * 2);
  g.restore();
  g.beginPath();
  g.arc(hx, hy, hr, 0, Math.PI * 2);
  g.lineWidth = 5;
  g.strokeStyle = '#c8d4e0';
  g.stroke();
  g.strokeStyle = '#ffd34d';
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(hx - 42, hy);
  g.lineTo(hx + 42, hy);
  g.stroke();
  g.fillStyle = '#e8f0f8';
  g.font = 'bold 20px monospace';
  g.textAlign = 'center';
  g.fillText('ATTITUDE', hx, hy + hr + 26);

  drawGauge(g, 400, 150, 100, 'AIRSPEED kt', String(Math.round(state.speed * 1.944)), state.speed / 120, state.stalled);
  drawGauge(g, 610, 150, 100, 'ALTITUDE m', String(Math.round(state.pos.y)), clamp(state.pos.y / 900, 0, 1), false);
  drawGauge(g, 800, 150, 100, 'RPM %', String(Math.round(state.throttle * 100)), state.throttle, !state.engineOn);

  // Fuel and damage bars on the right edge.
  g.fillStyle = '#e8f0f8';
  g.font = 'bold 20px monospace';
  g.textAlign = 'left';
  g.fillText('FUEL', 930, 60);
  g.fillStyle = '#222a33';
  g.fillRect(930, 72, 70, 14);
  g.fillStyle = state.fuel < 20 ? '#ff5544' : '#35d07f';
  g.fillRect(930, 72, 70 * (state.fuel / 100), 14);
  g.fillStyle = '#e8f0f8';
  g.fillText('DMG', 930, 130);
  g.fillStyle = '#222a33';
  g.fillRect(930, 142, 70, 14);
  g.fillStyle = state.damage > 60 ? '#ff5544' : '#ffc46b';
  g.fillRect(930, 142, 70 * (state.damage / 100), 14);

  // Gear and flap lamps.
  const lamp = (x, label, on, colour) => {
    g.beginPath();
    g.arc(x, 250, 16, 0, Math.PI * 2);
    g.fillStyle = on ? colour : '#2a323c';
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = '#3a4a5a';
    g.stroke();
    g.fillStyle = '#c8d4e0';
    g.font = 'bold 18px monospace';
    g.textAlign = 'center';
    g.fillText(label, x, 292);
  };
  lamp(400, 'GEAR', state.gearDown, '#35d07f');
  lamp(500, 'FLAPS', state.flapAmount > 0.4, '#35d07f');
  lamp(600, 'STALL', state.stalled, '#ff5544');
  lamp(700, 'FUEL LOW', state.fuel < 20, '#ff5544');

  panelGroup.userData.texture.needsUpdate = true;
}

export { buildPlaneModel, buildCockpitPanel };
