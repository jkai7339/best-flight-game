// Sky Courier — missions: what each sortie asks for and how it is scored.
// One job: hold the objective list, the clock, the score and the end state
// for the mission the pilot picked; the flight model stays in aircraft.js.

import * as THREE from 'three';
import { MISSIONS, WORLD } from './config.js';
import { RING_COURSE, GATE_COURSE, buildRingSet, updateRingHighlights, resetRings } from './rings.js';
import { createAircraftState } from './aircraft.js';
import { heightAt } from './terrain.js';

export function createMission(missionId) {
  const def = MISSIONS[missionId];
  const state = createAircraftState();
  const mission = {
    id: missionId,
    def,
    state,
    score: 0,
    timeLeft: def.timeLimit,
    elapsed: 0,
    nextRing: 0,
    ringsPassed: 0,
    gatesPassed: 0,
    attemptsLeft: missionId === 'landing' ? 3 : 1,
    phase: 'flying', // flying | complete | failed | crashed
    endReason: '',
    endTitle: '',
    log: [],
    ringSet: null,
    bestLanding: null,
  };

  if (missionId === 'rings') {
    mission.ringSet = buildRingSet(RING_COURSE);
    // Start on the river, south end of the course, heading +Z up the valley.
    state.pos.set(-480, heightAt(-480, -2900) + 150, -2900);
    state.heading = 0; // forward (0,0,1): +Z, toward the first ring
    state.speed = 55;
    state.vel.set(0, 0, 55);
    state.throttle = 0.7;
  } else if (missionId === 'courier') {
    mission.ringSet = buildRingSet(GATE_COURSE);
    state.pos.set(-560, heightAt(-560, -2300) + 140, -2300);
    state.heading = 0;
    state.speed = 55;
    state.vel.set(0, 0, 55);
    state.throttle = 0.7;
  } else {
    // Bush Landing: on final for runway 09, 2.6 km out, gear down.
    state.pos.set(WORLD.airfield.x - 2600, WORLD.airfieldElevation + 320, WORLD.airfield.z);
    state.heading = Math.PI / 2; // east, down the runway
    state.speed = 62;
    state.vel.set(62, -2.5, 0);
    state.throttle = 0.45;
    state.gearDown = true;
    state.flapTarget = 1;
  }
  mission.log.push(`${def.name} — ${def.tagline}`);
  return mission;
}

export function missionObjectiveText(mission) {
  const { id, nextRing, ringsPassed, gatesPassed } = mission;
  if (id === 'rings') return `Rings ${ringsPassed}/10 — next: ring ${nextRing + 1}`;
  if (id === 'courier') {
    if (gatesPassed < 4) return `Gates ${gatesPassed}/4 — next: gate ${nextRing + 1}`;
    return 'All gates clear — land on runway 09';
  }
  return `Land on runway 09 — attempts left: ${mission.attemptsLeft}`;
}

export function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

function addScore(mission, points, note) {
  mission.score += points;
  mission.log.push(`+${points} — ${note}`);
}

// Called every frame while flying; returns flight events for the HUD/audio.
export function updateMission(mission, flightEvent, dt) {
  if (mission.phase !== 'flying') return;
  mission.elapsed += dt;
  mission.timeLeft -= dt;

  if (mission.timeLeft <= 0) {
    mission.phase = 'failed';
    mission.endReason = 'Out of time — the sortie window closed.';
    mission.endTitle = 'Time Up';
    return;
  }
  if (mission.state.fuel <= 0 && mission.state.speed < 8 && !mission.state.onGround) {
    // Out of fuel and out of flying speed over rough ground: the sortie ends.
    mission.phase = 'failed';
    mission.endReason = 'Fuel exhausted — forced down short of the strip.';
    mission.endTitle = 'Out of Fuel';
    return;
  }

  if (flightEvent) {
    if (flightEvent.type === 'crashed') {
      mission.phase = 'crashed';
      mission.endReason = flightEvent.reason;
      mission.endTitle = 'Crashed';
      return;
    }
    if (flightEvent.type === 'landed') {
      handleLanding(mission, flightEvent);
      return;
    }
    if (flightEvent.type === 'rough-landing') {
      mission.log.push(`Rough field landing — airframe damage ${Math.round(mission.state.damage)}%`);
      return;
    }
    if (flightEvent.type === 'touchdown') {
      mission.log.push('Wheels down on the strip…');
    }
  }
}

function handleLanding(mission, event) {
  const state = mission.state;
  const vs = Math.abs(event.speed);
  const centre = event.centreline;
  // Landing quality: gentle and on the centreline scores best.
  const softness = Math.max(0, 1 - vs / 30);
  const centreScore = Math.max(0, 1 - centre / 17);
  const quality = Math.round((softness * 0.6 + centreScore * 0.4) * 100);
  const base = mission.def.landingScore;
  const points = Math.round(base * (0.35 + 0.65 * (quality / 100)));
  const landing = { quality, points, centre: Math.round(centre), speed: Math.round(vs) };

  if (mission.id === 'landing') {
    if (!mission.bestLanding || points > mission.bestLanding.points) {
      mission.bestLanding = landing;
    }
    addScore(mission, points, `Landing ${quality}/100 — ${Math.round(centre)} m off centreline`);
    mission.attemptsLeft -= 1;
    if (mission.attemptsLeft > 0) {
      // Reposition for another approach.
      mission.log.push(`Attempt ${3 - mission.attemptsLeft + 1} done — repositioning for the next approach.`);
      resetForLandingAttempt(mission);
      return;
    }
    mission.phase = 'complete';
    mission.endTitle = 'Sortie Complete';
    mission.endReason = `Best landing ${mission.bestLanding.quality}/100, ${mission.bestLanding.points} points.`;
    // Fuel bonus.
    const fuelBonus = Math.round(state.fuel * 2);
    if (fuelBonus > 0) addScore(mission, fuelBonus, `Fuel remaining bonus`);
    return;
  }

  if (mission.id === 'courier') {
    if (mission.gatesPassed < 4) {
      // Landed early with the mail undelivered: the sortie fails.
      mission.phase = 'failed';
      mission.endReason = 'Down on the strip with gates still unflown — the mail never arrived.';
      mission.endTitle = 'Mail Undelivered';
      return;
    }
    addScore(mission, points, `Delivery landed ${quality}/100`);
    const fuelBonus = Math.round(state.fuel * 2);
    if (fuelBonus > 0) addScore(mission, fuelBonus, 'Fuel remaining bonus');
    mission.phase = 'complete';
    mission.endTitle = 'Mail Delivered';
    mission.endReason = `Cargo down safe on runway 09 — landing ${quality}/100.`;
    return;
  }

  // Ring Run: landing early ends the run with what was scored.
  mission.phase = 'complete';
  mission.endTitle = 'Run Over';
  mission.endReason = `Landed with ${mission.ringsPassed}/10 rings flown.`;
}

function resetForLandingAttempt(mission) {
  const state = mission.state;
  state.pos.set(WORLD.airfield.x - 2600, WORLD.airfieldElevation + 320, WORLD.airfield.z);
  state.heading = Math.PI / 2;
  state.pitch = 0;
  state.roll = 0;
  state.speed = 62;
  state.vel.set(62, -2.5, 0);
  state.throttle = 0.45;
  state.gearDown = true;
  state.flapTarget = 1;
  state.landed = false;
  state.onGround = false;
  state.crashed = false;
}

// Score a ring/gate pass. Called by main when rings.js reports a crossing.
export function scoreRingPass(mission, pass) {
  const isGate = mission.id === 'courier';
  const base = isGate ? mission.def.gateScore : mission.def.ringScore;
  let points = base;
  if (pass.perfect) points += isGate ? 150 : mission.def.centreBonus;
  if (isGate) {
    mission.gatesPassed += 1;
    mission.nextRing += 1;
    addScore(mission, points, `Gate ${pass.index + 1} flown${pass.perfect ? ' — dead centre' : ''}`);
    if (mission.gatesPassed === 4) {
      mission.log.push('All gates clear — bring her home to runway 09.');
    }
  } else {
    mission.ringsPassed += 1;
    mission.nextRing += 1;
    addScore(mission, points, `Ring ${pass.index + 1} flown${pass.perfect ? ' — dead centre' : ''}`);
    if (mission.ringsPassed === 10) {
      // Time bonus: faster runs pay more.
      const timeBonus = Math.round(Math.max(0, mission.timeLeft) * 3);
      if (timeBonus > 0) addScore(mission, timeBonus, 'Time bonus');
      mission.phase = 'complete';
      mission.endTitle = 'Course Complete';
      mission.endReason = `All ten rings flown with ${formatClock(mission.timeLeft)} to spare.`;
    }
  }
}

export function applyRingHighlights(mission) {
  if (mission.ringSet) updateRingHighlights(mission.ringSet.rings, mission.nextRing);
}

export function resetMissionRings(mission) {
  if (mission.ringSet) {
    resetRings(mission.ringSet.rings);
    mission.nextRing = 0;
    mission.ringsPassed = 0;
    mission.gatesPassed = 0;
    applyRingHighlights(mission);
  }
}
