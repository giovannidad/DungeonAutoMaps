export const EMPTY = 0;
export const FLOOR = 1;
export const DOOR = 2;

export type ObjType =
  | 'table'
  | 'chest'
  | 'trap'
  | 'stairs'
  | 'pillar'
  | 'altar'
  | 'statue'
  | 'barrel'
  | 'entrance';

export const OBJ_LABELS: Record<ObjType, string> = {
  table: 'Tavolo',
  chest: 'Forziere',
  trap: 'Trappola',
  stairs: 'Scale',
  pillar: 'Colonna',
  altar: 'Altare',
  statue: 'Statua',
  barrel: 'Botte',
  entrance: 'Ingresso',
};

export interface Dungeon {
  w: number;
  h: number;
  /** EMPTY / FLOOR / DOOR, row-major. */
  cells: Uint8Array;
  /** Oggetto per cella, row-major. */
  objs: (ObjType | null)[];
}

export function createDungeon(w: number, h: number): Dungeon {
  return { w, h, cells: new Uint8Array(w * h), objs: new Array(w * h).fill(null) };
}

export function cloneDungeon(d: Dungeon): Dungeon {
  return { w: d.w, h: d.h, cells: d.cells.slice(), objs: d.objs.slice() };
}

export function sameDungeon(a: Dungeon, b: Dungeon): boolean {
  if (a.w !== b.w || a.h !== b.h) return false;
  for (let i = 0; i < a.cells.length; i++) {
    if (a.cells[i] !== b.cells[i] || a.objs[i] !== b.objs[i]) return false;
  }
  return true;
}

export function inBounds(d: Dungeon, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < d.w && y < d.h;
}

export function walkable(d: Dungeon, x: number, y: number): boolean {
  return inBounds(d, x, y) && d.cells[y * d.w + x] !== EMPTY;
}

export function serialize(d: Dungeon): string {
  return JSON.stringify({ version: 1, w: d.w, h: d.h, cells: Array.from(d.cells), objs: d.objs });
}

export function deserialize(text: string): Dungeon {
  const raw = JSON.parse(text);
  const { w, h, cells, objs } = raw ?? {};
  if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w > 512 || h > 512) {
    throw new Error('Dimensioni mappa non valide');
  }
  if (!Array.isArray(cells) || cells.length !== w * h) throw new Error('Celle non valide');
  if (!Array.isArray(objs) || objs.length !== w * h) throw new Error('Oggetti non validi');
  const d = createDungeon(w, h);
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (c !== EMPTY && c !== FLOOR && c !== DOOR) throw new Error('Valore cella non valido');
    d.cells[i] = c;
    const o = objs[i];
    if (o !== null && !(typeof o === 'string' && o in OBJ_LABELS)) {
      throw new Error('Oggetto sconosciuto');
    }
    d.objs[i] = o as ObjType | null;
  }
  return d;
}

export function fillRect(d: Dungeon, x0: number, y0: number, x1: number, y1: number): void {
  const ax = Math.max(0, Math.min(x0, x1));
  const bx = Math.min(d.w - 1, Math.max(x0, x1));
  const ay = Math.max(0, Math.min(y0, y1));
  const by = Math.min(d.h - 1, Math.max(y0, y1));
  for (let y = ay; y <= by; y++) {
    for (let x = ax; x <= bx; x++) {
      const i = y * d.w + x;
      if (d.cells[i] === EMPTY) d.cells[i] = FLOOR;
    }
  }
}

/** Piccolo dungeon di esempio mostrato al primo avvio. */
export function sampleDungeon(): Dungeon {
  const d = createDungeon(64, 48);
  fillRect(d, 10, 10, 19, 17); // stanza A
  fillRect(d, 21, 13, 29, 13); // corridoio
  fillRect(d, 31, 8, 42, 20); // stanza B
  d.cells[13 * d.w + 20] = DOOR;
  d.cells[13 * d.w + 30] = DOOR;
  const put = (x: number, y: number, o: ObjType) => {
    d.objs[y * d.w + x] = o;
  };
  put(14, 13, 'table');
  put(11, 11, 'barrel');
  put(12, 11, 'barrel');
  put(25, 13, 'trap');
  put(40, 10, 'chest');
  put(33, 10, 'pillar');
  put(33, 18, 'pillar');
  put(40, 18, 'pillar');
  put(36, 14, 'altar');
  put(10, 13, 'entrance'); // un solo ingresso, nessuna uscita
  return d;
}
