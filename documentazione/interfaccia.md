# Interfaccia

React 19 e Vite, un solo foglio di stile (`web/src/stile.css`), icone `lucide-react`, carattere Onest incluso nel pacchetto. Nessuna libreria di componenti.

## Aspetto scelto dal titolare

Calmo, molto arrotondato, sfondo quasi bianco, accento verde acqua, effetto vetro, solo tema chiaro. Menu in alto; sul telefono barra in basso con sole icone grandi: quattro pagine e i tre puntini, che aprono le altre (`ALTRE` in `main.tsx`). Otto icone in fila erano troppo piccole. Niente onde o decorazioni. La prima versione, densa e da gestionale classico, è stata bocciata: non tornarci.

## Testi

- Italiano semplice, frasi corte, si dà del tu. Niente gergo fiscale se esiste una parola comune.
- Un pulsante dice cosa succede: "Invia adesso", non "Conferma".
- Un errore dice che cosa è successo e cosa fare.
- Il dettaglio tecnico sta un clic più in là.

## Menu e ricerca

L'indirizzo dopo `#` è `vista/argomento`: `progetti/3`, `progetti/3/7` (preventivo aperto), `fatture/2025/1`, `fatture/cliente/Nome`. La vista riceve l'argomento in `p.arg`. Il menu mostra i nomi da 1041 px in su, sotto solo le icone.

La ricerca (⌘K, Ctrl K o la barra in Home e Progetti) lavora sui dati già caricati: progetti, preventivi con voci e issue, repository, fatture, clienti.

Le icone dei progetti sono nomi dell'elenco `ICONE` in `server/issue.ts`, disegnati da `DISEGNI` in `web/src/progetti.tsx`. Il nome del progetto è sempre scritto accanto.

Le note di progetti e preventivi passano da `Testo` (`markdown.tsx`), che crea elementi React da un Markdown minimo: mai `dangerouslySetInnerHTML`. I preventivi si scrivono con `EditorMarkdown`: CodeMirror (`editor.ts`), caricato solo all'apertura; se non arriva resta un `textarea`. Il testo salvato è quello scritto, senza riformattazioni, così resta compatibile con Obsidian.

## Regole

- In un `Dialogo` il campo da attivare all'apertura ha `data-primo`: `autoFocus` non funziona, il dialogo è ancora chiuso quando React lo applica.

- Una fattura con una sola riga si crea senza passaggi in più; le righe aggiuntive sono facoltative.
- Azioni irreversibili: finestra di conferma con importo e destinatario.
- `fai()` in `main.tsx` esegue un'azione, ricarica lo stato e mostra l'esito. Usarla per ogni modifica.
- Icona senza testo: serve `aria-label`. Il colore non è mai l'unico segnale.
- Nessuno scorrimento orizzontale a 360 px.

## App installata

- In cache vanno solo i file con impronta e la pagina "Non raggiungibile". **Mai** `/api/`, documenti, esportazioni o HTML, e nessun invio in differita: una fattura non deve partire da sola.
- Aree sicure del telefono: variabili `--su`, `--giu`, `--sx`, `--dx` in `stile.css`. Ogni elemento fisso nuovo deve usarle.
- "Installa sul telefono" sta in Impostazioni (`installa.tsx`) e sparisce nell'app installata.

## Provare

`npm run build` cambia subito `web/dist`, che il server legge dal vivo: dopo una modifica alle rotte, riavviare anche il server. Per le prove usare una copia dell'archivio e un'altra porta, con `ARCHIVIO`, `PORTA` e `ORIGINE`, e una PEC finta: `crea()` accetta un oggetto `Pec` con la rete sostituita, come nei test.

## Fatture per progetto

L'elenco si filtra per progetto con `ScegliProgetto`, un menu nostro con icone e ricerca, non il `select` del browser; lo stesso si usa dentro la fattura (`#fatture/progetto/<id>`, oppure `nessuno`). Con un progetto scelto si vedono tutti gli anni e il totale somma solo la quota di quel progetto. L'icona del progetto occupa la prima colonna per tutta l'altezza della riga; il nome, con il link, ha una colonna sua. Sul telefono il nome va sotto la fattura e l'incasso sotto il prezzo.

## Scadenze

In testa alla Home, sotto il prossimo pagamento, c'è il prossimo appuntamento in calendario che non è un pagamento: promemoria, invio o file da scaricare. Se non ce n'è nessuno la riga non compare.

`server/spiega.ts` traduce le descrizioni del motore in parole semplici: titolo, cos'è, cosa fare. Una voce nuova nel motore va aggiunta lì. La pagina separa pagamenti e invii, file utili solo ai controlli e note del titolare. Se mancano i parametri dell'anno dopo, dice che le tasse di giugno ci saranno ma senza inventare date o importi.

## Dichiarazione

`guida.tsx`, indirizzo `#dichiarazione/<anno>`: non sta nel menu (`DENTRO` in `main.tsx`), si apre da Scadenze. Mostra ogni rigo dei quadri LM, RR, RX e RS con il valore da scrivere e una frase semplice. Non compila e non invia: l'Agenzia accetta solo la precompilata online o un file tecnico. Per un anno già inviato mostra accanto il valore letto dal PDF. Quando esce il modello nuovo vanno riletti ordine dei righi, righi nuovi e `LETTERE` in `server/guida.ts`: finché i parametri non hanno `istruzioni_definitive`, la pagina dice di non copiare ancora.

## Controllo di inizio anno

`requisiti.tsx`, indirizzo `#requisiti`: si apre da "Da fare" in Home finché l'esito non è a posto, e sempre da Scadenze. Chiede i conteggi del portale, conferma le fatture non pagate e fa otto domande sull'anno prima. L'esito non si salva: si ricalcola da risposte, fatture e regole, quindi cambia se cambia una fattura. "Non lo so" è una risposta ammessa e lascia l'esito aperto. Manca nel primo anno di attività. Gli importi nelle domande arrivano dai parametri, mai dal testo.

## Claude (✨)

`aiuto.tsx`. Pulsante "Chiedi" su ogni pagina, "Spiegami" sulle scadenze, "Chiedi a Claude" nei preventivi, "Controlla tutto" in Home. Compaiono solo se esiste `/segreti/agenti.json`. Claude propone e non modifica nulla. "Vedi cosa parte" mostra il testo esatto già ripulito; per un preventivo, che ha note libere, si apre da solo prima del primo invio. Lo stato di "Controlla tutto" arriva dal server (`aiuto.parti`): in Home si vede mentre gira, anche a finestra chiusa o pagina ricaricata, e alla fine compare un avviso. Riavviare il server interrompe un controllo in corso. Le conversazioni restano finché non si ricarica la pagina.

Le ore di un preventivo si mostrano anche in giorni da 8 ore.

## Impostazioni

Dati del titolare, clienti, conti, passkey, PEC e installazione. Finché mancano i dati del titolare la Home mostra solo quel modulo (`profilo.tsx`): senza, il motore non può calcolare. L'indirizzo è rimasto `#accesso`. Clienti e conti si aggiungono anche dalla nuova fattura: quei moduli escono con un portale e fermano l'invio, perché un form non può stare dentro un altro.
