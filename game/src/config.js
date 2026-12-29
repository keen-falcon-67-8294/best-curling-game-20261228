// Shared constants for Button & Broom.
//
// World coordinates are metres on a stylised curling sheet:
//   x runs from the hack (0) toward the far house; the tee is at TEE_X.
//   y is lateral distance from the centre line, positive to the right when
//     looking from the hack toward the house.
// The renderer squeezes the length and stretches the width so the whole sheet
// fits a 16:9 screen; physics always works in true metres.

export const SHEET = {
  hackX: 0,
  nearHogX: 3.6,
  teeX: 24,
  farHogX: 17.6, // 6.4 m in front of the tee, as on a real sheet
  backX: 25.83, // back line, 1.83 m behind the tee
  endX: 27.2, // end of the playable ice past the back line
  halfWidth: 2.375, // sheet is 4.75 m wide
};

export const HOUSE = {
  x: SHEET.teeX,
  y: 0,
  twelveFoot: 1.83,
  eightFoot: 1.22,
  fourFoot: 0.61,
  button: 0.152,
};

export const STONE_R = 0.145; // a curling stone is about 29 cm across
export const STONES_PER_END = 8; // per team

export const PHYSICS = {
  // Ice friction as a constant deceleration. Tuned faster than real ice so a
  // draw to the tee takes about six seconds instead of twenty-five, while
  // still leaving time to sweep, shout, and regret.
  friction: 0.85,
  // Lateral curl acceleration at full rotation, scaled by how slow the stone
  // is travelling: curl bites late, which is the whole drama of the sport.
  curlAccel: 0.13,
  curlSpeedRef: 2.6, // speed at which curl reaches half strength
  restitution: 0.92, // stone-on-stone is lively but not billiard-perfect
  tangentialGrip: 0.06, // a whisper of throw transferred on contact
  stopSpeed: 0.045, // below this a stone is considered at rest
  sweepFrictionCut: 0.42, // sweeping removes up to 42% of friction
  sweepCurlCut: 0.55, // ...and straightens the line even more
  maxPowerSpeed: 9.6, // m/s at a full power bar: a heavy takeout
  minPowerSpeed: 4.2, // m/s at the bottom of the bar: a soft guard
};

export const TEAMS = [
  {
    id: 0,
    name: 'Maple Row',
    short: 'MAPLE',
    who: 'You',
    stone: '#d7263d',
    stoneDark: '#8f1424',
    stoneLight: '#ff7a8a',
    cloth: '#7a1220',
    accent: '#ffb3ba',
  },
  {
    id: 1,
    name: 'Northlight',
    short: 'NORTH',
    who: 'AI skip',
    stone: '#f2b705',
    stoneDark: '#9a7300',
    stoneLight: '#ffe27a',
    cloth: '#6e5400',
    accent: '#ffe9a3',
  },
];

export const DIFFICULTIES = [
  { id: 'club', label: 'Club night', aimError: 0.011, powerError: 0.028, candidates: 46 },
  { id: 'pro', label: 'Provincial pro', aimError: 0.006, powerError: 0.016, candidates: 90 },
  { id: 'champ', label: 'Championship', aimError: 0.0032, powerError: 0.009, candidates: 150 },
];

export const END_CHOICES = [4, 6, 8, 10];

/** Speed that stops a stone exactly at distance d under plain friction. */
export function drawSpeed(distance) {
  return Math.sqrt(2 * PHYSICS.friction * Math.max(0, distance));
}

/** Is a point inside the house (touching the twelve-foot counts)? */
export function inHouse(x, y) {
  const dx = x - HOUSE.x;
  const dy = y - HOUSE.y;
  return Math.hypot(dx, dy) <= HOUSE.twelveFoot + STONE_R;
}

/** In the free guard zone: between far hog and tee, outside the house. */
export function inFreeGuardZone(x, y) {
  return x > SHEET.farHogX && x < HOUSE.x && !inHouse(x, y) && Math.abs(y) <= SHEET.halfWidth;
}

/** Distance from a stone centre to the pin. */
export function distToPin(stone) {
  return Math.hypot(stone.x - HOUSE.x, stone.y - HOUSE.y);
}
