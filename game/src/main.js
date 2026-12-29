// Button & Broom — a complete curling match against an AI skip.
//
// Flow: title card (ends + opponent strength) -> ends of eight stones each,
// alternating, hammer throwing last -> score the end, hammer changes hands
// unless blanked -> extra end if tied -> final card and rematch.
// The player aims the skip's broom with the mouse, picks the turn, charges
// weight, releases, then sweeps the stone home. Northlight plans with the
// same physics the player is judged by (see ai.js).

import { DIFFICULTIES, END_CHOICES, HOUSE, PHYSICS, SHEET, STONES_PER_END, TEAMS, distToPin, drawSpeed, inHouse } from './config.js';
import { applyRestRules, cloneStones, freeGuardViolations, makeStone, scorePosition, simulateShot, speedOf, stepPhysics } from './physics.js';
import { chooseShot, sweepDecision } from './ai.js';
import { SoundBank } from './audio.js';
import { VIEW, drawScene, screenToWorld } from './render.js';
import { makeRng } from './rng.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
canvas.width = VIEW.w;
canvas.height = VIEW.h;

const params = new URLSearchParams(location.search);
const seedLabel = params.get('seed') || String(Math.floor(Math.random() * 900000 + 100000));
const rng = makeRng(seedLabel);
const sound = new SoundBank();

const state = {
  screen: 'title', // title | game | matchEnd
  overlay: null, // help | pause
  phase: 'title', // aim | charge | slide | aiThink | endBanner
  time: 0,
  seedLabel,
  titleRow: 0,
  endsIdx: 1,
  diffIdx: 1,
  endsTotal: END_CHOICES[1],
  difficulty: DIFFICULTIES[1],
  stones: [],
  end: 1,
  extraEnd: false,
  scores: [],
  totals: [0, 0],
  hammerTeam: 0,
  nextHammer: 0,
  turnTeam: 0,
  thrown: [0, 0],
  stonesDelivered: 0,
  aimTarget: { x: HOUSE.x, y: -0.75 },
  aimOffset: 0,
  spin: 1,
  power: 0,
  powerDir: 1,
  previewPath: null,
  previewKey: '',
  activeStone: null,
  activeTeam: 0,
  activeSpeed: 0,
  aiPlan: null,
  aiPlanLabel: '',
  aiTimer: 0,
  sweeping: 0,
  sweepHeld: false,
  brushTrail: [],
  countingIds: [],
  shotRockId: null,
  positionScore: { team: null, points: 0 },
  log: [],
  banner: null,
  turnLine: '',
  lastEndResult: null,
  matchOver: false,
  winner: 0,
  muted: false,
  speedMul: 1,
  frozen: false,
  beforeShot: null,
  collisionsThisShot: 0,
  shotClock: 0,
};

function announce(message) {
  if (statusEl) statusEl.textContent = message;
}

function log(team, text) {
  state.log.push({ team, text });
  if (state.log.length > 40) state.log.splice(0, state.log.length - 40);
}

function showBanner(title, sub = '', seconds = 2.6) {
  state.banner = { title, sub, since: state.time, until: state.time + seconds };
}

function refreshPosition() {
  const score = scorePosition(state.stones);
  state.positionScore = score;
  state.countingIds = score.counting;
  state.shotRockId = score.shotRock ? score.shotRock.id : null;
  return score;
}

// --- Match setup -------------------------------------------------------------
function startMatch() {
  state.screen = 'game';
  state.endsTotal = END_CHOICES[state.endsIdx];
  state.difficulty = DIFFICULTIES[state.diffIdx];
  state.scores = [];
  state.totals = [0, 0];
  state.end = 1;
  state.extraEnd = false;
  state.matchOver = false;
  state.log = [];
  // Coin toss for the opening hammer, from the seeded rng.
  state.hammerTeam = rng.chance(0.5) ? 0 : 1;
  log(null, `${TEAMS[state.hammerTeam].name} wins the toss and takes hammer.`);
  log(null, `${state.endsTotal} ends. Good curling!`);
  beginEnd();
  announce(`Match started. ${TEAMS[state.hammerTeam].name} has hammer in end one.`);
}

function beginEnd() {
  state.stones = [];
  state.thrown = [0, 0];
  state.stonesDelivered = 0;
  state.brushTrail = [];
  state.activeStone = null;
  state.aiPlan = null;
  state.aiPlanLabel = '';
  refreshPosition();
  showBanner(
    state.extraEnd ? 'EXTRA END' : `END ${state.end}`,
    `Hammer: ${TEAMS[state.hammerTeam].name} · ${TEAMS[1 - state.hammerTeam].name} throws first`,
    2.8,
  );
  nextTurn();
}

function firstThrower() {
  return 1 - state.hammerTeam;
}

function nextTurn() {
  const total = state.thrown[0] + state.thrown[1];
  if (total >= STONES_PER_END * 2) {
    scoreEnd();
    return;
  }
  state.turnTeam = total % 2 === 0 ? firstThrower() : state.hammerTeam;
  state.stonesDelivered = total;
  const stoneNo = state.thrown[state.turnTeam] + 1;
  if (state.turnTeam === 0) {
    state.phase = 'aim';
    state.power = 0;
    state.previewKey = '';
    state.turnLine = `Your stone ${stoneNo} of 8 — aim, charge, deliver`;
    announce(`Your turn, stone ${stoneNo} of 8. End ${state.end}, score ${state.totals[0]} to ${state.totals[1]}.`);
  } else {
    state.phase = 'aiThink';
    state.aiTimer = 1.05;
    state.turnLine = `Northlight stone ${stoneNo} of 8 — reading the house…`;
  }
  refreshPosition();
}

// --- Delivery ------------------------------------------------------------------
function deliver(team, angle, speed, spin, plan = null) {
  state.beforeShot = cloneStones(state.stones);
  state.collisionsThisShot = 0;
  const stone = makeStone(team, SHEET.hackX, 0);
  stone.vx = Math.cos(angle) * speed;
  stone.vy = Math.sin(angle) * speed;
  stone.spin = spin;
  stone.moving = true;
  stone.delivered = true;
  state.stones.push(stone);
  state.activeStone = stone;
  state.activeTeam = team;
  state.aiPlan = plan;
  state.aiPlanLabel = plan ? plan.label : '';
  state.sweeping = 0;
  state.brushTrail = [];
  state.shotClock = 0;
  state.phase = 'slide';
  state.turnLine = team === 0 ? 'Sweep her home — hold mouse or S!' : `Northlight: ${plan ? plan.label : 'stone away'}`;
  sound.release();
}

function playerDeliver() {
  const angle = Math.atan2(state.aimTarget.y, state.aimTarget.x) + state.aimOffset;
  const speed = PHYSICS.minPowerSpeed + state.power * (PHYSICS.maxPowerSpeed - PHYSICS.minPowerSpeed);
  deliver(0, angle, speed, state.spin, null);
  state.power = 0;
}

function aiDeliver() {
  const ctxForAi = {
    hammerTeam: state.hammerTeam,
    stonesDelivered: state.thrown[0] + state.thrown[1],
    stonesLeftAfter: STONES_PER_END * 2 - (state.thrown[0] + state.thrown[1]) - 1,
    endsRemaining: Math.max(0, state.endsTotal - state.end),
    protectLead: state.totals[1] > state.totals[0] && state.end >= state.endsTotal - 1,
    difficulty: state.difficulty,
  };
  const shot = chooseShot(state.stones, 1, ctxForAi, rng);
  log(1, `Northlight calls ${shot.label}.`);
  showBanner('NORTHLIGHT CALLS', shot.label, 1.8);
  deliver(1, shot.angle, shot.speed, shot.spin, shot);
}

function finishShot() {
  const shooter = state.activeStone;
  const team = shooter.team;
  const before = state.beforeShot || [];
  const deliveredBefore = state.thrown[0] + state.thrown[1];

  // Free guard zone: restore violated guards, remove the shooter.
  const violations = freeGuardViolations(before, state.stones, team, deliveredBefore);
  let guardNote = '';
  if (violations.length > 0) {
    for (const guard of violations) {
      const live = state.stones.find((s) => s.id === guard.id);
      if (live) {
        live.x = guard.x;
        live.y = guard.y;
        live.out = false;
        live.vx = 0;
        live.vy = 0;
        live.moving = false;
      }
    }
    shooter.out = true;
    guardNote = 'Free guard zone! Guard restored, shooter removed.';
    sound.hogged();
  }

  const notes = applyRestRules(state.stones, shooter);
  if (notes.includes('hogged')) sound.hogged();

  state.thrown[team]++;
  state.activeStone = null;
  state.aiPlan = null;
  state.aiPlanLabel = '';
  state.sweeping = 0;
  sound.updateLoops(0, 0);
  const score = refreshPosition();
  commentate(team, shooter, before, notes, guardNote, score);
  nextTurn();
}

function commentate(team, shooter, before, notes, guardNote, score) {
  const name = TEAMS[team].name;
  const oppRemoved = before.filter((b) => {
    if (b.out || b.team === team) return false;
    const now = state.stones.find((s) => s.id === b.id);
    return !now || now.out;
  }).length;
  const ownRemoved = before.filter((b) => {
    if (b.out || b.team !== team) return false;
    const now = state.stones.find((s) => s.id === b.id);
    return !now || now.out;
  }).length;

  let headline = '';
  let line = '';
  if (guardNote) {
    headline = 'FREE GUARD ZONE';
    line = `${name} broke the guard rule.`;
  } else if (notes.includes('hogged')) {
    headline = 'HOGGED IT';
    line = `${name} hogged the stone. Ouch.`;
  } else if (oppRemoved >= 2) {
    headline = oppRemoved >= 3 ? 'TRIPLE TAKEOUT!' : 'DOUBLE TAKEOUT!';
    line = `${name} clears ${oppRemoved} stones in one shot!`;
  } else if (oppRemoved === 1 && !shooter.out) {
    headline = 'TAKEOUT!';
    line = `${name} removes one and stays.`;
  } else if (oppRemoved === 1) {
    headline = 'HIT AND ROLL OUT';
    line = `${name} trades stones.`;
  } else if (!shooter.out && inHouse(shooter.x, shooter.y) && distToPin(shooter) < 0.45) {
    headline = 'ON THE BUTTON!';
    line = `${name} draws it to the pin.`;
  } else if (!shooter.out && score.shotRock && score.shotRock.id === shooter.id) {
    headline = 'SHOT ROCK';
    line = `${name} takes shot rock.`;
  } else if (!shooter.out && shooter.x > SHEET.farHogX && shooter.x < HOUSE.x - 1.6 && Math.abs(shooter.y) < 1.4) {
    headline = 'GUARD IS UP';
    line = `${name} puts up a guard.`;
  } else if (shooter.out && notes.includes('through the house')) {
    headline = 'THROUGH THE HOUSE';
    line = `${name} runs it out the back.`;
  } else if (shooter.out) {
    line = `${name} loses the stone.`;
  } else if (ownRemoved > 0) {
    line = `${name} nudges their own stone.`;
  } else {
    line = `${name} stone comes to rest.`;
  }
  if (headline) showBanner(headline, line, 2.2);
  log(team, line);
  if (score.team !== null) {
    log(null, `${TEAMS[score.team].name} counting ${score.points}.`);
  }
}

// --- Scoring an end -------------------------------------------------------------
function scoreEnd() {
  const score = refreshPosition();
  const cell = [0, 0];
  let headline;
  let detail;
  if (score.team === null) {
    headline = 'BLANK END';
    detail = 'Nobody counts. Hammer stays where it is — a skip’s patience rewarded.';
    state.nextHammer = state.hammerTeam;
  } else {
    cell[score.team] = score.points;
    const steal = score.team !== state.hammerTeam;
    const names = { 1: 'a single', 2: 'a deuce', 3: 'three', 4: 'four', 5: 'a handful' };
    headline = steal
      ? `STEAL! ${TEAMS[score.team].name.toUpperCase()} +${score.points}`
      : `${TEAMS[score.team].name.toUpperCase()} SCORES ${score.points}`;
    detail = steal
      ? `Without hammer, ${TEAMS[score.team].name} steals ${names[score.points] || score.points}.`
      : `${TEAMS[score.team].name} makes ${names[score.points] || score.points} with hammer.`;
    state.nextHammer = 1 - score.team;
    sound.scoreChime(score.points, score.team === 0);
  }
  state.scores.push(cell);
  state.totals[0] += cell[0];
  state.totals[1] += cell[1];
  state.lastEndResult = { team: score.team, points: score.points, headline, detail };
  log(score.team, headline.charAt(0) + headline.slice(1).toLowerCase() + '.');

  const lastEnd = state.end >= state.endsTotal;
  state.matchOver = lastEnd && state.totals[0] !== state.totals[1];
  state.phase = 'endBanner';
  state.turnLine = headline;
  announce(`${headline}. Score ${state.totals[0]} to ${state.totals[1]}.`);
}

function advanceAfterEnd() {
  if (state.matchOver) {
    state.winner = state.totals[0] > state.totals[1] ? 0 : 1;
    state.screen = 'matchEnd';
    state.phase = 'title';
    sound.fanfare(state.winner === 0);
    announce(`${TEAMS[state.winner].name} wins ${state.totals[0]} to ${state.totals[1]}.`);
    return;
  }
  state.hammerTeam = state.nextHammer;
  if (state.end >= state.endsTotal) {
    state.extraEnd = true;
    state.end++;
    log(null, 'Tied! An extra end decides it.');
  } else {
    state.end++;
  }
  beginEnd();
}

// --- Aiming preview --------------------------------------------------------------
function updatePreview() {
  if (state.phase !== 'aim' && state.phase !== 'charge') return;
  const angle = Math.atan2(state.aimTarget.y, state.aimTarget.x) + state.aimOffset;
  const speed = state.phase === 'charge'
    ? PHYSICS.minPowerSpeed + state.power * (PHYSICS.maxPowerSpeed - PHYSICS.minPowerSpeed)
    : drawSpeed(Math.max(6, state.aimTarget.x));
  const key = [angle.toFixed(4), speed.toFixed(2), state.spin, state.stones.length].join('|');
  if (key === state.previewKey) return;
  state.previewKey = key;
  const { path } = simulateShot(state.stones, 0, angle, speed, state.spin);
  state.previewPath = path;
}

// --- Per-frame update --------------------------------------------------------------
let lastTimestamp = 0;
function frame(timestamp) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (timestamp - lastTimestamp) / 1000 || 0.016);
  lastTimestamp = timestamp;
  if (!state.frozen && state.overlay !== 'pause') {
    state.time += dt;
    update(dt);
  } else if (state.frozen) {
    state.time += dt * 0.25; // gentle pulse on staged screenshots
  }
  drawScene(ctx, state);
}

function update(dt) {
  if (state.screen !== 'game') return;

  if (state.phase === 'charge') {
    state.power += state.powerDir * dt / 1.55;
    if (state.power >= 1) {
      state.power = 1;
      state.powerDir = -1;
    } else if (state.power <= 0) {
      state.power = 0;
      state.powerDir = 1;
    }
    updatePreview();
  } else if (state.phase === 'aim') {
    updatePreview();
  } else if (state.phase === 'aiThink') {
    state.aiTimer -= dt;
    if (state.aiTimer <= 0) aiDeliver();
  } else if (state.phase === 'slide') {
    updateSlide(dt * state.speedMul);
  }
}

function updateSlide(dt) {
  const stone = state.activeStone;
  if (!stone) return;
  state.shotClock += dt;

  // Sweeping: the player holds mouse/S; Northlight's sweepers follow her plan.
  let targetSweep = 0;
  if (state.activeTeam === 0) {
    targetSweep = state.sweepHeld ? 1 : 0;
  } else {
    targetSweep = sweepDecision(stone, state.aiPlan);
  }
  const rate = targetSweep > state.sweeping ? 5.5 : 3.2;
  state.sweeping += Math.max(-rate * dt, Math.min(rate * dt, targetSweep - state.sweeping));
  if (state.sweeping > 0.55 && Math.random() < dt * 0.7) sound.sweepCall();

  const stillMoving = stepPhysics(state.stones, dt, {
    sweepStoneId: stone.id,
    sweeping: state.sweeping,
    onCollide: (a, b, impact) => {
      state.collisionsThisShot++;
      sound.clack(impact);
    },
  });

  // Lay the brush trail just ahead of the running stone.
  if (state.sweeping > 0.08 && stone.moving) {
    const last = state.brushTrail[state.brushTrail.length - 1];
    const ahead = { x: stone.x + 0.55, y: stone.y, t: state.time, strength: state.sweeping };
    if (!last || Math.hypot(ahead.x - last.x, ahead.y - last.y) > 0.28) {
      state.brushTrail.push(ahead);
      if (state.brushTrail.length > 220) state.brushTrail.shift();
    }
  }

  state.activeSpeed = speedOf(stone);
  const fastest = Math.max(0, ...state.stones.filter((s) => s.moving && !s.out).map(speedOf));
  sound.updateLoops(fastest, state.sweeping);
  refreshPosition();

  if (!stillMoving || state.shotClock > 40) finishShot();
}

// --- Input -------------------------------------------------------------------------
function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * VIEW.w,
    y: ((event.clientY - rect.top) / rect.height) * VIEW.h,
  };
}

function setAimFromPoint(point) {
  const world = screenToWorld(point.x, point.y);
  state.aimTarget = {
    x: Math.max(7, Math.min(26.8, world.x)),
    y: Math.max(-2.3, Math.min(2.3, world.y)),
  };
  state.aimOffset = 0;
}

canvas.addEventListener('pointermove', (event) => {
  if (state.screen === 'game' && (state.phase === 'aim' || state.phase === 'charge')) {
    setAimFromPoint(canvasPoint(event));
  }
});

canvas.addEventListener('pointerdown', (event) => {
  sound.unlock();
  const point = canvasPoint(event);
  if (state.overlay) {
    state.overlay = null;
    return;
  }
  if (state.screen === 'title') {
    handleTitleClick(point);
    return;
  }
  if (state.screen === 'matchEnd') {
    if (point.x > 440 && point.x < 840 && point.y > 470 && point.y < 542) startMatch();
    return;
  }
  if (state.phase === 'endBanner') {
    advanceAfterEnd();
    return;
  }
  if (state.phase === 'aim') {
    setAimFromPoint(point);
    state.phase = 'charge';
    state.power = 0;
    state.powerDir = 1;
    state.previewKey = '';
  } else if (state.phase === 'slide' && state.activeTeam === 0) {
    state.sweepHeld = true;
  }
});

window.addEventListener('pointerup', () => {
  if (state.screen === 'game' && state.phase === 'charge') playerDeliver();
  state.sweepHeld = false;
});

function handleTitleClick(point) {
  const cx = VIEW.w / 2;
  if (point.x > cx - 190 && point.x < cx + 190 && point.y > 420 && point.y < 476) {
    sound.uiClick();
    startMatch();
    return;
  }
  for (let row = 0; row < 2; row++) {
    const ry = 286 + row * 58;
    if (point.y > ry - 24 && point.y < ry + 24 && point.x > cx - 250 && point.x < cx + 250) {
      state.titleRow = row;
      const dir = point.x < cx + 80 ? -1 : 1;
      adjustTitleRow(dir);
    }
  }
}

function adjustTitleRow(dir) {
  if (state.titleRow === 0) {
    state.endsIdx = (state.endsIdx + dir + END_CHOICES.length) % END_CHOICES.length;
    state.endsTotal = END_CHOICES[state.endsIdx];
  } else {
    state.diffIdx = (state.diffIdx + dir + DIFFICULTIES.length) % DIFFICULTIES.length;
    state.difficulty = DIFFICULTIES[state.diffIdx];
  }
  sound.uiClick();
}

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) event.preventDefault();
  if (event.repeat && key !== 'arrowleft' && key !== 'arrowright') return;
  sound.unlock();

  if (key === 'm') {
    state.muted = !state.muted;
    sound.setMuted(state.muted);
    return;
  }
  if (key === 'h') {
    state.overlay = state.overlay === 'help' ? null : 'help';
    return;
  }
  if (key === 'p' || key === 'escape') {
    if (state.overlay) state.overlay = null;
    else if (state.screen === 'game') state.overlay = 'pause';
    return;
  }
  if (state.overlay) return;

  if (state.screen === 'title') {
    if (key === 'arrowup' || key === 'arrowdown' || key === 'w' || key === 's') {
      state.titleRow = 1 - state.titleRow;
      sound.uiClick();
    } else if (key === 'arrowleft' || key === 'a') adjustTitleRow(-1);
    else if (key === 'arrowright' || key === 'd') adjustTitleRow(1);
    else if (key === 'enter' || key === ' ') startMatch();
    return;
  }

  if (state.screen === 'matchEnd') {
    if (key === 'enter' || key === ' ') startMatch();
    else if (key === 't') {
      state.screen = 'title';
      state.phase = 'title';
      stageTitleIce();
    }
    return;
  }

  // In a match.
  if (key === 'f') {
    state.speedMul = state.speedMul === 1 ? 2.3 : 1;
    showBanner(state.speedMul === 1 ? 'NORMAL SPEED' : 'FAST-FORWARD', '', 1.1);
    return;
  }
  if (state.phase === 'endBanner') {
    if (key === 'enter' || key === ' ') advanceAfterEnd();
    return;
  }
  if (state.phase === 'aim' || state.phase === 'charge') {
    if (key === 'a' || key === 'q') {
      state.spin = -1;
      state.previewKey = '';
      sound.turnClick();
    } else if (key === 'd' || key === 'e') {
      state.spin = 1;
      state.previewKey = '';
      sound.turnClick();
    } else if (key === 'arrowleft') {
      state.aimOffset -= 0.0016;
      state.previewKey = '';
    } else if (key === 'arrowright') {
      state.aimOffset += 0.0016;
      state.previewKey = '';
    } else if (key === 'arrowup') {
      state.aimTarget.x = Math.min(26.8, state.aimTarget.x + 0.35);
      state.previewKey = '';
    } else if (key === 'arrowdown') {
      state.aimTarget.x = Math.max(7, state.aimTarget.x - 0.35);
      state.previewKey = '';
    } else if (key === ' ' && state.phase === 'aim') {
      state.phase = 'charge';
      state.power = 0;
      state.powerDir = 1;
      state.previewKey = '';
    }
  }
  if (state.phase === 'slide' && key === 's') state.sweepHeld = true;
});

window.addEventListener('keyup', (event) => {
  const key = event.key.toLowerCase();
  if (key === ' ' && state.screen === 'game' && state.phase === 'charge') playerDeliver();
  if (key === 's') state.sweepHeld = false;
});

// --- Staged scenes: title backdrop and ?shot= screenshots ---------------------------
function placeStone(team, x, y, angle = 0) {
  const s = makeStone(team, x, y);
  s.delivered = true;
  s.angle = angle;
  state.stones.push(s);
  return s;
}

function stageTitleIce() {
  state.stones = [];
  placeStone(0, HOUSE.x - 0.15, 0.22, 0.7);
  placeStone(1, HOUSE.x + 0.55, -0.5, 2.1);
  placeStone(0, HOUSE.x - 1.15, -0.75, 1.4);
  placeStone(1, 20.7, 0.1, 0.2);
  placeStone(0, 21.6, -1.05, 2.8);
  state.brushTrail = [];
  refreshPosition();
}

function stageMatchBase() {
  state.screen = 'game';
  state.endsTotal = 6;
  state.difficulty = DIFFICULTIES[1];
  state.end = 4;
  state.scores = [[2, 0], [0, 1], [0, 2]];
  state.totals = [2, 3];
  state.hammerTeam = 0;
  state.thrown = [5, 5];
  state.stonesDelivered = 10;
  state.turnTeam = 0;
  state.log = [
    { team: null, text: 'End 4. Northlight up one, hammer yours.' },
    { team: 1, text: 'Northlight calls the freeze.' },
    { team: 0, text: 'Maple Row draws behind the guard.' },
    { team: null, text: 'Maple Row counting 1.' },
  ];
  state.turnLine = 'Your stone 6 of 8 — aim, charge, deliver';
  state.stones = [];
  placeStone(0, HOUSE.x - 0.18, 0.24, 0.8); // shot rock near the button
  placeStone(1, HOUSE.x + 0.42, -0.55, 2.0);
  placeStone(0, HOUSE.x - 1.05, -0.85, 1.5);
  placeStone(1, HOUSE.x + 1.15, 0.75, 0.4);
  placeStone(1, 20.65, 0.05, 1.1); // centre guard
  placeStone(0, 21.55, -1.1, 2.6); // corner guard
  placeStone(1, HOUSE.x - 1.7, 1.25, 0.9);
  refreshPosition();
}

function stageShot(kind) {
  state.frozen = true;
  if (kind === 'title') {
    state.screen = 'title';
    state.phase = 'title';
    stageTitleIce();
    return;
  }
  stageMatchBase();
  if (kind === 'cover') {
    // Mid-delivery: red stone running, sweepers on it, brush trail behind.
    state.phase = 'slide';
    state.activeTeam = 0;
    const runner = placeStone(0, 19.3, -0.32, 1.9);
    runner.moving = true;
    runner.vx = 2.4;
    state.activeStone = runner;
    state.activeSpeed = 2.4;
    state.sweeping = 1;
    state.brushTrail = [];
    for (let i = 0; i <= 26; i++) {
      const t = i / 26;
      state.brushTrail.push({
        x: 6.5 + t * 13.4,
        y: -0.95 + Math.sin(t * 2.4) * 0.34 + t * 0.3,
        t: state.time - (1 - t) * 5,
        strength: 0.55 + 0.45 * t,
      });
    }
    state.turnLine = 'Sweep her home — hold mouse or S!';
    showBanner('DRAW FOR TWO!', 'Sweepers on it — hold the line', 9999);
    state.banner.since = state.time - 1;
    refreshPosition();
  } else if (kind === 'aim') {
    state.phase = 'charge';
    state.aimTarget = { x: HOUSE.x, y: -0.72 };
    state.spin = 1;
    state.power = 0.41;
    state.previewKey = '';
    updatePreview();
    // A fading trail from the previous stone still glistens.
    state.brushTrail = [];
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      state.brushTrail.push({ x: 14 + t * 8.6, y: 0.75 - t * 0.55, t: state.time - (1 - t) * 6, strength: 0.7 });
    }
  } else if (kind === 'score') {
    state.phase = 'endBanner';
    state.thrown = [8, 8];
    state.scores = [[2, 0], [0, 1], [0, 2], [2, 0]];
    state.totals = [4, 3];
    state.nextHammer = 1;
    state.matchOver = false;
    state.turnLine = 'MAPLE ROW SCORES 2';
    // Make the house agree with the card: two red counting.
    state.stones[1].x = HOUSE.x + 0.9;
    state.stones[1].y = -0.9;
    state.stones[2].x = HOUSE.x - 0.7;
    state.stones[2].y = -0.65;
    state.lastEndResult = {
      team: 0,
      points: 2,
      headline: 'MAPLE ROW SCORES 2',
      detail: 'A deuce with hammer — the draw behind the guard paid off.',
    };
    state.brushTrail = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      state.brushTrail.push({ x: 12 + t * 11.4, y: -0.8 + t * 0.95, t: state.time - (1 - t) * 6, strength: 0.85 });
    }
    refreshPosition();
  }
}

// --- Boot ---------------------------------------------------------------------------
const shot = params.get('shot');
if (shot) {
  stageShot(shot);
} else {
  stageTitleIce();
}
announce('Button and Broom, a curling match. Press Enter to take the ice, H for help.');
requestAnimationFrame(frame);
