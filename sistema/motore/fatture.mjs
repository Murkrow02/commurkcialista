import { annoDi, dataValida, ultimaData, somma, euro, giorniTra } from './util.mjs';

/**
 * Movimenti di cassa: un elemento per ogni fattura incassata e per ogni nota di credito che riduce i compensi.
 * Una fattura `in_attesa` non è ancora stata pagata: non entra nella cassa, e nemmeno le sue note di credito.
 * Senza data di incasso, negli altri casi, si ipotizza l'incasso nel giorno di emissione (ipotesi: true).
 * Una nota di credito vale dalla più tarda tra la sua data e l'incasso della fattura stornata:
 * prima dell'incasso riduce quanto si riceverà, dopo è una restituzione.
 */
export function movimenti(fatture, oggi) {
  const mov = [], problemi = [], perId = new Map();
  for (const f of fatture) {
    if (!dataValida(f.data) || !Number.isSafeInteger(f.importo_cent) || f.importo_cent < 0 || (f.data_incasso !== null && f.data_incasso !== undefined && !dataValida(f.data_incasso))
      || !['fattura', 'nota_credito'].includes(f.tipo)) { problemi.push({ tipo: 'non_valida', f }); continue; }
    if (f.tipo === 'fattura' && !perId.has(f.id)) perId.set(f.id, f);
  }
  const stornato = new Map();
  for (const f of fatture) {
    if (problemi.some(p => p.tipo === 'non_valida' && p.f === f)) continue;
    const ipotesi = !f.data_incasso;
    if (f.tipo === 'fattura') {
      if (f.in_attesa && !f.data_incasso) continue;
      const data = f.data_incasso ?? f.data;
      if (data > oggi) { if (f.data_incasso) problemi.push({ tipo: 'incasso_futuro', f }); continue; }
      mov.push({ id: f.id, data, importo: f.importo_cent, ipotesi, emissione: f.data });
      continue;
    }
    const madre = f.storna ? perId.get(f.storna) : null;
    if (!madre) { if (f.data <= oggi) problemi.push({ tipo: 'nc_senza_fattura', f }); continue; }
    const gia = stornato.get(madre.id) ?? 0;
    if (gia + f.importo_cent > madre.importo_cent) problemi.push({ tipo: 'nc_eccedente', f, madre });
    stornato.set(madre.id, gia + f.importo_cent);
    if (madre.in_attesa && !madre.data_incasso) continue;
    const incassoMadre = madre.data_incasso ?? madre.data;
    const data = f.data_incasso ?? ultimaData(f.data, incassoMadre);
    if (data > oggi) continue;
    if (annoDi(data) !== annoDi(incassoMadre) && !madre.data_incasso) problemi.push({ tipo: 'nc_altro_anno', f, madre });
    mov.push({ id: f.id, data, importo: -f.importo_cent, ipotesi: ipotesi && !madre.data_incasso, emissione: f.data, storna: madre.id });
  }
  return { mov, problemi };
}

/** Incassi dell'anno senza data, al netto delle note di credito sulla stessa fattura. */
export function senzaData(mov, anno) {
  return mov.filter(m => m.importo > 0 && m.ipotesi && annoDi(m.data) === anno)
    .map(m => ({ ...m, netto: m.importo + somma(mov.filter(n => n.storna === m.id && annoDi(n.data) === anno), n => n.importo) }))
    .filter(m => m.netto > 0);
}

export const tardive = (lista, anno, giorni) => lista.filter(m => giorniTra(m.emissione, `${anno}-12-31`) < giorni);

/** Controllo 1: buchi e doppioni nella numerazione "anno/numero" delle fatture dell'anno. */
export function numerazione(fatture, anno, nonUsati = []) {
  const avvisi = [], visti = new Map(), numeri = [];
  for (const f of fatture.filter(x => annoDi(x.data) === anno)) {
    if (visti.has(f.id)) avvisi.push({ codice: 'NUMERO_DOPPIO', gravita: 'blocco', messaggio: `Il numero ${f.id} compare più volte: i compensi possono essere contati due volte.`, importo_cent: f.importo_cent, azione: 'Controllare le fatture nel portale Fatture e corrispettivi.' });
    visti.set(f.id, f);
    if (f.tipo !== 'fattura') continue;
    const m = /^(\d{4})\/(\d+)$/.exec(f.id);
    if (!m) { avvisi.push({ codice: 'NUMERO_NON_LEGGIBILE', gravita: 'info', messaggio: `Il numero ${f.id} non segue lo schema anno/numero: escluso dal controllo dei buchi.`, importo_cent: null, azione: 'Controllare la numerazione.' }); continue; }
    if (+m[1] !== anno) avvisi.push({ codice: 'NUMERO_ANNO_DIVERSO', gravita: 'attenzione', messaggio: `La fattura ${f.id} ha data ${f.data}.`, importo_cent: f.importo_cent, azione: 'Controllare data e numero.' });
    else numeri.push(+m[2]);
  }
  const alto = Math.max(0, ...numeri), manca = [];
  for (let n = 1; n < alto; n++) if (!numeri.includes(n) && !nonUsati.includes(`${anno}/${n}`)) manca.push(`${anno}/${n}`);
  if (manca.length) avvisi.push({ codice: 'NUMERO_MANCANTE', gravita: 'blocco', messaggio: `Mancano le fatture ${manca.join(', ')}: i compensi possono essere incompleti.`, importo_cent: null, azione: 'Cercare le fatture mancanti nel portale Fatture e corrispettivi, o la prova che il numero non è stato usato: in quel caso aggiungerlo a decisioni.numeriNonUsati.' });
  return avvisi;
}

/**
 * Confronta i documenti presenti con i conteggi letti dal titolare nel portale, per tipo.
 * È l'unico controllo che scopre una nota di credito o un'ultima fattura mancanti: la numerazione non le vede.
 */
export function completezza(fatture, anno, conferma) {
  const mie = fatture.filter(f => annoDi(f.data) === anno), conta = t => mie.filter(f => f.tipo === t).length;
  const ho = { fatture: conta('fattura'), note_credito: conta('nota_credito') };
  if (!Number.isInteger(conferma?.fatture) || !Number.isInteger(conferma?.note_credito))
    return [{ codice: 'DOCUMENTI_NON_CONFERMATI', gravita: 'attenzione', messaggio: `Nel ${anno} risultano ${ho.fatture} fatture e ${ho.note_credito} note di credito, ma nessuno ha confermato che siano tutte.`, importo_cent: null, azione: 'Contare fatture e note di credito emesse in ogni programma usato e nel portale, poi inserire i due numeri in conferme.' }];
  return ['fatture', 'note_credito'].filter(k => ho[k] !== conferma[k]).map(k => ({ codice: 'DOCUMENTI_NON_COINCIDONO', gravita: 'blocco', messaggio: `Nel ${anno} ${k === 'fatture' ? 'le fatture' : 'le note di credito'} presenti sono ${ho[k]}, quelle confermate ${conferma[k]}.`, importo_cent: null, azione: 'Cercare il documento mancante o in più prima di usare il calcolo.' }));
}

export function avvisiMovimenti(problemi, anno, effetto) {
  const out = [];
  for (const { tipo, f, madre } of problemi) {
    const nellAnno = tipo === 'non_valida' || annoDi(f.data) === anno;
    if (!nellAnno) continue;
    if (tipo === 'non_valida') out.push({ codice: 'FATTURA_NON_VALIDA', gravita: 'blocco', messaggio: `Documento ${f?.id} con tipo, data o importo non validi.`, importo_cent: null, azione: 'Correggere il dato in ingresso.' });
    if (tipo === 'incasso_futuro') out.push({ codice: 'INCASSO_FUTURO', gravita: 'attenzione', messaggio: `La fattura ${f.id} risulta incassata il ${f.data_incasso}, dopo la data di oggi: non contata.`, importo_cent: f.importo_cent, azione: 'Controllare la data di incasso.' });
    if (tipo === 'nc_senza_fattura') out.push({ codice: 'NC_SENZA_FATTURA', gravita: 'blocco', messaggio: `La nota di credito ${f.id} (${euro(f.importo_cent)}) non è collegata a una fattura presente. Ipotesi: non riduce i compensi. Se li riduce nel ${anno}: ${effetto(-f.importo_cent)}.`, importo_cent: f.importo_cent, azione: 'Indicare in "storna" la fattura rettificata.' });
    if (tipo === 'nc_eccedente') out.push({ codice: 'NC_ECCEDENTE', gravita: 'errore', messaggio: `Le note di credito sulla fattura ${madre.id} superano il suo importo.`, importo_cent: f.importo_cent, azione: 'Controllare importo e collegamento della nota di credito.' });
    if (tipo === 'nc_altro_anno') out.push({ codice: 'NC_ALTRO_ANNO', gravita: 'attenzione', messaggio: `La nota di credito ${f.id} storna la fattura ${madre.id} di un altro anno, di cui manca la data di incasso. Ipotesi: fattura incassata e poi restituita. Se non è mai stata incassata, i compensi del ${annoDi(madre.data)} sono più bassi.`, importo_cent: f.importo_cent, azione: 'Cercare sull’estratto conto incasso e restituzione.' });
  }
  return out;
}
