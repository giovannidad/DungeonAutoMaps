import { Dungeon, DOOR, EMPTY, FLOOR, ObjType, createDungeon, fillRect } from './model';

export interface GenOptions {
  seed: number;
  w: number;
  h: number;
  /** Numero di stanze desiderato (può risultarne qualcuna in meno se la mappa è piccola). */
  rooms: number;
}

interface Room {
  x: number;
  y: number;
  w: number;
  h: number;
}

const GAP = 4; // distanza minima tra due stanze
const DX = [0, 1, 0, -1]; // 0 N, 1 E, 2 S, 3 W
const DY = [-1, 0, 1, 0];

/**
 * Genera un dungeon casuale ma riproducibile dal seed.
 * Regole: ha SEMPRE un solo ingresso (oggetto 'entrance') e NESSUNA uscita
 * (niente scale né altre vie verso l'esterno); tutte le stanze sono raggiungibili dall'ingresso.
 */
export function generateDungeon(opts: GenOptions): Dungeon {
  for (let attempt = 0; attempt < 60; attempt++) {
    const d = tryGenerate(opts, opts.seed + attempt * 7919);
    if (d && validate(d)) return d;
  }
  throw new Error('Impossibile generare un dungeon valido con questi parametri');
}

/** Verifica le regole: un solo ingresso, nessuna scala, tutto raggiungibile dall'ingresso. */
export function validate(d: Dungeon): boolean {
  let entrance = -1;
  let entrances = 0;
  for (let i = 0; i < d.objs.length; i++) {
    if (d.objs[i] === 'entrance') {
      entrances++;
      entrance = i;
    }
    if (d.objs[i] === 'stairs') return false;
  }
  if (entrances !== 1 || d.cells[entrance] === EMPTY) return false;

  const seen = new Uint8Array(d.cells.length);
  const stack = [entrance];
  seen[entrance] = 1;
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % d.w;
    const y = (i - x) / d.w;
    for (let k = 0; k < 4; k++) {
      const nx = x + DX[k];
      const ny = y + DY[k];
      if (nx < 0 || ny < 0 || nx >= d.w || ny >= d.h) continue;
      const n = ny * d.w + nx;
      if (!seen[n] && d.cells[n] !== EMPTY) {
        seen[n] = 1;
        stack.push(n);
      }
    }
  }
  for (let i = 0; i < d.cells.length; i++) {
    if (d.cells[i] !== EMPTY && !seen[i]) return false;
  }
  return true;
}

// ---------- Utilità ----------

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Coda con priorità minima (heap binario). */
class MinHeap {
  private keys: number[] = [];
  private vals: number[] = [];
  get size(): number {
    return this.keys.length;
  }
  push(key: number, val: number): void {
    const k = this.keys;
    const v = this.vals;
    let i = k.length;
    k.push(key);
    v.push(val);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= k[i]) break;
      [k[p], k[i]] = [k[i], k[p]];
      [v[p], v[i]] = [v[i], v[p]];
      i = p;
    }
  }
  pop(): number {
    const k = this.keys;
    const v = this.vals;
    const top = v[0];
    const lastK = k.pop()!;
    const lastV = v.pop()!;
    if (k.length) {
      k[0] = lastK;
      v[0] = lastV;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < k.length && k[l] < k[m]) m = l;
        if (r < k.length && k[r] < k[m]) m = r;
        if (m === i) break;
        [k[m], k[i]] = [k[i], k[m]];
        [v[m], v[i]] = [v[i], v[m]];
        i = m;
      }
    }
    return top;
  }
}

/** Percorso A* tra due celle libere, con penalità per le curve; riusa volentieri i corridoi esistenti. */
function findPath(
  d: Dungeon,
  blocked: Uint8Array,
  noise: Float32Array,
  start: number,
  goal: number,
): number[] | null {
  const { w, h } = d;
  const n = w * h;
  if (blocked[start] || blocked[goal]) return null;
  const gx = goal % w;
  const gy = (goal - gx) / w;
  const g = new Float32Array(n * 4).fill(Infinity);
  const prev = new Int32Array(n * 4).fill(-1);
  const heap = new MinHeap();
  const heur = (i: number): number => Math.abs((i % w) - gx) + Math.abs(Math.floor(i / w) - gy);
  for (let k = 0; k < 4; k++) {
    g[start * 4 + k] = 0;
    heap.push(heur(start), start * 4 + k);
  }
  while (heap.size) {
    const s = heap.pop();
    const cur = s >> 2;
    const dir = s & 3;
    if (cur === goal) {
      const path: number[] = [];
      for (let t = s; t !== -1; t = prev[t]) path.push(t >> 2);
      return path.reverse();
    }
    const cx = cur % w;
    const cy = (cur - cx) / w;
    for (let nd = 0; nd < 4; nd++) {
      const nx = cx + DX[nd];
      const ny = cy + DY[nd];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const ni = ny * w + nx;
      if (blocked[ni]) continue;
      const step = (d.cells[ni] !== EMPTY ? 1 : 1.6) + (nd !== dir ? 1.2 : 0) + noise[ni];
      const ng = g[s] + step;
      const ns = ni * 4 + nd;
      if (ng < g[ns]) {
        g[ns] = ng;
        prev[ns] = s;
        heap.push(ng + heur(ni), ns);
      }
    }
  }
  return null;
}

// ---------- Generazione ----------

function tryGenerate(o: GenOptions, seed: number): Dungeon | null {
  const R = rng(seed);
  const ri = (a: number, b: number): number => a + Math.floor(R() * (b - a + 1));
  const { w: W, h: H } = o;
  const d = createDungeon(W, H);

  // 1) Stanze non sovrapposte
  const rooms: Room[] = [];
  for (let t = 0; t < o.rooms * 60 && rooms.length < o.rooms; t++) {
    const rw = ri(4, 10);
    const rh = ri(4, 8);
    if (rw + 8 > W || rh + 8 > H) continue;
    const rx = ri(3, W - 3 - rw);
    const ry = ri(3, H - 3 - rh);
    if (
      rooms.some(
        (r) => rx < r.x + r.w + GAP && rx + rw + GAP > r.x && ry < r.y + r.h + GAP && ry + rh + GAP > r.y,
      )
    ) {
      continue;
    }
    rooms.push({ x: rx, y: ry, w: rw, h: rh });
  }
  if (rooms.length < 2) return null;
  for (const r of rooms) fillRect(d, r.x, r.y, r.x + r.w - 1, r.y + r.h - 1);

  const cx = (r: Room): number => r.x + Math.floor(r.w / 2);
  const cy = (r: Room): number => r.y + Math.floor(r.h / 2);
  const dist = (a: Room, b: Room): number => Math.abs(cx(a) - cx(b)) + Math.abs(cy(a) - cy(b));

  // Celle vietate ai corridoi: bordo mappa e stanze con un'aureola di 1 cella.
  const blocked = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) blocked[y * W + x] = 1;
    }
  }
  for (const r of rooms) {
    for (let y = r.y - 1; y <= r.y + r.h; y++) {
      for (let x = r.x - 1; x <= r.x + r.w; x++) blocked[y * W + x] = 1;
    }
  }
  const noise = new Float32Array(W * H);
  for (let i = 0; i < noise.length; i++) noise[i] = R() * 0.4;

  // 2) Collegamenti: albero ricoprente minimo + qualche anello
  const edges: [number, number][] = [];
  const hasEdge = (a: number, b: number): boolean =>
    edges.some(([p, q]) => (p === a && q === b) || (p === b && q === a));
  const inTree = [0];
  while (inTree.length < rooms.length) {
    let best: [number, number] | null = null;
    let bestD = Infinity;
    for (const a of inTree) {
      for (let b = 0; b < rooms.length; b++) {
        if (inTree.includes(b)) continue;
        const dd = dist(rooms[a], rooms[b]);
        if (dd < bestD) {
          bestD = dd;
          best = [a, b];
        }
      }
    }
    edges.push(best!);
    inTree.push(best![1]);
  }
  const mstCount = edges.length;
  for (let i = 0; i < rooms.length; i++) {
    let near = -1;
    let nd = Infinity;
    for (let j = 0; j < rooms.length; j++) {
      if (j === i || hasEdge(i, j)) continue;
      const dd = dist(rooms[i], rooms[j]);
      if (dd < nd) {
        nd = dd;
        near = j;
      }
    }
    if (near >= 0 && R() < 0.3) edges.push([i, near]);
  }

  // 3) Corridoi con porte
  const sideOrder = (a: Room, b: Room): number[] => {
    const dx = cx(b) - cx(a);
    const dy = cy(b) - cy(a);
    const hs = dx >= 0 ? 1 : 3;
    const vs = dy >= 0 ? 2 : 0;
    const order = Math.abs(dx) >= Math.abs(dy) ? [hs, vs] : [vs, hs];
    for (let s = 0; s < 4; s++) if (!order.includes(s)) order.push(s);
    return order;
  };
  const doorFor = (r: Room, side: number): { door: number; out: number } | null => {
    let x: number;
    let y: number;
    if (side === 0) { x = ri(r.x, r.x + r.w - 1); y = r.y - 1; }
    else if (side === 2) { x = ri(r.x, r.x + r.w - 1); y = r.y + r.h; }
    else if (side === 1) { x = r.x + r.w; y = ri(r.y, r.y + r.h - 1); }
    else { x = r.x - 1; y = ri(r.y, r.y + r.h - 1); }
    const ox = x + DX[side];
    const oy = y + DY[side];
    if (ox < 1 || oy < 1 || ox >= W - 1 || oy >= H - 1) return null;
    const door = y * W + x;
    if (d.cells[door] === FLOOR) return null;
    return { door, out: oy * W + ox };
  };

  const connect = (ia: number, ib: number): boolean => {
    const A = rooms[ia];
    const B = rooms[ib];
    const orderA = sideOrder(A, B).slice(0, 3);
    const orderB = sideOrder(B, A).slice(0, 3);
    for (const sa of orderA) {
      for (const sb of orderB) {
        for (let t = 0; t < 2; t++) {
          const da = doorFor(A, sa);
          const db = doorFor(B, sb);
          if (!da || !db) continue;
          const path = findPath(d, blocked, noise, da.out, db.out);
          if (!path) continue;
          for (const c of path) if (d.cells[c] === EMPTY) d.cells[c] = FLOOR;
          d.cells[da.door] = DOOR;
          d.cells[db.door] = DOOR;
          return true;
        }
      }
    }
    return false;
  };

  const adj: number[][] = rooms.map(() => []); // solo i collegamenti realmente scavati
  for (let k = 0; k < edges.length; k++) {
    const [a, b] = edges[k];
    if (connect(a, b)) {
      adj[a].push(b);
      adj[b].push(a);
    } else if (k < mstCount) {
      return null; // un collegamento indispensabile è fallito: si riprova con un altro seme
    }
  }

  // 4) Ingresso: una stanza "di coda" vicina al bordo della mappa. Nessuna uscita.
  const edgeDist = (r: Room): number => Math.min(r.x, W - (r.x + r.w), r.y, H - (r.y + r.h));
  const leaves = rooms.map((_, i) => i).filter((i) => adj[i].length === 1);
  const pool = leaves.length ? leaves : rooms.map((_, i) => i);
  const entranceIdx = pool.reduce((best, i) => (edgeDist(rooms[i]) < edgeDist(rooms[best]) ? i : best), pool[0]);
  const E = rooms[entranceIdx];

  // Distanze (in stanze) dall'ingresso: la più lontana ospiterà il tesoro.
  const depth = new Array<number>(rooms.length).fill(-1);
  depth[entranceIdx] = 0;
  const queue = [entranceIdx];
  while (queue.length) {
    const a = queue.shift()!;
    for (const b of adj[a]) {
      if (depth[b] < 0) {
        depth[b] = depth[a] + 1;
        queue.push(b);
      }
    }
  }
  let treasureIdx = entranceIdx;
  rooms.forEach((_, i) => {
    if (depth[i] > depth[treasureIdx]) treasureIdx = i;
  });

  const inRoom = (x: number, y: number): boolean =>
    rooms.some((r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h);

  // Celle da lasciare libere: quelle subito dietro una porta.
  const reserved = new Set<number>();
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (d.cells[y * W + x] !== DOOR) continue;
      for (let k = 0; k < 4; k++) {
        const nx = x + DX[k];
        const ny = y + DY[k];
        if (nx >= 0 && ny >= 0 && nx < W && ny < H && inRoom(nx, ny)) reserved.add(ny * W + nx);
      }
    }
  }

  const put = (x: number, y: number, obj: ObjType): boolean => {
    if (x < 0 || y < 0 || x >= W || y >= H) return false;
    const i = y * W + x;
    if (d.cells[i] !== FLOOR || d.objs[i] || reserved.has(i)) return false;
    d.objs[i] = obj;
    return true;
  };

  // Ingresso: contro il muro più vicino al bordo della mappa, lontano dalle porte.
  {
    const sides = [E.y, W - (E.x + E.w), H - (E.y + E.h), E.x]; // N, E, S, W
    const side = sides.indexOf(Math.min(...sides));
    const cand: [number, number][] = [];
    const n = side === 0 || side === 2 ? E.w : E.h;
    for (let i = 0; i < n; i++) {
      const x = side === 0 || side === 2 ? E.x + i : side === 1 ? E.x + E.w - 1 : E.x;
      const y = side === 1 || side === 3 ? E.y + i : side === 2 ? E.y + E.h - 1 : E.y;
      if (d.cells[(y + DY[side]) * W + (x + DX[side])] === DOOR) continue;
      if (reserved.has(y * W + x)) continue;
      cand.push([x, y]);
    }
    const mid = (n - 1) / 2;
    const idx = (c: [number, number]): number => (side === 0 || side === 2 ? c[0] - E.x : c[1] - E.y);
    cand.sort((a, b) => Math.abs(idx(a) - mid) - Math.abs(idx(b) - mid));
    let placed = false;
    for (const [x, y] of cand) {
      if (put(x, y, 'entrance')) {
        placed = true;
        break;
      }
    }
    if (!placed) {
      for (let y = E.y; y < E.y + E.h && !placed; y++) {
        for (let x = E.x; x < E.x + E.w && !placed; x++) placed = put(x, y, 'entrance');
      }
    }
    if (!placed) return null;
  }

  // 5) Arredamento delle stanze
  rooms.forEach((r, idx) => {
    const corners: [number, number][] = [
      [r.x, r.y],
      [r.x + r.w - 1, r.y],
      [r.x, r.y + r.h - 1],
      [r.x + r.w - 1, r.y + r.h - 1],
    ];
    const rcx = cx(r);
    const rcy = cy(r);
    if (idx === entranceIdx) {
      if (R() < 0.5) {
        const c = corners[ri(0, 3)];
        put(c[0], c[1], 'barrel');
      }
      return;
    }
    if (idx === treasureIdx) {
      put(rcx, rcy, 'altar');
      put(rcx - 1, rcy, 'statue');
      put(rcx + 1, rcy, 'statue');
      const c = corners[ri(0, 3)];
      put(c[0], c[1], 'chest');
      if (r.w >= 6 && r.h >= 6) {
        put(r.x + 1, r.y + 1, 'pillar');
        put(r.x + r.w - 2, r.y + r.h - 2, 'pillar');
      }
      return;
    }
    const theme = ri(0, 3);
    if (theme === 0 && r.w >= 7 && r.h >= 7) {
      put(r.x + 1, r.y + 1, 'pillar');
      put(r.x + r.w - 2, r.y + 1, 'pillar');
      put(r.x + 1, r.y + r.h - 2, 'pillar');
      put(r.x + r.w - 2, r.y + r.h - 2, 'pillar');
    } else if (theme === 1) {
      put(rcx, rcy, 'table');
      for (const [x, y] of corners) if (R() < 0.5) put(x, y, 'barrel');
    } else if (theme === 2) {
      for (const [x, y] of corners) if (R() < 0.7) put(x, y, R() < 0.25 ? 'chest' : 'barrel');
      put(r.x + 1, r.y, 'barrel');
    } else {
      put(rcx, r.y, 'altar');
      put(rcx - 2, r.y, 'statue');
      put(rcx + 2, r.y, 'statue');
    }
  });

  // Trappole nei tratti rettilinei dei corridoi, lontano dalle porte.
  const straight: number[] = [];
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (d.cells[i] !== FLOOR || inRoom(x, y)) continue;
      const n = [0, 1, 2, 3].filter((k) => d.cells[(y + DY[k]) * W + (x + DX[k])] !== EMPTY);
      const nearDoor = [0, 1, 2, 3].some((k) => d.cells[(y + DY[k]) * W + (x + DX[k])] === DOOR);
      if (n.length === 2 && (n[0] + 2) % 4 === n[1] && !nearDoor) straight.push(i);
    }
  }
  const traps = Math.min(straight.length, Math.max(1, Math.floor(rooms.length / 3)));
  for (let t = 0; t < traps; t++) {
    const pick = straight.splice(ri(0, straight.length - 1), 1)[0];
    put(pick % W, Math.floor(pick / W), 'trap');
  }

  return d;
}
