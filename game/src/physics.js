// Stone physics: sliding, curling, colliding, and the small print of the
// rule book that can be decided from positions alone.
//
// A stone is a plain object:
//   { id, team, x, y, vx, vy, spin, angle, moving, out, delivered }
// spin is -1, 0 or +1 (the turn the thrower put on the handle). angle is the
// handle's visual rotation, advanced from spin and speed.

import { HOUSE, PHYSICS, SHEET, STONE_R, distToPin, inFreeGuardZone, inHouse } from './config.js';

let nextStoneId = 1;

export function makeStone(team, x, y) {
  return {
    id: nextStoneId++,
    team,
    x,
    y,
    vx: 0,
    vy: 0,
    spin: 0,
    angle: 0,
    moving: false,
    out: false,
    delivered: false,
    touchedStone: false,
  };
}

export function cloneStones(stones) {
  return stones.map((s) => ({ ...s }));
}

export function speedOf(s) {
  return Math.hypot(s.vx, s.vy);
}

/**
 * Advance every stone by dt seconds.
 *
 * opts.sweeping: 0..1 sweep intensity applied to opts.sweepStoneId (the
 *   delivered stone). Sweeping warms the ice in front of the stone, so it
 *   runs farther and straighter.
 * opts.onCollide(a, b, impact): called for each fresh stone contact.
 * Returns true while anything is still moving.
 */
export function stepPhysics(stones, dt, opts = {}) {
  const sub = Math.max(1, Math.ceil(dt / (1 / 240)));
  const h = dt / sub;
  let anyMoving = false;
  for (let i = 0; i < sub; i++) {
    for (const s of stones) {
      if (s.out || !s.moving) continue;
      anyMoving = true;
      integrate(s, h, opts);
    }
    collide(stones, opts);
    for (const s of stones) {
      if (s.out || !s.moving) continue;
      if (speedOf(s) < PHYSICS.stopSpeed) {
        s.vx = 0;
        s.vy = 0;
        s.moving = false;
      }
      // Fully past the back line, off the side, or back behind the near hog
      // after a wild ricochet: the stone leaves play.
      if (
        s.x - STONE_R > SHEET.backX + 0.9 ||
        Math.abs(s.y) - STONE_R > SHEET.halfWidth ||
        s.x < SHEET.hackX - 1.2
      ) {
        s.out = true;
        s.moving = false;
        s.vx = 0;
        s.vy = 0;
      }
    }
  }
  return stones.some((s) => s.moving && !s.out);
}

function integrate(s, h, opts) {
  const speed = speedOf(s);
  if (speed <= 0) {
    s.moving = false;
    return;
  }
  const sweeping = opts.sweepStoneId === s.id ? clamp01(opts.sweeping ?? 0) : 0;

  // Curl: a lateral acceleration perpendicular to travel. It grows as the
  // stone slows (the famous late break) and sweeping holds the line.
  if (s.spin !== 0) {
    const bite = PHYSICS.curlSpeedRef / (PHYSICS.curlSpeedRef + speed);
    const accel = PHYSICS.curlAccel * bite * (1 - PHYSICS.sweepCurlCut * sweeping);
    const px = -s.vy / speed;
    const py = s.vx / speed;
    s.vx += px * accel * s.spin * h;
    s.vy += py * accel * s.spin * h;
  }

  // Friction opposes travel; sweeping melts a film of water under the
  // running band and cuts it substantially.
  const decel = PHYSICS.friction * (1 - PHYSICS.sweepFrictionCut * sweeping);
  const newSpeed = Math.max(0, speed - decel * h);
  const scale = speed > 0 ? newSpeed / speed : 0;
  s.vx *= scale;
  s.vy *= scale;

  s.x += s.vx * h;
  s.y += s.vy * h;
  // The handle turns slowly as the stone runs: about three revolutions on a
  // full draw, easing off as it dies.
  s.angle += s.spin * (0.55 + speed * 0.22) * h;
}

function collide(stones, opts) {
  const minDist = STONE_R * 2;
  for (let i = 0; i < stones.length; i++) {
    const a = stones[i];
    if (a.out) continue;
    for (let j = i + 1; j < stones.length; j++) {
      const b = stones[j];
      if (b.out) continue;
      if (!a.moving && !b.moving) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minDist * minDist || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      // Separate the overlap evenly so stones never interpenetrate.
      const push = (minDist - d) / 2 + 0.0005;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;

      const rvx = b.vx - a.vx;
      const rvy = b.vy - a.vy;
      const closing = rvx * nx + rvy * ny;
      if (closing >= 0) continue; // already separating

      // Equal masses: exchange the normal component of velocity, softened
      // by restitution, plus a trace of tangential throw.
      const impulse = (-(1 + PHYSICS.restitution) * closing) / 2;
      const tx = -ny;
      const ty = nx;
      const tangential = (rvx * tx + rvy * ty) * PHYSICS.tangentialGrip;
      a.vx -= impulse * nx + tangential * tx;
      a.vy -= impulse * ny + tangential * ty;
      b.vx += impulse * nx + tangential * tx;
      b.vy += impulse * ny + tangential * ty;
      a.moving = speedOf(a) >= PHYSICS.stopSpeed;
      b.moving = speedOf(b) >= PHYSICS.stopSpeed;
      a.touchedStone = true;
      b.touchedStone = true;
      // A struck stone picks up a hint of the shooter's rotation.
      if (b.spin === 0) b.spin = a.spin;
      if (a.spin === 0) a.spin = b.spin;
      if (opts.onCollide) opts.onCollide(a, b, Math.abs(closing));
    }
  }
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

/**
 * Simulate a delivery on a cloned stone set until everything rests.
 * Used for the aiming preview and by the AI skip to read the ice.
 * The delivered stone is appended; returns { stones, path, shooter } where
 * path is the shooter's sampled route.
 */
export function simulateShot(stones, team, angle, speed, spin, opts = {}) {
  const sim = cloneStones(stones);
  const shooter = makeStone(team, SHEET.hackX, 0);
  shooter.vx = Math.cos(angle) * speed;
  shooter.vy = Math.sin(angle) * speed;
  shooter.spin = spin;
  shooter.moving = true;
  shooter.delivered = true;
  sim.push(shooter);
  const path = [{ x: shooter.x, y: shooter.y }];
  const sweep = opts.sweep ?? 0;
  let t = 0;
  const dt = 1 / 120;
  let sample = 0;
  while (t < 30) {
    const moving = stepPhysics(sim, dt, { sweepStoneId: shooter.id, sweeping: sweep });
    t += dt;
    if (++sample % 6 === 0) path.push({ x: shooter.x, y: shooter.y });
    if (!moving) break;
  }
  path.push({ x: shooter.x, y: shooter.y });
  return { stones: sim, path, shooter };
}

/**
 * Score the position as it stands. Returns:
 *   { team: 0|1|null, points, counting: [stoneIds], shotRock: stone|null }
 * Only stones in the house can count; the closest stone's team scores one
 * for each of its stones nearer the pin than the opponent's best.
 */
export function scorePosition(stones) {
  const inPlay = stones.filter((s) => !s.out && inHouse(s.x, s.y));
  if (inPlay.length === 0) return { team: null, points: 0, counting: [], shotRock: null };
  const ranked = inPlay.slice().sort((a, b) => distToPin(a) - distToPin(b));
  const shotRock = ranked[0];
  const bestOther = ranked.find((s) => s.team !== shotRock.team);
  const limit = bestOther ? distToPin(bestOther) : Infinity;
  const counting = ranked.filter((s) => s.team === shotRock.team && distToPin(s) < limit);
  return { team: shotRock.team, points: counting.length, counting: counting.map((s) => s.id), shotRock };
}

/**
 * Judge a finished delivery against the house rules that remove stones:
 *  - hog line: a stone that stops short of fully crossing the far hog line
 *    without touching a stone in play is removed;
 *  - a stone that stops touching the side or beyond the back line is out
 *    (handled live in stepPhysics for the dramatic exits; this catches the
 *    gentle ones that die half over the line).
 * Mutates stones (marks out) and returns a list of human-readable notes.
 */
export function applyRestRules(stones, shooter) {
  const notes = [];
  for (const s of stones) {
    if (s.out) continue;
    if (Math.abs(s.y) > SHEET.halfWidth - STONE_R * 0.2) {
      s.out = true;
      notes.push('out the side');
    } else if (s.x - STONE_R > SHEET.backX) {
      s.out = true;
      notes.push('through the house');
    }
  }
  if (
    shooter &&
    !shooter.out &&
    !shooter.touchedStone &&
    shooter.x + STONE_R <= SHEET.farHogX
  ) {
    shooter.out = true;
    notes.push('hogged');
  }
  return notes;
}

/**
 * Free guard zone: during the first five stones of an end, an opponent's
 * guard in the zone may not be removed from play. Returns the offending
 * guard stones (present in `before`, gone or displaced out of the zone in
 * `after`) so the caller can restore them and remove the shooter.
 */
export function freeGuardViolations(before, after, shooterTeam, stonesDeliveredBefore) {
  if (stonesDeliveredBefore >= 5) return [];
  const afterById = new Map(after.map((s) => [s.id, s]));
  const violations = [];
  for (const s of before) {
    if (s.out || s.team === shooterTeam) continue;
    if (!inFreeGuardZone(s.x, s.y)) continue;
    const now = afterById.get(s.id);
    if (!now || now.out) violations.push(s);
  }
  return violations;
}

export { HOUSE };
