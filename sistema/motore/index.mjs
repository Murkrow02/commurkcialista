import { calcolaAnno } from './anno.mjs';
import { riconciliaF24 } from './riconcilia.mjs';

export { calcolaAnno, riconciliaF24 };
export { RISPOSTE, valutaRequisiti } from './requisiti.mjs';

/** Segnala i righi della dichiarazione presentata diversi dal calcolo. I crediti che ne derivano dipendono dall'integrativa. */
function confrontaDichiarato(r, conferme, prima) {
  const diversi = Object.entries(conferme[r.anno]?.dichiarato ?? {}).filter(([k, v]) => r.righi[k] !== v);
  for (const [k, v] of diversi) r.avvisi.push({ codice: 'DICHIARATO_DIVERSO', gravita: 'attenzione', messaggio: `${k} del ${r.anno}: dichiarato ${v}, calcolato ${r.righi[k] ?? 'assente'}.`, importo_cent: Number.isInteger(r.righi[k]) ? (r.righi[k] - v) * 100 : null, azione: 'Controllare la causa e valutare una dichiarazione integrativa.' });
  const sospeso = prima[r.anno - 1]?.avvisi.some(a => a.codice === 'DICHIARATO_DIVERSO' || a.codice === 'CREDITI_DA_INTEGRATIVA');
  if (!sospeso) return;
  r.stato = 'PROVVISORIO';
  // Dichiarazione già corretta: se i crediti presentati coprono quelli calcolati, questi si possono usare. Oltre, no.
  const d = conferme[r.anno - 1]?.dichiarato ?? {}, c = prima[r.anno - 1].righi;
  if (Number.isInteger(d.RX31_5) && Number.isInteger(d.RR8_1) && d.RX31_5 >= c.RX31_5 && d.RR8_1 >= c.RR8_1) {
    for (const [nome, k] of [['d’imposta', 'RX31_5'], ['INPS', 'RR8_1']]) if (d[k] > c[k]) r.avvisi.push({ codice: 'CREDITO_DICHIARATO_MAGGIORE', gravita: 'attenzione', messaggio: `Credito ${nome} ${r.anno - 1}: dichiarati ${d[k]} €, calcolati ${c[k]} €.`, importo_cent: (d[k] - c[k]) * 100, azione: `In F24 usare al massimo ${c[k]} €.` });
    return;
  }
  r.avvisi.push({ codice: 'CREDITI_DA_INTEGRATIVA', gravita: 'attenzione', messaggio: `I crediti riportati nel ${r.anno} seguono il calcolo corretto, non la dichiarazione presentata per il ${r.anno - 1}.`, importo_cent: null, azione: 'Non usare la differenza finché la dichiarazione non è stata corretta.' });
}

/**
 * Concatena gli anni in ordine. `parametri` è { anno: contenuto di parametri/<anno>.json }.
 * `precedente` serve solo se il primo anno chiesto non è quello di inizio attività.
 */
export function calcolaStorico({ anni, oggi, profilo, fatture, versamenti, parametri, precedente = null, decisioni = {}, conferme = {} }) {
  const risultati = {}; let prec = precedente;
  for (const anno of [...anni].sort((a, b) => a - b)) {
    prec = calcolaAnno({ anno, oggi, profilo, fatture, versamenti, precedente: prec, parametri: parametri[anno] ?? null, parametriSuccessivi: parametri[anno + 1] ?? null, decisioni, conferme });
    if (prec.stato !== 'BLOCCATO') confrontaDichiarato(prec, conferme, risultati);
    risultati[anno] = prec;
  }
  const stati = Object.values(risultati).map(r => r.stato);
  const stato = ['BLOCCATO', 'PROVVISORIO'].find(s => stati.includes(s)) ?? 'DEFINITIVO';
  const riconciliazione = Array.isArray(versamenti) ? riconciliaF24({ risultati, versamenti, parametri, oggi }) : { righe: [], avvisi: [] };
  return { stato, oggi, anni: risultati, riconciliazione };
}
