// Sky Courier — shared tuning constants and world layout.
// One job: every number the rest of the game agrees on lives here.

export const WORLD = {
  size: 6000, // terrain spans -3000 .. +3000 on x and z, metres
  half: 3000,
  airfield: { x: 700, z: 300 }, // airfield centre; runway runs east-west through it
  airfieldElevation: 55,
  flattenRadius: 650,
  runway: { length: 800, width: 34, headingDeg: 90 },
  waterLevel: 46, // river surface
  maxMountain: 560,
};

export const PLANE = {
  maxThrustAccel: 15, // m/s^2 at full throttle
  dragK: 0.00042, // quadratic drag coefficient
  inducedDragK: 0.55, // extra drag while banked hard
  flapDrag: 0.9,
  stallSpeed: 26, // m/s, flaps up
  stallSpeedFlaps: 21,
  maxSpeed: 118,
  cruiseSpeed: 72,
  pitchRate: 0.55, // rad/s at full elevator
  rollRate: 1.9, // rad/s at full aileron
  turnG: 9.81,
  gearHeight: 1.6, // metres from origin to wheels
  fuelCapacity: 100,
  fuelBurnBase: 0.55, // units per second at idle
  fuelBurnThrottle: 1.35, // extra units per second at full throttle
  maxDamage: 100,
};

export const MISSIONS = {
  rings: {
    id: 'rings',
    name: 'Ring Run',
    tagline: 'Thread ten sky rings down the river valley, then beat the clock.',
    prize: '10 rings · 6:00 limit',
    fuel: 100,
    timeLimit: 360,
    ringScore: 500,
    centreBonus: 250,
  },
  courier: {
    id: 'courier',
    name: 'Courier Run',
    tagline: 'Carry the mail through four canyon gates and set her down on runway 09.',
    prize: '4 gates + landing',
    fuel: 100,
    timeLimit: 420,
    gateScore: 400,
    landingScore: 800,
  },
  landing: {
    id: 'landing',
    name: 'Bush Landing',
    tagline: 'Three approaches, one strip. Grease the touchdown and hold the centreline.',
    prize: '3 attempts · scored landing',
    fuel: 100,
    timeLimit: 300,
    landingScore: 1000,
  },
};

export const COLOURS = {
  skyTop: 0x2f6fd0,
  skyHorizon: 0xcfe4f7,
  sun: 0xfff2c8,
  grass: 0x5d8a3c,
  grassDry: 0x8a9a4b,
  forest: 0x2f5d2a,
  rock: 0x8a8578,
  snow: 0xf2f5f7,
  sand: 0xc9b489,
  water: 0x2e6f9e,
  asphalt: 0x33363b,
  liveryCream: 0xf3ead2,
  liveryTeal: 0x1f7a6d,
  liveryOrange: 0xe8641c,
  ringNext: 0xff7a1a,
  ringDone: 0x35d07f,
  ringIdle: 0xffc46b,
};
