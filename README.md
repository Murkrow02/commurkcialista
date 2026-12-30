# commurkcialista

Gestionale per chi ha una partita IVA in **regime forfetario** con **gestione separata INPS**. Calcola tasse e contributi, ricorda le scadenze, crea le fatture elettroniche e tiene in ordine i documenti. Gira sul tuo computer o sul tuo server: i dati restano tuoi.

![Home del gestionale, con dati inventati](documentazione/immagini/home.png)

> **Non sostituisce un professionista.** È un progetto personale, senza garanzie: può contenere errori. Controlla ogni importo prima di pagare o dichiarare. Non invia dichiarazioni né pagamenti.

## Fa per te?

Sì, se **tutte** queste cose sono vere:

- sei in regime forfetario, con una sola attività;
- versi i contributi alla gestione separata INPS, non a una cassa professionale o alla gestione artigiani e commercianti;
- hai aperto la partita IVA dal 2023 in poi;
- fatturi a privati e aziende in Italia, non alla pubblica amministrazione o all'estero.

I calcoli coprono gli anni dal 2023 al 2026; il 2026 è provvisorio finché non escono le istruzioni definitive. Il 2027 va aggiunto quando ci saranno le regole ufficiali: senza, il gestionale si ferma invece di stimare.

## Cosa fa

- **Tasse e contributi**: imposta sostitutiva, INPS, acconti, crediti e bollo. Ogni aliquota ha la sua fonte ufficiale, con file e riga.
- **Scadenze** spiegate in parole semplici, anche come file calendario.
- **Fatture elettroniche**: crea l'XML e lo invia dalla tua PEC, sempre dopo una conferma. Per ora solo con PEC Aruba; altrimenti scarichi il file e lo carichi sul portale dell'Agenzia.
- **Importazione**: fatture XML, elenchi CSV dell'Agenzia, F24, bollo, estratto INPS, dichiarazione in PDF.
- **Progetti e preventivi**, collegati alle fatture, per sapere quanto resta da fatturare.
- **Assistente Claude**, facoltativo: spiega i conti e cerca errori. Propone soltanto, non modifica nulla.

![Progetti, con dati inventati](documentazione/immagini/progetti.png)

## Provalo con dati inventati

Servono [Node 24](https://nodejs.org) o successivo e `pdftotext` (`brew install poppler` su Mac, `apt install poppler-utils` su Debian e Ubuntu).

```sh
git clone https://github.com/Murkrow02/commurkcialista.git
cd commurkcialista/gestionale
npm ci
npm run build
npm run demo
ARCHIVIO=../archivio-demo npm start
```

Apri http://localhost:4170 ed entra con la password `solo-per-prova`.

## Usalo davvero

```sh
npm run password    # scegli la tua password
npm start
```

Al primo accesso ti chiede i tuoi dati. Poi importa le fatture che hai già, anche tutte insieme. I dati finiscono in `archivio/`, che Git ignora.

Per averlo sempre acceso, anche dal telefono: [guida al server](documentazione/server.md) con Docker.

## I tuoi dati

- Tutto sta in una cartella: un database SQLite e i documenti originali, apribili anche senza il gestionale.
- **L'archivio non è cifrato.** Usa un disco cifrato e non esporre il gestionale su internet: mettilo dietro una VPN.
- Fai una copia della cartella `archivio` su un altro disco. Le copie automatiche stanno nella stessa cartella.
- Escono dati solo quando invii una fattura o usi l'assistente. All'assistente i nomi che il gestionale conosce arrivano come sigle; **importi, date e nomi sconosciuti scritti nelle note partono come sono**. Senza configurarlo, è spento.

## Come è fatto

| Cartella | Contenuto |
|---|---|
| [`sistema/`](sistema/README.md) | Motore di calcolo senza rete e senza IA, parametri per anno, testi ufficiali |
| [`gestionale/`](gestionale/README.md) | Applicazione web: Node, SQLite, React |
| [`esecutore/`](esecutore/README.md) | Contenitore facoltativo per l'assistente Claude |
| [`documentazione/`](documentazione/architettura.md) | Architettura, dati, interfaccia, decisioni, lavori aperti |

## Contribuire

Segnalazioni e modifiche sono benvenute. **Non allegare mai documenti o dati veri**: né i tuoi né quelli dei tuoi clienti. Chi cambia una regola fiscale cita la fonte ufficiale e aggiunge un test.

```sh
cd gestionale && npm run tipi && npm test
cd ../sistema && node --test test/*.test.mjs
```

## Licenza

Codice con licenza [MIT](LICENSE). I testi in `sistema/norme/testo/` sono di Agenzia delle Entrate, INPS, Normattiva e Gazzetta Ufficiale, con gli indirizzi in [`fonti.json`](sistema/norme/fonti.json): la licenza MIT non li copre. Il simbolo dell'icona viene da [Lucide](https://lucide.dev), licenza ISC.
