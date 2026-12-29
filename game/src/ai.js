// The Northlight skip. She reads the house the way a human skip does — by
// imagining shots: draws to spots, guards, freezes, takeouts at several
// weights — then simulates each one on the real physics and picks the
// position she would most like to leave. Difficulty is execution error and
// how many ideas she considers, never a different rule book.

import { HOUSE, SHEET, STONE_R, distToPin, drawSpeed, inFreeGuardZone, inHouse } from './config.js';
import { simulateShot, scorePosition } from './physics.js';

/**
 * How much a position is worth to `team`. Counting stones dominate, then
 * shot rock, then stones lurking in the house, then guards. Context bends
 * the values: a steal is gold without hammer, a blank is fine with it, and
 * late in a match points matter more than pretty guards.
 */
export function evaluatePosition(stones, team, ctx = {}) {
  const score = scorePosition(stones);
  const lateFactor = ctx.endsRemaining <= 1 ? 1.5 : ctx.endsRemaining === 2 ? 1.2 : 1;
  let value = 0;

  if (score.team === team) value += score.points * 2.3 * lateFactor + 0.55;
  else if (score.team !== null) value -= score.points * 2.3 * lateFactor + 0.55;

  for (const s of stones) {
    if (s.out) continue;
    const sign = s.team === team ? 1 : -1;
    if (inHouse(s.x, s.y)) {
      // Nearness to the pin is latent points, even if not counting yet.
      value += sign * Math.max(0, 1.95 - distToPin(s)) * 0.34;
      if (s.x > HOUSE.x) value += sign * 0.06; // buried behind the tee is safe
    } else if (inFreeGuardZone(s.x, s.y)) {
      // A centre guard is a wall; a corner guard is a suggestion.
      const centrality = 1 - Math.min(1, Math.abs(s.y) / 1.6);
      value += sign * (0.1 + centrality * 0.22);
    } else if (s.x > SHEET.farHogX && s.x < SHEET.backX) {
      value += sign * 0.04; // in play near the house, might be raised
    }
  }

  // Guards only earn their keep if they actually screen a counting stone.
  if (score.shotRock) {
    for (const s of stones) {
      if (s.out || s.team !== score.shotRock.team) continue;
      if (!inFreeGuardZone(s.x, s.y)) continue;
      const screened = Math.abs(s.y - score.shotRock.y) < 0.45 && s.x < score.shotRock.x;
      if (screened) value += (score.shotRock.team === team ? 1 : -1) * 0.3;
    }
  }

  // Hammer arithmetic when the end is about to finish: scoring hands the
  // hammer over, a blank keeps it where it is.
  if (ctx.endAlmostOver && ctx.endsRemaining > 0) {
    const hammerValue = 0.6;
    if (score.team === null) {
      value += ctx.hammerTeam === team ? hammerValue : -hammerValue;
    } else {
      value += score.team === team ? -hammerValue : hammerValue;
    }
    // Without hammer, holding them to one is a small victory; with hammer,
    // one point is a shrug and two is the plan.
    if (score.team !== null && score.points === 1) {
      value += score.team === team ? (ctx.hammerTeam === team ? -0.25 : 0.45) : ctx.hammerTeam === team ? 0.1 : -0.2;
    }
  }
  return value;
}

/** Lateral drift of a plain draw to the tee, measured on empty ice. */
function measureDrift(spin) {
  const { shooter } = simulateShot([], 0, 0, drawSpeed(SHEET.teeX), spin);
  return shooter.y;
}

let driftCache = null;
function drawDrift(spin) {
  if (!driftCache) driftCache = { '-1': measureDrift(-1), '1': measureDrift(1) };
  return driftCache[String(spin)];
}

/**
 * Build the candidate list. Each candidate: { angle, speed, spin, kind,
 * label, targetX } — targetX is where the skip hopes the stone ends up,
 * which the sweepers use to decide when to lean on the brooms.
 */
function candidates(stones, team, ctx) {
  const list = [];
  const add = (kind, label, tx, ty, speed, spin, aimDrift) => {
    const aimY = ty - aimDrift;
    list.push({
      kind,
      label,
      targetX: tx,
      targetY: ty,
      angle: Math.atan2(aimY, tx),
      speed,
      spin,
    });
  };

  const myStones = stones.filter((s) => !s.out && s.team === team);
  const oppStones = stones.filter((s) => !s.out && s.team !== team);
  const score = scorePosition(stones);
  const iCount = score.team === team;
  const theyCount = score.team !== null && score.team !== team;

  // --- Draws to spots in and around the house ---------------------------
  const drawSpots = [
    ['the button', HOUSE.x, 0],
    ['top four-foot', HOUSE.x - 0.85, 0],
    ['back four-foot', HOUSE.x + 0.8, 0],
    ['the left eight-foot', HOUSE.x - 0.2, -0.95],
    ['the right eight-foot', HOUSE.x - 0.2, 0.95],
    ['behind the tee', HOUSE.x + 1.25, 0.35],
    ['behind the tee', HOUSE.x + 1.25, -0.35],
    ['top twelve-foot', HOUSE.x - 1.55, 0.4],
    ['top twelve-foot', HOUSE.x - 1.55, -0.4],
  ];
  // Draw in behind our own guard, if we have one standing.
  for (const g of myStones) {
    if (inFreeGuardZone(g.x, g.y)) {
      drawSpots.push(['in behind the guard', Math.min(HOUSE.x + 0.4, g.x + 3.4), g.y]);
    }
  }
  for (const [label, tx, ty] of drawSpots) {
    for (const spin of [-1, 1]) {
      const drift = drawDrift(spin);
      for (const f of [0.985, 1.0, 1.02]) {
        add('draw', `draw to ${label}`, tx, ty, drawSpeed(tx) * f, spin, drift);
      }
    }
  }

  // --- Guards ------------------------------------------------------------
  const guardSpots = [
    ['a centre guard', 20.6, 0],
    ['a long centre guard', 19.4, 0],
    ['a corner guard', 20.9, -1.15],
    ['a corner guard', 20.9, 1.15],
    ['a tight guard', 21.9, 0],
  ];
  // Guard our shot rock specifically.
  if (iCount && score.shotRock) {
    guardSpots.push(['a guard on shot rock', Math.max(18.6, score.shotRock.x - 2.6), score.shotRock.y]);
  }
  for (const [label, tx, ty] of guardSpots) {
    for (const spin of [-1, 1]) {
      add('guard', label, tx, ty, drawSpeed(tx), spin, drawDrift(spin) * 0.85);
    }
  }

  // --- Takeouts, peels, raises, freezes ---------------------------------
  const hitTargets = oppStones
    .filter((s) => s.x > SHEET.farHogX - 0.5)
    .sort((a, b) => distToPin(a) - distToPin(b))
    .slice(0, 6);
  for (const t of hitTargets) {
    const inZone = inFreeGuardZone(t.x, t.y);
    const removable = !(inZone && ctx.stonesDelivered < 5);
    for (const spin of [-1, 1]) {
      if (removable) {
        for (const weight of [1.22, 1.42, 1.68]) {
          for (const offset of [-STONE_R * 0.55, 0, STONE_R * 0.55]) {
            add(
              'takeout',
              inHouse(t.x, t.y) ? 'the takeout' : 'the peel',
              t.x,
              t.y,
              drawSpeed(t.x) * weight,
              spin,
              drawDrift(spin) * 0.22 + offset,
            );
          }
        }
      }
      // Freeze: draw weight, stop glued to the front of their stone.
      if (inHouse(t.x, t.y)) {
        add('freeze', 'the freeze', t.x - STONE_R * 2.05, t.y, drawSpeed(t.x - 0.3) * 1.005, spin, drawDrift(spin));
      }
      // Tap-back: nudge it deeper and stay.
      add('tap', 'the tap-back', t.x, t.y, drawSpeed(t.x) * 1.06, spin, drawDrift(spin) * 0.7);
    }
  }

  // Raise our own guard into the house, or peel it when protecting a lead.
  for (const g of myStones) {
    if (!inFreeGuardZone(g.x, g.y)) continue;
    for (const spin of [-1, 1]) {
      add('raise', 'raise the guard', g.x, g.y, drawSpeed(g.x) * 1.1, spin, drawDrift(spin) * 0.55);
      if (ctx.protectLead) {
        add('peel-own', 'peel our own guard', g.x, g.y, drawSpeed(g.x) * 1.5, spin, drawDrift(spin) * 0.2);
      }
    }
  }

  // When they are counting and we have hammer with stones to spare, the
  // patient draw beats the hero takeout; the evaluator knows, but make sure
  // a soft option exists even with a cluttered house.
  if (theyCount && ctx.hammerTeam === team) {
    for (const spin of [-1, 1]) {
      add('draw', 'draw for the deuce', HOUSE.x + 0.55, score.shotRock.y > 0 ? -0.75 : 0.75,
        drawSpeed(HOUSE.x + 0.55), spin, drawDrift(spin));
    }
  }

  return list;
}

/**
 * Choose and "throw" a shot: evaluate candidates by simulation, keep the
 * best, then bend it by the skip's execution error.
 * ctx: { hammerTeam, stonesDelivered, stonesLeftAfter, endsRemaining,
 *        protectLead, difficulty }
 */
export function chooseShot(stones, team, ctx, rng) {
  const diff = ctx.difficulty;
  let list = candidates(stones, team, ctx);
  // Club skips consider fewer ideas; championship skips consider them all
  // plus small variations on a theme.
  if (list.length > diff.candidates) {
    list = rng.shuffle(list).slice(0, diff.candidates);
  } else if (diff.candidates > list.length) {
    const extra = [];
    for (const c of list) {
      extra.push({ ...c, angle: c.angle + rng.gauss() * 0.004, speed: c.speed * (1 + rng.gauss() * 0.008) });
    }
    list = list.concat(extra.slice(0, diff.candidates - list.length));
  }

  const evalCtx = {
    ...ctx,
    endAlmostOver: ctx.stonesLeftAfter <= 1,
  };
  let best = null;
  let bestValue = -Infinity;
  for (const c of list) {
    const { stones: after } = simulateShot(stones, team, c.angle, c.speed, c.spin);
    // The free guard rule would undo a removal; do not reward planning one.
    let value = evaluatePosition(after, team, evalCtx);
    if (c.kind === 'takeout' && ctx.stonesDelivered < 5) value -= 0.4;
    value += rng.next() * 0.015; // tie-break wobble, seeded
    if (value > bestValue) {
      bestValue = value;
      best = c;
    }
  }

  // Execution: the arm is human even when the brain is not.
  const angle = best.angle + rng.gauss() * diff.aimError;
  const speed = best.speed * (1 + rng.gauss() * diff.powerError);
  return { ...best, angle, speed, plannedValue: bestValue };
}

/**
 * Should the sweepers be on this stone right now? Sweep a draw that is
 * dying short of its target, or hold the line when it is curling away.
 * Returns 0..1 intensity.
 */
export function sweepDecision(stone, plan) {
  if (!stone.moving || !plan) return 0;
  const speed = Math.hypot(stone.vx, stone.vy);
  if (speed < 0.25) return 0;
  const stoppingX = stone.x + (stone.vx * Math.abs(stone.vx)) / (2 * 0.62);
  const shortBy = plan.targetX - stoppingX;
  if (plan.kind === 'draw' || plan.kind === 'guard' || plan.kind === 'freeze') {
    if (shortBy > 0.55) return 1;
    if (shortBy > 0.15) return 0.65;
    // Curling off line: sweep to straighten.
    if (Math.abs(stone.y - plan.targetY) > 0.5 && stone.x < plan.targetX - 3) return 0.5;
    return 0;
  }
  // Takeout weight: only sweep to hold the line early.
  if (stone.x < 14 && Math.abs(stone.vy) > 0.12) return 0.7;
  return 0;
}
