/**
 * Controllo di inizio anno: si può stare nel forfetario nell'anno `anno`? Guarda l'anno prima, come gli articoli 232, 233 e 238 del testo unico.
 * Quello che il motore sa (compensi, fatture) lo prende dal risultato dell'anno prima; il resto lo risponde il titolare.
 */
export const RISPOSTE = {
  personale: { ammesse: ['no', 'si', 'non_so'], fuori: ['si'], regola: 'personale' },
  lavoro: { ammesse: ['no', 'entro', 'cessato', 'oltre', 'non_so'], fuori: ['oltre'], regola: 'lavoro_dipendente' },
  datore: { ammesse: ['no', 'eccezione', 'si', 'non_so'], fuori: ['si'], regola: 'datore_di_lavoro' },
  societa: { ammesse: ['no', 'si', 'non_so'], fuori: ['si'], regola: 'partecipazioni' },
  srl: { ammesse: ['no', 'si', 'non_so'], fuori: ['si'], regola: 'partecipazioni' },
  residenza: { ammesse: ['italia', 'ue', 'altro', 'non_so'], fuori: ['altro'], regola: 'residenza' },
  regimi: { ammesse: ['no', 'si', 'non_so'], fuori: ['si'], regola: 'regimi_speciali' },
  immobili: { ammesse: ['no', 'si', 'non_so'], fuori: ['si'], regola: 'immobili_e_mezzi' },
};
const ORDINE = ['fuori', 'manca', 'dubbio', 'iva', 'ok'];

/** `attesa`: fatture dell'anno prima senza incasso. `attesaConfermata`: quelle che il titolare ha detto di non aver ancora ricevuto. */
export function valutaRequisiti({ anno, parametri, precedente, profilo, risposte = {}, attesa = [], attesaConfermata = [] }) {
  if (!parametri?.requisiti) return { anno, esito: 'senza_regole', punti: {}, ridotta: null };
  if (precedente?.anno !== anno - 1) throw new Error(`Serve il risultato del ${anno - 1}.`);
  const ha = c => precedente.avvisi.some(a => a.codice === c), fermo = precedente.stato === 'BLOCCATO', punti = {};
  punti.documenti = ha('DOCUMENTI_NON_COINCIDONO') || ha('NUMERO_MANCANTE') || ha('NUMERO_DOPPIO') ? 'dubbio' : ha('DOCUMENTI_NON_CONFERMATI') ? 'manca' : fermo && !ha('SOGLIA_USCITA_IMMEDIATA') ? 'dubbio' : 'ok';
  punti.incassi = attesa.every(id => attesaConfermata.includes(id)) ? 'ok' : 'manca';
  punti.compensi = ha('SOGLIA_USCITA_IMMEDIATA') ? 'fuori' : fermo ? 'dubbio' : precedente.regime.esce_anno_dopo ? 'fuori' : precedente.regime.iva_anno_dopo ? 'iva' : 'ok';
  for (const [k, d] of Object.entries(RISPOSTE)) { const r = risposte[k]; punti[k] = !d.ammesse.includes(r) ? 'manca' : r === 'non_so' ? 'dubbio' : d.fuori.includes(r) ? 'fuori' : 'ok'; }
  const fine = +profilo.inizio_attivita.slice(0, 4) + parametri.forfetario.anni_aliquota_ridotta.valore;
  return { anno, esito: ORDINE.find(e => Object.values(punti).includes(e)), punti, ridotta: profilo.nuova_attivita ? anno < fine : null };
}
