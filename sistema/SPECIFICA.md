# Specifica del motore

Motore di calcolo per una sola partita IVA in regime forfetario con gestione separata INPS. Deve girare da solo in una pagina web e in Node, senza rete, senza IA e senza dipendenze.

## Vincoli
- JavaScript ESM puro in `motore/`. Nessun accesso a file, rete, orologio o variabili globali: tutto arriva dagli argomenti, compresa la data di oggi. I/O solo in `cli.mjs`.
- Importi in **centesimi interi**. I righi di dichiarazione sono in euro interi, arrotondati come dicono le istruzioni ufficiali. Percentuali come interi (basis point), mai virgola mobile sui soldi.
- Aliquote, soglie, minimali, codici tributo e scadenze stanno in `parametri/<anno>.json`, mai nel codice. Ogni valore ha `fonte` (id di `norme/fonti.json`) e `riga` o pagina. Un valore non trovato in fonte ufficiale ha `"verificato": false`.
- Non indovinare. Dato mancante che cambia il risultato: `stato: "BLOCCATO"`. Dato mancante con ipotesi ragionevole: `stato: "PROVVISORIO"` e avviso che dice ipotesi, effetto e documento da cercare. Altrimenti `"DEFINITIVO"`.
- Parametri dell'anno assenti: `BLOCCATO`. Mai riusare in silenzio quelli di un altro anno.

## Interfaccia (`motore/index.mjs`)
`calcolaAnno({ anno, oggi, profilo, fatture, versamenti, precedente, parametri, parametriSuccessivi, decisioni })` restituisce:
- `anno`, `stato`, `righi` (chiavi come `LM22_3`, `LM22_5`, `LM34_3`, `LM35_1`, `LM35_2`, `LM36`, `LM38`, `LM39`, `LM42`, `LM43`, `LM44`, `LM45_2`, `LM46`, `LM47`, `RX31_1`, `RX31_2`, `RX31_5`, `RR5_11`, `RR5_15`, `RR5_16`, `RR7`, `RR8_1`, `RR8_2`, `RR12_1` ... `RR12_8`), in euro interi
- `saldi`: imposta e INPS, a debito o a credito, in centesimi
- `accontiSuccessivi`: tributo, rata, importo, scadenza, codice
- `bollo`: per trimestre dovuto, versato, residuo, scadenza
- `scadenze`: elenco ordinato, con spostamento dei giorni festivi
- `avvisi`: `{ codice, gravita, messaggio, importo_cent, azione }`
- `spiegazioni`: per ogni rigo formula, valori usati e fonte

`precedente` è il risultato dell'anno prima, oppure `null` se l'attività è iniziata nell'anno. Altrimenti, se manca, `BLOCCATO`.

`calcolaStorico({ anni, ... })` concatena gli anni. `riconciliaF24(...)` confronta dovuto e versato per codice e anno, e segnala differenze, versamenti doppi e codici insoliti.

## Controlli obbligatori
1. Buchi e doppioni nella numerazione; note di credito senza fattura collegata.
2. Principio di cassa: data di incasso mancante o in un anno diverso dall'emissione.
3. Credito dell'anno prima riportato, usato in F24, mai usato più del disponibile.
4. Credito contributivo già dedotto e poi restituito o compensato in F24: riduce LM35 nell'anno della compensazione (risposta Agenzia delle Entrate n. 400/2019). `decisioni.creditoInpsCompensato: "non_riduce_LM35"` esclude la regola e genera un avviso.
5. Soglie del regime e fine dell'aliquota ridotta.
6. Codici IVA nei versamenti: possibili acquisti esteri.

7. Completezza: `conferme[anno].fatture` e `conferme[anno].note_credito` sono i conteggi letti dal titolare nel portale. Se mancano, `PROVVISORIO`; se non coincidono, `BLOCCATO`. Un numero saltato blocca, salvo `decisioni.numeriNonUsati`.
8. `conferme[anno].dichiarato` contiene i righi presentati: ogni differenza genera un avviso, e i crediti dell'anno dopo sono segnati come dipendenti dall'integrativa. Se però i crediti presentati (`RX31_5` e `RR8_1`) coprono quelli calcolati, l'avviso dice solo di non usare più del calcolato.

9. `conferme[anno].incasso_entro_giorni`: ritardo massimo di pagamento dichiarato dal titolare. Vale solo se tutte le fatture senza data restano comunque nell'anno.

10. `conferme[anno].bollo[trimestre]` = `{ elenco_a, elenco_b }`: numero di documenti letto nella pagina del bollo del portale. Prevale sulla stima; se l'elenco A non coincide con le fatture, avviso.

11. `valutaRequisiti({ anno, parametri, precedente, profilo, risposte, attesa, attesaConfermata })`: controllo di inizio anno. Esito `ok`, `iva`, `dubbio`, `manca`, `fuori` o `senza_regole`. Le soglie vengono dal risultato dell'anno prima, le altre cause di esclusione dalle risposte del titolare.

12. `provvisori` nei parametri dell'anno dopo: testo che dice quali valori non sono ancora ufficiali. Acconti calcolati lo stesso, con avviso e stato `PROVVISORIO`.

I controlli da 7 a 9 sono stati aggiunti dopo il test blind.

## Dati
`fatture.json`: `id, tipo (fattura|nota_credito), data, cliente_piva, importo_cent, data_incasso (o null), in_attesa (facoltativo: fattura non ancora pagata, esclusa dalla cassa), elettronica, bollo_virtuale, storna`.
`versamenti.json`: `data, codice, anno_rif, debito_cent, credito_cent`. `PXX` sono contributi alla gestione separata, `DPPI` interessi.
I versamenti sono fatti avvenuti: possono contenere errori. Il motore calcola il dovuto dalle norme, non lo ricava dai versamenti.
