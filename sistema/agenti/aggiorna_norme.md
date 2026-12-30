# Compito: aggiornare le norme

Leggere prima `REGOLE.md`. Risultato: una proposta di modifica, non una modifica in vigore.

## Procedura
1. Eseguire `python3 norme/scarica.py`. Annotare le fonti `CAMBIATA` e gli `ERRORE`. Un errore 404 di solito significa che l'indirizzo è cambiato: cercare quello nuovo sul sito ufficiale e aggiornare `fonti.json`.
2. Per ogni fonte cambiata, confrontare il testo nuovo con la copia in `norme/ufficiali/storico/`. Riportare solo le differenze che toccano il forfetario, la gestione separata, il bollo o le scadenze.
3. Cercare le novità dell'anno, secondo il calendario sotto, e aggiungere le fonti nuove.
4. Preparare `parametri/<anno>.json` con la stessa struttura dell'anno prima. Ogni valore va riletto dalla fonte: mai copiarlo dall'anno precedente senza controllo. Un valore non trovato ha `"verificato": false`.
5. Eseguire tutti i test e il confronto con lo storico. Gli anni passati non devono cambiare.
6. Scrivere `agenti/rapporti/<data>_norme.md`: cosa è cambiato, vecchio e nuovo valore, fonte e riga, effetto in euro sui dati del titolare, cosa resta incerto.
7. Chiedere conferma al titolare.

## Quando
| Periodo | Cosa cercare |
|---|---|
| Inizio gennaio | Legge di bilancio in Gazzetta Ufficiale: soglie, aliquote, cause di esclusione |
| Metà febbraio | Circolare INPS sulla gestione separata: aliquote, minimale, massimale |
| Marzo e aprile | Modello Redditi PF definitivo e istruzioni (fascicoli 1, 2 e 3) |
| Fine maggio | Aggiornamenti alle istruzioni, eventuali proroghe di giugno |
| Inizio ottobre | Correzioni alle istruzioni prima dell'invio, termine di presentazione |
| Inizio novembre | Regole e scadenza del secondo acconto, disegno di legge di bilancio |

La pagina web legge `norme/registro.json` e propone l'aggiornamento quando si apre un periodo o quando l'ultimo controllo ha più di 90 giorni.

## Domande da chiudere per il 2027
- `REGOLA DA VERIFICARE`: legge di bilancio 2027. Al 29/12/2026 la stampa riporta l'approvazione definitiva, con soglia a 100.000 euro per le imposte e 85.000 per l'IVA. Serve il testo in Gazzetta Ufficiale.
- `REGOLA DA VERIFICARE`: limite di reddito da lavoro dipendente, 35.000 euro per il 2025 e il 2026.
- `MANCANTE`: circolare INPS 2027 e istruzioni definitive Redditi PF 2027. In `norme/` c'è solo la bozza del fascicolo 3.
