<div align="center">

<img src="gestionale/web/public/icona.svg" width="88" alt="">

# commurkcialista

**Quanto ti resta davvero, quando pagare e quanto. Senza fogli Excel.**

Gestionale libero per chi ha una partita IVA in regime forfetario con gestione separata INPS.<br>
Gira sul tuo computer o sul tuo server: i dati restano tuoi.

[Provalo](#provalo-in-due-minuti) · [Come funziona](#come-funziona) · [Fa per te?](#fa-per-te) · [I tuoi dati](#i-tuoi-dati)

</div>

![Home: quanto resta nell'anno, andamento degli incassi e cose da fare](documentazione/immagini/home.png)

<sub>Tutte le schermate usano dati inventati.</sub>

> [!IMPORTANT]
> **Non sostituisce un professionista.** È un progetto personale, senza garanzie: può contenere errori. Controlla ogni importo prima di pagare o dichiarare. Non invia dichiarazioni e non fa pagamenti.

## Cosa fa

| | |
|---|---|
| **Calcola** | Imposta sostitutiva, contributi INPS, saldi, acconti, crediti e bollo, anno per anno |
| **Guida la dichiarazione** | Per ogni rigo dei quadri del forfetario dice cosa scrivere sul sito dell'Agenzia e perché. L'invio lo fai tu |
| **Ricorda** | Scadenze con importo, spiegazione semplice e cosa fare. Si possono aggiungere al calendario del telefono |
| **Fattura** | Crea la fattura elettronica e la invia dalla tua PEC, sempre dopo una tua conferma |
| **Organizza** | Progetti, preventivi e fatture collegati: vedi subito quanto resta da fatturare |
| **Controlla** | Confronta quello che dovevi con quello che hai versato e dichiarato, e segnala le differenze |
| **Archivia** | Fatture, F24, certificazioni e dichiarazioni in cartelle ordinate, apribili anche senza il gestionale |

<table>
<tr>
<td width="50%"><img src="documentazione/immagini/progetti.png" alt="Progetti con quanto resta da fatturare"><br><b>Progetti.</b> Chi è in pari e chi va fatturato.</td>
<td width="50%"><img src="documentazione/immagini/progetto.png" alt="Dettaglio di un progetto con i suoi preventivi"><br><b>Dentro un progetto.</b> Preventivi a ore o a prezzo fisso, coperti dalle fatture.</td>
</tr>
<tr>
<td><img src="documentazione/immagini/fatture.png" alt="Elenco delle fatture con incassi"><br><b>Fatture.</b> Quali sono state pagate e quali no.</td>
<td><img src="documentazione/immagini/nuova-fattura.png" alt="Modulo per una nuova fattura"><br><b>Nuova fattura.</b> La controlli prima di crearla.</td>
</tr>
<tr>
<td><img src="documentazione/immagini/scadenze.png" alt="Calendario delle scadenze con spiegazioni"><br><b>Scadenze.</b> Quanto, quando, perché e cosa fare.</td>
<td><img src="documentazione/immagini/pagamenti.png" alt="Pagamenti F24 fatti, prossimi e crediti"><br><b>Pagamenti.</b> F24 versati, prossimi e crediti da usare.</td>
</tr>
</table>

![Andamento: anni a confronto, incassi per mese e clienti](documentazione/immagini/andamento.png)

<p align="center"><img src="documentazione/immagini/telefono-home.png" width="30%" alt="Home sul telefono"> <img src="documentazione/immagini/telefono-progetti.png" width="30%" alt="Progetti sul telefono"> <img src="documentazione/immagini/telefono-scadenze.png" width="30%" alt="Scadenze sul telefono"></p>
<p align="center"><sub>Si installa anche sul telefono, come un'app.</sub></p>

## Come funziona

```mermaid
flowchart LR
  A["Fatture, F24<br>e altri documenti"] -->|importi| B[("Il tuo archivio")]
  C["Fatture create<br>nel gestionale"] --> B
  D["Date di incasso<br>scritte da te"] --> B
  B --> E["Motore di calcolo"]
  P["Regole ufficiali<br>di ogni anno"] --> E
  E --> F["Tasse, INPS<br>e crediti"]
  E --> G["Scadenze"]
  E --> H["Avvisi se qualcosa<br>non torna"]
```

1. **Scrivi i tuoi dati** al primo avvio: quando hai iniziato, codice ATECO, se hai diritto al 5%.
2. **Importa quello che hai già.** Trascini i file scaricati dai portali: il gestionale li riconosce, ti mostra cosa ha letto e salva solo dopo il tuo sì.
3. **Lavora.** Crei le fatture e, quando ti pagano, scrivi la data. Nel forfetario conta il giorno in cui incassi, non quello della fattura.
4. **Guarda la Home.** Dice quanto ti resta tolte tasse e contributi, e qual è il prossimo pagamento.
5. **Paga e importa la ricevuta.** Il gestionale confronta versato e dovuto.

### Un esempio

Primo anno, 20.000 € incassati, sviluppo software, imposta al 5%. Sono i numeri del 2025 nella prova qui sotto.

| Passaggio | Conto | Risultato |
|---|---|--:|
| Reddito | 67% di 20.000 € | 13.400 € |
| Contributi INPS | 26,07% di 13.400 € | 3.493 € |
| Imposta | 5% di 13.400 € | 670 € |
| **Ti restano** | 20.000 − 3.493 − 670 | **15.837 €** |

Dal secondo anno l'imposta si calcola dopo aver tolto i contributi versati nell'anno, e si aggiungono acconti e crediti: è lì che a mano si sbaglia più facilmente. In Home, "Come ho calcolato" mostra ogni passaggio.

### Perché fidarsi dei numeri, e quanto

- **Ogni regola ha una fonte.** Aliquote, soglie e scadenze stanno in un file per anno, con il documento ufficiale e la riga da cui vengono.
- **Se manca un dato, si ferma.** Non stima in silenzio: dice cosa manca, oppure segna il risultato come provvisorio e spiega perché.
- **Il calcolo non usa l'intelligenza artificiale** e non va in rete. Stessi dati, stesso risultato.
- **I casi interpretativi sono scritti**, uno per uno, in [`sistema/NOTE.md`](sistema/NOTE.md).

### L'assistente, se lo vuoi

Puoi collegare Claude per farti spiegare un conto, preparare un preventivo o cercare errori e novità fiscali. Propone soltanto: non modifica nulla. È spento finché non lo [configuri](esecutore/README.md).

## Fa per te?

Sì, se **tutte** queste cose sono vere:

- sei in regime forfetario, con una sola attività;
- versi i contributi alla **gestione separata INPS**, non a una cassa professionale o alla gestione artigiani e commercianti;
- hai aperto la partita IVA **dal 2023 in poi**;
- fatturi a privati e aziende **in Italia**, non alla pubblica amministrazione o all'estero.

Altri limiti di oggi:

- Le regole coprono gli anni **dal 2023 al 2027**. Il 2026 è provvisorio finché non escono le istruzioni definitive. Il 2027 ha già le soglie della legge di bilancio, ma usa le aliquote INPS del 2026 fino alla circolare nuova.
- L'invio delle fatture funziona solo con **PEC Aruba** e non è ancora stato provato con una fattura vera. In alternativa scarichi il file XML e lo carichi sul portale dell'Agenzia.
- Un solo utente per installazione.

L'elenco di cosa manca è in [`documentazione/stato.md`](documentazione/stato.md).

## Provalo in due minuti

Servono [Node 24](https://nodejs.org) o successivo e `pdftotext`: `brew install poppler` su Mac, `apt install poppler-utils` su Debian e Ubuntu.

```sh
git clone https://github.com/Murkrow02/commurkcialista.git
cd commurkcialista/gestionale
npm ci
npm run build
npm run demo
ARCHIVIO=../archivio-demo npm start
```

Apri http://localhost:4170 ed entra con la password `solo-per-prova`. Trovi due anni di lavoro inventati, gli stessi delle schermate.

## Usalo davvero

```sh
npm run password    # scegli la tua password
npm start
```

I dati finiscono nella cartella `archivio/`, che Git ignora. Per averlo sempre acceso, anche dal telefono, c'è la [guida al server](documentazione/server.md) con Docker.

## I tuoi dati

- Tutto sta in una cartella: un database SQLite e i documenti originali.
- **L'archivio non è cifrato.** Usa un disco cifrato e non esporre il gestionale su internet: mettilo dietro una VPN.
- Copia ogni tanto la cartella `archivio` su un altro disco. Le copie automatiche stanno nella stessa cartella.
- I dati escono solo quando invii una fattura o usi l'assistente. All'assistente i nomi che il gestionale conosce arrivano come sigle; **importi, date e nomi sconosciuti scritti nelle note partono come sono**. Prima di inviare puoi vedere il testo esatto.

## Per chi sviluppa

| Cartella | Contenuto |
|---|---|
| [`sistema/`](sistema/README.md) | Motore di calcolo in JavaScript puro, regole per anno, testi ufficiali |
| [`gestionale/`](gestionale/README.md) | Applicazione web: Node, Hono, SQLite, React |
| [`esecutore/`](esecutore/README.md) | Contenitore facoltativo per l'assistente |
| [`documentazione/`](documentazione/architettura.md) | Architettura, dati, interfaccia, decisioni |

```sh
cd gestionale && npm run tipi && npm test
cd ../sistema && node --test test/*.test.mjs
```

Segnalazioni e modifiche sono benvenute. Chi cambia una regola fiscale cita la fonte ufficiale e aggiunge un test.

> [!WARNING]
> **Questo repository è pubblico.** Non allegare mai documenti, schermate o importi veri, né tuoi né dei tuoi clienti: usa `npm run demo`. Chi lavora con un agente trova le regole in [`CLAUDE.md`](CLAUDE.md).

## Licenza

Codice con licenza [MIT](LICENSE). I testi in `sistema/norme/testo/` sono di Agenzia delle Entrate, INPS, Normattiva e Gazzetta Ufficiale, con gli indirizzi in [`fonti.json`](sistema/norme/fonti.json): la licenza MIT non li copre. Il simbolo dell'icona viene da [Lucide](https://lucide.dev), licenza ISC.
