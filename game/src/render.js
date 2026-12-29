// Rendering for Button & Broom. Everything is drawn with canvas paths —
// pebbled ice, granite stones, brooms, boards and all — so the game needs
// no image files and works offline from a folder.
//
// The sheet is drawn from above, hack at the bottom, house at the top. The
// length is squeezed and the width stretched (a real sheet is a 45 m ribbon
// and would be a postage stamp on a 16:9 screen); stones stay round, the
// house rings become ellipses, and a true-proportion house camera inset on
// the right shows the counting battle at honest scale.

import { HOUSE, PHYSICS, SHEET, STONE_R, TEAMS } from './config.js';
import { makeRng } from './rng.js';

export const VIEW = {
  w: 1280,
  h: 720,
  sheetLeft: 452,
  sheetRight: 828,
  sheetTop: 56,
  sheetBottom: 692,
  latRange: 2.78, // metres of lateral ice shown each side of centre
  lenMin: -1.7,
  lenMax: 27.7,
};

export function worldToScreen(x, y) {
  const sx = (VIEW.sheetLeft + VIEW.sheetRight) / 2 + (y / VIEW.latRange) * ((VIEW.sheetRight - VIEW.sheetLeft) / 2);
  const t = (x - VIEW.lenMin) / (VIEW.lenMax - VIEW.lenMin);
  const sy = VIEW.sheetBottom - t * (VIEW.sheetBottom - VIEW.sheetTop);
  return { x: sx, y: sy };
}

export function screenToWorld(sx, sy) {
  const y = ((sx - (VIEW.sheetLeft + VIEW.sheetRight) / 2) / ((VIEW.sheetRight - VIEW.sheetLeft) / 2)) * VIEW.latRange;
  const t = (VIEW.sheetBottom - sy) / (VIEW.sheetBottom - VIEW.sheetTop);
  const x = VIEW.lenMin + t * (VIEW.lenMax - VIEW.lenMin);
  return { x, y };
}

const latScale = () => (VIEW.sheetRight - VIEW.sheetLeft) / 2 / VIEW.latRange; // px per lateral metre
const lenScale = () => (VIEW.sheetBottom - VIEW.sheetTop) / (VIEW.lenMax - VIEW.lenMin);

const INK = '#eaf4ff';
const DIM = '#9db8d2';
const PANEL = 'rgba(10, 26, 46, 0.88)';
const PANEL_EDGE = 'rgba(140, 190, 235, 0.35)';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, size, color = INK, align = 'left', weight = '600', font = '"Segoe UI", system-ui, sans-serif') {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

// --- Ice texture, generated once -------------------------------------------
let icePattern = null;
function getIcePattern(ctx) {
  if (icePattern) return icePattern;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  const rng = makeRng('pebbled-ice');
  g.fillStyle = '#dceefb';
  g.fillRect(0, 0, 256, 256);
  // Pebble: thousands of tiny frozen droplets catching the light.
  for (let i = 0; i < 5200; i++) {
    const x = rng.range(0, 256);
    const y = rng.range(0, 256);
    const r = rng.range(0.5, 1.7);
    g.fillStyle = rng.chance(0.5) ? 'rgba(255,255,255,0.55)' : 'rgba(160,195,228,0.4)';
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  // Faint skate scratches along the running direction.
  g.strokeStyle = 'rgba(255,255,255,0.16)';
  g.lineWidth = 1;
  for (let i = 0; i < 90; i++) {
    const x = rng.range(0, 256);
    const y = rng.range(0, 256);
    const len = rng.range(14, 70);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + rng.range(-3, 3), y + len);
    g.stroke();
  }
  icePattern = ctx.createPattern(c, 'repeat');
  return icePattern;
}

// --- The sheet --------------------------------------------------------------
function drawSheet(ctx, state) {
  const { sheetLeft: L, sheetRight: R, sheetTop: T, sheetBottom: B } = VIEW;
  // Apron of darker ice around the playing surface.
  const apron = ctx.createLinearGradient(L, T, R, B);
  apron.addColorStop(0, '#b9d9f2');
  apron.addColorStop(0.5, '#cfe8fa');
  apron.addColorStop(1, '#a9cdec');
  ctx.fillStyle = apron;
  rr(ctx, L - 14, T - 8, R - L + 28, B - T + 16, 18);
  ctx.fill();

  ctx.save();
  rr(ctx, L, T, R - L, B - T, 12);
  ctx.clip();
  ctx.fillStyle = getIcePattern(ctx);
  ctx.fillRect(L, T, R - L, B - T);
  const wash = ctx.createLinearGradient(0, T, 0, B);
  wash.addColorStop(0, 'rgba(120,180,235,0.20)');
  wash.addColorStop(0.45, 'rgba(255,255,255,0.05)');
  wash.addColorStop(1, 'rgba(90,150,215,0.22)');
  ctx.fillStyle = wash;
  ctx.fillRect(L, T, R - L, B - T);

  const line = (x, color, width, dash = []) => {
    const p = worldToScreen(x, 0);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(L + 6, p.y);
    ctx.lineTo(R - 6, p.y);
    ctx.stroke();
    ctx.setLineDash([]);
  };

  // Centre line and sidelines.
  const centre = worldToScreen(0, 0);
  ctx.strokeStyle = 'rgba(70,120,180,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(centre.x, T + 4);
  ctx.lineTo(centre.x, B - 4);
  ctx.stroke();
  for (const side of [-1, 1]) {
    const p = worldToScreen(0, side * SHEET.halfWidth);
    ctx.strokeStyle = 'rgba(40,90,160,0.65)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(p.x, T + 4);
    ctx.lineTo(p.x, B - 4);
    ctx.stroke();
  }

  line(SHEET.nearHogX, 'rgba(215,40,60,0.75)', 5);
  line(SHEET.farHogX, 'rgba(215,40,60,0.85)', 6);
  line(SHEET.backX, 'rgba(40,90,160,0.7)', 3);
  line(HOUSE.x, 'rgba(40,90,160,0.45)', 2);

  // Free guard zone tint, while it is still in force.
  if (state.phase !== 'title' && state.stonesDelivered < 5) {
    const top = worldToScreen(HOUSE.x, 0).y;
    const bottom = worldToScreen(SHEET.farHogX, 0).y;
    ctx.fillStyle = 'rgba(255,190,60,0.10)';
    ctx.fillRect(worldToScreen(0, -SHEET.halfWidth).x, top, SHEET.halfWidth * 2 * latScale(), bottom - top);
    text(ctx, 'FREE GUARD ZONE', centre.x, (top + bottom) / 2 + 26, 11, 'rgba(140,95,10,0.65)', 'center', '800');
  }

  drawHouse(ctx, worldToScreen(HOUSE.x, HOUSE.y), latScale(), lenScale());

  // Hacks: two rubber footholds at the delivery end.
  for (const side of [-1, 1]) {
    const p = worldToScreen(SHEET.hackX - 0.25, side * 0.22);
    ctx.fillStyle = '#24344d';
    rr(ctx, p.x - 7, p.y - 12, 14, 24, 4);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.fillRect(p.x - 7, p.y - 12, 14, 4);
  }
  text(ctx, 'HOG', worldToScreen(0, -SHEET.halfWidth).x + 20, worldToScreen(SHEET.farHogX, 0).y - 12, 10, 'rgba(180,30,50,0.8)', 'left', '800');
  ctx.restore();

  // Boards with our entirely fictional sponsors.
  ctx.save();
  ctx.fillStyle = '#0d2c52';
  rr(ctx, L - 14, T - 8, R - L + 28, B - T + 16, 18);
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(150,205,255,0.5)';
  ctx.stroke();
  ctx.restore();
}

function drawHouse(ctx, centre, sx, sy) {
  const rings = [
    [HOUSE.twelveFoot, '#2b6cb0'],
    [HOUSE.eightFoot, '#f4f9ff'],
    [HOUSE.fourFoot, '#d7263d'],
    [HOUSE.button, '#f4f9ff'],
  ];
  for (const [radius, color] of rings) {
    ctx.beginPath();
    ctx.ellipse(centre.x, centre.y, radius * sx, radius * sy, 0, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,50,90,0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
  // Cross hairs through the pin.
  ctx.strokeStyle = 'rgba(20,50,90,0.4)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(centre.x - HOUSE.twelveFoot * sx, centre.y);
  ctx.lineTo(centre.x + HOUSE.twelveFoot * sx, centre.y);
  ctx.moveTo(centre.x, centre.y - HOUSE.twelveFoot * sy);
  ctx.lineTo(centre.x, centre.y + HOUSE.twelveFoot * sy);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(centre.x, centre.y, 3, 0, Math.PI * 2);
  ctx.fillStyle = '#123';
  ctx.fill();
}

// --- Stones, brooms, people --------------------------------------------------
export function drawStone(ctx, sx, sy, radius, stone, opts = {}) {
  const team = TEAMS[stone.team];
  // Shadow.
  ctx.beginPath();
  ctx.ellipse(sx + radius * 0.22, sy + radius * 0.34, radius * 0.98, radius * 0.82, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(25,55,95,0.30)';
  ctx.fill();
  // Granite body.
  const body = ctx.createRadialGradient(sx - radius * 0.35, sy - radius * 0.4, radius * 0.15, sx, sy, radius);
  body.addColorStop(0, '#f2f5f8');
  body.addColorStop(0.55, '#c3ccd6');
  body.addColorStop(0.85, '#8d99a8');
  body.addColorStop(1, '#6d7a8a');
  ctx.beginPath();
  ctx.arc(sx, sy, radius, 0, Math.PI * 2);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = 'rgba(40,55,75,0.55)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  // Running band sheen.
  ctx.beginPath();
  ctx.arc(sx, sy, radius * 0.8, Math.PI * 0.9, Math.PI * 1.7);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = radius * 0.14;
  ctx.stroke();
  // Coloured top plate and handle, turning with the stone.
  ctx.beginPath();
  ctx.arc(sx, sy, radius * 0.62, 0, Math.PI * 2);
  const plate = ctx.createRadialGradient(sx - radius * 0.2, sy - radius * 0.25, 2, sx, sy, radius * 0.62);
  plate.addColorStop(0, team.stoneLight);
  plate.addColorStop(0.6, team.stone);
  plate.addColorStop(1, team.stoneDark);
  ctx.fillStyle = plate;
  ctx.fill();
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(stone.angle || 0);
  ctx.fillStyle = team.stoneDark;
  rr(ctx, -radius * 0.52, -radius * 0.16, radius * 1.04, radius * 0.32, radius * 0.16);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  rr(ctx, -radius * 0.52, -radius * 0.16, radius * 1.04, radius * 0.13, radius * 0.07);
  ctx.fill();
  ctx.restore();
  if (opts.counting) {
    const pulse = 0.65 + 0.35 * Math.sin(opts.time * 4);
    ctx.beginPath();
    ctx.arc(sx, sy, radius + 4.5, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 214, 64, ${pulse})`;
    ctx.lineWidth = 2.6;
    ctx.stroke();
  }
  if (opts.shotRock) {
    text(ctx, 'SHOT', sx, sy - radius - 11, 10, '#ffd640', 'center', '900');
  }
}

/** A little curler: head, team jacket, legs in a slide or stride, and broom. */
function drawCurler(ctx, sx, sy, team, opts = {}) {
  const scale = opts.scale ?? 1;
  const bob = opts.bob ?? 0;
  const facing = opts.facing ?? -1; // -1 up-sheet, +1 down-sheet
  ctx.save();
  ctx.translate(sx, sy + bob);
  ctx.scale(scale, scale); // head up-sheet; facing kept for future poses
  // Shadow.
  ctx.beginPath();
  ctx.ellipse(3, 16, 15, 6, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(25,55,95,0.28)';
  ctx.fill();
  // Legs.
  ctx.strokeStyle = '#1d2a3f';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (opts.sliding) {
    ctx.moveTo(0, 4);
    ctx.lineTo(-4, 20); // trailing leg stretched behind
    ctx.moveTo(0, 4);
    ctx.lineTo(9, 12); // slider foot tucked
  } else {
    const stride = opts.stride ?? 0;
    ctx.moveTo(0, 4);
    ctx.lineTo(-6 + stride * 5, 19);
    ctx.moveTo(0, 4);
    ctx.lineTo(6 - stride * 5, 19);
  }
  ctx.stroke();
  // Jacket.
  const jacket = ctx.createLinearGradient(0, -14, 0, 8);
  jacket.addColorStop(0, TEAMS[team].stone);
  jacket.addColorStop(1, TEAMS[team].cloth);
  ctx.fillStyle = jacket;
  rr(ctx, -9, -13, 18, 20, 7);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(-9, -3, 18, 3);
  // Head with a team toque.
  ctx.beginPath();
  ctx.arc(0, -19, 7, 0, Math.PI * 2);
  ctx.fillStyle = '#f0c297';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, -21, 7.2, Math.PI, Math.PI * 2);
  ctx.fillStyle = TEAMS[team].cloth;
  ctx.fill();
  ctx.fillRect(-7.2, -22, 14.4, 3);
  ctx.beginPath();
  ctx.arc(0, -28, 2.6, 0, Math.PI * 2);
  ctx.fillStyle = TEAMS[team].accent;
  ctx.fill();
  ctx.restore();

  // Broom: shaft from the hands to a head on the ice ahead.
  if (opts.broom) {
    const headX = sx + (opts.broom.dx ?? 0);
    const headY = sy + (opts.broom.dy ?? -26);
    ctx.strokeStyle = '#7a5230';
    ctx.lineWidth = 3.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sx + 6 * scale, sy - 6 * scale);
    ctx.lineTo(headX, headY);
    ctx.stroke();
    ctx.save();
    ctx.translate(headX, headY);
    ctx.rotate(opts.broom.tilt ?? 0);
    ctx.fillStyle = TEAMS[team].stone;
    rr(ctx, -13, -4.5, 26, 9, 3);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.fillRect(-13, -4.5, 26, 3);
    ctx.restore();
  }
}

/** The glossy swept path: a pale streak with bristle ticks, fading with age. */
function drawBrushTrail(ctx, trail, time) {
  if (!trail || trail.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 1; i < trail.length; i++) {
    const a = trail[i - 1];
    const b = trail[i];
    const age = time - b.t;
    const alpha = Math.max(0, 0.5 - age * 0.05) * (0.35 + 0.65 * b.strength);
    if (alpha <= 0.01) continue;
    const pa = worldToScreen(a.x, a.y);
    const pb = worldToScreen(b.x, b.y);
    ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
    ctx.lineWidth = 30 * (0.5 + 0.5 * b.strength);
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();
    // Bristle ticks across the streak.
    if (i % 2 === 0) {
      ctx.strokeStyle = `rgba(190,225,250,${alpha * 0.9})`;
      ctx.lineWidth = 1.6;
      for (let k = -2; k <= 2; k++) {
        ctx.beginPath();
        ctx.moveTo(pb.x + k * 6, pb.y - 7);
        ctx.lineTo(pb.x + k * 6 + (k % 2 ? 3 : -3), pb.y + 7);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

// --- HUD ---------------------------------------------------------------------
function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PANEL;
  rr(ctx, x, y, w, h, 14);
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function drawHammerIcon(ctx, x, y, scale = 1, color = '#ffd640') {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.6);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#a9743f';
  rr(ctx, -2.2, -2, 4.4, 17, 2);
  ctx.fill();
  ctx.fillStyle = color;
  rr(ctx, -10, -11, 20, 10, 3);
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(-10, -4, 20, 3);
  ctx.restore();
}

function drawTopBar(ctx, state) {
  ctx.fillStyle = 'rgba(7, 20, 38, 0.92)';
  ctx.fillRect(0, 0, VIEW.w, 46);
  ctx.fillStyle = 'rgba(140,190,235,0.35)';
  ctx.fillRect(0, 46, VIEW.w, 1.5);
  text(ctx, 'BUTTON & BROOM', 24, 24, 21, INK, 'left', '900', 'Georgia, serif');
  text(ctx, 'a curling match', 232, 25, 13, DIM, 'left', '600', 'Georgia, serif');

  if (state.screen === 'title') {
    text(ctx, 'keyboard + mouse  ·  no network needed', VIEW.w - 24, 24, 13, DIM, 'right');
    return;
  }
  const endLabel = state.extraEnd ? `EXTRA END` : `END ${state.end} OF ${state.endsTotal}`;
  text(ctx, endLabel, 470, 24, 19, '#ffd640', 'center', '900');
  // Score, big and unmissable, with the hammer beside its owner.
  const scoreText = `${TEAMS[0].short}  ${state.totals[0]} — ${state.totals[1]}  ${TEAMS[1].short}`;
  text(ctx, scoreText, 720, 24, 20, INK, 'center', '900');
  const hammerX = state.hammerTeam === 0 ? 596 : 844;
  drawHammerIcon(ctx, hammerX, 20, 0.95);
  text(ctx, `HAMMER: ${TEAMS[state.hammerTeam].name.toUpperCase()}`, 1035, 24, 14, DIM, 'center', '800');
  text(ctx, state.muted ? 'M: sound off' : 'M: sound on', VIEW.w - 24, 24, 12, DIM, 'right');
}

function drawLeftPanel(ctx, state) {
  const x = 24;
  const y = 60;
  const w = 382;
  panel(ctx, x, y, w, 632);

  // Team cards with stones remaining.
  for (let team = 0; team < 2; team++) {
    const ty = y + 16 + team * 92;
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    rr(ctx, x + 14, ty, w - 28, 80, 10);
    ctx.fill();
    if (state.turnTeam === team && state.phase !== 'endBanner' && state.screen === 'game') {
      ctx.strokeStyle = TEAMS[team].stone;
      ctx.lineWidth = 2.4;
      rr(ctx, x + 14, ty, w - 28, 80, 10);
      ctx.stroke();
    }
    // Mini stone.
    drawStone(ctx, x + 46, ty + 40, 21, { team, angle: state.time * 0.4 + team * 2 });
    text(ctx, TEAMS[team].name, x + 82, ty + 24, 21, INK, 'left', '900');
    text(ctx, team === 0 ? 'you skip' : `${state.difficulty.label} skip`, x + 82, ty + 47, 12.5, DIM);
    text(ctx, String(state.totals[team]), x + w - 40, ty + 34, 38, INK, 'center', '900');
    if (state.hammerTeam === team) {
      drawHammerIcon(ctx, x + w - 84, ty + 22, 1.05);
      text(ctx, 'HAMMER', x + w - 84, ty + 52, 10.5, '#ffd640', 'center', '900');
    }
    // Stones remaining this end, as pips.
    const left = 8 - state.thrown[team];
    for (let i = 0; i < 8; i++) {
      ctx.beginPath();
      ctx.arc(x + 88 + i * 19, ty + 66, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = i < left ? TEAMS[team].stone : 'rgba(255,255,255,0.14)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // Scoreboard grid: one column per end.
  const gy = y + 212;
  text(ctx, 'SCOREBOARD', x + 20, gy, 13, DIM, 'left', '900');
  const cols = Math.max(state.endsTotal, state.scores.length);
  const colW = Math.min(34, (w - 118) / Math.max(1, cols));
  const gridX = x + 78;
  for (let e = 0; e < cols; e++) {
    const cx = gridX + e * colW + colW / 2;
    const isCurrent = e === state.end - 1 && state.screen === 'game';
    if (isCurrent) {
      ctx.fillStyle = 'rgba(255,214,64,0.14)';
      rr(ctx, gridX + e * colW + 1, gy + 12, colW - 2, 66, 6);
      ctx.fill();
    }
    text(ctx, e >= state.endsTotal ? 'X' : String(e + 1), cx, gy + 24, 12, isCurrent ? '#ffd640' : DIM, 'center', '800');
    for (let team = 0; team < 2; team++) {
      const cell = state.scores[e];
      const val = cell ? cell[team] : null;
      text(ctx, val === null ? '·' : String(val), cx, gy + 46 + team * 22, 16,
        val ? TEAMS[team].accent : 'rgba(157,184,210,0.55)', 'center', '900');
    }
  }
  for (let team = 0; team < 2; team++) {
    text(ctx, TEAMS[team].short, x + 20, gy + 46 + team * 22, 12.5, TEAMS[team].accent, 'left', '900');
    text(ctx, String(state.totals[team]), gridX + cols * colW + 22, gy + 46 + team * 22, 18, INK, 'center', '900');
  }
  text(ctx, 'TOT', gridX + cols * colW + 22, gy + 24, 11, DIM, 'center', '800');

  // Shot-by-shot commentary log.
  const ly = gy + 104;
  text(ctx, 'FROM THE SKIP’S BENCH', x + 20, ly, 13, DIM, 'left', '900');
  const lines = state.log.slice(-5);
  lines.forEach((entry, i) => {
    const yy = ly + 26 + i * 25;
    ctx.beginPath();
    ctx.arc(x + 28, yy, 5, 0, Math.PI * 2);
    ctx.fillStyle = entry.team === null ? DIM : TEAMS[entry.team].stone;
    ctx.fill();
    text(ctx, entry.text, x + 44, yy, 13.5, i === lines.length - 1 ? INK : DIM, 'left', '600');
  });

  // Skip's notebook: three habits that win ends.
  const ny = ly + 26 + 5 * 25 + 16;
  text(ctx, 'SKIP’S NOTEBOOK', x + 20, ny, 13, DIM, 'left', '900');
  const notes = [
    'With hammer, play for two — or blank it.',
    'Without, steal one or force them to one.',
    'A guard only matters if a stone hides behind it.',
  ];
  notes.forEach((note, i) => {
    text(ctx, '✎', x + 28, ny + 28 + i * 25, 13, '#ffd640', 'center', '900');
    text(ctx, note, x + 46, ny + 28 + i * 25, 13.5, DIM, 'left', '600');
  });

  // Whose stone, and what happens next.
  const fy = y + 632 - 58;
  ctx.fillStyle = 'rgba(255,214,64,0.10)';
  rr(ctx, x + 14, fy, w - 28, 44, 10);
  ctx.fill();
  text(ctx, state.turnLine || '', x + w / 2, fy + 22, 15.5, '#ffe9a3', 'center', '800');
}

function drawHouseCam(ctx, state) {
  const x = 874;
  const y = 60;
  const w = 382;
  panel(ctx, x, y, w, 348);
  text(ctx, 'HOUSE CAMERA', x + 20, y + 24, 13, DIM, 'left', '900');
  const score = state.positionScore;
  const status = score && score.team !== null
    ? `${TEAMS[score.team].name} counting ${score.points}`
    : 'house is empty';
  text(ctx, status, x + w - 20, y + 24, 13.5, score && score.team !== null ? TEAMS[score.team].accent : DIM, 'right', '800');

  const cx = x + w / 2;
  const cy = y + 196;
  const scale = 82; // px per metre, true proportions
  ctx.save();
  rr(ctx, x + 14, y + 42, w - 28, 292, 12);
  ctx.clip();
  ctx.fillStyle = getIcePattern(ctx);
  ctx.fillRect(x + 14, y + 42, w - 28, 292);
  ctx.fillStyle = 'rgba(140,190,240,0.18)';
  ctx.fillRect(x + 14, y + 42, w - 28, 292);
  // Tee and centre lines.
  ctx.strokeStyle = 'rgba(40,90,160,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + 14, cy);
  ctx.lineTo(x + w - 14, cy);
  ctx.moveTo(cx, y + 42);
  ctx.lineTo(cx, y + 334);
  ctx.stroke();
  // Back line and hog line hints at the edges of the inset.
  ctx.strokeStyle = 'rgba(215,40,60,0.55)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x + 14, cy + 6.4 * scale * 0.42);
  ctx.lineTo(x + w - 14, cy + 6.4 * scale * 0.42);
  ctx.stroke();
  drawHouse(ctx, { x: cx, y: cy }, scale, scale);
  // Stones near the house, honestly placed. Screen up = up-sheet.
  for (const s of state.stones) {
    if (s.out || s.x < HOUSE.x - 2.6) continue;
    const sx = cx + s.y * scale;
    const sy = cy - (s.x - HOUSE.x) * scale;
    drawStone(ctx, sx, sy, STONE_R * scale, s, {
      counting: state.countingIds.includes(s.id),
      shotRock: state.shotRockId === s.id,
      time: state.time,
    });
  }
  ctx.restore();
  ctx.strokeStyle = PANEL_EDGE;
  rr(ctx, x + 14, y + 42, w - 28, 292, 12);
  ctx.stroke();
}

function weightLabel(speed) {
  const draw = Math.sqrt(2 * PHYSICS.friction * SHEET.teeX);
  const ratio = speed / draw;
  if (ratio < 0.9) return 'guard weight';
  if (ratio < 0.985) return 'top-house draw';
  if (ratio < 1.045) return 'draw to the tee';
  if (ratio < 1.13) return 'back-house draw';
  if (ratio < 1.28) return 'tap weight';
  if (ratio < 1.5) return 'takeout weight';
  return 'peel weight';
}

function drawRightPanel(ctx, state) {
  drawHouseCam(ctx, state);
  const x = 874;
  const y = 422;
  const w = 382;
  panel(ctx, x, y, w, 270);

  if (state.phase === 'aim' || state.phase === 'charge') {
    text(ctx, 'YOUR CALL, SKIP', x + 20, y + 26, 13, DIM, 'left', '900');
    // Turn selector.
    const turnName = state.spin > 0 ? 'IN-TURN  (curls right)' : 'OUT-TURN  (curls left)';
    text(ctx, '⟲', x + 44, y + 62, 24, state.spin < 0 ? '#ffd640' : DIM, 'center', '900');
    text(ctx, turnName, x + w / 2, y + 62, 16.5, INK, 'center', '900');
    text(ctx, '⟳', x + w - 44, y + 62, 24, state.spin > 0 ? '#ffd640' : DIM, 'center', '900');
    text(ctx, 'A / D or Q / E to change the turn', x + w / 2, y + 88, 12, DIM, 'center');

    // Power meter with named weight zones.
    const mx = x + 24;
    const mw = w - 48;
    const my = y + 118;
    text(ctx, 'WEIGHT', mx, my - 16, 12, DIM, 'left', '900');
    const speed = PHYSICS.minPowerSpeed + state.power * (PHYSICS.maxPowerSpeed - PHYSICS.minPowerSpeed);
    text(ctx, state.phase === 'charge' ? weightLabel(speed) : 'hold SPACE or mouse to charge', mx + mw, my - 16, 13,
      state.phase === 'charge' ? '#ffd640' : DIM, 'right', '800');
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    rr(ctx, mx, my, mw, 22, 8);
    ctx.fill();
    const grad = ctx.createLinearGradient(mx, 0, mx + mw, 0);
    grad.addColorStop(0, '#3fa7d6');
    grad.addColorStop(0.45, '#59c135');
    grad.addColorStop(0.75, '#f2b705');
    grad.addColorStop(1, '#d7263d');
    ctx.fillStyle = grad;
    if (state.power > 0.005) {
      rr(ctx, mx, my, Math.max(14, mw * state.power), 22, 8);
      ctx.fill();
    }
    // Zone ticks: guard / draw / takeout.
    const drawSpeed = Math.sqrt(2 * PHYSICS.friction * SHEET.teeX);
    const zones = [
      ['GUARD', Math.sqrt(2 * PHYSICS.friction * 20.4)],
      ['DRAW', drawSpeed],
      ['HIT', drawSpeed * 1.32],
    ];
    zones.forEach(([label, spd], zi) => {
      const p = (spd - PHYSICS.minPowerSpeed) / (PHYSICS.maxPowerSpeed - PHYSICS.minPowerSpeed);
      const zx = mx + mw * p;
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fillRect(zx - 1, my - 4, 2, 30);
      text(ctx, label, zx, my + 40 + (zi % 2) * 15, 10.5, DIM, 'center', '800');
    });
    text(ctx, 'Mouse aims the broom · ← → fine aim · release to deliver', x + w / 2, y + 196, 12.5, DIM, 'center');
    text(ctx, 'Then hold mouse / S and sweep her home!', x + w / 2, y + 220, 13.5, '#ffe9a3', 'center', '800');
    text(ctx, 'F fast-forward · H help · P pause', x + w / 2, y + 244, 12, DIM, 'center');
  } else if (state.phase === 'slide') {
    const mine = state.activeTeam === 0;
    text(ctx, mine ? 'SWEEP! SWEEP!' : 'NORTHLIGHT IS RUNNING', x + 20, y + 26, 13, DIM, 'left', '900');
    text(ctx, state.aiPlanLabel ? `Called: ${state.aiPlanLabel}` : 'Your stone is on its way…',
      x + 20, y + 58, 16, INK, 'left', '800');
    // Sweep intensity meter.
    const mx = x + 24;
    const mw = w - 48;
    const my = y + 96;
    text(ctx, 'BROOMS', mx, my - 16, 12, DIM, 'left', '900');
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    rr(ctx, mx, my, mw, 20, 8);
    ctx.fill();
    if (state.sweeping > 0.02) {
      ctx.fillStyle = '#ffd640';
      rr(ctx, mx, my, Math.max(12, mw * state.sweeping), 20, 8);
      ctx.fill();
    }
    text(ctx, mine
      ? 'Hold mouse or S to sweep: farther + straighter'
      : 'Watch the line — she may sweep it home',
    x + w / 2, y + 152, 13, DIM, 'center');
    text(ctx, 'Sweeping cuts friction and holds the curl.', x + w / 2, y + 178, 12.5, DIM, 'center');
    text(ctx, `Speed ${state.activeSpeed.toFixed(1)} m/s · F fast-forward`, x + w / 2, y + 212, 13, '#ffe9a3', 'center', '700');
  } else {
    text(ctx, 'THE END UNFOLDS', x + 20, y + 26, 13, DIM, 'left', '900');
    const lines = [
      'Closest stone to the pin counts;',
      'every stone nearer than their best',
      'scores a point.',
      '',
      'Score and the hammer changes hands.',
      'Blank the end and it stays put.',
      '',
      'Guards in the gold zone are safe',
      'until five stones are thrown.',
    ];
    lines.forEach((line, i) => text(ctx, line, x + 20, y + 60 + i * 23, 14, DIM, 'left', '600'));
  }
}

// --- Overlays ------------------------------------------------------------------
function dimScreen(ctx, alpha = 0.55) {
  ctx.fillStyle = `rgba(5, 16, 32, ${alpha})`;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
}

function drawTitle(ctx, state) {
  dimScreen(ctx, 0.42);
  const cx = VIEW.w / 2;
  // Frosted title card.
  ctx.fillStyle = 'rgba(8, 24, 46, 0.92)';
  rr(ctx, cx - 360, 84, 720, 552, 22);
  ctx.fill();
  ctx.strokeStyle = 'rgba(150,205,255,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();

  text(ctx, 'BUTTON & BROOM', cx, 152, 56, INK, 'center', '900', 'Georgia, serif');
  text(ctx, '— a curling match for the last rock —', cx, 196, 17, '#ffd640', 'center', '600', 'Georgia, serif');
  text(ctx, 'Maple Row (you) vs Northlight (the AI skip) · 8 stones each, every end', cx, 230, 14.5, DIM, 'center');

  // Menu rows.
  const rows = [
    { label: 'ENDS', value: String(state.endsTotal), hint: '← →' },
    { label: 'OPPONENT', value: state.difficulty.label, hint: '← →' },
  ];
  rows.forEach((row, i) => {
    const ry = 286 + i * 58;
    const selected = state.titleRow === i;
    ctx.fillStyle = selected ? 'rgba(255,214,64,0.16)' : 'rgba(255,255,255,0.05)';
    rr(ctx, cx - 250, ry - 24, 500, 48, 12);
    ctx.fill();
    if (selected) {
      ctx.strokeStyle = '#ffd640';
      ctx.lineWidth = 2;
      rr(ctx, cx - 250, ry - 24, 500, 48, 12);
      ctx.stroke();
    }
    text(ctx, row.label, cx - 220, ry, 14, DIM, 'left', '900');
    text(ctx, '‹', cx - 30, ry, 26, selected ? '#ffd640' : DIM, 'center', '900');
    text(ctx, row.value, cx + 80, ry, 20, INK, 'center', '900');
    text(ctx, '›', cx + 190, ry, 26, selected ? '#ffd640' : DIM, 'center', '900');
  });

  const startPulse = 0.85 + 0.15 * Math.sin(state.time * 3.2);
  ctx.fillStyle = `rgba(215, 38, 61, ${startPulse})`;
  rr(ctx, cx - 190, 420, 380, 56, 14);
  ctx.fill();
  text(ctx, '▶  TAKE THE ICE  (Enter)', cx, 449, 21, '#fff', 'center', '900');

  const how = [
    'Aim the skip’s broom with the mouse · A/D picks the turn',
    'Hold SPACE or the mouse to charge weight, release to deliver',
    'Hold mouse / S while she runs to sweep — farther and straighter',
    'Closest to the pin counts. Hammer throws last. Blank keeps it.',
  ];
  how.forEach((line, i) => text(ctx, line, cx, 512 + i * 26, 14.5, DIM, 'center', '600'));
  text(ctx, `seed ${state.seedLabel} · H for the full rule card`, cx, 626, 12, 'rgba(157,184,210,0.7)', 'center');
}

function drawHelp(ctx) {
  dimScreen(ctx, 0.62);
  const cx = VIEW.w / 2;
  ctx.fillStyle = 'rgba(8, 24, 46, 0.96)';
  rr(ctx, cx - 410, 66, 820, 588, 20);
  ctx.fill();
  ctx.strokeStyle = 'rgba(150,205,255,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  text(ctx, 'HOW CURLING WORKS HERE', cx, 112, 28, INK, 'center', '900', 'Georgia, serif');
  const lines = [
    ['The end', 'Teams alternate throwing 8 stones each toward the house.'],
    ['Hammer', 'The team with hammer throws the last stone — a real edge.'],
    ['Scoring', 'Only the closest team scores: 1 point per stone nearer'],
    ['', 'the pin than the opponent’s best. No stones in the house'],
    ['', 'means a blank end, and hammer stays where it was.'],
    ['Guards', 'A stone stopping between hog line and house screens the'],
    ['', 'stones behind it. For the first five stones of an end,'],
    ['', 'guards in the gold free-guard zone cannot be removed.'],
    ['Curl', 'The turn you put on the handle bends the stone late in'],
    ['', 'its run. In-turn curls right, out-turn curls left.'],
    ['Sweeping', 'Brooms warm the ice: the stone runs farther and holds'],
    ['', 'its line. Sweep a dying draw, never a heavy takeout.'],
    ['Hog line', 'A stone that stops short of the far hog line without'],
    ['', 'touching another stone is removed. Through the house'],
    ['', 'or out the side is gone too.'],
    ['Controls', 'Mouse aim · ←/→ fine aim · A/D turn · hold SPACE/mouse'],
    ['', 'for weight, release to throw · hold mouse/S to sweep ·'],
    ['', 'F fast-forward · P pause · M mute · H this card.'],
  ];
  lines.forEach(([head, body], i) => {
    const y = 156 + i * 26;
    if (head) text(ctx, head, cx - 370, y, 15, '#ffd640', 'left', '900');
    text(ctx, body, cx - 235, y, 15, INK, 'left', '600');
  });
  text(ctx, 'Press H or Esc to return to the ice', cx, 626, 14, DIM, 'center', '700');
}

function drawEndBanner(ctx, state) {
  const result = state.lastEndResult;
  if (!result) return;
  dimScreen(ctx, 0.38);
  const cx = VIEW.w / 2;
  ctx.fillStyle = 'rgba(8, 24, 46, 0.94)';
  rr(ctx, cx - 330, 218, 660, 284, 20);
  ctx.fill();
  ctx.strokeStyle = result.team === null ? 'rgba(150,205,255,0.55)' : TEAMS[result.team].stone;
  ctx.lineWidth = 3;
  ctx.stroke();
  text(ctx, result.headline, cx, 282, 40, INK, 'center', '900', 'Georgia, serif');
  text(ctx, result.detail, cx, 330, 17, DIM, 'center', '600');
  text(ctx, `${TEAMS[0].name}  ${state.totals[0]} — ${state.totals[1]}  ${TEAMS[1].name}`, cx, 388, 27, INK, 'center', '900');
  const next = state.matchOver
    ? 'Press Enter for the final word'
    : `Hammer next end: ${TEAMS[state.nextHammer].name} · Enter to continue`;
  text(ctx, next, cx, 446, 15, '#ffd640', 'center', '800');
}

function drawMatchEnd(ctx, state) {
  dimScreen(ctx, 0.5);
  const cx = VIEW.w / 2;
  const won = state.winner === 0;
  ctx.fillStyle = 'rgba(8, 24, 46, 0.95)';
  rr(ctx, cx - 380, 96, 760, 528, 22);
  ctx.fill();
  ctx.strokeStyle = TEAMS[state.winner].stone;
  ctx.lineWidth = 3;
  ctx.stroke();
  text(ctx, won ? '🏆  MAPLE ROW TAKES IT' : 'NORTHLIGHT TAKES IT', cx, 168, 42, INK, 'center', '900', 'Georgia, serif');
  text(ctx, won
    ? 'The last rock was yours, and you made it count.'
    : 'The AI skip read the ice a touch better today. Rematch?',
  cx, 212, 16.5, DIM, 'center', '600');
  text(ctx, `${state.totals[0]} — ${state.totals[1]}`, cx, 282, 64, '#ffd640', 'center', '900');
  // End-by-end recap.
  const cols = state.scores.length;
  const colW = Math.min(52, 620 / Math.max(1, cols));
  const startX = cx - (cols * colW) / 2;
  for (let e = 0; e < cols; e++) {
    const ex = startX + e * colW + colW / 2;
    text(ctx, e >= state.endsTotal ? 'X' : String(e + 1), ex, 356, 13, DIM, 'center', '800');
    for (let team = 0; team < 2; team++) {
      text(ctx, String(state.scores[e][team]), ex, 388 + team * 32, 20, TEAMS[team].accent, 'center', '900');
    }
  }
  text(ctx, TEAMS[0].short, startX - 44, 388, 13, TEAMS[0].accent, 'right', '900');
  text(ctx, TEAMS[1].short, startX - 44, 420, 13, TEAMS[1].accent, 'right', '900');
  ctx.fillStyle = '#d7263d';
  rr(ctx, cx - 200, 478, 400, 56, 14);
  ctx.fill();
  text(ctx, '↻  PLAY AGAIN  (Enter)', cx, 507, 20, '#fff', 'center', '900');
  text(ctx, 'T returns to the title card', cx, 572, 13.5, DIM, 'center');
}

function drawBanner(ctx, state) {
  if (!state.banner || state.time > state.banner.until) return;
  const remain = state.banner.until - state.time;
  const alpha = Math.min(1, remain / 0.5, (state.banner.until - state.banner.since) / 0.25);
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  const cx = (VIEW.sheetLeft + VIEW.sheetRight) / 2;
  ctx.fillStyle = 'rgba(8,24,46,0.88)';
  rr(ctx, cx - 196, 592, 392, state.banner.sub ? 66 : 46, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,64,0.7)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
  text(ctx, state.banner.title, cx, state.banner.sub ? 616 : 615, 21, '#ffd640', 'center', '900');
  if (state.banner.sub) text(ctx, state.banner.sub, cx, 642, 13, INK, 'center', '700');
  ctx.restore();
}

// --- The whole frame -------------------------------------------------------------
export function drawScene(ctx, state) {
  // Arena: deep blue dark, a glow over the sheet, crowd speckle at the edges.
  const bg = ctx.createRadialGradient(640, 340, 120, 640, 360, 900);
  bg.addColorStop(0, '#16406e');
  bg.addColorStop(0.55, '#0c2a4e');
  bg.addColorStop(1, '#06182f');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  const rng = makeRng('crowd');
  for (let i = 0; i < 260; i++) {
    const side = rng.chance(0.5) ? rng.range(0, 400) : rng.range(880, 1280);
    const y = rng.range(48, 720);
    ctx.fillStyle = `rgba(190,220,250,${rng.range(0.03, 0.1)})`;
    ctx.beginPath();
    ctx.arc(side, y, rng.range(1, 2.4), 0, Math.PI * 2);
    ctx.fill();
  }
  // Sponsor boards flanking the sheet (all fictional, all ours).
  for (const [bx, label] of [[VIEW.sheetLeft - 34, 'PEBBLE & SONS ICE CO.'], [VIEW.sheetRight + 34, 'GRANITE HEART CURLING CLUB']]) {
    ctx.save();
    ctx.translate(bx, 374);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = 'rgba(10,36,66,0.9)';
    rr(ctx, -300, -15, 600, 30, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(140,190,235,0.4)';
    ctx.stroke();
    text(ctx, label, 0, 1, 15, 'rgba(190,220,250,0.85)', 'center', '900');
    ctx.restore();
  }

  drawSheet(ctx, state);
  drawBrushTrail(ctx, state.brushTrail, state.time);

  // Aiming aids: the skip's broom at the target, predicted path dots.
  if ((state.phase === 'aim' || state.phase === 'charge') && state.screen === 'game') {
    const target = worldToScreen(state.aimTarget.x, state.aimTarget.y);
    const hack = worldToScreen(SHEET.hackX, 0);
    ctx.strokeStyle = 'rgba(215,38,61,0.4)';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.moveTo(hack.x, hack.y);
    ctx.lineTo(target.x, target.y);
    ctx.stroke();
    ctx.setLineDash([]);
    if (state.previewPath && state.previewPath.length > 1) {
      state.previewPath.forEach((p, i) => {
        if (i % 2) return;
        const sp = worldToScreen(p.x, p.y);
        const fade = 1 - i / state.previewPath.length;
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, 3.4, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(215,38,61,${0.25 + fade * 0.55})`;
        ctx.fill();
      });
      const end = state.previewPath[state.previewPath.length - 1];
      const ep = worldToScreen(end.x, end.y);
      ctx.beginPath();
      ctx.arc(ep.x, ep.y, 13, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(215,38,61,0.75)';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }
    // The skip holding the broom on the target line.
    drawCurler(ctx, target.x + 52, target.y + 10, 0, {
      scale: 0.92,
      broom: { dx: -52, dy: -6, tilt: 0.15 },
    });
    // Curl direction arrow near the hack.
    const arrowY = hack.y - 64;
    text(ctx, state.spin > 0 ? 'curls ⟳ right' : 'curls ⟲ left', hack.x, arrowY, 13, '#8f1424', 'center', '900');
  }

  // Stones on the sheet.
  const sorted = state.stones.filter((s) => !s.out).slice().sort((a, b) => a.x - b.x);
  for (const s of sorted) {
    const p = worldToScreen(s.x, s.y);
    drawStone(ctx, p.x, p.y, 13.5, s, {
      counting: state.countingIds.includes(s.id),
      shotRock: state.shotRockId === s.id && state.phase !== 'aim',
      time: state.time,
    });
  }

  // The delivery in progress: thrower at the hack, sweepers with the stone.
  if (state.phase === 'aim' || state.phase === 'charge') {
    const hack = worldToScreen(SHEET.hackX, 0);
    drawStone(ctx, hack.x, hack.y - 16, 13.5, { team: 0, angle: state.spin * 0.6 });
    drawCurler(ctx, hack.x - 34, hack.y + 4, 0, { sliding: true, scale: 1.02, broom: { dx: 40, dy: -14, tilt: -0.2 } });
  }
  if (state.phase === 'slide' && state.activeStone) {
    const s = state.activeStone;
    const p = worldToScreen(s.x, s.y);
    const sweepingNow = state.sweeping > 0.05;
    const stride = Math.sin(state.time * (sweepingNow ? 13 : 7));
    for (const side of [-1, 1]) {
      drawCurler(ctx, p.x + side * 46, p.y + 16, s.team, {
        scale: 0.98,
        stride: stride * side,
        bob: sweepingNow ? Math.abs(Math.sin(state.time * 13)) * -3 : 0,
        broom: {
          dx: -side * 30 + (sweepingNow ? Math.sin(state.time * 16 + side) * 13 : 0),
          dy: -30,
          tilt: side * 0.35 + (sweepingNow ? Math.sin(state.time * 16 + side) * 0.3 : 0),
        },
      });
    }
    if (sweepingNow) {
      text(ctx, 'SWEEP!', p.x, p.y - 52, 16, '#8f1424', 'center', '900');
    }
  }

  drawTopBar(ctx, state);
  if (state.screen !== 'title') {
    drawLeftPanel(ctx, state);
    drawRightPanel(ctx, state);
  }
  drawBanner(ctx, state);

  if (state.screen === 'title') drawTitle(ctx, state);
  if (state.phase === 'endBanner') drawEndBanner(ctx, state);
  if (state.screen === 'matchEnd') drawMatchEnd(ctx, state);
  if (state.overlay === 'help') drawHelp(ctx);
  if (state.overlay === 'pause') {
    dimScreen(ctx, 0.5);
    text(ctx, 'PAUSED', 640, 330, 44, INK, 'center', '900', 'Georgia, serif');
    text(ctx, 'P or Esc to resume · the ice waits for no one (except now)', 640, 378, 15, DIM, 'center');
  }
}
