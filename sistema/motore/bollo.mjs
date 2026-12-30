import { annoDi, giorniTra, piuGiorni, somma, spostaScadenza } from './util.mjs';

/** Bollo sulle fatture elettroniche, per trimestre: elenco A (bollo indicato) più elenco B (bollo dovuto e non indicato).
 * `conferme[anno].bollo[trimestre]` = { elenco_a, elenco_b }, numero di documenti letto nel portale: prevale sulla stima. */
export function calcolaBollo({ anno, oggi, fatture, versamenti, parametri, conferme = {} }) {
  const P = parametri.bollo, cod = parametri.codici.bollo.valore, u = P.importo_cent.valore;
  const mie = fatture.filter(f => annoDi(f.data) === anno && f.data <= oggi), avvisi = [];
  const trimestri = [1, 2, 3, 4].map(t => {
    const q = mie.filter(f => Math.ceil(+f.data.slice(5, 7) / 3) === t && f.elettronica);
    const A = q.filter(f => f.bollo_virtuale), B = q.filter(f => !f.bollo_virtuale && f.importo_cent > P.soglia_cent.valore && (f.tipo === 'fattura' || P.note_credito_soggette.valore));
    const letto = conferme[anno]?.bollo?.[t], valido = letto && [letto.elenco_a, letto.elenco_b].every(n => Number.isInteger(n) && n >= 0), nA = valido ? letto.elenco_a : A.length, nB = valido ? letto.elenco_b : B.length;
    if (letto && !valido) avvisi.push({ codice: 'BOLLO_CONFERMA_NON_VALIDA', gravita: 'attenzione', messaggio: `Conteggi del bollo non validi per il ${t}° trimestre ${anno}: uso la stima.`, importo_cent: null, azione: 'Riscrivere i numeri degli elenchi A e B letti nel portale.' });
    if (valido && nA !== A.length) avvisi.push({ codice: 'BOLLO_ELENCO_A_DIVERSO', gravita: 'attenzione', messaggio: `Bollo ${t}° trimestre ${anno}: il portale conta ${nA} documenti nell’elenco A, qui sono ${A.length}.`, importo_cent: Math.abs(nA - A.length) * u, azione: 'Cercare il documento mancante o consegnato in un altro trimestre.' });
    const dovuto = (nA + nB) * u;
    const versato = somma(versamenti.filter(v => v.codice === cod[t - 1] && v.anno_rif === anno && v.data <= oggi), v => v.debito_cent);
    return { trimestre: t, codice: cod[t - 1], dovuto_cent: dovuto, elenco_a_cent: nA * u, elenco_b_cent: nB * u, versato_cent: versato, residuo_cent: dovuto - versato, documenti: [...A, ...(nB ? B : [])].map(f => f.id), _b: valido ? [] : B };
  });
  const [d1, d2] = trimestri.map(t => t.dovuto_cent), S = P.soglia_rinvio_cent.valore;
  for (const t of trimestri) {
    let data = P.scadenze.valore.find(s => s.trimestre === t.trimestre).data;
    if (t.trimestre === 1 && d1 <= S) data = P.rinvio_primo.valore;
    if (t.trimestre <= 2 && d1 + d2 <= S) data = P.rinvio_primo_e_secondo.valore;
    t.scadenza = spostaScadenza(data, parametri.calendario, { agosto: false });
    for (const f of t._b) avvisi.push({ codice: 'BOLLO_NON_INDICATO', gravita: 'attenzione', messaggio: `${f.tipo === 'nota_credito' ? 'La nota di credito' : 'La fattura'} ${f.id} supera la soglia e non indica il bollo: dovuto per elenco B, ${t.trimestre}° trimestre ${anno}.`, importo_cent: u, azione: 'Controllare l’elenco B nel portale Fatture e corrispettivi; se il documento non c’è o è stato escluso, il dovuto scende.' });
    if (t.residuo_cent > 0 && t.scadenza < oggi) avvisi.push({ codice: 'BOLLO_DA_VERSARE', gravita: 'attenzione', messaggio: `Bollo ${t.trimestre}° trimestre ${anno}: scaduto il ${t.scadenza} e non coperto dai versamenti.`, importo_cent: t.residuo_cent, azione: 'Verificare l’importo nel portale Fatture e corrispettivi e, se dovuto, ravvedere.' });
    if (t.residuo_cent < 0) avvisi.push({ codice: 'BOLLO_IN_ECCESSO', gravita: 'attenzione', messaggio: `Bollo ${t.trimestre}° trimestre ${anno}: versato più del dovuto.`, importo_cent: -t.residuo_cent, azione: 'Controllare trimestre e codice tributo.' });
    delete t._b;
  }
  for (const f of mie) {
    if (!f.elettronica && f.tipo === 'fattura' && f.importo_cent > P.soglia_cent.valore) avvisi.push({ codice: 'BOLLO_CARTACEO', gravita: 'info', messaggio: `La fattura ${f.id} non è elettronica: il bollo si assolve con contrassegno e non è compreso nei trimestri.`, importo_cent: u, azione: 'Conservare la copia con il contrassegno.' });
    const m = +f.data.slice(5, 7), fine = `${f.data.slice(0, 4)}-${String(Math.ceil(m / 3) * 3).padStart(2, '0')}-${[31, 30, 30, 31][Math.ceil(m / 3) - 1]}`;
    if (f.elettronica && f.bollo_virtuale && giorniTra(f.data, fine) < 12) avvisi.push({ codice: 'BOLLO_TRIMESTRE_INCERTO', gravita: 'info', messaggio: `La fattura ${f.id} è vicina alla fine del trimestre (${fine}): conta la data di consegna del Sistema di Interscambio, non quella della fattura.`, importo_cent: u, azione: `Se consegnata dal ${piuGiorni(fine, 1)}, il bollo passa al trimestre dopo.` });
  }
  return { bollo: trimestri, avvisi };
}
