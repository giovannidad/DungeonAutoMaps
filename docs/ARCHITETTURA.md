# Architettura

Una sola codebase TypeScript che gira nel browser; la stessa pagina è impacchettata in una finestra desktop con Tauri.

```
            ┌───────────── main.ts ─────────────┐
 input ───▶ │ stato, strumenti, undo/redo,      │ ──▶ salvataggio (JSON, PNG)
 (mouse,    │ camera (yaw, pitch), pan e zoom   │
 tastiera)  └───────┬───────────┬──────────┬────┘
                    │           │          │
              model.ts     render.ts   generator.ts     orbit.ts
              (dati)    (2D e 3D su canvas) (dungeon)  (sfera di orbita)
```

## Modello dati (`model.ts`)

Una griglia `w × h` con due array paralleli: `cells` (vuoto / pavimento / porta) e `objs` (oggetto o `null`). I **muri non esistono nei dati**: il renderer li deduce dal bordo tra celle calpestabili e vuote. Così disegnare una stanza non richiede di gestire i muri. Vedi [Formato file](FORMATO-FILE.md).

## Rendering 2D (`render.ts`)

Canvas 2D nativo. Ordine: pavimenti a scacchiera → griglia → muri (un solo tracciato per tutti i bordi) → porte e oggetti. Si disegnano solo le celle visibili.

### Stile "inchiostro su pergamena"

Opzione di sola grafica (`style: 'ink'` in `DrawOpts`): i dati e il formato del file non cambiano. La scelta è una preferenza dell'app (`localStorage`, chiave `dungeonautomaps.style`), non fa parte del `.json`.

- **Irregolarità deterministica**: vertici e lati del contorno sono spostati di poco con un hash della posizione, quindi nulla "trema" muovendo, zoomando o esportando. I lati accanto alle porte restano dritti.
- **Roccia a tratteggio**: una mappa delle distanze dal pavimento (fino a 3 celle) decide quanti tratti disegnare per cella, fitti vicino ai muri e sempre più radi. I tratti sono raggruppati in 3 tracciati (uno per livello di trasparenza) per ridurre le chiamate di disegno.
- **Prestazioni**: si disegna solo la finestra visibile e le texture della carta sono motivi ripetibili creati una volta sola. Circa 4 ms a fotogramma su una mappa 64×48.
- **Solo 2D**: la vista 3D ignora lo stile.

## Rendering 3D (`render.ts`)

Camera **ortografica** che orbita attorno al centro della mappa, con due angoli:

- `yaw`: rotazione attorno alla verticale (default 45°);
- `pitch`: inclinazione, da 15° (quasi orizzontale) a 90° (dall'alto). Con 45°/30° si ottiene l'isometrica classica 2:1.

La funzione `project` porta un punto del mondo `(gx, gy, altezza)` in `[x schermo, y schermo, profondità]`; `unproject` fa il percorso inverso sul piano del pavimento ed è usata per capire quale cella è sotto il cursore.

Per disegnare senza z-buffer si usa l'**algoritmo del pittore**:

1. tutti i pavimenti (piatti, non coprono mai nulla);
2. le celle con contenuto, ordinate per profondità crescente (dal fondo al davanti). Per ogni cella: muri "di fondo" (a tutta altezza), porta, oggetto, poi muri "di fronte" (ribassati, per non nascondere la stanza).

Un parallelepipedo (`box`) disegna solo le facce rivolte alla camera, scelte in base a `yaw`. La luce è fissa nel mondo, quindi i toni non cambiano mentre si ruota. Cilindri (colonne, botti, statue): un cerchio a terra è sempre un'ellisse, qualunque sia `yaw`.

**Limite noto**: l'ordinamento è per cella, quindi a certi angoli un oggetto molto vicino a un muro può sovrapporsi in modo imperfetto.

## Camera e sfera (`main.ts`, `orbit.ts`)

La sfera ridisegna un reticolo (equatore, paralleli, meridiani) con gli stessi `yaw`/`pitch` della camera, così "mostra" l'orientamento. Trascinare a destra/sinistra cambia `yaw`, in alto/basso cambia `pitch`; il punto del pavimento al centro dello schermo resta fermo. Trascinando la sfera in 2D si passa al 3D.

## Annulla/ripeti

Prima di ogni modifica si salva un'istantanea della mappa; se alla fine del gesto è cambiato qualcosa, entra nella pila (massimo 100). La mappa si salva anche in `localStorage`.

## Desktop (`src-tauri/`)

Guscio Tauri 2: apre una finestra con la webapp compilata (`dist/`). Plugin usati: `dialog` (Salva con nome, conferme) e `fs` (scrittura del file scelto). Nel webview il download con `<a download>` non funziona, quindi `main.ts` riconosce Tauri (`__TAURI_INTERNALS__`) e usa i dialoghi nativi; sul web resta il download del browser. I permessi sono in `src-tauri/capabilities/default.json`.

## Pubblicazione

`vite.config.ts` usa la base `/DungeonAutoMaps/` solo con la variabile `GITHUB_PAGES`; in locale e dentro Tauri la base è `/`. I workflow sono in `.github/workflows`.
