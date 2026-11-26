# Formato del file `.json`

Il pulsante **Salva** scrive un file JSON; **Carica** lo rilegge. Lo stesso formato è usato per il salvataggio automatico nel browser (`localStorage`, chiave `dungeonautomaps.v1`).

```json
{
  "version": 1,
  "w": 64,
  "h": 48,
  "cells": [0, 0, 1, 1, 2, "..."],
  "objs":  [null, null, "table", null, "..."]
}
```

| Campo | Significato |
|---|---|
| `version` | Versione del formato (oggi `1`). |
| `w`, `h` | Larghezza e altezza della griglia in celle (interi tra 1 e 512). |
| `cells` | `w*h` numeri, riga per riga: `0` vuoto, `1` pavimento, `2` porta. |
| `objs` | `w*h` voci, stesso ordine di `cells`: `null` oppure il nome dell'oggetto. |

La cella `(x, y)` si trova all'indice `y * w + x`.

## Oggetti ammessi

`table`, `chest`, `trap`, `stairs`, `pillar`, `altar`, `statue`, `barrel`, `entrance`.

Un oggetto in una cella vuota non viene disegnato. I **muri non sono salvati**: si deducono dal bordo tra celle calpestabili e celle vuote.

## Validazione

Al caricamento un file non valido (dimensioni fuori misura, lunghezze sbagliate, valori o oggetti sconosciuti) viene rifiutato con un messaggio e la mappa corrente non cambia. L'angolo della camera 3D non fa parte del file.
