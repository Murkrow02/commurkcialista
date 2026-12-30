/**
 * Cosa scrivere nella dichiarazione, rigo per rigo e nell'ordine del modello. Condiviso con le pagine: nessuna dipendenza.
 * Gli importi arrivano tutti dal motore: qui ci sono solo ordine, nomi e parole semplici.
 * Fonti: istruzioni Redditi PF 2026, fascicolo 3 (LM, da riga 2874; RS, da riga 4720) e fascicolo 2 (RR, da riga 3016) in `sistema/norme/testo`.
 */
export type Tipo = 'scrivi' | 'risulta' | 'tu'; // da copiare, conseguenza di altri righi, da decidere o sapere tu
export type RigoGuida = { rigo: string; nome: string; valore: string | number; tipo: Tipo; come: string; nota?: string; inviato?: number };
export type Sezione = { titolo: string; dove: string; righi: RigoGuida[] };
type Dati = { anno: number; calcolo: any; profilo: any; inviata?: Record<string, number> | null; precedente?: Record<string, number> | null };

/** Lettere di RR5 colonna 14 nel modello 2026 (redditi 2025). Cambiano con il modello: per gli altri anni si indica solo la percentuale. */
const LETTERE: Record<number, Record<number, string>> = { 2025: { 2400: 'A', 2607: 'C' } };
const intero = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, '.'), perc = (bp: number) => `${String(bp / 100).replace('.', ',')}%`;

export function guida({ anno, calcolo, profilo, inviata, precedente }: Dati): Sezione[] {
  const r = calcolo.righi as Record<string, number>; if (calcolo.stato === 'BLOCCATO') return [];
  const S = calcolo.spiegazioni, imposta = calcolo.regime.aliquota_bp as number, ridotta = S.LM39.valori.aliquota_bp === 500, inps = S.RR5_15.valori.aliquota_bp as number, coeff = calcolo.regime.coefficiente_bp as number, prima = anno - 1;
  const riga = (chiave: string, nome: string, tipo: Tipo, come: string, nota?: string): RigoGuida[] => {
    if (!(chiave in r)) return []; const [n, c] = chiave.split('_');
    return [{ rigo: c ? `${n}, colonna ${c}` : n!, nome, valore: r[chiave]!, tipo, come, ...(nota ? { nota } : {}), ...(inviata && chiave in inviata ? { inviato: inviata[chiave]! } : {}) }];
  };
  const testo = (rigo: string, nome: string, valore: string, tipo: Tipo, come: string): RigoGuida => ({ rigo, nome, valore, tipo, come });
  /** Il credito va riportato come dichiarato l'anno prima: se il motore ne calcola un altro, si dice. */
  const riporto = (dichiarato: number | undefined, mio: number) => dichiarato !== undefined && dichiarato !== mio ? `Nella dichiarazione del ${prima} c’è ${intero(dichiarato)} €, il mio conto dà ${intero(mio)} €. Le istruzioni chiedono la cifra dichiarata: decidi quale usare prima di inviare.` : undefined;
  const inizio = +String(profilo.inizio_attivita).slice(0, 4) === anno ? String(profilo.inizio_attivita).slice(5, 7) : '01', lettera = LETTERE[anno]?.[inps], ateco = (c: string) => c.replace(/^(\d\d)(\d\d)(\d\d)$/, '$1.$2.$3');
  return [
    { titolo: 'Quadro LM: requisiti', dove: 'Sezione del regime forfetario', righi: [
      testo('LM21, colonna 1', 'Hai i requisiti del regime', 'Barra', 'tu', 'Con questa casella dichiari di rispettare i limiti del forfetario. Barrala solo se è vero.'),
      testo('LM21, colonna 2', 'Nessuna causa di esclusione', 'Barra', 'tu', 'Per esempio: non controlli una società che fa lo stesso lavoro e non fatturi soprattutto a chi è, o è stato da poco, il tuo datore di lavoro.'),
      testo('LM21, colonna 3', 'Nuova attività', ridotta ? 'Barra' : 'Lascia vuota', 'tu', ridotta ? 'Serve per pagare il 5%. Vale nell’anno di inizio e nei quattro successivi, se hai i requisiti.' : `La tua imposta è al ${perc(imposta)}: la casella serve solo per il 5%.`),
      testo('LM21, colonna 4', 'Codice ATECO 2025', profilo.ateco_2025 ? ateco(profilo.ateco_2025) : 'Il tuo codice', 'scrivi', profilo.ateco_2025 ? 'È il codice nuovo della tua attività.' : 'Lo trovi nel Cassetto fiscale, tra i dati della partita IVA. È diverso da quello del 2007.'),
      testo('Casella “Autonomo”', 'Tipo di attività', 'Barra', 'scrivi', 'Sei un professionista con la gestione separata INPS, non un’impresa.')] },
    { titolo: 'Quadro LM: guadagno e imposta', dove: 'Sezione del regime forfetario', righi: [
      testo('LM22, colonna 1', 'Codice ATECO 2007', ateco(String(profilo.ateco_2007)), 'scrivi', 'Qui serve ancora il codice vecchio: da lui dipende la percentuale di guadagno.'),
      testo('LM22, colonna 2', 'Percentuale di guadagno', perc(coeff), 'scrivi', 'La fissa la legge per il tuo codice. Il resto conta come spese.'),
      ...riga('LM22_3', 'Incassi dell’anno', 'scrivi', `Quello che ti hanno pagato nel ${anno}, meno le note di credito. Conta il giorno dell’incasso, non quello della fattura.`),
      ...riga('LM22_5', 'Guadagno', 'risulta', `Il ${perc(coeff)} degli incassi.`),
      testo('LM22, colonna 6', 'Forma dell’attività', '2', 'scrivi', '2 vuol dire lavoro autonomo.'),
      { ...riga('LM34_3', 'Guadagno per la gestione separata', 'risulta', 'Uguale al guadagno di LM22: sei iscritto alla gestione separata.')[0]!, rigo: 'LM34, colonna 2', inviato: undefined },
      ...riga('LM34_3', 'Guadagno totale', 'risulta', 'Uguale alla colonna 2.'),
      ...riga('LM35_1', 'Contributi INPS versati', 'scrivi', `Quelli pagati nel ${anno} con F24, di qualunque anno siano${S.LM35_1.valori.compensati_sottratti_cent ? ', meno il credito INPS che hai usato per pagare' : ''}. Controllalo bene: riduce l’imposta.`),
      ...riga('LM35_2', 'Contributi che si possono togliere', 'risulta', 'Al massimo quanto il guadagno.'),
      ...riga('LM36', 'Guadagno meno contributi', 'risulta', 'LM34 colonna 3 meno LM35 colonna 2.'),
      ...riga('LM38', 'Importo su cui paghi l’imposta', 'risulta', 'Uguale a LM36, se non hai perdite di anni prima.'),
      ...riga('LM39', 'Imposta', 'risulta', `Il ${perc(imposta)} di LM38.`),
      ...riga('LM42', 'Imposta dopo le detrazioni', 'risulta', 'Uguale a LM39, se non hai crediti in LM40 o ritenute in LM41.'),
      ...riga('LM43', `Credito d’imposta del ${prima}`, 'scrivi', `Il credito rimasto nella dichiarazione del ${prima}, rigo RX31 colonna 5.`, riporto(precedente?.RX31_5, r.LM43!)),
      ...riga('LM44', 'Parte di quel credito già usata', 'scrivi', 'Quanto ne hai usato negli F24. È compreso in LM43, non si somma.'),
      ...riga('LM45_2', 'Anticipi dell’imposta già pagati', 'scrivi', `Gli F24 con codice 1790 e 1791 per il ${anno}, senza maggiorazioni o interessi.`),
      ...riga('LM46', 'Imposta ancora da pagare', 'risulta', 'LM42 − LM43 + LM44 − LM45, se resta qualcosa da pagare.'),
      ...riga('LM47', 'Imposta a credito', 'risulta', 'Lo stesso conto, se hai pagato più del dovuto.'),
      ...(r.LM49 ? riga('LM49', 'Contributi oltre il guadagno', 'risulta', 'Se hai altri redditi puoi toglierli da quelli, nel rigo RP21.') : [])] },
    { titolo: 'Quadro RR: contributi INPS', dove: 'Sezione II, gestione separata', righi: [
      testo('RR5, colonna 1', 'Tipo di reddito', '1', 'scrivi', '1 vuol dire lavoro autonomo con partita IVA.'),
      { ...riga('LM34_3', 'Guadagno', 'scrivi', 'Quello di LM34 colonna 2. Qui i contributi non si tolgono.')[0]!, rigo: 'RR5, colonna 2', inviato: undefined },
      ...riga('RR5_11', 'Importo su cui paghi i contributi', 'scrivi', 'Uguale alla colonna 2, fino al massimo fissato dalla legge.'),
      testo('RR5, colonne 12 e 13', 'Dal mese, al mese', `${inizio} e 12`, 'scrivi', inizio === '01' ? 'Tutto l’anno.' : `Dal mese in cui hai iniziato. Se hai chiuso l’attività nel ${anno}, metti il mese di chiusura.`),
      testo('RR5, colonna 14', 'Aliquota', lettera ? `${lettera} (${perc(inps)})` : perc(inps), 'scrivi', lettera ? 'La lettera indica la percentuale.' : `Scegli la lettera che nel modello corrisponde al ${perc(inps)}.`),
      ...riga('RR5_15', 'Contributi dovuti', 'risulta', `Il ${perc(inps)} della colonna 11.`),
      ...riga('RR5_16', 'Anticipi già pagati', 'scrivi', `Gli acconti INPS versati con F24 per il ${anno}.`),
      ...riga('RR6_1', 'Totale contributi dovuti', 'risulta', 'Uguale a RR5 colonna 15.'), ...riga('RR6_2', 'Totale anticipi', 'risulta', 'Uguale a RR5 colonna 16.'),
      ...riga('RR7', 'Contributi ancora da pagare', 'risulta', 'RR6 colonna 1 meno colonna 2, se resta qualcosa da pagare.'),
      ...riga('RR8_1', 'Contributi a credito', 'risulta', 'Lo stesso conto, se hai pagato più del dovuto.'),
      ...riga('RR8_2', 'Credito da usare in F24', 'tu', 'Decidi tu: qui se vuoi usarlo per pagare altro.'), ...riga('RR8_3', 'Credito da chiedere indietro', 'tu', 'In alternativa alla colonna 2. Serve anche una domanda all’INPS.'),
      ...riga('RR8_4', `Credito del ${prima} chiesto indietro`, 'scrivi', 'Zero se non hai fatto domanda all’INPS.'), ...riga('RR8_5', `Credito del ${prima} usato in F24`, 'scrivi', 'Quanto ne hai già usato.'),
      ...riga('RR12_1', 'Riepilogo: dovuti', 'risulta', 'Uguale a RR5 colonna 15.'), ...riga('RR12_2', 'Riepilogo: da pagare', 'risulta', 'Uguale a RR7.'), ...riga('RR12_3', 'Riepilogo: a credito', 'risulta', 'Uguale a RR8 colonna 1.'), ...riga('RR12_4', 'Riepilogo: da usare in F24', 'risulta', 'Uguale a RR8 colonna 2.'), ...riga('RR12_5', 'Riepilogo: da chiedere indietro', 'risulta', 'Uguale a RR8 colonna 3.'),
      ...riga('RR12_6', `Credito INPS del ${prima}`, 'scrivi', `Rigo RR8 colonna 2 della dichiarazione del ${prima}.`, riporto(precedente?.RR8_1, r.RR12_6 ?? 0)),
      ...riga('RR12_7', 'Parte chiesta indietro', 'scrivi', 'Zero se non hai fatto domanda all’INPS.'), ...riga('RR12_8', 'Parte già usata in F24', 'scrivi', 'Quanto ne hai usato fino al giorno in cui invii.')] },
    { titolo: 'Quadro RX: crediti', dove: 'Rigo RX31, imposta sostitutiva', righi: [
      ...riga('RX31_1', 'Imposta da pagare', 'risulta', 'Uguale a LM46.'), ...riga('RX31_2', 'Imposta a credito', 'risulta', 'Uguale a LM47.'),
      ...riga('RX31_3', 'Saldo pagato in più', 'scrivi', 'Solo se hai già pagato un saldo più alto di LM46.'), ...riga('RX31_4', 'Credito da chiedere indietro', 'tu', 'Decidi tu. Quello che scrivi qui non lo puoi usare in F24.'),
      ...riga('RX31_5', 'Credito da usare', 'tu', 'Quello che resta. Lo usi negli F24 o lo ritrovi l’anno dopo.')] },
    { titolo: 'Quadro RS: informazioni', dove: 'Prospetto del regime forfetario', righi: [
      testo('RS371, RS372, RS373', 'Persone che hai pagato', 'Lo sai tu', 'tu', 'Se hai pagato altri professionisti senza trattenere la ritenuta: codice fiscale e importo, un rigo per ciascuno. Altrimenti lascia vuoto.'),
      testo('RS381', 'Consumi', 'Lo sai tu', 'tu', `Quanto hai speso nel ${anno} per il lavoro in telefono, elettricità e carburante. Non cambia le tasse, ma va indicato.`)] },
  ];
}
/** Cose che il gestionale non può conoscere e che possono andare nella stessa dichiarazione. */
export const FUORI = ['Altri redditi: stipendi, prestazioni occasionali, affitti, investimenti.', 'Case o terreni di tua proprietà.', 'Conti, carte, investimenti o criptovalute all’estero, anche se aperti con un’app (quadro RW).', 'Spese da detrarre: con il solo forfetario di solito non danno vantaggi, con altri redditi sì.', 'I tuoi dati, la residenza, i familiari a carico e le scelte dell’otto, cinque e due per mille.'];
