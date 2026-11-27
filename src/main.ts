import {
  Dungeon,
  DOOR,
  EMPTY,
  FLOOR,
  ObjType,
  OBJ_LABELS,
  cloneDungeon,
  createDungeon,
  deserialize,
  fillRect,
  inBounds,
  sameDungeon,
  sampleDungeon,
  serialize,
} from './model';
import { generateDungeon } from './generator';
import { initOrbit } from './orbit';
import {
  DEFAULT_PITCH,
  DEFAULT_YAW,
  MAX_PITCH,
  MIN_PITCH,
  MapStyle,
  Proj,
  drawDungeon,
  isoBounds,
  isoPoint,
  makeProj,
  unproject,
} from './render';

type Tool = 'floor' | 'room' | 'erase' | 'door' | 'object';

const STORAGE_KEY = 'dungeonautomaps.v1';
const MIN_CELL = 8;
const MAX_CELL = 96;

const canvas = document.getElementById('c') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const statusEl = document.getElementById('status') as HTMLDivElement;
const objSelect = document.getElementById('obj') as HTMLSelectElement;
const fileInput = document.getElementById('file') as HTMLInputElement;
const undoBtn = document.getElementById('undo') as HTMLButtonElement;
const redoBtn = document.getElementById('redo') as HTMLButtonElement;

// ---------- Stato ----------
let dungeon: Dungeon = loadInitial();
let tool: Tool = 'floor';
let objType: ObjType = 'table';
let iso = false;
const STYLE_KEY = 'dungeonautomaps.style';
let style: MapStyle = loadStyle(); // stile grafico 2D: è una preferenza, non fa parte del file della mappa
let yaw = DEFAULT_YAW; // rotazione della camera 3D attorno alla verticale (radianti)
let pitch = DEFAULT_PITCH; // inclinazione della camera (radianti)
let cameraAnim = 0; // id requestAnimationFrame dell'animazione in corso
let orbitDraw: () => void = () => {}; // ridisegna la sfera di orbita (impostata a fine file)
const view = { cell: 32, ox: 0, oy: 0 };
let vw = 0;
let vh = 0;
let dpr = 1;

let undoStack: Dungeon[] = [];
let redoStack: Dungeon[] = [];
let pendingSnap: Dungeon | null = null;

let hover: { x: number; y: number } | null = null;
let stroke: { last: { x: number; y: number } } | null = null;
let roomDrag: { sx: number; sy: number; cx: number; cy: number } | null = null;
let pan: { px: number; py: number; ox: number; oy: number } | null = null;
let spaceDown = false;

// ---------- Persistenza ----------
function loadStyle(): MapStyle {
  try {
    return localStorage.getItem(STYLE_KEY) === 'ink' ? 'ink' : 'walls';
  } catch {
    return 'walls';
  }
}

function loadInitial(): Dungeon {
  try {
    const s = localStorage.getItem(STORAGE_KEY);
    if (s) return deserialize(s);
  } catch {
    /* ignora: si riparte dall'esempio */
  }
  return sampleDungeon();
}

function persist(): void {
  try {
    localStorage.setItem(STORAGE_KEY, serialize(dungeon));
  } catch {
    /* quota piena o storage non disponibile */
  }
}

// ---------- Undo / redo ----------
function beginEdit(): void {
  pendingSnap = cloneDungeon(dungeon);
}

function commitEdit(): void {
  if (!pendingSnap) return;
  if (!sameDungeon(pendingSnap, dungeon)) {
    undoStack.push(pendingSnap);
    if (undoStack.length > 100) undoStack.shift();
    redoStack = [];
    persist();
  }
  pendingSnap = null;
  updateButtons();
}

function undo(): void {
  const prev = undoStack.pop();
  if (!prev) return;
  redoStack.push(dungeon);
  dungeon = prev;
  persist();
  updateButtons();
  render();
}

function redo(): void {
  const next = redoStack.pop();
  if (!next) return;
  undoStack.push(dungeon);
  dungeon = next;
  persist();
  updateButtons();
  render();
}

function replaceDungeon(next: Dungeon): void {
  beginEdit();
  dungeon = next;
  commitEdit();
  fitView();
}

function updateButtons(): void {
  undoBtn.disabled = undoStack.length === 0;
  redoBtn.disabled = redoStack.length === 0;
}

// ---------- Modifica celle ----------
function applyAt(x: number, y: number, t: Tool): void {
  if (!inBounds(dungeon, x, y)) return;
  const i = y * dungeon.w + x;
  if (t === 'floor') {
    dungeon.cells[i] = FLOOR;
  } else if (t === 'erase') {
    dungeon.cells[i] = EMPTY;
    dungeon.objs[i] = null;
  }
}

function applyLine(a: { x: number; y: number }, b: { x: number; y: number }, t: Tool): void {
  // Bresenham: evita buchi quando il puntatore si muove velocemente.
  let x = a.x;
  let y = a.y;
  const dx = Math.abs(b.x - x);
  const dy = -Math.abs(b.y - y);
  const sx = x < b.x ? 1 : -1;
  const sy = y < b.y ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    applyAt(x, y, t);
    if (x === b.x && y === b.y) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
}

function clickAt(x: number, y: number): void {
  if (!inBounds(dungeon, x, y)) return;
  const i = y * dungeon.w + x;
  if (tool === 'door') {
    dungeon.cells[i] = dungeon.cells[i] === DOOR ? FLOOR : DOOR;
  } else if (tool === 'object') {
    if (dungeon.cells[i] === EMPTY) return;
    if (dungeon.objs[i] === objType) {
      dungeon.objs[i] = null;
      return;
    }
    // L'ingresso è unico: piazzarne uno nuovo sposta quello esistente.
    if (objType === 'entrance') {
      for (let k = 0; k < dungeon.objs.length; k++) {
        if (dungeon.objs[k] === 'entrance') dungeon.objs[k] = null;
      }
    }
    dungeon.objs[i] = objType;
  }
}

// ---------- Vista ----------
function projNow(): Proj {
  return makeProj({ cell: view.cell, ox: view.ox, oy: view.oy, yaw, pitch }, dungeon);
}

/** Punto dello schermo -> coordinate di griglia (decimali), sul piano del pavimento. */
function toGrid(px: number, py: number): [number, number] {
  if (iso) return unproject(projNow(), px, py);
  return [(px - view.ox) / view.cell, (py - view.oy) / view.cell];
}

function toCell(px: number, py: number): { x: number; y: number } {
  const [gx, gy] = toGrid(px, py);
  return { x: Math.floor(gx), y: Math.floor(gy) };
}

function contentBounds(d: Dungeon): { x0: number; y0: number; x1: number; y1: number } | null {
  let x0 = d.w, y0 = d.h, x1 = -1, y1 = -1;
  for (let y = 0; y < d.h; y++) {
    for (let x = 0; x < d.w; x++) {
      if (d.cells[y * d.w + x] === EMPTY) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

function fitView(): void {
  const b = contentBounds(dungeon) ?? { x0: 0, y0: 0, x1: dungeon.w - 1, y1: dungeon.h - 1 };
  if (iso) {
    const u = isoBounds(b.x0, b.y0, b.x1, b.y1, yaw, pitch, dungeon.w, dungeon.h); // unità cella, cell = 1
    const cell = Math.max(
      MIN_CELL / 2,
      Math.min(40, Math.floor(Math.min(vw / (u.maxX - u.minX + 4), vh / (u.maxY - u.minY + 4)))),
    );
    view.cell = cell;
    view.ox = vw / 2 - ((u.minX + u.maxX) / 2) * cell;
    view.oy = vh / 2 - ((u.minY + u.maxY) / 2) * cell;
  } else {
    const bw = b.x1 - b.x0 + 1 + 4;
    const bh = b.y1 - b.y0 + 1 + 4;
    const cell = Math.max(MIN_CELL, Math.min(48, Math.floor(Math.min(vw / bw, vh / bh))));
    view.cell = cell;
    view.ox = vw / 2 - ((b.x0 + b.x1 + 1) / 2) * cell;
    view.oy = vh / 2 - ((b.y0 + b.y1 + 1) / 2) * cell;
  }
  render();
}

function resize(): void {
  dpr = window.devicePixelRatio || 1;
  vw = canvas.clientWidth;
  vh = canvas.clientHeight;
  canvas.width = Math.round(vw * dpr);
  canvas.height = Math.round(vh * dpr);
  render();
}

// ---------- Rendering ----------
function render(): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const { cell, ox, oy } = view;
  drawDungeon(ctx, dungeon, { cell, ox, oy, vw, vh, grid: true, iso, yaw, pitch, style });

  // Traccia il rettangolo di griglia [gx0,gx1) x [gy0,gy1) (rettangolo in 2D, rombo in isometrica).
  const traceRect = (gx0: number, gy0: number, gx1: number, gy1: number): void => {
    ctx.beginPath();
    if (iso) {
      const p = projNow();
      const pts = [isoPoint(p, gx0, gy0), isoPoint(p, gx1, gy0), isoPoint(p, gx1, gy1), isoPoint(p, gx0, gy1)];
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let k = 1; k < 4; k++) ctx.lineTo(pts[k][0], pts[k][1]);
      ctx.closePath();
    } else {
      ctx.rect(ox + gx0 * cell, oy + gy0 * cell, (gx1 - gx0) * cell, (gy1 - gy0) * cell);
    }
  };

  // Bordo dell'area di lavoro
  ctx.strokeStyle = '#4a3f35';
  ctx.setLineDash([6, 6]);
  ctx.lineWidth = 1;
  traceRect(0, 0, dungeon.w, dungeon.h);
  ctx.stroke();
  ctx.setLineDash([]);

  // Anteprima stanza / cella sotto il cursore
  if (roomDrag) {
    const x0 = Math.min(roomDrag.sx, roomDrag.cx);
    const y0 = Math.min(roomDrag.sy, roomDrag.cy);
    const x1 = Math.max(roomDrag.sx, roomDrag.cx) + 1;
    const y1 = Math.max(roomDrag.sy, roomDrag.cy) + 1;
    ctx.fillStyle = 'rgba(217, 179, 108, 0.35)';
    ctx.strokeStyle = '#d9b36c';
    ctx.lineWidth = 2;
    traceRect(x0, y0, x1, y1);
    ctx.fill();
    ctx.stroke();
  } else if (hover && inBounds(dungeon, hover.x, hover.y) && !pan) {
    ctx.strokeStyle = '#d9b36c';
    ctx.lineWidth = 2;
    traceRect(hover.x, hover.y, hover.x + 1, hover.y + 1);
    ctx.stroke();
  }

  updateStatus();
  orbitDraw();
}

const HINTS: Record<Tool, string> = {
  floor: 'Pavimento: trascina per disegnare',
  room: 'Stanza: trascina un rettangolo',
  erase: 'Gomma: trascina per cancellare',
  door: 'Porta: clic per aggiungere/togliere',
  object: 'Oggetto: clic per piazzare/rimuovere',
};

function updateStatus(): void {
  const pos = hover && inBounds(dungeon, hover.x, hover.y) ? `  ·  cella ${hover.x},${hover.y}` : '';
  statusEl.textContent =
    `${iso ? '3D: trascina la sfera (o Q/W) per ruotare, si modifica sul pavimento  ·  ' : ''}${HINTS[tool]}  ·  Pan: tasto destro/centrale o Spazio+trascina  ·  Zoom: rotellina${pos}`;
}

// ---------- Input ----------
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  const px = e.offsetX;
  const py = e.offsetY;

  if (e.button === 1 || e.button === 2 || (e.button === 0 && spaceDown)) {
    pan = { px, py, ox: view.ox, oy: view.oy };
    canvas.classList.add('panning');
    return;
  }
  if (e.button !== 0) return;

  const c = toCell(px, py);
  beginEdit();
  if (tool === 'floor' || tool === 'erase') {
    applyAt(c.x, c.y, tool);
    stroke = { last: c };
  } else if (tool === 'room') {
    roomDrag = { sx: c.x, sy: c.y, cx: c.x, cy: c.y };
  } else {
    clickAt(c.x, c.y);
  }
  render();
});

canvas.addEventListener('pointermove', (e) => {
  const px = e.offsetX;
  const py = e.offsetY;
  if (pan) {
    view.ox = pan.ox + (px - pan.px);
    view.oy = pan.oy + (py - pan.py);
    render();
    return;
  }
  const c = toCell(px, py);
  hover = c;
  if (stroke && (tool === 'floor' || tool === 'erase')) {
    applyLine(stroke.last, c, tool);
    stroke.last = c;
  } else if (roomDrag) {
    roomDrag.cx = c.x;
    roomDrag.cy = c.y;
  }
  render();
});

function endPointer(): void {
  if (pan) {
    pan = null;
    canvas.classList.remove('panning');
    render();
    return;
  }
  if (roomDrag) {
    fillRect(dungeon, roomDrag.sx, roomDrag.sy, roomDrag.cx, roomDrag.cy);
    roomDrag = null;
  }
  stroke = null;
  commitEdit();
  render();
}

canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('pointerleave', () => {
  hover = null;
  render();
});

canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const factor = Math.exp(-e.deltaY * 0.0015);
    const next = Math.max(MIN_CELL, Math.min(MAX_CELL, view.cell * factor));
    const gx = (e.offsetX - view.ox) / view.cell;
    const gy = (e.offsetY - view.oy) / view.cell;
    view.cell = next;
    view.ox = e.offsetX - gx * next;
    view.oy = e.offsetY - gy * next;
    render();
  },
  { passive: false },
);

window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return; // si sta scrivendo in un campo
  if (e.code === 'Space') {
    if (e.target === document.body || e.target === canvas) e.preventDefault();
    spaceDown = true;
    return;
  }
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
    return;
  }
  if (mod && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    redo();
    return;
  }
  if (mod || e.target instanceof HTMLSelectElement) return;
  const keys: Record<string, Tool> = { f: 'floor', r: 'room', e: 'erase', d: 'door', o: 'object' };
  const t = keys[e.key.toLowerCase()];
  if (t) setTool(t);
  else if (e.key.toLowerCase() === 'h') fitView();
  else if (e.key.toLowerCase() === 'v') toggleView();
  else if (e.key.toLowerCase() === 's') toggleStyle();
  else if (e.key.toLowerCase() === 'g') generate();
  else if (e.key.toLowerCase() === 'q') rotateView(-1);
  else if (e.key.toLowerCase() === 'w') rotateView(1);
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') spaceDown = false;
});

// ResizeObserver: la prima misura valida centra la vista (all'avvio il layout può non essere pronto).
let fitted = false;
new ResizeObserver(() => {
  resize();
  if (!fitted && vw > 0 && vh > 0) {
    fitted = true;
    fitView();
  }
}).observe(canvas);

// ---------- Toolbar ----------
function setTool(t: Tool): void {
  tool = t;
  document.querySelectorAll<HTMLButtonElement>('button[data-tool]').forEach((b) => {
    b.classList.toggle('active', b.dataset.tool === t);
  });
  render();
}

document.querySelectorAll<HTMLButtonElement>('button[data-tool]').forEach((b) => {
  b.addEventListener('click', () => setTool(b.dataset.tool as Tool));
});

for (const [key, label] of Object.entries(OBJ_LABELS)) {
  const opt = document.createElement('option');
  opt.value = key;
  opt.textContent = label;
  objSelect.appendChild(opt);
}
objSelect.addEventListener('change', () => {
  objType = objSelect.value as ObjType;
  setTool('object');
  objSelect.blur();
});

undoBtn.addEventListener('click', undo);
redoBtn.addEventListener('click', redo);
document.getElementById('fit')!.addEventListener('click', fitView);

const viewBtn = document.getElementById('view') as HTMLButtonElement;
const rotLBtn = document.getElementById('rotl') as HTMLButtonElement;
const rotRBtn = document.getElementById('rotr') as HTMLButtonElement;

function updateViewButtons(): void {
  viewBtn.textContent = iso ? 'Vista: Iso' : 'Vista: 2D';
  viewBtn.classList.toggle('active', iso);
  rotLBtn.disabled = !iso;
  rotRBtn.disabled = !iso;
}

function toggleView(): void {
  iso = !iso;
  updateViewButtons();
  fitView();
}
viewBtn.addEventListener('click', toggleView);

const styleBtn = document.getElementById('style') as HTMLButtonElement;
function updateStyleButton(): void {
  styleBtn.textContent = style === 'ink' ? 'Stile: Inchiostro' : 'Stile: Muri';
  styleBtn.classList.toggle('active', style === 'ink');
}
/** Cambia lo stile grafico 2D (muri / inchiostro su pergamena): non tocca i dati della mappa. */
function toggleStyle(): void {
  style = style === 'ink' ? 'walls' : 'ink';
  try {
    localStorage.setItem(STYLE_KEY, style);
  } catch {
    /* preferenza non salvabile: vale solo per questa sessione */
  }
  updateStyleButton();
  render();
}
styleBtn.addEventListener('click', toggleStyle);
updateStyleButton();

/** Imposta la camera 3D tenendo fermo, al centro dello schermo, il punto del pavimento che vi si trova. */
function setCamera(newYaw: number, newPitch: number): void {
  const [gx, gy] = toGrid(vw / 2, vh / 2);
  yaw = ((newYaw % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  pitch = Math.min(MAX_PITCH, Math.max(MIN_PITCH, newPitch));
  const [x, y] = isoPoint({ ...projNow(), ox: 0, oy: 0 }, gx, gy);
  view.ox = vw / 2 - x;
  view.oy = vh / 2 - y;
  render();
}

/** Porta la camera agli angoli indicati con una breve animazione (per la via più corta). */
function animateCamera(targetYaw: number, targetPitch: number): void {
  cancelAnimationFrame(cameraAnim);
  const y0 = yaw;
  const p0 = pitch;
  const dy = ((((targetYaw - y0) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
  const t0 = performance.now();
  const step = (now: number): void => {
    const t = Math.min(1, (now - t0) / 260);
    const e = 1 - Math.pow(1 - t, 3);
    setCamera(y0 + dy * e, p0 + (targetPitch - p0) * e);
    if (t < 1) cameraAnim = requestAnimationFrame(step);
  };
  cameraAnim = requestAnimationFrame(step);
}

/** Ruota la vista 3D di 90° (dir +1 orario, -1 antiorario). */
function rotateView(dir: 1 | -1): void {
  if (!iso) return;
  // Scatta alla diagonale più vicina (45° + k·90°) e poi avanza di un quarto di giro.
  const quarter = Math.PI / 2;
  const k = Math.round((yaw - Math.PI / 4) / quarter) + dir;
  animateCamera(Math.PI / 4 + k * quarter, pitch);
}
rotLBtn.addEventListener('click', () => rotateView(-1));
rotRBtn.addEventListener('click', () => rotateView(1));
updateViewButtons();

// Sfera di orbita in basso a destra.
const orbit = initOrbit(document.getElementById('orbit') as HTMLCanvasElement, {
  getYaw: () => yaw,
  getPitch: () => pitch,
  isIso: () => iso,
  onStart: () => {
    iso = true;
    updateViewButtons();
    fitView();
  },
  onDrag: (dYaw, dPitch) => {
    cancelAnimationFrame(cameraAnim);
    setCamera(yaw + dYaw, pitch + dPitch);
  },
  onReset: (y, p) => {
    if (!iso) return;
    animateCamera(y, p);
  },
});
orbitDraw = orbit.draw;

const seedInput = document.getElementById('seed') as HTMLInputElement;
const roomsInput = document.getElementById('rooms') as HTMLInputElement;

/** Genera un nuovo dungeon (sostituisce la mappa; si può annullare). Senza seed ne sceglie uno casuale. */
function generate(seed?: number): void {
  const s = seed ?? Math.floor(Math.random() * 1_000_000_000);
  const rooms = Math.max(3, Math.min(20, Math.round(Number(roomsInput.value)) || 9));
  roomsInput.value = String(rooms);
  try {
    replaceDungeon(generateDungeon({ seed: s, w: dungeon.w, h: dungeon.h, rooms }));
    seedInput.value = String(s);
  } catch (err) {
    alert((err as Error).message);
  }
}

document.getElementById('gen')!.addEventListener('click', () => generate());
seedInput.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  const n = Number(seedInput.value.trim());
  if (seedInput.value.trim() === '' || !Number.isFinite(n)) generate();
  else generate(Math.abs(Math.floor(n)));
  seedInput.blur();
});

/** Vero quando l'app gira dentro Tauri (finestra desktop) invece che in un browser. */
const isTauri = '__TAURI_INTERNALS__' in window;

/** Salva un file: dialogo nativo "Salva con nome" nell'app desktop, download del browser sul web. */
async function download(name: string, blob: Blob): Promise<void> {
  if (isTauri) {
    try {
      const [{ save }, { writeFile }] = await Promise.all([
        import('@tauri-apps/plugin-dialog'),
        import('@tauri-apps/plugin-fs'),
      ]);
      const ext = name.split('.').pop() ?? '';
      const path = await save({ defaultPath: name, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
      if (!path) return; // annullato dall'utente
      await writeFile(path, new Uint8Array(await blob.arrayBuffer()));
    } catch (err) {
      alert(`Salvataggio non riuscito: ${(err as Error).message}`);
    }
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Conferma sì/no: nell'app desktop `confirm()` non è sincrono, quindi si usa il dialogo nativo. */
async function askConfirm(message: string): Promise<boolean> {
  if (isTauri) {
    const { ask } = await import('@tauri-apps/plugin-dialog');
    return ask(message, { title: 'DungeonAutoMaps', kind: 'warning' });
  }
  return confirm(message);
}

document.getElementById('save')!.addEventListener('click', () => {
  download('dungeon.json', new Blob([serialize(dungeon)], { type: 'application/json' }));
});

document.getElementById('load')!.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', async () => {
  const f = fileInput.files?.[0];
  fileInput.value = '';
  if (!f) return;
  try {
    replaceDungeon(deserialize(await f.text()));
  } catch (err) {
    alert(`File non valido: ${(err as Error).message}`);
  }
});

document.getElementById('png')!.addEventListener('click', () => {
  const b = contentBounds(dungeon);
  if (!b) {
    alert('La mappa è vuota.');
    return;
  }
  const x0 = Math.max(0, b.x0 - 1);
  const y0 = Math.max(0, b.y0 - 1);
  const x1 = Math.min(dungeon.w - 1, b.x1 + 1);
  const y1 = Math.min(dungeon.h - 1, b.y1 + 1);
  const off = document.createElement('canvas');
  let opts: Parameters<typeof drawDungeon>[2];
  if (iso) {
    const cell = 32; // rombo largo 64 px
    const u = isoBounds(x0, y0, x1, y1, yaw, pitch, dungeon.w, dungeon.h);
    const w = Math.ceil((u.maxX - u.minX) * cell);
    const h = Math.ceil((u.maxY - u.minY) * cell);
    opts = { cell, ox: -u.minX * cell, oy: -u.minY * cell, vw: w, vh: h, grid: true, iso: true, yaw, pitch };
  } else {
    const cell = 48;
    const w = (x1 - x0 + 1) * cell;
    const h = (y1 - y0 + 1) * cell;
    opts = { cell, ox: -x0 * cell, oy: -y0 * cell, vw: w, vh: h, grid: true, style };
  }
  off.width = opts.vw;
  off.height = opts.vh;
  drawDungeon(off.getContext('2d')!, dungeon, opts);
  off.toBlob((blob) => blob && download(iso ? 'dungeon-iso.png' : 'dungeon.png', blob), 'image/png');
});

document.getElementById('new')!.addEventListener('click', async () => {
  if (await askConfirm('Creare una nuova mappa vuota? (Puoi annullare con Ctrl/Cmd+Z)')) {
    replaceDungeon(createDungeon(64, 48));
  }
});

// ---------- Avvio ----------
setTool('floor');
updateButtons();
