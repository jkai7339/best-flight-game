// Sky Courier — bootstrap and the game loop.
// One job: own the renderer, the scene and the state machine (menu, flying,
// paused, over), and call every other module in the right order each frame.

import * as THREE from 'three';
import { WORLD } from './config.js';
import {
  buildTerrainMesh,
  buildRiverMesh,
  buildAirfield,
  buildForestAndRocks,
  heightAt,
} from './terrain.js';
import {
  buildPlaneModel,
  buildCockpitPanel,
  createAircraftState,
  stepFlight,
  syncPlaneModel,
  drawCockpitPanel,
} from './aircraft.js';
import { buildSkyDome, buildClouds, driftClouds, buildCompassRose } from './scenery.js';
import { animateRings, checkRingPass } from './rings.js';
import {
  createMission,
  updateMission,
  scoreRingPass,
  applyRingHighlights,
} from './missions.js';
import { createParticleSystem } from './particles.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { createCameraRig } from './camera.js';
import { createHUD } from './hud.js';
import { parseShotScene, poseScene, autopilotControls } from './shots.js';

const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xcfe4f7, 900, 5400);

const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.5, 12000);

const sunDir = new THREE.Vector3(0.45, 0.55, 0.35).normalize();
const sun = new THREE.DirectionalLight(0xfff2c8, 1.7);
sun.position.copy(sunDir).multiplyScalar(1000);
scene.add(sun);
// A soft fill from the opposite side, so the plane never reads black
// against the valley when the sun is behind it.
const fill = new THREE.DirectionalLight(0xdfeaf5, 0.55);
fill.position.set(-400, 300, -600);
scene.add(fill);
scene.add(new THREE.HemisphereLight(0xbfd9ff, 0x6b7a4a, 0.95));

scene.add(buildSkyDome());
scene.add(buildTerrainMesh());
scene.add(buildRiverMesh());
scene.add(buildForestAndRocks());
scene.add(buildCompassRose());
const airfield = buildAirfield();
scene.add(airfield);
const { group: cloudGroup, clouds } = buildClouds();
scene.add(cloudGroup);

const planeModel = buildPlaneModel();
scene.add(planeModel);
const cockpitPanel = buildCockpitPanel();
cockpitPanel.position.set(0, 0.1, 1.75);
planeModel.add(cockpitPanel);
const prop = planeModel.userData.prop;
const bodyParts = planeModel.children.filter((c) => c !== prop && c !== cockpitPanel);

const particles = createParticleSystem(scene);
const audio = createAudio();
const input = createInput(canvas);
const cameraRig = createCameraRig(camera);
const hud = createHUD();

const BEST_KEY = 'skycourier-best-v1';
function loadBest() {
  try {
    return JSON.parse(localStorage.getItem(BEST_KEY) ?? '{}');
  } catch {
    return {};
  }
}
function saveBest(best) {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(best));
  } catch {
    /* storage may be unavailable; best scores are a nicety */
  }
}

// ---------------------------------------------------------------------------
// Game state
// ---------------------------------------------------------------------------

let screen = 'menu'; // menu | flying | paused | over
let mission = null;
let autopilot = { active: false };
let crashTimer = 0;
let menuTime = 6; // start the title orbit at a front-quarter view of the plane
let framesRendered = 0;
let shotScene = parseShotScene();

// The menu's parked showpiece: the plane sitting on the runway threshold,
// valley behind it, so the title screen shows the whole aeroplane.
const parked = createAircraftState();
parked.pos.set(WORLD.airfield.x - 320, WORLD.airfieldElevation + 1.6, WORLD.airfield.z);
parked.heading = 1.15;
parked.speed = 0;
parked.throttle = 0;
let displayedState = parked;

function setPlaneVisibility() {
  const cockpit = cameraRig.mode === 'cockpit' && screen === 'flying';
  bodyParts.forEach((part) => {
    part.visible = !cockpit;
  });
  cockpitPanel.visible = cockpit;
  // In the cockpit the whole prop would fill the windscreen; hide it there.
  // The translucent disc still reads as a spinning prop from outside.
  prop.visible = !cockpit;
  const blades = planeModel.userData.blades ?? [];
  blades.forEach((b) => {
    b.visible = !cockpit;
  });
}

function startMission(missionId) {
  if (mission?.ringSet) scene.remove(mission.ringSet.group);
  mission = createMission(missionId);
  if (mission.ringSet) {
    scene.add(mission.ringSet.group);
    applyRingHighlights(mission);
  }
  autopilot = { active: false };
  cameraRig.mode = 'chase';
  cameraRig.initialised = false;
  crashTimer = 0;
  screen = 'flying';
  displayedState = mission.state;
  setPlaneVisibility();
  hud.showOnly(['hud']);
  audio.ensure();
  audio.click();
  hud.log(`${mission.def.name} — ${mission.def.tagline}`);
}

function returnToMenu() {
  if (mission?.ringSet) scene.remove(mission.ringSet.group);
  mission = null;
  autopilot = { active: false };
  cameraRig.mode = 'chase';
  screen = 'menu';
  displayedState = parked;
  setPlaneVisibility();
  hud.showMenu(loadBest(), startMission);
  hud.log('Back at the strip. Pick a sortie.');
}

function showEndScreen() {
  screen = 'over';
  const best = loadBest();
  if (mission.phase === 'complete' && (!best[mission.id] || mission.score > best[mission.id])) {
    best[mission.id] = mission.score;
    saveBest(best);
  }
  hud.showEnd(mission);
}

// Shot mode: skip the menu, pose the scene, hold it steady.
if (shotScene && shotScene !== 'menu') {
  const missionId = shotScene === 'landing' ? 'landing' : shotScene === 'cockpit' ? 'courier' : 'rings';
  startMission(missionId);
  autopilot = poseScene(shotScene, mission, cameraRig);
  applyRingHighlights(mission);
  setPlaneVisibility();
} else {
  hud.showMenu(loadBest(), startMission);
}
setPlaneVisibility();

document.getElementById('end-again').addEventListener('click', () => {
  audio.click();
  if (mission) startMission(mission.id);
});
document.getElementById('end-menu').addEventListener('click', () => {
  audio.click();
  returnToMenu();
});

// ---------------------------------------------------------------------------
// The loop
// ---------------------------------------------------------------------------

const clock = new THREE.Clock();
let prevPos = new THREE.Vector3();
let exhaustAccumulator = 0;
let physicsTime = 0; // accumulated clamped dt: the game's own clock

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  framesRendered++;
  physicsTime += dt;

  input.poll(dt);

  // Global single-press actions.
  if (input.action('mute')) {
    const muted = audio.toggleMute();
    hud.log(muted ? 'Sound muted.' : 'Sound on.');
  }

  if (screen === 'menu') {
    menuTime += dt;
    // Slow orbit around the parked plane.
    const a = menuTime * 0.12;
    camera.position.set(
      parked.pos.x + Math.sin(a) * 17,
      parked.pos.y + 6.5 + Math.sin(menuTime * 0.3) * 1.2,
      parked.pos.z + Math.cos(a) * 17,
    );
    camera.lookAt(parked.pos.x, parked.pos.y + 1, parked.pos.z);
    syncPlaneModel(planeModel, parked, dt, t);
    driftClouds(clouds, dt);
    animateWindsock(t);
  } else if (screen === 'flying') {
    if (input.action('pause')) {
      screen = 'paused';
      hud.showPause(
        () => {
          screen = 'flying';
          hud.showOnly(['hud']);
        },
        returnToMenu,
      );
    } else {
      flyFrame(dt, t);
    }
  } else if (screen === 'paused') {
    if (input.action('pause')) {
      screen = 'flying';
      hud.showOnly(['hud']);
    }
  } else if (screen === 'over') {
    if (input.action('restart') && mission) startMission(mission.id);
    // The wreck (or the parked winner) sits still; clouds keep drifting.
    driftClouds(clouds, dt);
    animateWindsock(t);
  }

  renderer.render(scene, camera);

  // Screenshot readiness: a few settled frames with the scene posed.
  if (framesRendered === 6) {
    window.__gameReady = true;
    window.__skyCourier = {
      scene: shotScene,
      screen,
      mission: mission ? mission.id : null,
      score: mission ? mission.score : 0,
    };
  }
  input.endFrame();
}

function flyFrame(dt, t) {
  const state = mission.state;
  prevPos.copy(state.pos);

  // Camera mode and gear/flaps toggles.
  if (input.action('camera')) {
    cameraRig.toggle();
    setPlaneVisibility();
    hud.log(cameraRig.mode === 'cockpit' ? 'Cockpit view.' : 'Chase view.');
  }
  if (input.action('gear')) {
    state.gearDown = !state.gearDown;
    hud.log(state.gearDown ? 'Gear down.' : 'Gear up.');
    audio.click();
  }
  if (input.action('flaps')) {
    state.flapTarget = state.flapTarget > 0.5 ? 0 : 1;
    hud.log(state.flapTarget > 0.5 ? 'Flaps down.' : 'Flaps up.');
    audio.click();
  }
  if (input.action('restart')) {
    startMission(mission.id);
    return;
  }

  // Controls: autopilot in shot mode, the pilot's hands otherwise.
  const auto = autopilotControls(autopilot, state);
  const ctrl = auto ?? {
    elevator: input.elevator,
    aileron: input.aileron,
    rudder: input.rudder,
    throttle: input.throttle,
    brake: input.brake,
  };
  state.throttle = ctrl.throttle;

  const flightEvent = stepFlight(state, ctrl, dt);
  updateMission(mission, flightEvent, dt);

  // Ring crossings, in course order.
  if (mission.ringSet && mission.phase === 'flying') {
    const ring = mission.ringSet.rings[mission.nextRing];
    if (ring) {
      const pass = checkRingPass(ring, prevPos, state.pos);
      if (pass) {
        scoreRingPass(mission, pass);
        audio.ringChime(pass.perfect);
        particles.burst(ring.position, 26, 0xffa733, 16, 1.0);
        hud.log(
          pass.perfect
            ? `Ring ${pass.index + 1} — dead centre!`
            : `Ring ${pass.index + 1} flown.`,
        );
        applyRingHighlights(mission);
      }
    }
    animateRings(mission.ringSet.rings, mission.nextRing, t);
  }

  // Flight event feedback.
  if (flightEvent) {
    if (flightEvent.type === 'touchdown') {
      audio.touchdown();
      const wheelPos = state.pos.clone();
      wheelPos.y -= 1.4;
      particles.burst(wheelPos, 10, 0xcfc8b8, 4, 0.7);
    } else if (flightEvent.type === 'rough-landing') {
      audio.touchdown();
      hud.log('Rough field landing — airframe took damage.');
    } else if (flightEvent.type === 'crashed') {
      audio.crash();
      particles.burst(state.pos, 60, 0xff7a2a, 22, 1.6);
      particles.burst(state.pos, 40, 0x555555, 10, 2.4);
      hud.log(`Crashed — ${flightEvent.reason}.`);
    }
  }

  // Exhaust puffs at high throttle. They keep 95% of the plane's velocity,
  // so they trail gently off the tail instead of sweeping past the camera.
  exhaustAccumulator += dt;
  if (state.engineOn && state.throttle > 0.75 && exhaustAccumulator > 0.12) {
    exhaustAccumulator = 0;
    const exhaust = new THREE.Vector3(-0.9, -0.3, -2.2).applyMatrix4(planeModel.matrixWorld);
    particles.spawn(exhaust, state.vel.clone().multiplyScalar(0.95), 0.45, 0x9aa0a6, 0.8);
  }

  // Camera, model, instruments, world life.
  cameraRig.update(state, planeModel, dt);
  syncPlaneModel(planeModel, state, dt, t);
  if (cameraRig.mode === 'cockpit') drawCockpitPanel(cockpitPanel, state);
  hud.update(state, mission, cameraRig.mode, t);
  audio.update(state.throttle, state.speed, state.engineOn);
  particles.update(dt);
  driftClouds(clouds, dt);
  animateWindsock(t);

  // Mission end: crash waits a beat so the wreck is seen, then the debrief.
  if (mission.phase === 'crashed') {
    crashTimer += dt;
    if (crashTimer > 1.4) showEndScreen();
  } else if (mission.phase === 'complete' || mission.phase === 'failed') {
    showEndScreen();
  }

  // Keep the shot harness honest about what the game is doing.
  window.__skyCourier = {
    scene: shotScene,
    screen,
    mission: mission.id,
    phase: mission.phase,
    score: mission.score,
    ringsPassed: mission.ringsPassed,
    gatesPassed: mission.gatesPassed,
    attemptsLeft: mission.attemptsLeft,
    speed: Math.round(state.speed),
    alt: Math.round(state.pos.y),
    pitch: Math.round(state.pitch * 1000) / 1000,
    roll: Math.round(state.roll * 1000) / 1000,
    heading: Math.round(state.heading * 1000) / 1000,
    throttle: Math.round(state.throttle * 100) / 100,
    ap: autopilot.active,
    ptime: Math.round(physicsTime * 10) / 10,
    time: Math.round(t * 10) / 10,
    fuel: Math.round(state.fuel),
  };
}

function animateWindsock(t) {
  const sock = airfield.userData.windsock;
  if (!sock) return;
  const cone = sock.userData.cone;
  // Wind from the north-west, with a flutter.
  sock.rotation.y = -0.7 + Math.sin(t * 0.9) * 0.08;
  if (cone) cone.rotation.x = Math.sin(t * 2.3) * 0.12;
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

animate();
