# Gestionale

Applicazione web per fatture, incassi, F24, scadenze e documenti. I calcoli li fa il motore in `../sistema/motore`.

## Dove stanno le cose

- **Archivio** (`../archivio`, oppure `ARCHIVIO`): database SQLite e documenti originali in `documenti/anno/tipo/nome`. Mai nel repository. **Non è cifrato**: chi può leggere la cartella legge tutto. La password protegge solo l'applicazione web, quindi servono permessi stretti sul server e dischi o copie esterne protetti.
- **Backup**: `archivio/backup/`, una copia del database al giorno, ultime 30. Protegge da errori, non dalla rottura del disco: copiare tutta la cartella `archivio` anche altrove.

## Fatture ed esportazione

- Una fattura ha una o più righe, ognuna con il suo prezzo. Creata, resta "da inviare": non entra nei calcoli e si può eliminare insieme al suo XML.
- Inviata ma senza data di incasso, è "in attesa": non entra negli incassi finché non si registra il pagamento. Fanno eccezione gli anni in cui il titolare ha confermato tutti gli incassi.
- Da Andamento si scaricano un foglio Excel e uno ZIP con tutti i documenti. **Questi file non sono cifrati.**

## Invio via PEC

- Funziona solo con una casella PEC Aruba: gli indirizzi dei server sono in `server/pec.ts`. Si collega da Impostazioni. La password sta in chiaro in `~/.config/commurkcialista/pec.json` (oppure `FILE_PEC`), leggibile solo dal proprietario: mai nel database, nei backup o nelle esportazioni.
- La copia di cortesia per il cliente parte dalla stessa casella, solo dopo l'esito dell'Agenzia oppure a mano. Gli estremi di pagamento si scrivono in Impostazioni, in "Come farti pagare".
- Ogni fattura parte solo dopo una conferma. Il primo invio va a `sdi01@pec.fatturapa.it`; la prima risposta indica l'indirizzo per i successivi.
- Le ricevute di Aruba provano la spedizione, non l'emissione. La fattura diventa emessa con la ricevuta di consegna (RC) o di impossibilità di recapito (MC). Con lo scarto (NS) si elimina e si ricrea: stesso numero, file nuovo.
- Se la rete cade a metà invio lo stato è "incerto" e il rinvio resta bloccato, per non spedire due volte.
- Finché c'è un esito in attesa la posta viene letta ogni 2 minuti, senza segnare o cancellare messaggi.
- Dall'11 gennaio 2027 valgono le specifiche tecniche 1.8.5: controllare il canale PEC prima del primo invio dopo quella data. Il file è già valido con lo schema 1.2.4.

## Progetti

- Un progetto raccoglie preventivi, fatture, link, repository e note. Il collegamento si sceglie dentro la fattura, che si può dividere su più progetti senza superare il totale.
- Un preventivo è a ore per tariffa oppure a prezzo fisso, con voci da spuntare. Se le voci hanno le ore, il totale è la loro somma.
- Le fatture emesse coprono i preventivi attivi dal più vecchio; le note di credito si sottraggono. Le bozze si vedono a parte finché non sono emesse. Preventivi in pausa o annullati non contano.
- Le issue si scrivono con il solo numero se il progetto ha un repository, scegliendo il repository se sono di più, o incollando il link. Sono solo collegamenti: nessuna chiamata esterna. Funziona con GitLab, anche installato in proprio, GitHub, Codeberg, Gitea, Forgejo e Bitbucket. Per Gitea e Forgejo su un dominio che non li nomina va incollato il link intero della issue.
- La ricerca rapida si apre con ⌘K o Ctrl K.
- I progetti non entrano nei calcoli fiscali.

## Sul telefono

Si installa come app: su iPhone da Safari con Condividi, "Aggiungi alla schermata Home"; su Android dal pulsante in Impostazioni o dal menu di Chrome. Senza rete mostra solo un avviso: nessun dato resta sul telefono e niente parte in differita.

## Scadenze e collegamenti

- Da Scadenze si aggiungono promemoria propri, con data, nota e link facoltativi. Quelli con data finiscono anche nel file calendario, senza la nota.
- In fondo a Documenti ci sono i collegamenti diretti ai portali. Gli indirizzi stanno in `server/calendario.ts`.

## Uso sul computer

Servono Node 24 o successivo e `pdftotext` (pacchetto poppler).

    npm ci && npm run build
    npm run password            # prima volta, oppure password dimenticata
    npm start                   # http://localhost:4170

Al primo accesso si scrivono i propri dati, da cui dipendono i calcoli. Per vederlo prima con dati inventati: `npm run demo`.

## Uso sul server

Installazione, aggiornamento, copie e ripristino: `../documentazione/server.md`.

Usare l'archivio da un solo posto alla volta: due copie modificate separatamente non si possono riunire. Le passkey valgono per un solo indirizzo: quelle create su `localhost` non funzionano sul server.

## Controlli

    npm run tipi
    npm test
