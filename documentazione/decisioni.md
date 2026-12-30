# Decisioni

Scelte già prese dal titolare. Non riproporre le alternative senza un fatto nuovo.

| Decisione | Perché |
|---|---|
| Motore proprio, per controllare ogni numero | Un riscontro indipendente trova gli errori prima che costino. Provato alla cieca su anni già dichiarati |
| Motore senza IA e senza rete | Risultati ripetibili e verificabili. L'agente serve solo per norme e doppio controllo |
| Il motore blocca invece di stimare | Un documento mancante, per esempio una nota di credito, fa ipotizzare imposte non dovute |
| Fatture via PEC diretta a SdI | Nessun canone e nessun intermediario con i dati |
| Sempre una conferma prima dell'invio | Una fattura accettata non si annulla |
| Copia di cortesia dalla PEC già collegata | Il titolare non vuole una seconda casella. Il cliente vede una busta PEC: accettato |
| La copia parte solo dopo l'esito di SdI | Il cliente non deve ricevere la copia di una fattura poi scartata |
| Incassi scritti a mano | Nessun collegamento bancario: non riproporlo |
| Server personale raggiungibile solo da VPN | Dati privati, un solo utente |
| **Archivio non cifrato** | La cifratura c'era ed è stata tolta: perdere la chiave è un rischio più grande della lettura su un server privato. La password serve solo per entrare |
| Repository pubblico, con cronologia nuova | Altri possono usarlo. Dati veri solo in cartelle escluse da Git, mai in test o schermate |
| Copia dei file con nomi leggibili | I documenti si aprono anche senza l'applicazione |
| TypeScript eseguito da Node, SQLite, nessun framework pesante | Un utente solo, poche parti da aggiornare |
| Progetti: elenco a schede, pagina a cruscotto, preventivi con voci, progetto scelto nella fattura | Scelti dal titolare tra varianti provate dal vivo. Niente ore lavorate, tecnologie o riunioni |
| Le fatture coprono i preventivi dal più vecchio | Le fatture sono acconti, non corrispondono a un singolo preventivo |
| Più repository GitLab per progetto, ognuno con un nome | Un progetto può avere app e backend separati. Solo collegamenti, nessun token |
| Conservazione a norma con il servizio gratuito dell'Agenzia | Serve l'adesione sul portale. L'archivio del gestionale è una copia di lavoro, non la conservazione legale |

## Scelte fiscali

Regole, fonti e punti interpretativi sono in `sistema/NOTE.md`. Chi le cambia deve citare la fonte, aggiungere un test e chiedere conferma.
