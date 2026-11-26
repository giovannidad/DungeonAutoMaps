import { DEFAULT_PITCH, DEFAULT_YAW } from './render';

/** Collegamento tra la sfera e la vista: la sfera non conosce la mappa, solo gli angoli della camera. */
export interface OrbitHost {
  getYaw(): number;
  getPitch(): number;
  isIso(): boolean;
  /** Chiamata all'inizio del trascinamento: se si è in 2D, passa alla vista 3D. */
  onStart(): void;
  /** Variazione degli angoli in radianti. */
  onDrag(dYaw: number, dPitch: number): void;
  /** Doppio clic: torna all'inquadratura isometrica classica. */
  onReset(yaw: number, pitch: number): void;
}

const SIZE = 104;
const SENS = 0.015; // radianti per pixel

/** Sfera "trackball": trascinala per orbitare la camera attorno alla mappa. */
export function initOrbit(canvas: HTMLCanvasElement, host: OrbitHost): { draw: () => void } {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = SIZE * dpr;
  canvas.height = SIZE * dpr;
  canvas.style.width = `${SIZE}px`;
  canvas.style.height = `${SIZE}px`;
  const ctx = canvas.getContext('2d')!;

  let dragging = false;
  let hovering = false;
  let lx = 0;
  let ly = 0;

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    dragging = true;
    lx = e.clientX;
    ly = e.clientY;
    if (!host.isIso()) host.onStart();
    canvas.classList.add('dragging');
    draw();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lx;
    const dy = e.clientY - ly;
    lx = e.clientX;
    ly = e.clientY;
    // Trascinare a destra gira la scena verso destra; trascinare in basso porta la camera più in alto.
    host.onDrag(-dx * SENS, dy * SENS);
  });
  const end = () => {
    dragging = false;
    canvas.classList.remove('dragging');
    draw();
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('pointerenter', () => {
    hovering = true;
    draw();
  });
  canvas.addEventListener('pointerleave', () => {
    hovering = false;
    draw();
  });
  canvas.addEventListener('dblclick', () => host.onReset(DEFAULT_YAW, DEFAULT_PITCH));

  function draw(): void {
    const yaw = host.getYaw();
    const pitch = host.getPitch();
    const ct = Math.cos(yaw);
    const st = Math.sin(yaw);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const c = SIZE / 2;
    const R = c - 7;
    const active = host.isIso();

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.globalAlpha = active ? 1 : 0.6;

    // Corpo della sfera
    const g = ctx.createRadialGradient(c - R * 0.35, c - R * 0.4, R * 0.1, c, c, R);
    g.addColorStop(0, '#4b4036');
    g.addColorStop(1, '#1c1713');
    ctx.beginPath();
    ctx.arc(c, c, R, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();

    // Un punto sulla sfera (vettore unitario del mondo) -> schermo + profondità.
    const pt = (ux: number, uy: number, uz: number): [number, number, number] => {
      const rx = ux * ct - uy * st;
      const ry = ux * st + uy * ct;
      return [c + rx * R, c + (ry * sp - uz * cp) * R, ry * cp + uz * sp];
    };

    // Reticolo: equatore, due meridiani e due paralleli. Il retro è più tenue.
    const curves: [number, number, number][][] = [];
    const N = 48;
    const ring = (f: (t: number) => [number, number, number]) => {
      const pts: [number, number, number][] = [];
      for (let i = 0; i <= N; i++) pts.push(f((i / N) * Math.PI * 2));
      curves.push(pts);
    };
    ring((t) => [Math.cos(t), Math.sin(t), 0]);
    ring((t) => [Math.cos(t) * Math.SQRT1_2, Math.sin(t) * Math.SQRT1_2, Math.SQRT1_2]);
    ring((t) => [Math.cos(t) * Math.SQRT1_2, Math.sin(t) * Math.SQRT1_2, -Math.SQRT1_2]);
    ring((t) => [Math.cos(t), 0, Math.sin(t)]);
    ring((t) => [0, Math.cos(t), Math.sin(t)]);

    for (const pass of [0, 1]) {
      ctx.beginPath();
      for (const pts of curves) {
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pt(...pts[i]);
          const b = pt(...pts[i + 1]);
          const front = (a[2] + b[2]) / 2 >= 0;
          if ((pass === 1) !== front) continue;
          ctx.moveTo(a[0], a[1]);
          ctx.lineTo(b[0], b[1]);
        }
      }
      ctx.lineWidth = pass === 1 ? 1.4 : 1;
      ctx.strokeStyle = pass === 1 ? 'rgba(217,179,108,0.75)' : 'rgba(217,179,108,0.22)';
      ctx.stroke();
    }

    // Riflesso
    const h = ctx.createRadialGradient(c - R * 0.4, c - R * 0.45, 1, c - R * 0.4, c - R * 0.45, R * 0.8);
    h.addColorStop(0, 'rgba(255,255,255,0.18)');
    h.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.beginPath();
    ctx.arc(c, c, R, 0, Math.PI * 2);
    ctx.fillStyle = h;
    ctx.fill();

    // Poli e nord: l'alto della mappa è "N", il polo dorato è "su".
    const mark = (u: [number, number, number], color: string, label?: string) => {
      const q = pt(...u);
      ctx.globalAlpha = (active ? 1 : 0.6) * (q[2] >= 0 ? 1 : 0.35);
      ctx.beginPath();
      ctx.arc(q[0], q[1], label ? 8 : 4, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      if (label) {
        ctx.fillStyle = '#14110f';
        ctx.font = 'bold 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, q[0], q[1] + 0.5);
      }
    };
    mark([0, 0, 1], '#d9b36c');
    mark([0, -1, 0], '#c9573b', 'N');
    ctx.globalAlpha = 1;

    // Bordo
    ctx.beginPath();
    ctx.arc(c, c, R, 0, Math.PI * 2);
    ctx.lineWidth = dragging ? 3 : hovering ? 2.5 : 1.5;
    ctx.strokeStyle = dragging ? '#d9b36c' : hovering ? '#b99a5e' : '#4a3f35';
    ctx.stroke();
  }

  draw();
  return { draw };
}
