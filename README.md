# Goku-context

Una mod per Claude Code che mostra quanto è pieno il contesto della conversazione. Goku cambia forma man mano che lo spazio finisce: parte in Ultra Instinct e, a contesto quasi pieno, è sconfitto a terra. Ogni cambio di forma ha un'animazione di transizione.

Ha due parti, indipendenti:

- **Statusline** nel terminale, sotto il prompt di Claude Code. Sprite pixel art a colori ricavati dalle immagini originali, barra a otto tacche, token usati e rimasti, e un fagiolino per ogni senzu preso (`/compact` o `/clear`).
- **Widget** nel browser, con le immagini originali (anche le GIF animate), la barra e un'animazione a schermo intero a ogni trasformazione.

## Menu CCMOD nel terminale

Da un clone del repo, con Node.js 18+ e Claude Code nel PATH, puoi provare
il menu con `node bin/ccmod.js`. Su macOS e Linux puoi installare il comando
`ccmod` con `npm install --global --omit=dev .` dalla radice del clone.

```sh
ccmod
ccmod goku
ccmod goku --continue
ccmod default
```

Esegui il comando dalla cartella del progetto su cui vuoi lavorare.
`ccmod goku` applica la status line e gli hook di Goku con `--settings`
per la singola sessione. Il launcher lascia intatti i file
`settings.json`. `ccmod default` avvia Claude con le tue impostazioni
abituali e accetta anche un eventuale `--settings` personalizzato.

L’installazione persistente di Goku descritta sotto resta disponibile.

## Installazione

Serve Node 18 o superiore. Nessuna dipendenza da installare.

```
node scripts/install.js
```

Aggiunge la chiave `statusLine` a `~/.claude/settings.json` e due hook, quello del senzu e quello di fine sessione (vedi sotto), senza toccare il resto: gli hook che hai già restano dove sono. Se ne hai già una, si rifiuta di sovrascriverla: con `--force` la sostituisce e ne salva una copia. Poi riavvia Claude Code.

Altre opzioni: `--settings <file>` per installarla solo in un progetto (`.claude/settings.json`), `--print` per vedere cosa verrebbe scritto, `--uninstall` per rimuoverla e ripristinare la precedente (toglie anche i nostri hook, e solo quelli), `--no-senzu` per installare senza l'hook del senzu.

Sul terminale servono i colori a 24 bit (Windows Terminal, iTerm2, VS Code e simili vanno bene). Se la finestra è stretta (meno della larghezza dello sprite più 34 colonne: circa 68 per le forme larghe 34, 81 per SSJ3, 96 per lo sconfitto) la statusline passa da sola a una riga sola senza sprite.

## Senzu

Nel manga Goku recupera le forze mangiando un senzu; qui il senzu è `/compact` o `/clear`. Dopo uno dei due, la statusline non fa la solita dissolvenza: Goku si spegne, al centro compare un fagiolo verde, cresce un bagliore e dal basso torna in Ultra Instinct, con "Senzu!" lampeggiante al posto del nome della forma. Dura 4 secondi (`GOKU_SENZU_MS` per cambiarla). Da lì in poi, sotto la barra resta un fagiolino per ogni senzu preso (fino a cinque, poi `×N`).

Funziona con un hook `SessionStart` con matcher `compact|clear`, che l'installer registra: Claude Code lo esegue dopo `/compact` (anche quello automatico) e dopo `/clear`. Lo script, `src/senzu-hook.js`, non stampa nulla perché l'output di quell'hook finirebbe nel contesto di Claude: lascia solo un segnale in `~/.claude/goku-context/senzu-<sessione>.json`, che la statusline consuma al disegno successivo. Dopo `/clear` Claude Code apre una sessione nuova, quindi la forma di partenza e il conteggio dei senzu vengono dall'ultima sessione disegnata.

Un comando `/senzu` vero e proprio non si può fare: i comandi personalizzati di Claude Code sono istruzioni per Claude, e Claude non può lanciare `/compact` o `/clear`. Se vuoi un tasto, puoi associarlo tu in `~/.claude/keybindings.json`, per esempio `"meta+g": "command:compact"` nel blocco `Chat` (è l'esempio della documentazione: Alt+G lancia `/compact`).

## Widget

```
npm run widget        # oppure: node src/server.js
```

Apri http://127.0.0.1:4873 (cambia porta con `PORT=4874`). Si aggiorna ogni secondo leggendo lo stato scritto dalla statusline, quindi funziona solo mentre Claude Code è aperto con la statusline installata. La percentuale la aggiorna Claude Code dopo ogni risposta, quindi il widget avanza a scatti, un turno alla volta. Il server ascolta solo su 127.0.0.1.

**Quale conversazione segue.** Il menu "Conversazione seguita" elenca le sessioni delle ultime 24 ore, con cartella, modello, percentuale e se sono attive. Con "Automatica" il widget mostra l'ultima sessione che ha ridisegnato la statusline: con più terminali aperti salterebbe dall'una all'altra, perché Claude Code non dice alla statusline quale finestra è in primo piano. Scegliendo una sessione il widget resta su quella; la scelta si ricorda (anche in `?session=<id>` nell'indirizzo) e, dopo un `/clear`, passa da solo alla sessione nuova nata da quella.

**Senzu.** Dopo `/compact` o `/clear` il widget fa la sua versione dell'animazione: Goku si spegne, il fagiolo cade e si accende, lampo e onde verdi, e torna in forma. Sotto la barra compaiono i fagiolini dei senzu presi, come nella statusline.

**Attiva, chiusa o ferma.** Quando una conversazione finisce (esci, chiudi la finestra, fai `/clear` o passi a un'altra sessione) Claude Code esegue l'hook di fine sessione, `src/session-end-hook.js`, che la segna come chiusa: il widget la mostra subito come "Conversazione chiusa" e nel menu "chiusa N min fa". Se il terminale viene ucciso di colpo l'hook può non partire; in quel caso, dopo 15 secondi senza dati, il widget scrive "Nessun aggiornamento da N s" con il pallino ambra, senza dire "chiusa" perché non è certo: potrebbe anche essere Claude Code fermo su una richiesta. Se una conversazione chiusa viene ripresa (`claude --resume`), torna attiva al primo ridisegno della statusline.

Lo slider e "Riproduci tutto" permettono di provare tutte le trasformazioni senza una sessione vera.

API del server, se vuoi usarla da altro: `GET /api/state` (ultima sessione), `GET /api/state?session=<id>` (una sessione precisa, seguendo i `/clear`), `GET /api/sessions` (l'elenco).

## Le otto forme

| Contesto usato | Forma | Immagine |
|---|---|---|
| 0–12% | Ultra Instinct | goku-ultra-instinct.webp |
| 12–25% | Super Saiyan God Blue | goku-ssj-god-blue.gif |
| 25–38% | Super Saiyan God | goku-ssj-god-base.jpg |
| 38–52% | Super Saiyan 3 | goku-ssj3.jpg |
| 52–66% | Super Saiyan 2 | goku-ssj2.gif |
| 66–78% | Super Saiyan | goku-ssj.gif |
| 78–90% | Goku base | goku-normal.gif |
| 90–100% | Sconfitto | goku-defeated.png |

Le soglie sono più strette verso la fine apposta: oltre il 78% conviene decidere se fare `/compact`. Per cambiarle modifica `from` in `src/stages.js`: è l'unico file che le definisce, e lo usano sia la statusline sia il widget.

## Come funziona

Claude Code esegue lo script della statusline e gli passa su stdin un JSON con `context_window.used_percentage`, `total_input_tokens` e `context_window_size`. Lo script stampa lo sprite con caratteri a mezzo blocco (`▀`) colorati a 24 bit, due pixel per cella.

La statusline non può mostrare immagini vere né GIF: stampa solo testo. Per questo l'animazione è fatta ridisegnando: `refreshInterval: 1` fa rieseguire lo script ogni secondo, e a ogni esecuzione lo script sceglie il frame in base all'orologio. La transizione dura 3 secondi: lo script si ricorda in un piccolo file di stato la forma precedente e "scioglie" i pixel dalla vecchia alla nuova dal basso verso l'alto, con un fronte luminoso.

Gli sprite sono ricavati dalle immagini in `sources/` alla loro risoluzione nativa, non rimpiccioliti: rimpicciolire la pixel art la rende una macchia. Lo fa `scripts/draw-sprites.py`, che scrive `assets/sprites.json`; con `--preview` scrive anche un'anteprima ingrandita in `assets/preview.png`. Serve Pillow. Ogni forma è una voce di `PIXEL_ART` in cima allo script, con file, frame, ritaglio e il modo di togliere lo sfondo; i commenti lì spiegano le scelte una per una.

| Forma | Sorgente | Come si ricava | Sprite | Animazione |
|---|---|---|---|---|
| Ultra Instinct | webp, pixel art x12 | un pixel per blocco | busto 34x30 = 15 righe | l'aura pulsa, scintille |
| God Blue | GIF, pixel art x4 | frame 15 (viso scoperto); la tinta Kaioken è riportata ai colori normali | busto 34x32 = 16 righe | l'aura pulsa, scintille |
| God | jpg da sticker, ~6,03 px per pixel | griglia ricostruita, bordo bianco tolto, colori JPEG ripuliti | busto 34x34 = 17 righe | capelli che si accendono, scintille |
| SSJ3 | jpg, ~4,32 px per pixel | sagoma staccata dall'esplosione dorata con i colori esclusivi del personaggio | busto 47x44 = 22 righe | capelli che si accendono, scintille azzurre |
| SSJ2 | GIF, pixel art x7 | frame 13 e 14, sagoma staccata dall'aura, fulmini tenuti | busto 34x36 = 18 righe | i due frame dell'originale |
| SSJ | GIF, pixel art x16 | frame 0; tolto solo il bianco collegato al bordo (i capelli hanno lo stesso bianco) | busto 45x34 = 17 righe | capelli che si accendono, scintille |
| Goku base | GIF ricampionata, ~10,89 px per pixel | griglia ricostruita, frame 1 | busto 34x34 = 17 righe | ferma (non ha aura) |
| Sconfitto | fotogramma dell'anime a mosaico, ~10 px | griglia data a mano, sabbia tolta per tinta e saturazione | figura intera 62x40 = 20 righe | stelline attorno alla testa |

Le opzioni di `PIXEL_ART`, in breve: `grid="auto"` ricostruisce la griglia quando il fattore non è intero (jpg, GIF ricampionate), o la si dà a mano come `(passo_x, fase_x, passo_y, fase_y)`. `bg` toglie lo sfondo: `auto` per colore, `flood` solo se collegato al bordo, `sticker` per il bordo bianco degli sticker, `hsv` per gli sfondi a texture. `subject` stacca il personaggio da un'aura dello stesso colore, usando come recinto i colori che compaiono solo su di lui; `keep` tiene alcuni colori anche fuori dalla sagoma (i fulmini). `quantize`, `max_colors`, `remap` e `drop` sistemano i colori; il limite è 32 per forma. `frames` usa due frame dell'originale come animazione; altrimenti `aura`/`glow` e `spark` generano il secondo frame. Il disegno a mano 22x22 resta nello script come ripiego per le forme tolte da `PIXEL_ART`.

Le forme hanno dimensioni diverse: ognuna ha le sue `w`/`h` in `assets/sprites.json`, e durante una transizione le due vengono messe su una tela comune (centrate, appoggiate in basso). La statusline è alta da 15 a 22 righe secondo la forma. Il widget nel browser usa le immagini originali direttamente. `scripts/build-sprites.py` è la vecchia conversione automatica dalle foto: scrive `assets/sprites-photo.json`, che non viene usato.

I file di stato stanno in `~/.claude/goku-context/`: `state-<sessione>.json` (forma, transizione, senzu presi e i dati che legge il widget; quelli fermi da più di una settimana si cancellano da soli), `senzu-<sessione>.json` (il segnale dell'hook, finché la statusline non lo legge) e `latest.json` (l'ultima sessione disegnata, per il widget e per l'hook).

## Limiti da conoscere

- Le celle vuote dello sprite sono il carattere Braille vuoto (U+2800) e non spazi, perché Claude Code comprime gli spazi a inizio e fine riga e il testo si spostava. Se nel tuo font il testo risulta sfalsato, prova `GOKU_BLANK=block` oppure `GOKU_BLANK=space` come variabile d'ambiente.
- La percentuale è quella che riporta Claude Code, e all'inizio di una sessione e dopo `/compact` può essere vuota fino alla prima risposta: in quel caso si vede Ultra Instinct.
- La statusline si nasconde durante alcuni menu e richieste di permesso, come da comportamento di Claude Code. Se in quei momenti smette anche di ridisegnarsi, dopo 15 secondi il widget mostra "Nessun aggiornamento" anche se la conversazione è aperta: non ho potuto verificarlo.
- Nell'app desktop e nelle estensioni IDE la statusline potrebbe non comparire: in quel caso usa il widget.
- Widget e statusline sono state provate e verificate su istanza Claude reale.

## Comandi

```
node scripts/test.js     # test automatici
node scripts/demo.js     # scorre 0→100% nel terminale, con le transizioni
node scripts/demo.js --senzu   # in fondo simula un /clear e mostra il senzu
```

## Disclaimer / Note Legali

Questo progetto è un'estensione amatoriale non ufficiale e non è in alcun modo affiliato, autorizzato, sponsorizzato o approvato dai detentori dei diritti di *Dragon Ball*. 

* **Diritti d'autore:** Il personaggio di Goku, le sue trasformazioni, i nomi e tutti i riferimenti relativi all'universo di *Dragon Ball* sono di proprietà di **Akira Toriyama**, **Bird Studio**, **Shueisha**, **Toei Animation** e dei rispettivi aventi diritto.
* **Asset multimediali:** Tutti gli asset visivi, le immagini, le GIF e le pixel art utilizzate o elaborate all'interno di questo software appartengono ai legittimi proprietari e sono utilizzati esclusivamente sotto la logica del *fair use*.
* **Scopo del progetto:** Questa mod è stata realizzata esclusivamente a scopo dimostrativo, didattico e di intrattenimento, per illustrare le possibilità di personalizzazione della statusline e lo sviluppo di estensioni/widget per *Claude Code*. Non vi è alcun fine di lucro.

Se sei un detentore dei diritti e desideri la rimozione di specifici asset o dell'intero repository, ti invito a contattarmi aprendo una Issue.
