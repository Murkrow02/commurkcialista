# Sistema di calcolo per la partita IVA

Calcola imposta sostitutiva, contributi INPS, acconti, crediti, bollo e scadenze. Non invia dichiarazioni né pagamenti: quelli li fa il titolare.

| Cartella | Contenuto | Chi la modifica |
|---|---|---|
| `SPECIFICA.md` | Regole di progetto e interfaccia del motore | Solo con conferma del titolare |
| `norme/` | Fonti ufficiali scaricate, testo ricercabile, registro con data e impronta | `scarica.py` |
| `parametri/` | Aliquote, soglie, scadenze per anno, ognuna con la fonte | Agente, poi conferma del titolare |
| `motore/` | Codice di calcolo, senza rete e senza IA | Solo se cambia una regola, con test |
| `dati/` | Fatture, incassi, versamenti, profilo | Titolare o pagina web |
| `test/` | Casi inventati e confronto con lo storico | Agente |
| `privacy/` | Sostituisce i dati identificativi prima di passarli a un agente. Elenco e mappe sono riservati | Titolare |
| `agenti/` | Istruzioni per gli agenti | Titolare |

Il motore lavora da solo. L'agente si avvia solo su richiesta, per aggiornare le norme (`agenti/aggiorna_norme.md`) o per ricontrollare tutto (`agenti/doppio_controllo.md`).

I documenti originali restano in `../docs` e `../new` e non si toccano mai.

## Comandi
```
node motore/cli.mjs --oggi AAAA-MM-GG --anni 2023,2024,2025,2026
node --test test/*.test.mjs
python3 norme/scarica.py
node privacy/anonimizza.mjs prepara <cartella nuova fuori dal progetto>
node privacy/anonimizza.mjs ripristina <id> <file con la risposta>
```

L'agente va avviato dentro la copia ripulita e senza accesso al progetto. `anonimizza.mjs` prepara la copia ma non blocca l'accesso al resto del disco: quel blocco spetta a chi avvia l'agente. Importi e date restano veri.
