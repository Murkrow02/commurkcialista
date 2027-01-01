# Fatture e invio PEC

## Vita di una fattura

1. **Creata**: `creaFattura()` genera l'XML FPR12, lo salva tra i documenti, stato `da_inviare`. Non entra nei conti e si può eliminare.
2. **Inviata**: via PEC con conferma, oppure caricata a mano sul portale e segnata come inviata.
3. **Emessa**: solo con la ricevuta del Sistema di Interscambio (SdI), o con la conferma manuale.
4. **Incassata**: il titolare scrive la data. Da qui conta per le imposte.

Il nome del file ha un progressivo (`progressivo_invio`) che non si riusa mai: SdI rifiuta un nome già visto. Il numero della fattura invece si riusa se quella precedente è stata scartata o mai inviata.

## Storno con nota di credito

Una fattura emessa non si modifica: si storna. Da "Storna", nel dettaglio della fattura, `creaStorno()` genera un XML di tipo TD04 che poi segue la stessa strada di una fattura: `da_inviare`, invio via PEC, ricevuta, `emessa`. Una bozza o una fattura scartata invece si elimina.

- **Numero**: serie propria, `NC1`, `NC2`... per anno. SdI vuole almeno una cifra.
- **Importi positivi**: il segno lo dà il tipo TD04.
- **Fattura citata** in `DatiFattureCollegate` con numero e data, presi dal file originale se c'è. La nota non può avere una data precedente, altrimenti SdI la scarta (00418).
- **Limiti**: mai più di quello che resta, contando anche le note non ancora inviate. Per errori e accordi c'è un anno dalla data della fattura, per un contratto annullato o uno sconto previsto no.
- **Bollo**: 2 € sopra 77,47 €, come per la fattura. Quello della fattura resta dovuto.
- **Incassi**: se la fattura non è pagata, lo storno riduce quanto si riceverà. Se è già pagata, riduce gli incassi dal giorno del rimborso ("Soldi restituiti il") o, se manca, dalla data della nota. Il rimborso lo fa il titolare.
- **Progetti**: lo storno si divide come la fattura; con l'ultimo il totale torna esatto.
- **Una nota non si storna**: per annullarla serve una nuova fattura.

## Legge citata nei file

`normaForfetario()` sceglie in base alla data del documento: fino al 2026 legge 190/2014, dal 2027 articoli 232-243 del D.Lgs. 117/2026, come nelle specifiche 1.10. Le note citano anche l'articolo 92 del D.Lgs. 10/2026 (prima articolo 26 del DPR 633/1972).

## Stati di un invio (`invii.stato`)

| Stato | Significato |
|---|---|
| `in_corso` | Scritto prima di contattare il server di posta |
| `errore` | Sicuramente non partita: si può riprovare |
| `incerta` | Collegamento caduto a metà: rinvio bloccato |
| `spedita`, `accettata`, `consegnata` | Passaggi del gestore PEC. **Non provano l'emissione** |
| `recapitata` (RC) | SdI l'ha consegnata: emessa |
| `non_recapitata` (MC) | Emessa, ma il cliente va avvisato |
| `scartata` (NS) | Mai emessa: si elimina e si ricrea entro 5 giorni |

Regole da non rompere:

- Lo stato si scrive **prima** di spedire. Allo spegnimento a metà, `in_corso` diventa `incerta` al riavvio.
- Nel dubbio non si rinvia: una fattura doppia è peggio di una in ritardo. `maiPartito()` elenca i soli errori certi.
- Il primo invio va a `sdi01@pec.fatturapa.it`; la risposta assegna l'indirizzo per i successivi, salvato in `pec_sdi`. Finché non arriva, parte una sola fattura.
- Una ricevuta vale solo se arriva in una busta certificata, da un mittente `sdiNN@pec.fatturapa.it`, con il nome del nostro file.
- La busta va letta con `ignoreEmbedded: true`, altrimenti la libreria apre il messaggio interno e si perde il mittente vero.
- La posta si legge senza segnare o cancellare messaggi.
- La firma digitale non serve tra privati.

## Copia di cortesia

Un PDF per il cliente, con gli estremi di pagamento. Non ha valore fiscale e lo dice in evidenza. Si scarica dalla bozza e da ogni fattura, oppure si manda dalla stessa casella PEC.

- **Contenuto**: scadenza, IBAN e diciture vengono dall'XML o da `fatture.pagamento`, non dai conti attuali. PayPal e gli altri modi compaiono solo qui, mai nell'XML. Una fattura già incassata non riporta gli estremi.
- **Aspetto**: foglio bianco, pagamento e note in fondo. Con tante righe continua su altre pagine e il blocco finale non si spezza.
- **Caratteri**: Onest, in `server/caratteri/`, licenza OFL. I due file fissi vengono da `@fontsource-variable/onest` (pesi 400 e 620, latino e latino esteso uniti), perché pdfkit non sa incorporare i pesi di un carattere variabile. `perPdf()` toglie l'accento alle altre lettere o le sostituisce con "?".
- **Con l'invio a SdI**: la richiesta si salva insieme all'invio (`in_attesa`) e parte solo dopo RC o MC. Con NS o un errore certo diventa `annullata`. Dopo MC il testo aggiunge dove trovare l'originale.
- **Una volta sola**: il passaggio da `in_attesa` a `in_corso` avviene prima di spedire. Rileggere la posta o riavviare non ne manda un'altra; un invio incerto non si ripete da solo.
- **A mano**: per una fattura emessa, subito dopo la conferma. Per rimandarla serve una seconda conferma esplicita.
- **Ricevute**: verso una email normale arriva solo l'accettazione, quindi `accettata` è lo stato finale normale ("Copia spedita al cliente") e la posta non resta sotto controllo per la consegna. Il cliente riceve una busta PEC con il messaggio dentro.
- **Mai effetti sulla fattura**: le copie non contano per `libera()`, `aperti()`, numerazione, primo invio o stato.
- Un solo destinatario, controllato da `indirizzo()`. L'oggetto contiene solo tipo, numero e anno.

## Password

In un file separato (`FILE_PEC`), in chiaro e leggibile solo dal proprietario. Mai in database, backup, esportazioni, log o risposte dell'API. Con la verifica in due passaggi Aruba richiede una "password per programmi di posta", che dura 6 mesi: il gestionale crea un promemoria.

Un archivio creato con `npm run demo` ha l'impostazione `demo`: lì la PEC non si collega e non si usa, anche se sul computer c'è il file con la password.

## Fonti

Specifiche tecniche di SdI, 1.8.4 fino al 10 gennaio 2027 e 1.8.5 dall'11 gennaio 2027. Allegato A, versione 1.9.1 fino al 10 gennaio 2027 e 1.10 dopo, per il file, i nomi e il contenuto delle ricevute. Fattura e nota sono state validate il 1° gennaio 2027 con gli schemi 1.2.3 e 1.2.4: tra i due cambia solo il nuovo regime RF21, che qui non serve. Si scaricano dal sito dell'Agenzia delle Entrate. Dopo una modifica all'XML, validarlo con lo schema XSD ufficiale.
