# Simulatore ruling Edison

App web per telefono: prepari una scena di Yu-Gi-Oh! (formato Edison, aprile 2010), la giochi e il motore di EDOPro applica le regole. Ti dice anche perché una carta non si può attivare.

Funziona nel browser, senza server. Dopo la prima apertura funziona anche senza internet, tranne le immagini delle carte mai viste prima.

## Metterla online con GitHub Pages (gratis)

1. Crea un account su github.com, se non ce l'hai.
2. In alto a destra premi **+**, poi **New repository**. Dagli un nome, per esempio `ruling-edison`, scegli **Public** e premi **Create repository**.
3. Nella pagina del repository premi **uploading an existing file**. Da computer trascina dentro **il contenuto** di questa cartella: `index.html`, `sw.js`, le cartelle `src`, `data` e il resto. Non trascinare lo zip. Poi premi **Commit changes**.
4. Vai su **Settings**, poi **Pages**. In **Branch** scegli `main` e la cartella `/ (root)`, poi premi **Save**.
5. Dopo un minuto circa l'app è su `https://TUONOME.github.io/ruling-edison/`.

Per installarla sul telefono, apri quel link:
- **Android (Chrome):** menu ⋮, poi **Aggiungi a schermata Home** (oppure **Installa app**).
- **iPhone (Safari):** tasto Condividi, poi **Aggiungi alla schermata Home**.

Per gli aggiornamenti carichi i file nuovi nello stesso posto: apri la cartella `ruling-edison` estratta dallo zip, seleziona **tutto quello che c'è dentro** e trascinalo nella pagina di caricamento. Se trascini la cartella intera, GitHub crea una seconda copia in una sottocartella e l'app vera resta quella vecchia.

Il numero di versione (per esempio `v.0010`) è scritto nella pagina iniziale, sotto "Prepara la scena" e in alto durante la simulazione. Quando sul sito c'è una versione più nuova, l'app mostra il pulsante **Aggiorna**. Il numero si cambia in un punto solo: `src/version.js`.

## Cosa fa

- **Pagina iniziale:** da qui inizi una simulazione, riprendi l'ultima, apri le scene salvate, il calcolatore e le opzioni. Un link condiviso apre invece direttamente la sua scena.
- **Opzioni:** suoni e volume, vibrazione (dove il telefono la permette), sfondo, animazioni, testo grande, lingua del testo delle carte, pagina iniziale all'apertura. Restano salvate sul dispositivo. I suoni sono generati dall'app, senza file audio.
- **Prepara la scena:** cerca le carte in italiano o in inglese, mettile in mano, sul campo (Attacco, Difesa, coperte), nel Cimitero, tra i banditi, nel Deck o nell'Extra Deck. Scegli chi ha il turno, la fase da cui partire (Draw, Standby, Main Phase 1, Battle o End Phase) e i Life Point.
- **Campo:** la simulazione parte dalla fase scelta. Le carte che puoi usare si illuminano. Toccandole le leggi in grande, con il cambio **IT/EN** solo per quella carta.
- **Perché?:** il "?" sulle carte coperte che non puoi attivare spiega il motivo, per esempio la velocità degli effetti, una carta settata in questo turno o il Damage Step.
- **Il motivo preciso:** quando manca qualcosa, il motore dice cosa: il bersaglio (e perché le carte che ci sono non vanno bene), il costo, le zone libere, le carte nel Deck o il momento giusto. Vale per tutte le carte; se il motivo non è dimostrabile, la spiegazione resta generica.
- **Perché posso?:** il "?" accanto a una carta attivabile spiega in una frase perché si può usare adesso (il momento, l'evento che la innesca, la velocità). Se il motivo non si ricava con certezza, la frase resta generica.
- **Cosa è successo:** tutta la catena passo per passo, più le note Edison sulle carte della scena (testo pre-errata, limitate).
- **Annulla:** torna indietro di una scelta.
- **Calcolatore LP:** con dado e moneta. Resta salvato anche se esci per guardare un ruling.
- **Scene salvate e condivisione:** salvi le scene sul telefono e le mandi agli amici con un link.

## Limiti di questa prima versione

- Non si può ancora segnare "Evocazione Normale già usata".
- Gli equipaggiamenti si collegano solo a un tuo mostro.
- I testi delle scelte del motore sono in italiano. Le descrizioni dei singoli effetti, quando una carta ne ha più di uno, sono ancora in inglese.
- Le spiegazioni del "Perché?" coprono i casi più comuni. Negli altri casi rimandano al testo della carta.

## Test

I casi Edison della tabella (C01-C73, senza quelli Goat, più C74 su Lumina) sono in `sorgenti/test/edison/casi.mjs`. Per ricontrollarli tutti, con Node.js 22 o più recente: `node sorgenti/test/edison/esegui.mjs`. Per uno solo: `node sorgenti/test/edison/esegui.mjs C23`. Vanno rilanciati dopo ogni modifica al motore o agli script delle carte.

Pagina iniziale, opzioni, link condivisi e uso offline si provano con `sorgenti/test/home.mjs` (serve Playwright e l'app servita sulla porta 8765).

Le spiegazioni scritte per una singola carta (Lumina, Drago Armato Oscuro, Drago del Giudizio, Arcisignore Kristya) sono in `src/core/rulings.js` e si controllano con `node sorgenti/test/ruling-carte.mjs`.

I motivi ricavati dal motore (`src/core/diagnose.js`) si controllano con `node sorgenti/test/motivi.mjs`, che comprende i ruling pubblicati su edisonformat.com.

Le frasi di "Perché posso?" si controllano con `node sorgenti/test/perche.mjs` (con `-v` le stampa tutte).

Regole del motore attive in `DUEL_MODE_EDISON` che nessun caso può distinguere, perché con le altre regole Edison accese non cambiano nulla o non riguardano carte dell'epoca: `DUEL_OCG_OBSOLETE_IGNITION` (contenuta in `DUEL_TCG_FAST_EFFECT_IGNITION`), `DUEL_TCG_SEGOC_NONPUBLIC` (superata da `DUEL_TRIGGER_WHEN_PRIVATE_KNOWLEDGE`), `DUEL_SPSUMMON_ONCE_OLD_NEGATE` (nessuna carta Edison usa quel limite). Per `DUEL_RETURN_TO_DECK_TRIGGERS` non abbiamo trovato una scena in cui cambi il risultato: C72 e C73, sullo stesso tema, passano anche senza.

## Da dove viene

- **Motore delle regole:** ygopro-core di EDOPro (edo9300/ygopro-core, AGPL-3.0), compilato per il browser. Contiene le nostre modifiche per Edison: costi in LP che non possono portare a 0, trigger di fase annullati che si riattivano, più catene prima del calcolo dei danni, catene separate dopo il calcolo dei danni (prima gli effetti da danno da combattimento, poi gli effetti Scoperta). Le modifiche sono in `sorgenti/motore-edison.patch` (sul commit e7f3e9b di ygopro-core) e si compila con `sorgenti/build-wasm.sh`.
- **Script delle carte:** Project Ignis CardScripts (AGPL-3.0), più le nostre versioni Edison in `sorgenti/script-edison`.
- **Dati delle carte:** Project Ignis BabelCDB. Nomi e testi italiani da YGOJSON. Banlist di marzo 2010 da DawnbrandBots/yaml-yugi-limit-regulation.
- **Immagini:** caricate da YGOPRODeck quando servono, e poi salvate sul telefono.
- **Interfaccia:** Preact + htm (MIT, Apache-2.0). Font Inter e Space Grotesk (SIL Open Font License).

Il codice è pubblico con licenza AGPL-3.0, come il motore su cui si basa. Yu-Gi-Oh! è un marchio di Konami: questo progetto non è affiliato a Konami.
