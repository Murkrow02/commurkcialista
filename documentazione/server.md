# Server

Gli indirizzi veri di un'installazione stanno in `locale.md`, che `.gitignore` esclude: crealo tu, se serve.

## Installare

1. Su una macchina con Docker, copia il codice e crea due cartelle fuori da esso: una per l'archivio e una per i segreti, con permessi 700 e proprietario l'utente indicato in `UTENTE`.
2. Crea `gestionale/.env`:

   | Variabile | Valore |
   |---|---|
   | `ORIGINE` | Indirizzo completo del sito, per esempio `https://iva.casa.example` |
   | `CARTELLA_ARCHIVIO` | Cartella con database e documenti |
   | `CARTELLA_SEGRETI` | Password della PEC e chiave degli agenti, fuori dall'archivio |
   | `UTENTE` | Proprietario delle cartelle, predefinito `1000:1000` |
   | `ASCOLTO` | Indirizzo su cui rispondere, predefinito `127.0.0.1` |

3. Dalla cartella `gestionale`: `docker compose up -d --build`
4. Imposta la password: `docker compose exec -it gestionale node server/password.ts`
5. Metti davanti un reverse proxy con HTTPS che conservi l'intestazione `Host`.

L'applicazione gira senza privilegi e in sola lettura, tranne archivio e segreti.

`/segreti/agenti.json`, facoltativo, contiene `url` e `chiave` dell'esecutore di agenti. Senza, le funzioni ✨ non compaiono.

## Chi può raggiungerlo

**Non esporlo su internet.** L'archivio non è cifrato e contiene tutta la tua vita fiscale: tienilo dietro una VPN, per esempio Tailscale o WireGuard.

Un indirizzo privato nel DNS non basta. Se il reverse proxy serve anche siti pubblici, chiunque può chiedergli il nome del gestionale passando dall'IP pubblico: usa una porta separata, mai inoltrata dal router, e chiudi quel nome sulle porte pubbliche.

Per un nome che risolve a un indirizzo privato, il certificato Let's Encrypt si ottiene con la verifica DNS.

## Aggiornare

1. Copia del database con `VACUUM INTO` nella cartella `backup` dell'archivio.
2. Codice nuovo, poi `docker compose up -d --build`. Le migrazioni del database partono da sole.
3. Controlli: pagina 200, `/api/stato` senza accesso 401, log senza errori, numero di fatture invariato.

Cambiando indirizzo cambia anche `ORIGINE`, e le passkey vanno registrate di nuovo.

## Backup e ripristino

Il gestionale salva una copia del database al giorno, ultime 30, dentro l'archivio. Protegge dagli errori, non dalla rottura del disco: copia tutta la cartella dell'archivio anche su un'altra macchina.

Ripristino del solo database: fermare l'applicazione, copiare il file scelto su `gestionale.db`, eliminare `-wal` e `-shm`, riavviare.
