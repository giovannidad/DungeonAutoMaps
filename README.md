# DungeonAutoMaps

<p align="center"><img src="assets/icon/icon-512.png" alt="Icona di DungeonAutoMaps" width="160"></p>

Editor di dungeon per il **gioco di ruolo da tavolo**: disegni la mappa a mano o la generi in automatico, la guardi in **2D** o in **3D isometrico** (con camera orbitabile) e la esporti in PNG per stamparla o condividerla.

Funziona **sul web** (nessuna installazione), come **app per macOS** e come **app per Windows**: è la stessa codebase.

> **Provalo subito:** <https://giovannidad.github.io/DungeonAutoMaps/> (vedi [Pubblicazione](#pubblicazione-web-e-desktop) se la pagina non è ancora attiva).

## Cosa sa fare

- **Disegno su griglia**: pavimento a mano libera, stanze trascinando un rettangolo, gomma, porte e 9 tipi di oggetti (tavolo, forziere, trappola, scale, colonna, altare, statua, botte, ingresso).
- **Muri automatici**: compaiono da soli sul bordo tra pavimento e vuoto.
- **Generatore automatico**: stanze, corridoi, porte, arredi e trappole, riproducibili da un *seed*. Ogni dungeon ha **un solo ingresso e nessuna uscita**, e tutte le stanze sono raggiungibili ([dettagli](docs/GENERATORE.md)).
- **Due stili grafici in 2D**: *Muri* (pulito) e *Inchiostro*, che imita una mappa disegnata a mano su pergamena, con muri a inchiostro e roccia a tratteggio. Si cambia con il pulsante **Stile** o con `S`; vale anche per il PNG esportato.
- **Vista 2D e 3D isometrica**: nel 3D trascini la **sfera** in basso a destra per orbitare con angolo e inclinazione liberi, come una trackball.
- **Annulla/ripeti**, salvataggio automatico nel browser, salvataggio e caricamento su file `.json`, **esportazione PNG** (anche della vista 3D corrente).

## Comandi

| Azione | Come |
|---|---|
| Pavimento / Stanza / Gomma / Porta / Oggetto | tasti `F` `R` `E` `D` `O` o i pulsanti |
| Scegliere l'oggetto da piazzare | menu a tendina accanto ai pulsanti |
| Muovere la vista (pan) | tasto destro o centrale, oppure `Spazio` + trascina |
| Zoom | rotellina |
| Centrare la mappa | `H` o pulsante **Centra** |
| Cambiare vista 2D / 3D | `V` o pulsante **Vista** |
| Cambiare stile grafico 2D (Muri / Inchiostro) | `S` o pulsante **Stile** |
| Ruotare il 3D | trascina la **sfera**; `Q` / `W` per scatti di 90°; doppio clic sulla sfera per ripristinare |
| Generare un dungeon | `G` o **Genera**; scrivi un seed e premi Invio per rigenerare lo stesso dungeon |
| Annulla / Ripeti | `Ctrl/Cmd+Z` / `Ctrl/Cmd+Shift+Z` (o `Ctrl+Y`) |

In 3D si modifica sul piano del pavimento: il clic viene proiettato sulla cella sotto il cursore.

## Uso in locale

Servono [Node.js](https://nodejs.org) 18 o superiore.

```bash
npm install
npm run dev      # sviluppo su http://localhost:5173
npm run build    # build di produzione in dist/
```

## App desktop (macOS e Windows)

L'app desktop usa [Tauri](https://tauri.app), quindi pesa pochi MB. In locale servono Node.js e [Rust](https://rustup.rs) (su macOS anche gli strumenti da riga di comando di Xcode; su Windows i *C++ Build Tools* e WebView2).

```bash
npm install
npm run tauri dev                       # finestra desktop in sviluppo
npm run tauri build                     # installer per il sistema su cui sei
npm run tauri build -- --bundles app    # solo l'app, senza dmg (macOS)
```

I pacchetti compaiono in `src-tauri/target/release/bundle/`. Nell'app desktop il salvataggio usa i dialoghi nativi "Salva con nome".

### Primo avvio delle build non firmate

Le build che produce questo progetto **non sono firmate** (firmare richiede un account sviluppatore a pagamento):

- **macOS**: al primo avvio tasto destro sull'app → **Apri**, poi conferma. Se compare "app danneggiata", da Terminale: `xattr -dr com.apple.quarantine /Applications/DungeonAutoMaps.app`.
- **Windows**: SmartScreen può avvisare; scegli **Ulteriori informazioni → Esegui comunque**.

## Pubblicazione (web e desktop)

Due workflow GitHub Actions in [.github/workflows](.github/workflows):

- **`pages.yml`**: a ogni push su `main` compila la webapp e la pubblica su GitHub Pages. *Una tantum*: nel repository vai su **Settings → Pages → Build and deployment → Source** e scegli **GitHub Actions**. L'indirizzo sarà `https://<utente>.github.io/DungeonAutoMaps/`.
- **`release.yml`**: quando pubblichi un tag `v*` (per esempio `git tag v0.1.0 && git push --tags`) compila l'app per **macOS (universale)** e **Windows** e prepara una release in bozza con gli installer.

## Documentazione

- [Architettura](docs/ARCHITETTURA.md): moduli, proiezione 2D/3D, ordine di disegno, desktop.
- [Generatore](docs/GENERATORE.md): algoritmo e regole (un ingresso, nessuna uscita).
- [Formato file](docs/FORMATO-FILE.md): struttura del `.json` salvato.

## Struttura del progetto

```
src/            codice dell'app (TypeScript)
  model.ts        dati della mappa, salvataggio/caricamento
  render.ts       disegno 2D e 3D isometrico
  generator.ts    generatore automatico
  orbit.ts        sfera per orbitare la vista 3D
  main.ts         interfaccia, input, camera
src-tauri/      guscio desktop (Rust + Tauri)
assets/icon/    icona dell'app (SVG, PNG, .icns, .ico)
public/         favicon
docs/           documentazione
```

## Stato e idee future

È un MVP funzionante. Idee in sospeso: nebbia di guerra e schermo per i giocatori, linea di vista, token, stanze non rettangolari, più piani, libreria di asset grafici.
