# Generatore automatico

Codice: [`src/generator.ts`](../src/generator.ts). Si usa con il pulsante **Genera** (tasto `G`).

## Regole garantite

1. **Un solo ingresso**: esattamente un oggetto `entrance`, in una stanza "di coda" (con un solo collegamento) vicina al bordo della mappa, contro il muro più prossimo al bordo e lontano dalle porte.
2. **Nessuna uscita**: il generatore non crea scale né altre vie verso l'esterno.
3. **Tutto raggiungibile**: ogni cella calpestabile è raggiungibile dall'ingresso.

Il controllo (`validate`) gira a fine generazione: se una regola non è rispettata si riprova con un seme derivato (fino a 60 tentativi). Su 1200 dungeon di prova (4–20 stanze) tutti sono risultati validi.

## Riproducibilità

Lo stesso **seed** con gli stessi parametri (dimensione mappa e numero di stanze) dà sempre lo stesso dungeon. Il seed usato compare nel campo accanto a **Genera**; scrivine uno e premi Invio per rigenerare.

## Algoritmo

1. **Stanze**: rettangoli 4–10 × 4–8, piazzati a caso senza sovrapposizioni e con almeno 4 celle di distanza.
2. **Collegamenti**: albero ricoprente minimo sulle distanze tra i centri, più qualche anello extra (probabilità 30% verso la stanza più vicina).
3. **Corridoi**: per ogni collegamento si sceglie una porta su un lato di ciascuna stanza e si cerca un percorso A\* che evita le stanze (con un'aureola di 1 cella), penalizza le curve e riusa i corridoi esistenti.
4. **Ingresso**: scelta della stanza e posizione come sopra. La stanza **più lontana** dall'ingresso (in numero di stanze) ospita il tesoro: altare, statue, forziere.
5. **Arredo**: ogni altra stanza riceve un tema (colonne, tavolo e botti, magazzino, santuario). Le celle subito dietro le porte restano libere.
6. **Trappole**: un po' di trappole nei tratti rettilinei dei corridoi, lontano dalle porte.

## Limiti noti

Le stanze sono solo rettangolari; corridoi paralleli molto vicini possono fondersi; la dimensione della mappa è quella corrente (64×48 di default).
