# Dati

## Archivio

```
archivio/
  gestionale.db          SQLite in modalità WAL
  documenti/<anno>/<tipo>/<nome>
  allegati/<preventivo>/  file allegati ai preventivi
  backup/AAAA-MM-GG.db   una copia al giorno, ultime 30
```

Copiando `gestionale.db` con l'applicazione accesa vanno presi anche `-wal` e `-shm`, oppure si usa `VACUUM INTO`. `db.backup()` non funziona con la libreria usata.

## Tabelle

Lo schema è l'elenco `SCHEMA` in `server/db.ts`. Ogni voce è una migrazione, applicata una volta; il numero sta in `PRAGMA user_version`. **Non modificare una migrazione già pubblicata: aggiungerne una.**

| Tabella | Contenuto |
|---|---|
| `clienti` | Anagrafica, codice destinatario, PEC, sede. Arrivano dagli XML o si scrivono a mano (`clienti.ts`): solo italiani e privati. `disattivato` li toglie dalle scelte per fatture e progetti nuovi, senza toccare lo storico. Con fatture non si eliminano e la partita IVA non si cambia. `email` è l'indirizzo per le copie di cortesia: lo scrive il titolare, non si ricava dalla PEC |
| `conti` | Come farsi pagare: intestatario, IBAN, banca, BIC, PayPal, altro. Uno solo è predefinito |
| `fatture` | Fatture emesse e note di credito. `id` è `anno/numero`. `stato` `da_inviare` o `emessa`. `righe` è JSON. `nome` è l'etichetta privata del titolare, non va in fattura. `pagamento` è JSON con scadenza e conto come erano alla creazione: cambiare i conti non cambia le fatture già create |
| `fatture_ricevute` | Acquisti |
| `versamenti` | Righe di F24 pagati: codice, anno di riferimento, debito, credito |
| `dichiarazioni` | Righi presentati, uno per anno, per confronto. Li legge `dichiarazione.ts` dal PDF importato (copia del Cassetto fiscale o dell'intermediario con ricevuta) solo se i totali tornano. `presentata_il` decide: una più recente sostituisce, una più vecchia si archivia e basta, una bozza senza ricevuta non tocca i numeri. `integrativa` è vuoto se il PDF non lo dice |
| `noti` | Punti del controllo segnati con "Lo so già", con il motivo. Il testo è quello del punto, intero |
| `inps` | Estratto conto contributivo |
| `documenti` | File originali: impronta, tipo, anno, percorso |
| `progetti` | Nome unico, cliente, periodo, link, note, icona e colore da un elenco ammesso |
| `progetto_repo` | Repository del progetto: nome unico nel progetto, indirizzo di base |
| `preventivi`, `preventivo_voci` | Minuti per tariffa oppure prezzo fisso; stato `attivo`, `in_pausa`, `annullato`. Voci ordinate con minuti e spunta |
| `allegati` | File di un preventivo (`allegati.ts`): 25 MB l'uno, 200 in tutto, sempre scaricati e mai aperti come pagina. Non sono documenti fiscali. Spariscono con il preventivo o il progetto; entrano nell'esportazione completa, non in quella di un anno |
| `voce_issue` | Issue di una voce: repository più numero, oppure link intero se non è di un repository del progetto |
| `fattura_progetti` | Quota in centesimi di una fattura per progetto. Si cancella con la fattura o con il progetto |
| `invii`, `pec_visti` | Spedizioni PEC e messaggi già letti. `tipo` è `prova`, `fattura` o `copia`: ogni domanda sullo stato di una fattura deve filtrare `tipo = 'fattura'` |
| `promemoria` | Scadenze aggiunte a mano |
| `impostazioni` | Coppie chiave e valore JSON: `anagrafica`, `profilo`, `conferme`, `decisioni`, `progressivo_invio`, `pec_sdi`, `copia_cliente`, `note_ai` (le note fisse per Claude), `requisiti` (per anno: risposte del controllo di inizio anno, fatture confermate come non pagate, data) e altre. L'IBAN non sta più in `anagrafica` ma in `conti` |
| `utente`, `sessioni`, `passkey` | Accesso |
| `registro` | Chi ha fatto cosa: ogni modifica importante chiama `registra()` |

## Regole

- **Importi** in centesimi interi, **date** `AAAA-MM-GG`, calcolate a Roma e non in UTC.
- **Cassa.** Conta la data di incasso. Una fattura emessa senza data è "in attesa" e resta fuori dagli incassi, salvo negli anni in cui il titolare ha confermato tutti gli incassi (`conferme[anno].incasso_entro_giorni`). La regola è in `perMotore()` e va tenuta uguale nell'interfaccia (`cassa()` in `web/src/comuni.tsx`).
- **Bozze.** Le fatture `da_inviare` non arrivano mai al motore.
- **Conteggi.** `conferme[anno]` contiene il numero di fatture e note di credito letto dal titolare sul portale. Se non coincide, il motore blocca l'anno: è voluto, ha già scoperto una nota di credito mancante. L'anno appena chiuso si conferma a gennaio, dal controllo di inizio anno o dalla Home.

## Conti dei progetti

Tutto è calcolato in `progetti()` di `server/progetti.ts`, niente è salvato. Il motore fiscale non legge queste tabelle.

- **Valore** di un preventivo: prezzo fisso, oppure minuti per tariffa. I minuti sono la somma delle voci se almeno una li ha, altrimenti quelli scritti sul preventivo. Senza minuti o tariffa è "da stimare".
- **Fatturato**: somma delle quote delle fatture `emessa`, meno quelle delle note di credito. Le quote delle bozze stanno in `bozze_cent`.
- **Resto**: il fatturato copre i preventivi `attivo` dal più vecchio (data, poi `id`); resta quello che non è coperto. L'avanzo è `senza_preventivo_cent`.
- **Stato**, nell'ordine: "Da fatturare" se c'è resto; "Chiuso" se la data di fine è passata; "Da stimare"; "In pausa" se nessun preventivo è attivo; "In pari".
- Le quote di una fattura sono positive e insieme non superano il totale.
- Se cambia l'indirizzo di un repository le issue lo seguono. Un repository con issue collegate non si toglie. Un numero senza repository è un errore quando il progetto ne ha più di uno: non si indovina.
- Salvare un preventivo riscrive le sue voci: gli `id` delle voci cambiano.

## Importazione

`leggi.ts` riconosce il file, `confronta()` dice che cosa è nuovo, uguale o in conflitto, l'utente conferma, `salva()` scrive in una sola transazione. **Un conflitto non viene mai sovrascritto.** I lettori di PDF si fermano se le righe lette non danno il totale stampato. Tipi di file nuovi seguono lo stesso percorso.

Un file già presente, con la stessa impronta, non viene duplicato. Alla lettura l'impronta si ricontrolla: se non coincide il file è rovinato e va recuperato da una copia.

## Icone dei progetti

`progetto_immagini` tiene l'icona personale come PNG quadrato, massimo 512 px. Il browser la riduce a 256 px, quindi un SVG non arriva mai al server; il server controlla firma e misure. In `/api/stato` c'è solo l'inizio dell'impronta, usato per rinfrescare la cache; l'immagine si legge da `/api/progetti/:id/icona`. Senza immagine valgono `icona` e `colore`.
