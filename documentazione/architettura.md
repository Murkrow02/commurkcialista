# Architettura

```
browser ── HTTPS ── reverse proxy ── server Node (Hono) ─┬─ SQLite        archivio/gestionale.db
                                                         ├─ file          archivio/documenti/
                                                         ├─ motore fiscale  ../sistema/motore (funzioni pure)
                                                         └─ PEC (SMTP/IMAP)
```

Un processo, un database, un utente. Nessun servizio esterno oltre alla casella PEC.

## Le due metà

- **`sistema/`**: motore fiscale in JavaScript puro, senza rete, file, orologio o dipendenze. Riceve tutto dagli argomenti, compresa la data di oggi. Parametri per anno in `parametri/<anno>.json`, ognuno con fonte e riga. Si può usare e provare da solo.
- **`gestionale/`**: applicazione web. Conserva i dati, li passa al motore, mostra il risultato. Non contiene regole fiscali.

Il punto di contatto è uno: `perMotore()` in `server/dati.ts` costruisce l'ingresso, `calcola()` in `server/calcolo.ts` chiama `calcolaStorico()`.

## Server (`gestionale/server/`)

| File | Compito |
|---|---|
| `main.ts` | Avvio, porta, backup giornaliero, controllo periodico della PEC |
| `app.ts` | Tutte le rotte, intestazioni di sicurezza, sessione |
| `config.ts` | Percorso dell'archivio (`ARCHIVIO`) |
| `db.ts` | Schema a migrazioni, impostazioni, registro delle operazioni |
| `dati.ts` | Confronto e salvataggio delle importazioni, ingresso del motore |
| `calcolo.ts` | Chiamata al motore, data di oggi a Roma |
| `leggi.ts`, `pdf.ts` | Lettura di XML FatturaPA, CSV dei portali, F24, bollo |
| `fattura.ts` | Creazione dell'XML della fattura e numerazione |
| `conti.ts` | Conti per farsi pagare e controllo dell'IBAN |
| `copia.ts` | Copia di cortesia: dati, testo del messaggio e PDF (`pdfkit`) |
| `pec.ts` | Invio via PEC di fatture e copie, lettura delle ricevute |
| `documenti.ts` | File originali con impronta SHA-256 |
| `profilo.ts` | Dati del titolare e scelte fiscali, chiesti al primo avvio |
| `demo.ts` | Archivio di prova con dati inventati (`npm run demo`) |
| `calendario.ts` | Attività previste, collegamenti ai portali, file calendario |
| `progetti.ts` | Progetti, preventivi, repository, quote delle fatture e tutti i conti derivati |
| `guida.ts` | Cosa scrivere nella dichiarazione, rigo per rigo: ordine, nomi e parole semplici. I numeri arrivano dal motore. Condiviso con l'interfaccia |
| `requisiti.ts` | Controllo di inizio anno: testi delle domande, conteggi e salvataggio. Chi è escluso lo decide `sistema/motore/requisiti.mjs` |
| `issue.ts` | Regole sugli indirizzi dei repository, icone e colori ammessi. Senza dipendenze: lo importa anche l'interfaccia |
| `esporta.ts` | Excel e ZIP |
| `backup.ts` | Copia giornaliera del database |
| `accesso.ts`, `password.ts` | Password, sessioni, passkey |

## Agenti

`agente.ts` manda compiti a un contenitore separato (`esecutore/`, con il suo README) che li passa a `claude -p` e dimentica tutto. Prima dell'invio sostituisce con segnaposto i dati di titolare, clienti, conti, progetti e repository; la mappa resta in memoria e serve a rimettere i nomi nella risposta. Se resta un dato noto non parte nulla. Il limite: non riconosce un nome scritto solo in una nota libera, quindi quel testo va mostrato al titolare prima di inviarlo. Importi e date restano veri. La risposta è testo da mostrare, mai comandi da eseguire. Lo usa `aiuto.ts`: prepara il contesto (quadro generale senza testi liberi, oppure un preventivo), tiene i lavori in memoria per un'ora e salva solo l'ultimo controllo completo (`controllo_ai`). Nel contesto entrano anche le note fisse del titolare (`note_ai`), i punti segnati "Lo so già" (`noti`) e le dichiarazioni inviate: note e motivi sono gli unici testi liberi del quadro generale, e l'interfaccia mostra come partono mentre si scrivono. È il modello a riconoscere un punto già noto e a riproporlo se gli importi cambiano: non c'è un confronto automatico, quindi il risultato chiude con l'elenco "Già noti". La ricerca sulle norme non riceve nessun dato del titolare.

## File statici e service worker

`web/sw.js` è il sorgente: la build ci scrive l'elenco dei file di quella versione e un'impronta (`vite.config.ts`). `web/public/` contiene manifest, icone e pagina "Non raggiungibile", pubblici e senza dati personali. Il server dà `immutable` ai file in `/assets/`, `no-cache` a tutto il resto e `no-store` a `/api/`.

## Come parla l'interfaccia

`GET /api/stato` restituisce tutto ciò che serve alle schermate in una volta. Ogni modifica è un `POST` che risponde e poi l'interfaccia ricarica lo stato. Con i volumi di una persona è semplice e veloce: non introdurre cache o aggiornamenti parziali senza un problema misurato.

Gli errori previsti sono `new Error('messaggio per l'utente')`: arrivano all'interfaccia così come sono, con codice 400. Qualunque altra classe di errore diventa "Errore interno", per non mostrare dettagli tecnici.

## Sicurezza

- `ORIGINE` è fissa: richieste con `Host` diverso sono respinte, e quelle che modificano devono avere `Origin` uguale. Con un indirizzo diverso da localhost serve HTTPS.
- Password con scrypt, sessioni di 12 ore salvate come impronta, blocco dopo 8 errori in 15 minuti.
- Passkey legate al nome del sito: **cambiando indirizzo vanno registrate di nuovo**.
- CSP restrittiva: niente script, font o immagini da altri siti.
- Tutte le rotte sotto `/api/` richiedono la sessione, tranne quelle di ingresso dichiarate prima del controllo. Una rotta nuova va messa dopo.
- L'archivio **non è cifrato**, per scelta: vedi `decisioni.md`.
