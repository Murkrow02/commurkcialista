# Esecutore di agenti

Contenitore minuscolo che riceve un compito, lo passa a `claude -p`, restituisce la risposta e cancella tutto. È generico: ogni automazione ha un nome, un indirizzo e una chiave sua.

## Uso

```
POST /lavori              risponde subito con un id; con ?attendi=1 aspetta la risposta
GET  /lavori/<id>         stato, poi la risposta (resta un'ora, solo in memoria)
GET  /salute              pronto, lavori in corso e in coda
Authorization: Bearer <chiave>

{ "istruzioni": "...", "file": { "dati.json": "..." }, "strumenti": "nessuno" | "web",
  "domini": ["inps.it"], "modello": "haiku" | "sonnet" | "opus", "secondi": 300, "schema": { } }
```

Solo `istruzioni` è obbligatorio. `domini` limita le pagine che l'agente può aprire. `schema` chiede una risposta in JSON, che arriva in `dati`.

## Protezioni

- L'agente non ha strumenti che eseguono comandi. Legge solo i file del suo compito, in una cartella nuova che poi sparisce.
- Il firewall fa entrare solo gli indirizzi registrati, ciascuno con la sua chiave. In uscita passa internet e non la rete di casa.
- Il registro contiene cliente, durata ed esito, mai il testo.
- Rifiuta email, IBAN, codici fiscali e partite IVA. È una seconda rete: **ripulire i nomi è compito di chi chiama**. Il gestionale lo fa in `gestionale/server/agente.ts`.
- Un lavoro alla volta, 20 in coda, 50 al giorno per cliente.

## Installazione

Su un contenitore Debian 13 vuoto, come root: `installa.sh` prepara tutto e si può rilanciare. Poi:

```
agenti accedi                     collega l'abbonamento Claude (il gettone dura un anno)
agenti prova                      una domanda vera, senza dati
agenti cliente <nome> <ip> [web]  registra un'automazione e stampa la sua chiave una volta sola
agenti togli <nome> | clienti | aggiorna
```

Claude Code si aggiorna da solo ogni domenica. Test: `node --test esecutore/*.test.mjs`.
