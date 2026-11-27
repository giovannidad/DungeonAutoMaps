import { Dungeon, DOOR, EMPTY, ObjType, walkable } from './model';

export interface DrawOpts {
  /** Lato di una cella in pixel. */
  cell: number;
  /** Posizione in pixel dell'angolo in alto a sinistra della cella (0,0). */
  ox: number;
  oy: number;
  /** Dimensione dell'area di disegno in pixel (CSS). */
  vw: number;
  vh: number;
  grid: boolean;
  /** Vista isometrica/3D con camera ortografica orbitante. */
  iso?: boolean;
  /** Rotazione attorno alla verticale, in radianti (default 45°). */
  yaw?: number;
  /** Inclinazione: 0 = orizzontale, π/2 = dall'alto (default 30°, cioè l'isometrica classica 2:1). */
  pitch?: number;
  /** Stile grafico della vista 2D: muri (default) o inchiostro su pergamena. Non cambia i dati. */
  style?: MapStyle;
}

export type MapStyle = 'walls' | 'ink';

export const DEFAULT_YAW = Math.PI / 4;
export const DEFAULT_PITCH = Math.PI / 6;
export const MIN_PITCH = (15 * Math.PI) / 180;
export const MAX_PITCH = Math.PI / 2;

/** Camera ortografica che orbita attorno al centro della mappa. */
export interface Proj {
  cell: number;
  /** Posizione sullo schermo del centro della mappa. */
  ox: number;
  oy: number;
  mw: number;
  mh: number;
  ct: number;
  st: number;
  cp: number;
  sp: number;
  /** Pixel per unità di mondo. */
  S: number;
}

export function makeProj(
  o: { cell: number; ox: number; oy: number; yaw?: number; pitch?: number },
  d: { w: number; h: number },
): Proj {
  const yaw = o.yaw ?? DEFAULT_YAW;
  const pitch = Math.min(MAX_PITCH, Math.max(MIN_PITCH, o.pitch ?? DEFAULT_PITCH));
  return {
    cell: o.cell,
    ox: o.ox,
    oy: o.oy,
    mw: d.w,
    mh: d.h,
    ct: Math.cos(yaw),
    st: Math.sin(yaw),
    cp: Math.cos(pitch),
    sp: Math.sin(pitch),
    S: o.cell * Math.SQRT2,
  };
}

/** Punto del mondo (gx, gy, altezza gz in celle) -> [schermoX, schermoY, profondità]. Profondità maggiore = più vicino. */
export function project(p: Proj, gx: number, gy: number, gz = 0): [number, number, number] {
  const u = gx - p.mw / 2;
  const v = gy - p.mh / 2;
  const rx = u * p.ct - v * p.st;
  const ry = u * p.st + v * p.ct;
  return [p.ox + rx * p.S, p.oy + (ry * p.sp - gz * p.cp) * p.S, ry * p.cp + gz * p.sp];
}

export function isoPoint(p: Proj, gx: number, gy: number, gz = 0): [number, number] {
  const q = project(p, gx, gy, gz);
  return [q[0], q[1]];
}

/** Schermo -> coordinate di griglia (decimali) sul piano del pavimento. */
export function unproject(p: Proj, sx: number, sy: number): [number, number] {
  const rx = (sx - p.ox) / p.S;
  const ry = (sy - p.oy) / (p.S * p.sp);
  const u = rx * p.ct + ry * p.st;
  const v = -rx * p.st + ry * p.ct;
  return [u + p.mw / 2, v + p.mh / 2];
}

/** Ingombro (in unità cella, cell = 1, centro mappa in 0,0) di un'area di griglia, muri inclusi. */
export function isoBounds(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  yaw: number,
  pitch: number,
  mw: number,
  mh: number,
) {
  const p = makeProj({ cell: 1, ox: 0, oy: 0, yaw, pitch }, { w: mw, h: mh });
  const xs: number[] = [];
  const ys: number[] = [];
  for (const [gx, gy] of [[x0, y0], [x1 + 1, y0], [x0, y1 + 1], [x1 + 1, y1 + 1]]) {
    for (const gz of [0, WALL_H]) {
      const q = isoPoint(p, gx, gy, gz);
      xs.push(q[0]);
      ys.push(q[1]);
    }
  }
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

const BG = '#14110f';
const FLOOR_A = '#cdc3ab';
const FLOOR_B = '#c4b9a0';
const WALL = '#2a2420';

export function drawDungeon(ctx: CanvasRenderingContext2D, d: Dungeon, o: DrawOpts): void {
  if (o.iso) {
    drawIso(ctx, d, o);
    return;
  }
  if (o.style === 'ink') {
    drawInk(ctx, d, o);
    return;
  }
  const { cell, ox, oy, vw, vh } = o;
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, vw, vh);

  const x0 = Math.max(0, Math.floor(-ox / cell));
  const y0 = Math.max(0, Math.floor(-oy / cell));
  const x1 = Math.min(d.w - 1, Math.floor((vw - ox) / cell));
  const y1 = Math.min(d.h - 1, Math.floor((vh - oy) / cell));

  // Pavimenti
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (d.cells[y * d.w + x] === EMPTY) continue;
      ctx.fillStyle = (x + y) % 2 === 0 ? FLOOR_A : FLOOR_B;
      ctx.fillRect(ox + x * cell, oy + y * cell, cell + 0.5, cell + 0.5);
    }
  }

  // Griglia sulle celle calpestabili
  if (o.grid && cell >= 10) {
    ctx.strokeStyle = 'rgba(60, 50, 40, 0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        if (d.cells[y * d.w + x] === EMPTY) continue;
        const px = Math.round(ox + x * cell) + 0.5;
        const py = Math.round(oy + y * cell) + 0.5;
        ctx.rect(px, py, cell, cell);
      }
    }
    ctx.stroke();
  }

  // Muri: sul bordo tra cella calpestabile e cella vuota
  ctx.strokeStyle = WALL;
  ctx.lineWidth = Math.max(2, cell * 0.13);
  ctx.lineCap = 'square';
  ctx.beginPath();
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (d.cells[y * d.w + x] === EMPTY) continue;
      const px = ox + x * cell;
      const py = oy + y * cell;
      if (!walkable(d, x, y - 1)) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
      if (!walkable(d, x, y + 1)) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
      if (!walkable(d, x - 1, y)) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
      if (!walkable(d, x + 1, y)) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
    }
  }
  ctx.stroke();
  ctx.lineCap = 'butt';

  // Porte e oggetti
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = y * d.w + x;
      const cx = ox + (x + 0.5) * cell;
      const cy = oy + (y + 0.5) * cell;
      if (d.cells[i] === DOOR) drawDoor(ctx, d, x, y, cx, cy, cell);
      const obj = d.objs[i];
      if (obj && d.cells[i] !== EMPTY) drawObj(ctx, obj, cx, cy, cell);
    }
  }
}

function drawDoor(
  ctx: CanvasRenderingContext2D,
  d: Dungeon,
  x: number,
  y: number,
  cx: number,
  cy: number,
  s: number,
): void {
  const horiz = walkable(d, x - 1, y) || walkable(d, x + 1, y);
  const vert = walkable(d, x, y - 1) || walkable(d, x, y + 1);
  // Direzione di passaggio: la porta è il pannello perpendicolare.
  const travelVertical = vert && !horiz;
  const w = travelVertical ? s * 0.8 : s * 0.28;
  const h = travelVertical ? s * 0.28 : s * 0.8;
  ctx.fillStyle = '#7a4a22';
  ctx.strokeStyle = '#3b2410';
  ctx.lineWidth = Math.max(1, s * 0.05);
  ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
  ctx.strokeRect(cx - w / 2, cy - h / 2, w, h);
}

export function drawObj(
  ctx: CanvasRenderingContext2D,
  t: ObjType,
  cx: number,
  cy: number,
  s: number,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.lineWidth = Math.max(1, s * 0.045);
  const circle = (r: number) => {
    ctx.beginPath();
    ctx.arc(0, 0, r * s, 0, Math.PI * 2);
  };
  switch (t) {
    case 'table':
      ctx.fillStyle = '#8a5a2b';
      ctx.strokeStyle = '#4a2f14';
      ctx.fillRect(-0.34 * s, -0.24 * s, 0.68 * s, 0.48 * s);
      ctx.strokeRect(-0.34 * s, -0.24 * s, 0.68 * s, 0.48 * s);
      break;
    case 'chest':
      ctx.fillStyle = '#a77a2c';
      ctx.strokeStyle = '#4a3512';
      ctx.fillRect(-0.3 * s, -0.2 * s, 0.6 * s, 0.4 * s);
      ctx.strokeRect(-0.3 * s, -0.2 * s, 0.6 * s, 0.4 * s);
      ctx.beginPath();
      ctx.moveTo(-0.3 * s, -0.04 * s);
      ctx.lineTo(0.3 * s, -0.04 * s);
      ctx.stroke();
      break;
    case 'trap':
      circle(0.28);
      ctx.fillStyle = 'rgba(179, 29, 29, 0.3)';
      ctx.fill();
      ctx.strokeStyle = '#b31d1d';
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-0.15 * s, -0.15 * s);
      ctx.lineTo(0.15 * s, 0.15 * s);
      ctx.moveTo(0.15 * s, -0.15 * s);
      ctx.lineTo(-0.15 * s, 0.15 * s);
      ctx.stroke();
      break;
    case 'stairs':
      ctx.fillStyle = '#9a9082';
      ctx.strokeStyle = '#4f483e';
      ctx.fillRect(-0.38 * s, -0.38 * s, 0.76 * s, 0.76 * s);
      ctx.strokeRect(-0.38 * s, -0.38 * s, 0.76 * s, 0.76 * s);
      ctx.beginPath();
      for (let k = -2; k <= 2; k++) {
        ctx.moveTo(-0.38 * s, k * 0.15 * s);
        ctx.lineTo(0.38 * s, k * 0.15 * s);
      }
      ctx.stroke();
      break;
    case 'pillar':
      circle(0.3);
      ctx.fillStyle = '#8c8c8c';
      ctx.fill();
      ctx.strokeStyle = '#4a4a4a';
      ctx.stroke();
      circle(0.16);
      ctx.fillStyle = '#a8a8a8';
      ctx.fill();
      break;
    case 'altar':
      ctx.fillStyle = '#7d7d86';
      ctx.strokeStyle = '#3f3f46';
      ctx.fillRect(-0.32 * s, -0.22 * s, 0.64 * s, 0.44 * s);
      ctx.strokeRect(-0.32 * s, -0.22 * s, 0.64 * s, 0.44 * s);
      ctx.beginPath();
      ctx.moveTo(0, -0.15 * s);
      ctx.lineTo(0, 0.15 * s);
      ctx.moveTo(-0.1 * s, -0.04 * s);
      ctx.lineTo(0.1 * s, -0.04 * s);
      ctx.stroke();
      break;
    case 'statue':
      circle(0.26);
      ctx.fillStyle = '#6f7a74';
      ctx.fill();
      ctx.strokeStyle = '#38403c';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, -0.04 * s, 0.1 * s, 0, Math.PI * 2);
      ctx.fillStyle = '#8b968f';
      ctx.fill();
      break;
    case 'entrance':
      ctx.fillStyle = '#3f7d3a';
      ctx.strokeStyle = '#1f3f1d';
      ctx.fillRect(-0.4 * s, -0.4 * s, 0.8 * s, 0.8 * s);
      ctx.strokeRect(-0.4 * s, -0.4 * s, 0.8 * s, 0.8 * s);
      ctx.beginPath();
      ctx.moveTo(0, -0.24 * s);
      ctx.lineTo(0.22 * s, 0.18 * s);
      ctx.lineTo(-0.22 * s, 0.18 * s);
      ctx.closePath();
      ctx.fillStyle = '#e8f2e0';
      ctx.fill();
      break;
    case 'barrel':
      circle(0.28);
      ctx.fillStyle = '#7a4d27';
      ctx.fill();
      ctx.strokeStyle = '#3d2410';
      ctx.stroke();
      circle(0.17);
      ctx.stroke();
      break;
  }
  ctx.restore();
}



// ======================= Vista isometrica / 3D =======================

const WALL_H = 1.0; // muri "di fondo", a tutta altezza
const WALL_LOW = 0.18; // muri "di fronte", ribassati per non nascondere la stanza
const WALL_T = 0.14; // spessore muro in celle

const WALL_C = '#6e6254';
const DOOR_C = '#9a6330';
const TABLE_C = '#a8723a';
const CHEST_C = '#c79a3a';
const ALTAR_C = '#9a9aa4';
const STEP_C = '#b3a996';
const ENTRANCE_C = '#3f7d3a';

/** Lati di una cella: N, E, S, W (normale uscente). */
const SIDES: [number, number][] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];

const shadeCache = new Map<string, string>();
function shade(hex: string, f: number): string {
  const key = hex + f;
  let c = shadeCache.get(key);
  if (!c) {
    const n = parseInt(hex.slice(1), 16);
    c = `rgb(${Math.round(((n >> 16) & 255) * f)},${Math.round(((n >> 8) & 255) * f)},${Math.round((n & 255) * f)})`;
    shadeCache.set(key, c);
  }
  return c;
}

function poly(ctx: CanvasRenderingContext2D, pts: [number, number][], fill: string, stroke?: string): void {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

/**
 * Parallelepipedo in coordinate di griglia. Le facce laterali visibili dipendono dall'angolo della camera;
 * la luce è fissa nel mondo, quindi i toni non "ballano" mentre si ruota.
 */
function box(
  ctx: CanvasRenderingContext2D,
  p: Proj,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  z0: number,
  z1: number,
  top: string,
): void {
  const P = (x: number, y: number, z: number) => isoPoint(p, x, y, z);
  const vx = p.st * p.cp; // componente orizzontale della direzione verso la camera
  const vy = p.ct * p.cp;
  const edge = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1;
  if (p.cp > 1e-3) {
    if (vx > 0) poly(ctx, [P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], shade(top, 0.45), edge);
    else if (vx < 0) poly(ctx, [P(x0, y0, z0), P(x0, y1, z0), P(x0, y1, z1), P(x0, y0, z1)], shade(top, 0.6), edge);
    if (vy > 0) poly(ctx, [P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], shade(top, 0.7), edge);
    else if (vy < 0) poly(ctx, [P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1)], shade(top, 0.52), edge);
  }
  poly(ctx, [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], top, edge);
}

function cylinder(
  ctx: CanvasRenderingContext2D,
  p: Proj,
  cx: number,
  cy: number,
  r: number,
  z0: number,
  z1: number,
  top: string,
  side: string,
): void {
  const [bx, by] = isoPoint(p, cx, cy, z0);
  const [tx, ty] = isoPoint(p, cx, cy, z1);
  const rx = r * p.S; // un cerchio a terra è sempre un'ellisse, qualunque sia l'angolo di rotazione
  const ry = rx * p.sp;
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.moveTo(tx - rx, ty);
  ctx.lineTo(tx + rx, ty);
  ctx.lineTo(bx + rx, by);
  ctx.ellipse(bx, by, rx, ry, 0, 0, Math.PI, false);
  ctx.closePath();
  ctx.fillStyle = side;
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(tx, ty, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = top;
  ctx.fill();
  ctx.stroke();
}

/** Muro sul lato `side` della cella (x, y), appoggiato fuori dalla cella. */
function wall(ctx: CanvasRenderingContext2D, p: Proj, x: number, y: number, side: number, h: number): void {
  const t = WALL_T;
  switch (side) {
    case 0: box(ctx, p, x - t, y - t, x + 1 + t, y, 0, h, WALL_C); break;
    case 1: box(ctx, p, x + 1, y - t, x + 1 + t, y + 1 + t, 0, h, WALL_C); break;
    case 2: box(ctx, p, x - t, y + 1, x + 1 + t, y + 1 + t, 0, h, WALL_C); break;
    default: box(ctx, p, x - t, y - t, x, y + 1 + t, 0, h, WALL_C); break;
  }
}

function drawIso(ctx: CanvasRenderingContext2D, d: Dungeon, o: DrawOpts): void {
  const { cell, vw, vh } = o;
  const p = makeProj(o, d);
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, vw, vh);

  const visible = (x: number, y: number): boolean => {
    const [sx, sy] = isoPoint(p, x + 0.5, y + 0.5);
    return sx > -cell * 3 && sx < vw + cell * 3 && sy > -cell * 4 && sy < vh + cell * 3;
  };

  // 1) Pavimenti: piatti, quindi non coprono mai nulla e vanno sempre sotto.
  const items: { x: number; y: number; k: number }[] = [];
  ctx.lineWidth = 1;
  for (let y = 0; y < d.h; y++) {
    for (let x = 0; x < d.w; x++) {
      if (d.cells[y * d.w + x] === EMPTY || !visible(x, y)) continue;
      poly(
        ctx,
        [isoPoint(p, x, y), isoPoint(p, x + 1, y), isoPoint(p, x + 1, y + 1), isoPoint(p, x, y + 1)],
        (x + y) % 2 === 0 ? FLOOR_A : FLOOR_B,
        o.grid ? 'rgba(60, 50, 40, 0.28)' : undefined,
      );
      items.push({ x, y, k: project(p, x + 0.5, y + 0.5)[2] });
    }
  }

  // 2) Muri, porte, oggetti: dal fondo verso il davanti (profondità crescente).
  items.sort((a, b) => a.k - b.k);
  const vx = p.st * p.cp;
  const vy = p.ct * p.cp;
  for (const { x, y } of items) {
    const i = y * d.w + x;
    const front: number[] = [];
    for (let s = 0; s < 4; s++) {
      const [nx, ny] = SIDES[s];
      if (walkable(d, x + nx, y + ny)) continue;
      if (nx * vx + ny * vy < 0) wall(ctx, p, x, y, s, WALL_H); // di fondo: dietro al contenuto
      else front.push(s); // di fronte: ribassato, dopo il contenuto
    }
    if (d.cells[i] === DOOR) drawDoorIso(ctx, d, p, x, y);
    const obj = d.objs[i];
    if (obj) drawObjIso(ctx, p, obj, x + 0.5, y + 0.5);
    for (const s of front) wall(ctx, p, x, y, s, WALL_LOW);
  }
}

function drawDoorIso(ctx: CanvasRenderingContext2D, d: Dungeon, p: Proj, x: number, y: number): void {
  const horiz = walkable(d, x - 1, y) || walkable(d, x + 1, y);
  const vert = walkable(d, x, y - 1) || walkable(d, x, y + 1);
  const travelVertical = vert && !horiz;
  if (travelVertical) box(ctx, p, x + 0.1, y + 0.36, x + 0.9, y + 0.64, 0, 0.85, DOOR_C);
  else box(ctx, p, x + 0.36, y + 0.1, x + 0.64, y + 0.9, 0, 0.85, DOOR_C);
}

function drawObjIso(ctx: CanvasRenderingContext2D, p: Proj, t: ObjType, cx: number, cy: number): void {
  switch (t) {
    case 'table':
      box(ctx, p, cx - 0.34, cy - 0.24, cx + 0.34, cy + 0.24, 0, 0.4, TABLE_C);
      break;
    case 'chest':
      box(ctx, p, cx - 0.3, cy - 0.2, cx + 0.3, cy + 0.2, 0, 0.3, CHEST_C);
      break;
    case 'altar':
      box(ctx, p, cx - 0.32, cy - 0.22, cx + 0.32, cy + 0.22, 0, 0.45, ALTAR_C);
      break;
    case 'stairs': {
      // Gradini che salgono verso -x: si disegnano dal più lontano (secondo l'angolo di vista).
      const steps = [0, 1, 2, 3].map((k) => {
        const xa = cx + 0.38 - (k + 1) * 0.19;
        return { k, xa, depth: project(p, xa + 0.095, cy)[2] };
      });
      steps.sort((a, b) => a.depth - b.depth);
      for (const { k, xa } of steps) {
        box(ctx, p, xa, cy - 0.38, xa + 0.19, cy + 0.38, 0, (k + 1) * 0.14, STEP_C);
      }
      break;
    }
    case 'trap': {
      const q = [
        isoPoint(p, cx - 0.28, cy - 0.28),
        isoPoint(p, cx + 0.28, cy - 0.28),
        isoPoint(p, cx + 0.28, cy + 0.28),
        isoPoint(p, cx - 0.28, cy + 0.28),
      ] as [number, number][];
      ctx.lineWidth = Math.max(1, p.cell * 0.05);
      poly(ctx, q, 'rgba(179, 29, 29, 0.35)', '#b31d1d');
      ctx.beginPath();
      ctx.moveTo(q[0][0], q[0][1]);
      ctx.lineTo(q[2][0], q[2][1]);
      ctx.moveTo(q[1][0], q[1][1]);
      ctx.lineTo(q[3][0], q[3][1]);
      ctx.stroke();
      break;
    }
    case 'pillar':
      cylinder(ctx, p, cx, cy, 0.22, 0, WALL_H, '#b0b0b0', '#8c8c8c');
      break;
    case 'barrel':
      cylinder(ctx, p, cx, cy, 0.25, 0, 0.5, '#9a6a3a', '#7a4d27');
      break;
    case 'entrance': {
      box(ctx, p, cx - 0.4, cy - 0.4, cx + 0.4, cy + 0.4, 0, 0.06, ENTRANCE_C);
      const tri = [
        isoPoint(p, cx - 0.2, cy - 0.2, 0.07),
        isoPoint(p, cx + 0.24, cy, 0.07),
        isoPoint(p, cx - 0.2, cy + 0.2, 0.07),
      ] as [number, number][];
      poly(ctx, tri, '#e8f2e0');
      break;
    }
    case 'statue':
      cylinder(ctx, p, cx, cy, 0.25, 0, 0.22, '#8b968f', '#6f7a74');
      cylinder(ctx, p, cx, cy, 0.12, 0.22, 0.8, '#a3aea7', '#7e8983');
      break;
  }
}

// ======================= Stile "inchiostro su pergamena" (2D) =======================
// Muri a inchiostro leggermente "a mano", roccia a tratteggio via via più rado, fondo di carta invecchiata.
// Ogni irregolarità dipende solo dalla posizione delle celle (hash): non "trema" muovendo o zoomando,
// e il PNG esportato è identico alla vista.

type Pt = [number, number];

const INK = '#2b1d12';
const PAPER = '#dcc9a1';
const PAPER_FLOOR = '#efe4c7';
const WOBBLE_V = 0.06; // scostamento massimo dei vertici sul bordo (in celle)
const WOBBLE_E = 0.05; // irregolarità dei punti intermedi dei lati
const TILE = 512;

/** Rumore deterministico in [0,1) da tre interi. */
function hash(a: number, b: number, c = 0): number {
  let x = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 2147483647)) | 0;
  x = Math.imul(x ^ (x >>> 13), 1274126177);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

let paperTile: HTMLCanvasElement | null = null;
let speckTile: HTMLCanvasElement | null = null;

/** Motivo ripetibile con macchie chiare e scure (le macchie sono duplicate ai bordi, così non si vedono giunture). */
function makePaperTile(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = TILE;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 28; i++) {
    const x = hash(i, 1, 900) * TILE;
    const y = hash(i, 2, 900) * TILE;
    const r = 40 + hash(i, 3, 900) * 90;
    const dark = hash(i, 4, 900) > 0.5;
    for (const dx of [-TILE, 0, TILE]) {
      for (const dy of [-TILE, 0, TILE]) {
        const grad = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        grad.addColorStop(0, dark ? 'rgba(150,110,60,0.10)' : 'rgba(255,245,215,0.10)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = grad;
        g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
    }
  }
  return c;
}

/** Macchioline per il pavimento. */
function makeSpeckTile(): HTMLCanvasElement {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 90; i++) {
    const x = hash(i, 7, 800) * size;
    const y = hash(i, 8, 800) * size;
    const r = 1 + hash(i, 10, 800) * 3;
    g.fillStyle = `rgba(140,105,60,${0.03 + hash(i, 9, 800) * 0.05})`;
    for (const dx of [-size, 0, size]) {
      for (const dy of [-size, 0, size]) {
        g.beginPath();
        g.arc(x + dx, y + dy, r, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  return c;
}

/** Distanza in celle (fino a 4) da ogni cella calpestabile: serve a diradare il tratteggio. */
function distanceMap(d: Dungeon): Int8Array {
  const dist = new Int8Array(d.w * d.h).fill(99);
  const queue: number[] = [];
  for (let i = 0; i < d.cells.length; i++) {
    if (d.cells[i] !== EMPTY) {
      dist[i] = 0;
      queue.push(i);
    }
  }
  for (let h = 0; h < queue.length; h++) {
    const i = queue[h];
    if (dist[i] >= 4) continue;
    const x = i % d.w;
    const y = (i - x) / d.w;
    for (let j = -1; j <= 1; j++) {
      for (let k = -1; k <= 1; k++) {
        const nx = x + k;
        const ny = y + j;
        if (nx < 0 || ny < 0 || nx >= d.w || ny >= d.h) continue;
        const n = ny * d.w + nx;
        if (dist[n] > dist[i] + 1) {
          dist[n] = dist[i] + 1;
          queue.push(n);
        }
      }
    }
  }
  return dist;
}

function drawInk(ctx: CanvasRenderingContext2D, d: Dungeon, o: DrawOpts): void {
  const { cell, ox, oy, vw, vh } = o;
  const walk = (x: number, y: number): boolean => walkable(d, x, y);
  const isDoor = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < d.w && y < d.h && d.cells[y * d.w + x] === DOOR;

  // Vertice della griglia: si sposta solo se sta sul bordo e non tocca una porta.
  const vert = (vx: number, vy: number): Pt => {
    const n =
      (walk(vx - 1, vy - 1) ? 1 : 0) + (walk(vx, vy - 1) ? 1 : 0) + (walk(vx - 1, vy) ? 1 : 0) + (walk(vx, vy) ? 1 : 0);
    if (n === 0 || n === 4) return [vx, vy];
    if (isDoor(vx - 1, vy - 1) || isDoor(vx, vy - 1) || isDoor(vx - 1, vy) || isDoor(vx, vy)) return [vx, vy];
    return [vx + (hash(vx, vy, 1) - 0.5) * 2 * WOBBLE_V, vy + (hash(vx, vy, 2) - 0.5) * 2 * WOBBLE_V];
  };
  // Lato di bordo spezzato in 4 tratti: stesso risultato a prescindere dal verso di percorrenza.
  const edge = (ax: number, ay: number, bx: number, by: number): Pt[] => {
    const swap = ay > by || (ay === by && ax > bx);
    const [x0, y0, x1, y1] = swap ? [bx, by, ax, ay] : [ax, ay, bx, by];
    const A = vert(x0, y0);
    const B = vert(x1, y1);
    const dx = B[0] - A[0];
    const dy = B[1] - A[1];
    const len = Math.hypot(dx, dy) || 1;
    const px = -dy / len;
    const py = dx / len;
    const fixed = isDoor(x0, y0) || isDoor(x1, y1);
    const pts: Pt[] = [A];
    for (let k = 1; k <= 3; k++) {
      const nz = fixed ? 0 : (hash(x0 * 7 + x1, y0 * 13 + y1, 10 + k) - 0.5) * 2 * WOBBLE_E;
      pts.push([A[0] + (dx * k) / 4 + px * nz, A[1] + (dy * k) / 4 + py * nz]);
    }
    pts.push(B);
    return swap ? pts.reverse() : pts;
  };
  const S = (p: Pt): Pt => [ox + p[0] * cell, oy + p[1] * cell];

  // Finestra visibile (con un margine di una cella)
  const wx0 = Math.max(0, Math.floor(-ox / cell) - 1);
  const wy0 = Math.max(0, Math.floor(-oy / cell) - 1);
  const wx1 = Math.min(d.w - 1, Math.floor((vw - ox) / cell) + 1);
  const wy1 = Math.min(d.h - 1, Math.floor((vh - oy) / cell) + 1);

  const floorPath = new Path2D();
  const gridPath = new Path2D();
  const boundary = new Path2D();
  for (let y = wy0; y <= wy1; y++) {
    for (let x = wx0; x <= wx1; x++) {
      if (!walk(x, y)) continue;
      const sides: [number, number, number, number, number, number][] = [
        [x, y, x + 1, y, x, y - 1],
        [x + 1, y, x + 1, y + 1, x + 1, y],
        [x + 1, y + 1, x, y + 1, x, y + 1],
        [x, y + 1, x, y, x - 1, y],
      ];
      let first = true;
      for (const [ax, ay, bx, by, nx, ny] of sides) {
        const empty = !walk(nx, ny);
        const pts = empty ? edge(ax, ay, bx, by) : [vert(ax, ay), vert(bx, by)];
        if (empty) {
          pts.forEach((p, i) => {
            const s = S(p);
            if (i === 0) boundary.moveTo(s[0], s[1]);
            else boundary.lineTo(s[0], s[1]);
          });
        }
        pts.forEach((p, i) => {
          const s = S(p);
          if (first) {
            floorPath.moveTo(s[0], s[1]);
            first = false;
          } else if (i > 0) {
            floorPath.lineTo(s[0], s[1]);
          }
        });
      }
      floorPath.closePath();
      if (walk(x + 1, y)) {
        const a = S(vert(x + 1, y));
        const b = S(vert(x + 1, y + 1));
        gridPath.moveTo(a[0], a[1]);
        gridPath.lineTo(b[0], b[1]);
      }
      if (walk(x, y + 1)) {
        const a = S(vert(x, y + 1));
        const b = S(vert(x + 1, y + 1));
        gridPath.moveTo(a[0], a[1]);
        gridPath.lineTo(b[0], b[1]);
      }
    }
  }

  // 1) Carta: colore + macchie (motivo ancorato al mondo, scorre con la mappa)
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, vw, vh);
  paperTile ??= makePaperTile();
  ctx.save();
  ctx.translate(ox, oy);
  ctx.fillStyle = ctx.createPattern(paperTile, 'repeat')!;
  ctx.fillRect(-ox, -oy, vw, vh);
  ctx.restore();

  // 2) Roccia: tono terra lungo il bordo + tratteggio fitto vicino ai muri, via via più rado
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(120,82,42,0.10)';
  ctx.lineWidth = cell * 2.4;
  ctx.stroke(boundary);
  ctx.lineWidth = cell * 1.3;
  ctx.stroke(boundary);

  if (cell >= 7) {
    const dist = distanceMap(d);
    const buckets = [new Path2D(), new Path2D(), new Path2D()];
    const perCell = [0, 13, 8, 4];
    const scale = cell < 14 ? 0.5 : 1;
    for (let y = wy0 - 3; y <= wy1 + 3; y++) {
      for (let x = wx0 - 3; x <= wx1 + 3; x++) {
        const inside = x >= 0 && y >= 0 && x < d.w && y < d.h;
        const dd = inside ? dist[y * d.w + x] : outsideDistance(d, dist, x, y);
        if (dd === 0 || dd > 3) continue;
        const n = Math.ceil(perCell[dd] * scale);
        for (let k = 0; k < n; k++) {
          const px = ox + (x + hash(x, y, 100 + k)) * cell;
          const py = oy + (y + hash(x, y, 200 + k)) * cell;
          const ang = -0.65 + (hash(x, y, 300 + k) - 0.5) * 1.7;
          const len = cell * (0.2 + hash(x, y, 400 + k) * 0.22);
          const b = buckets[Math.floor(hash(x, y, 500 + k) * 3)];
          b.moveTo(px, py);
          b.lineTo(px + Math.cos(ang) * len, py + Math.sin(ang) * len);
        }
      }
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1, cell * 0.045);
    [0.45, 0.65, 0.85].forEach((alpha, i) => {
      ctx.globalAlpha = alpha;
      ctx.stroke(buckets[i]);
    });
    ctx.globalAlpha = 1;
  }

  // 3) Pavimento chiaro ritagliato sul contorno, con macchioline e griglia sottile
  speckTile ??= makeSpeckTile();
  ctx.save();
  ctx.clip(floorPath);
  ctx.fillStyle = PAPER_FLOOR;
  ctx.fillRect(0, 0, vw, vh);
  ctx.translate(ox, oy);
  ctx.fillStyle = ctx.createPattern(speckTile, 'repeat')!;
  ctx.fillRect(-ox, -oy, vw, vh);
  ctx.translate(-ox, -oy);
  if (o.grid) {
    ctx.strokeStyle = 'rgba(100, 70, 35, 0.38)';
    ctx.lineWidth = 1;
    ctx.stroke(gridPath);
  }
  ctx.restore();

  // 4) Muri a inchiostro
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(2.5, cell * 0.14);
  ctx.stroke(boundary);
  ctx.lineCap = 'butt';

  // 5) Porte e oggetti a linea
  ctx.lineWidth = Math.max(1.2, cell * 0.06);
  for (let y = wy0; y <= wy1; y++) {
    for (let x = wx0; x <= wx1; x++) {
      const i = y * d.w + x;
      if (d.cells[i] === EMPTY) continue;
      const cx = ox + (x + 0.5) * cell;
      const cy = oy + (y + 0.5) * cell;
      if (d.cells[i] === DOOR) {
        const travelVertical = (walk(x, y - 1) || walk(x, y + 1)) && !(walk(x - 1, y) || walk(x + 1, y));
        const w = travelVertical ? cell * 0.78 : cell * 0.3;
        const h = travelVertical ? cell * 0.3 : cell * 0.78;
        ctx.fillStyle = PAPER_FLOOR;
        ctx.strokeStyle = INK;
        ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
        ctx.strokeRect(cx - w / 2, cy - h / 2, w, h);
      }
      const obj = d.objs[i];
      if (obj) drawObjInk(ctx, obj, cx, cy, cell);
    }
  }

  // 6) Bordi scuriti, come carta invecchiata
  const v = ctx.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.35, vw / 2, vh / 2, Math.max(vw, vh) * 0.7);
  v.addColorStop(0, 'rgba(110,75,35,0)');
  v.addColorStop(1, 'rgba(110,75,35,0.34)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, vw, vh);
}

/** Distanza dal pavimento per una cella fuori dalla griglia: si appoggia alla cella dentro più vicina. */
function outsideDistance(d: Dungeon, dist: Int8Array, x: number, y: number): number {
  const cx = Math.min(d.w - 1, Math.max(0, x));
  const cy = Math.min(d.h - 1, Math.max(0, y));
  const edge = Math.max(Math.abs(x - cx), Math.abs(y - cy));
  return Math.min(99, dist[cy * d.w + cx] + edge);
}

/** Oggetti come simboli a linea, in stile mappa disegnata a mano. */
function drawObjInk(ctx: CanvasRenderingContext2D, t: ObjType, cx: number, cy: number, s: number): void {
  ctx.strokeStyle = INK;
  ctx.fillStyle = PAPER_FLOOR;
  ctx.lineWidth = Math.max(1.2, s * 0.06);
  ctx.beginPath();
  switch (t) {
    case 'table':
      ctx.rect(cx - 0.34 * s, cy - 0.22 * s, 0.68 * s, 0.44 * s);
      ctx.fill();
      ctx.stroke();
      break;
    case 'chest':
      ctx.rect(cx - 0.3 * s, cy - 0.2 * s, 0.6 * s, 0.4 * s);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 0.3 * s, cy - 0.04 * s);
      ctx.lineTo(cx + 0.3 * s, cy - 0.04 * s);
      ctx.stroke();
      break;
    case 'altar':
      ctx.rect(cx - 0.3 * s, cy - 0.22 * s, 0.6 * s, 0.44 * s);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy - 0.14 * s);
      ctx.lineTo(cx, cy + 0.14 * s);
      ctx.moveTo(cx - 0.1 * s, cy - 0.03 * s);
      ctx.lineTo(cx + 0.1 * s, cy - 0.03 * s);
      ctx.stroke();
      break;
    case 'barrel':
      ctx.arc(cx, cy, 0.28 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 0.16 * s, 0, Math.PI * 2);
      ctx.stroke();
      break;
    case 'pillar':
      ctx.arc(cx, cy, 0.28 * s, 0, Math.PI * 2);
      ctx.fillStyle = INK;
      ctx.fill();
      break;
    case 'statue':
      ctx.arc(cx, cy, 0.26 * s, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 0.1 * s, 0, Math.PI * 2);
      ctx.fillStyle = INK;
      ctx.fill();
      break;
    case 'trap':
      ctx.arc(cx, cy, 0.3 * s, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 0.2 * s, cy - 0.2 * s);
      ctx.lineTo(cx + 0.2 * s, cy + 0.2 * s);
      ctx.moveTo(cx + 0.2 * s, cy - 0.2 * s);
      ctx.lineTo(cx - 0.2 * s, cy + 0.2 * s);
      ctx.stroke();
      break;
    case 'stairs':
      for (let k = -2; k <= 2; k++) {
        ctx.moveTo(cx - 0.36 * s, cy + k * 0.14 * s);
        ctx.lineTo(cx + 0.36 * s, cy + k * 0.14 * s);
      }
      ctx.rect(cx - 0.36 * s, cy - 0.36 * s, 0.72 * s, 0.72 * s);
      ctx.stroke();
      break;
    case 'entrance':
      ctx.moveTo(cx, cy - 0.3 * s);
      ctx.lineTo(cx + 0.26 * s, cy + 0.22 * s);
      ctx.lineTo(cx - 0.26 * s, cy + 0.22 * s);
      ctx.closePath();
      ctx.fillStyle = INK;
      ctx.fill();
      break;
  }
}
