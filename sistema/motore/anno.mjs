import { annoDi, centInEuro, dataValida, dividi, euro, giorniTra, percento, somma, spostaScadenza } from './util.mjs';
import { avvisiMovimenti, completezza, movimenti, numerazione, senzaData, tardive } from './fatture.mjs';
import { calcolaBollo } from './bollo.mjs';
import { calcolaAcconti, terminiSaldo } from './acconti.mjs';

const somma_ = (vs, campo) => somma(vs, v => v[campo]);

function bloccato(anno, avvisi) {
  return { anno, stato: 'BLOCCATO', righi: {}, saldi: null, accontiSuccessivi: [], bollo: [], scadenze: [], avvisi, spiegazioni: {} };
}
const blocco = (codice, messaggio, azione, importo_cent = null) => ({ codice, gravita: 'blocco', messaggio, importo_cent, azione });

/** Coefficiente dal codice ATECO 2007: vince il prefisso più lungo. */
export function coefficiente(ateco, parametri) {
  const a = String(ateco ?? '').replace(/\D/g, ''); let trovato = null;
  for (const g of parametri.forfetario.coefficienti.valore) for (const p of g.prefissi_ateco_2007)
    if (a.length >= p.length && a.startsWith(p) && (!trovato || p.length > trovato.prefisso.length)) trovato = { prefisso: p, bp: g.coefficiente_bp, gruppo: g.gruppo };
  return trovato;
}

/** Contributi di anno `rif` versati come acconto: nell'anno stesso, o entro il termine convenzionale dell'anno dopo. */
export function eAccontoInps(v, rif, parametri) {
  if (!parametri.codici.contributi_tutti.valore.includes(v.codice) || v.anno_rif !== rif) return false;
  return annoDi(v.data) <= rif || v.data <= `${rif + 1}-${parametri.convenzioni.fine_acconti_tardivi.valore}`;
}

/** Toglie la maggiorazione del differimento quando l'importo versato è esattamente dovuto + maggiorazione. */
export function senzaMaggiorazione(versato, dovuto, bp) {
  return versato === dovuto + percento(dovuto, bp) ? dovuto : versato;
}

export function calcolaAnno({ anno, oggi, profilo, fatture, versamenti, precedente = null, parametri, parametriSuccessivi = null, decisioni = {}, conferme = {} }) {
  const err = [];
  if (!parametri || parametri.anno !== anno) err.push(blocco('PARAMETRI_ASSENTI', `Mancano i parametri del ${anno}.`, `Creare parametri/${anno}.json dalle fonti ufficiali. Non si usano quelli di un altro anno.`));
  if (parametriSuccessivi && parametriSuccessivi.anno !== anno + 1) err.push(blocco('PARAMETRI_SUCCESSIVI_ERRATI', `I parametri successivi non sono quelli del ${anno + 1}.`, 'Passare i parametri giusti.'));
  if (!dataValida(oggi)) err.push(blocco('OGGI_MANCANTE', 'La data di oggi manca o non è valida.', 'Passare oggi come AAAA-MM-GG.'));
  if (!Array.isArray(fatture) || !Array.isArray(versamenti)) err.push(blocco('DATI_MANCANTI', 'Mancano fatture o versamenti.', 'Passare due elenchi, anche vuoti.'));
  if (!profilo || !dataValida(profilo.inizio_attivita)) err.push(blocco('INIZIO_ATTIVITA_MANCANTE', 'Manca la data di inizio attività.', 'Leggerla nel certificato di attribuzione della partita IVA.'));
  if (err.length) return bloccato(anno, err);

  const inizio = annoDi(profilo.inizio_attivita), P = parametri, F = P.forfetario, G = P.gestione_separata, K = P.codici;
  if (anno < inizio) err.push(blocco('ATTIVITA_NON_INIZIATA', `Nel ${anno} l’attività non era iniziata.`, 'Escludere l’anno.'));
  if (profilo.regime !== 'RF19') err.push(blocco('REGIME_NON_GESTITO', 'Il motore calcola solo il regime forfetario (RF19).', 'Controllare il profilo.'));
  if (profilo.cassa !== 'gestione_separata') err.push(blocco('CASSA_NON_GESTITA', 'Il motore calcola solo la gestione separata INPS.', 'Controllare il profilo.'));
  if (typeof profilo.altra_previdenza !== 'boolean') err.push(blocco('ALTRA_PREVIDENZA_MANCANTE', 'Non è indicato se c’è un’altra previdenza obbligatoria o una pensione: cambia l’aliquota INPS.', 'Completare il profilo.'));
  if (typeof profilo.nuova_attivita !== 'boolean') err.push(blocco('NUOVA_ATTIVITA_MANCANTE', 'Non è indicato se ci sono i requisiti dell’aliquota ridotta.', 'Completare il profilo (rigo LM21, colonna 3).'));
  const coeff = coefficiente(profilo.ateco_2007, P);
  if (!coeff) err.push(blocco('ATECO_SCONOSCIUTO', 'Il codice ATECO 2007 manca o non è nella tabella dei coefficienti.', 'Indicare il codice ATECO 2007 dell’attività.'));
  if (anno > inizio) {
    if (!precedente) err.push(blocco('ANNO_PRECEDENTE_MANCANTE', `Manca il risultato del ${anno - 1}: servono crediti e soglie.`, `Calcolare prima il ${anno - 1}.`));
    else if (precedente.anno !== anno - 1) err.push(blocco('ANNO_PRECEDENTE_ERRATO', `Il risultato precedente è del ${precedente.anno}, non del ${anno - 1}.`, 'Passare l’anno giusto.'));
    else if (precedente.stato === 'BLOCCATO') err.push(blocco('ANNO_PRECEDENTE_BLOCCATO', `Il ${anno - 1} è bloccato.`, `Risolvere prima il ${anno - 1}.`));
    else if (precedente.regime?.esce_anno_dopo) err.push(blocco('FUORI_REGIME', `Nel ${anno - 1} è stata superata la soglia di permanenza: nel ${anno} il forfetario non si applica.`, 'Calcolare l’anno con il regime ordinario.'));
  }
  const d = decisioni.creditoInpsCompensato;
  if (d !== undefined && !['riduce_LM35', 'non_riduce_LM35'].includes(d)) err.push(blocco('DECISIONE_NON_VALIDA', `Valore non ammesso per creditoInpsCompensato: ${d}.`, 'Usare "riduce_LM35" o "non_riduce_LM35".'));
  if (versamenti.some(v => !dataValida(v.data) || !Number.isSafeInteger(v.debito_cent) || !Number.isSafeInteger(v.credito_cent) || v.debito_cent < 0 || v.credito_cent < 0)) err.push(blocco('VERSAMENTO_NON_VALIDO', 'Un versamento ha data o importi non validi.', 'Correggere versamenti.json.'));
  if (err.length) return bloccato(anno, err);

  const avvisi = [], prec = anno > inizio ? precedente.righi : {};
  let provvisorio = false;
  const V = versamenti.filter(v => v.data <= oggi);
  const futuri = versamenti.filter(v => v.data > oggi && annoDi(v.data) === anno);
  if (futuri.length) avvisi.push({ codice: 'VERSAMENTI_FUTURI', gravita: 'info', messaggio: 'Versamenti con data successiva a oggi: non contati.', importo_cent: somma_(futuri, 'debito_cent'), azione: 'Controllare le date.' });

  // ---- Compensi (principio di cassa)
  const { mov, problemi } = movimenti(fatture, oggi);
  const compensiCent = somma(mov.filter(m => annoDi(m.data) === anno), m => m.importo);
  const aliquotaInps = (profilo.altra_previdenza ? G.aliquota_altra_previdenza_bp : G.aliquota_bp).valore;
  const ridotta = profilo.nuova_attivita && anno < inizio + F.anni_aliquota_ridotta.valore;
  const aliquotaImposta = (ridotta ? F.aliquota_ridotta_bp : F.aliquota_ordinaria_bp).valore;
  const contributiCent = somma_(V.filter(v => K.contributi_tutti.valore.includes(v.codice) && annoDi(v.data) === anno), 'debito_cent');
  const creditiInpsUsati = V.filter(v => K.contributi_tutti.valore.includes(v.codice) && annoDi(v.data) === anno && v.credito_cent > 0);
  const compensatoCent = somma_(creditiInpsUsati, 'credito_cent');
  const rimborsatoCent = decisioni.contributiRimborsati_cent?.[anno] ?? 0;

  /** Dal compenso all'imposta e al contributo: usata per il calcolo e per misurare gli effetti delle ipotesi. */
  const cascata = (compensi, riduzione) => {
    const LM22_3 = centInEuro(Math.max(0, compensi)), LM22_5 = percento(LM22_3, coeff.bp), LM34_3 = LM22_5;
    const LM35_1 = centInEuro(contributiCent - rimborsatoCent - riduzione), LM35_2 = Math.min(LM35_1, LM34_3);
    const LM36 = LM34_3 - LM35_2, LM38 = LM36, LM39 = LM38 > 0 ? percento(LM38, aliquotaImposta) : 0;
    const RR5_11 = Math.min(LM34_3, G.massimale_euro.valore), RR5_15 = percento(RR5_11, aliquotaInps);
    return { LM22_3, LM22_5, LM34_3, LM35_1, LM35_2, LM36, LM38, LM39, RR5_11, RR5_15 };
  };
  const riduce = d !== 'non_riduce_LM35', // risposta AdE 400/2019
     base = cascata(compensiCent, riduce ? compensatoCent : 0);
  const effetto = delta => {
    const x = cascata(compensiCent + delta, riduce ? compensatoCent : 0), s = n => `${n > 0 ? '+' : ''}${n} €`;
    return `imposta ${s(x.LM39 - base.LM39)}, contributi ${s(x.RR5_15 - base.RR5_15)}`;
  };

  // ---- Controlli sulle fatture
  avvisi.push(...numerazione(fatture, anno, decisioni.numeriNonUsati), ...completezza(fatture, anno, conferme[anno]), ...avvisiMovimenti(problemi, anno, effetto));
  if (avvisi.some(a => a.gravita === 'blocco')) return bloccato(anno, avvisi);
  if (avvisi.some(a => ['DOCUMENTI_NON_CONFERMATI', 'NC_ECCEDENTE', 'NC_ALTRO_ANNO'].includes(a.codice))) provvisorio = true;
  if (compensiCent < 0) { provvisorio = true; avvisi.push({ codice: 'COMPENSI_NEGATIVI', gravita: 'errore', messaggio: 'Le restituzioni superano gli incassi: compensi posti a zero.', importo_cent: compensiCent, azione: 'Valutare come recuperare la restituzione.' }); }
  const attese = fatture.filter(f => f.tipo === 'fattura' && f.in_attesa && !f.data_incasso && annoDi(f.data) === anno && f.data <= oggi);
  if (attese.length) { provvisorio = true; avvisi.push({ codice: 'INCASSO_IN_ATTESA', gravita: 'attenzione', messaggio: `${attese.length} fatture del ${anno} non risultano incassate: non contate nei compensi.`, importo_cent: somma(attese, f => f.importo_cent), azione: 'Registrare la data di incasso appena arriva il pagamento.' }); }
  const ignote = senzaData(mov, anno), aRischio = tardive(ignote, anno, P.convenzioni.giorni_allerta_incasso.valore);
  const gg = conferme[anno]?.incasso_entro_giorni;
  // Conferma del titolare: basta se, anche con il ritardo massimo dichiarato, ogni incasso resta nell'anno.
  const coperte = Number.isInteger(gg) && gg >= 0 && ignote.every(m => giorniTra(m.emissione, `${anno}-12-31`) >= gg);
  if (ignote.length && coperte) avvisi.push({ codice: 'INCASSO_CONFERMATO_SENZA_DATA', gravita: 'info', messaggio: `${ignote.length} fatture del ${anno} senza data di incasso: il titolare conferma il pagamento entro ${gg} giorni, quindi nel ${anno}.`, importo_cent: somma(ignote, m => m.netto), azione: 'Conservare gli estratti conto come prova.' });
  else if (ignote.length) {
    provvisorio = true;
    avvisi.push({ codice: 'INCASSO_DATA_MANCANTE', gravita: 'attenzione', messaggio: `${ignote.length} fatture del ${anno} senza data di incasso. Ipotesi: incassate il giorno di emissione, quindi nel ${anno}.`, importo_cent: somma(ignote, m => m.netto), azione: 'Cercare gli accrediti sull’estratto conto e inserire data_incasso.' });
    for (const m of aRischio) avvisi.push({ codice: 'INCASSO_POSSIBILE_ANNO_DOPO', gravita: 'attenzione', messaggio: `La fattura ${m.id} del ${m.emissione} (${euro(m.netto)}) può essere stata incassata nel ${anno + 1}. In quel caso, da sola, sul ${anno}: ${effetto(-m.netto)}.`, importo_cent: m.netto, azione: `Cercare l’accredito sull’estratto conto tra ${m.emissione} e i primi mesi del ${anno + 1}.` });
  }
  for (const m of mov.filter(m => m.importo > 0 && !m.ipotesi && annoDi(m.data) !== annoDi(m.emissione) && [annoDi(m.data), annoDi(m.emissione)].includes(anno)))
    avvisi.push({ codice: 'INCASSO_ALTRO_ANNO', gravita: 'info', messaggio: `La fattura ${m.id} del ${m.emissione} è stata incassata il ${m.data}: conta nel ${annoDi(m.data)}.`, importo_cent: m.importo, azione: 'Nessuna.' });

  // ---- Soglie e durata dell'aliquota ridotta
  const uscita = F.soglia_uscita_immediata_euro.valore, soglia = F.soglia_anno_successivo_euro.valore;
  // Dalla legge 242/2026 le soglie IVA sono più basse di quelle per le imposte. Negli anni prima coincidono e il parametro manca.
  const sogliaIva = F.soglia_iva_anno_successivo_euro?.valore ?? soglia, uscitaIva = F.soglia_iva_uscita_immediata_euro?.valore ?? uscita, conIva = anno > inizio && !!precedente.regime?.iva_anno_dopo;
  if (compensiCent > uscita * 100) return bloccato(anno, [...avvisi, blocco('SOGLIA_USCITA_IMMEDIATA', `Compensi ${euro(compensiCent)} oltre ${euro(uscita * 100)}: il forfetario cessa nell’anno stesso ed è dovuta l’IVA dalle operazioni che superano il limite.`, 'Calcolare l’anno con il regime ordinario.', compensiCent - uscita * 100)]);
  let annuo = compensiCent;
  if (anno === inizio) { const gg = giorniTra(`${anno}-01-01`, `${anno}-12-31`) + 1, att = giorniTra(profilo.inizio_attivita, `${anno}-12-31`) + 1; annuo = dividi(compensiCent * gg, att); }
  const esce = annuo > soglia * 100;
  if (esce) avvisi.push({ codice: 'SOGLIA_ANNO_SUCCESSIVO', gravita: 'attenzione', messaggio: `Compensi ragguagliati ad anno ${euro(annuo)} oltre ${euro(soglia * 100)}: dal ${anno + 1} il forfetario non si applica.`, importo_cent: annuo - soglia * 100, azione: `Preparare il passaggio al regime ordinario dal 1° gennaio ${anno + 1}.` });
  const ivaDopo = !esce && annuo > sogliaIva * 100;
  if (ivaDopo) avvisi.push({ codice: 'SOGLIA_IVA_ANNO_SUCCESSIVO', gravita: 'attenzione', messaggio: `Compensi ragguagliati ad anno ${euro(annuo)} oltre ${euro(sogliaIva * 100)}: nel ${anno + 1} il forfetario resta per le imposte, ma le fatture vanno emesse con l’IVA.`, importo_cent: annuo - sogliaIva * 100, azione: `Non emettere fatture senza IVA dal 1° gennaio ${anno + 1}: farsi aiutare per adempimenti e liquidazioni IVA.` });
  if (conIva) { provvisorio = true; avvisi.push({ codice: 'IVA_DOVUTA', gravita: 'errore', messaggio: `Nel ${anno - 1} è stata superata la soglia IVA: le fatture del ${anno} vanno emesse con l’IVA, che questo motore non calcola.`, importo_cent: null, azione: 'Calcolare l’IVA a parte e controllare che i compensi siano contati senza IVA.' }); }
  else if (compensiCent > uscitaIva * 100) { provvisorio = true; avvisi.push({ codice: 'SOGLIA_IVA_IMMEDIATA', gravita: 'errore', messaggio: `Compensi ${euro(compensiCent)} oltre ${euro(uscitaIva * 100)}: è dovuta l’IVA dalle operazioni che superano il limite.`, importo_cent: compensiCent - uscitaIva * 100, azione: 'Calcolare l’IVA a parte e controllare che i compensi siano contati senza IVA.' }); }
  const ultimo = inizio + F.anni_aliquota_ridotta.valore - 1;
  if (profilo.nuova_attivita) avvisi.push(ridotta
    ? { codice: 'ALIQUOTA_RIDOTTA', gravita: anno >= ultimo ? 'attenzione' : 'info', messaggio: `Aliquota ${aliquotaImposta / 100}% fino al ${ultimo} compreso; dal ${ultimo + 1} ${F.aliquota_ordinaria_bp.valore / 100}%.`, importo_cent: null, azione: 'Conservare le prove dei requisiti di nuova attività.' }
    : { codice: 'ALIQUOTA_RIDOTTA_FINITA', gravita: 'info', messaggio: `Aliquota ridotta finita nel ${ultimo}: si applica il ${aliquotaImposta / 100}%.`, importo_cent: null, azione: 'Nessuna.' });

  // ---- Imposta: LM39 -> RX31
  const inAnno = (cod, rif, campo) => somma_(V.filter(v => v.codice === cod && v.anno_rif === rif), campo);
  const r = { ...base };
  r.LM49 = r.LM35_1 - r.LM35_2;
  if (r.LM49 > 0) avvisi.push({ codice: 'CONTRIBUTI_OLTRE_REDDITO', gravita: 'attenzione', messaggio: `Contributi versati oltre il reddito forfetario: ${r.LM49} € vanno in LM49.`, importo_cent: r.LM49 * 100, azione: 'Dedurli dal reddito complessivo nel rigo RP21, se ci sono altri redditi: non si riportano all’anno dopo.' });
  r.LM42 = r.LM39;
  r.LM43 = prec.RX31_5 ?? 0;
  const usatoImposta = inAnno(K.imposta_saldo.valore, anno - 1, 'credito_cent');
  r.LM44 = Math.min(centInEuro(usatoImposta), r.LM43);
  if (usatoImposta > r.LM43 * 100) avvisi.push({ codice: 'CREDITO_IMPOSTA_ECCEDENTE', gravita: 'errore', messaggio: `Credito d’imposta ${anno - 1} usato in F24 per ${euro(usatoImposta)}, disponibile ${euro(r.LM43 * 100)}. In LM44 entra solo il disponibile.`, importo_cent: usatoImposta - r.LM43 * 100, azione: 'Riversare l’eccedenza con ravvedimento, dopo aver confermato il credito con la dichiarazione presentata.' });
  else if (r.LM43 && usatoImposta < r.LM43 * 100) avvisi.push({ codice: 'CREDITO_IMPOSTA_RESIDUO', gravita: 'info', messaggio: `Credito d’imposta ${anno - 1} non usato del tutto in F24: il residuo riduce il saldo ${anno} o torna a credito.`, importo_cent: r.LM43 * 100 - usatoImposta, azione: 'Nessuna.' });
  const succOk = parametriSuccessivi, term = succOk ? terminiSaldo(succOk) : null, termPrec = terminiSaldo(P);
  const versatoPrimo = inAnno(K.imposta_acconto_1.valore, anno, 'debito_cent');
  const dovutoPrimo = anno > inizio ? somma(precedente.accontiSuccessivi.filter(a => a.codice === K.imposta_acconto_1.valore && a.anno_rif === anno), a => a.importo_cent) : 0;
  r.LM45_2 = centInEuro(senzaMaggiorazione(versatoPrimo, dovutoPrimo, termPrec.maggiorazione_bp) + inAnno(K.imposta_acconto_2.valore, anno, 'debito_cent'));
  const saldo = r.LM42 - r.LM43 + r.LM44 - r.LM45_2;
  r.LM46 = Math.max(0, saldo); r.LM47 = Math.max(0, -saldo);
  r.RX31_1 = r.LM46; r.RX31_2 = r.LM47;
  const saldoVersato = senzaMaggiorazione(inAnno(K.imposta_saldo.valore, anno, 'debito_cent'), r.LM46 * 100, term?.maggiorazione_bp ?? 0);
  r.RX31_3 = Math.max(0, centInEuro(saldoVersato - r.LM46 * 100));
  const chiesto = decisioni.rimborsoImposta_euro?.[anno] ?? 0, credito = r.RX31_2 + r.RX31_3;
  r.RX31_4 = Math.min(chiesto, credito); r.RX31_5 = credito - r.RX31_4;
  if (r.RX31_3) avvisi.push({ codice: 'SALDO_VERSATO_IN_ECCESSO', gravita: 'attenzione', messaggio: `Saldo ${anno} versato oltre il dovuto: l’eccedenza va in RX31 colonna 3.`, importo_cent: r.RX31_3 * 100, azione: 'Controllare la dichiarazione presentata.' });

  // ---- INPS: RR5 -> RR12
  const accInps = V.filter(v => eAccontoInps(v, anno, P)), tardivi = accInps.filter(v => annoDi(v.data) > anno);
  if (tardivi.length) { provvisorio = true; avvisi.push({ codice: 'ACCONTO_INPS_TARDIVO', gravita: 'attenzione', messaggio: `Contributi ${anno} versati nei primi mesi del ${anno + 1}. Ipotesi: acconti tardivi, non saldo.`, importo_cent: somma_(tardivi, 'debito_cent'), azione: 'Controllare la causale sull’F24.' }); }
  r.RR5_16 = centInEuro(somma_(accInps, 'debito_cent'));
  r.RR6_1 = r.RR5_15; r.RR6_2 = r.RR5_16;
  const saldoInps = r.RR6_1 - r.RR6_2;
  r.RR7 = Math.max(0, saldoInps); r.RR8_1 = Math.max(0, -saldoInps);
  r.RR8_3 = Math.min(decisioni.rimborsoInps_euro?.[anno] ?? 0, r.RR8_1); r.RR8_2 = r.RR8_1 - r.RR8_3;
  const usatoInps = somma_(V.filter(v => K.contributi_tutti.valore.includes(v.codice) && v.anno_rif === anno - 1), 'credito_cent');
  const credInps = prec.RR8_2 ?? 0, usatoInpsRigo = Math.min(centInEuro(usatoInps), credInps);
  if (P.fonti_righi.RR12_1) Object.assign(r, { RR12_1: r.RR5_15, RR12_2: r.RR7, RR12_3: r.RR8_1, RR12_4: r.RR8_2, RR12_5: r.RR8_3, RR12_6: credInps, RR12_7: 0, RR12_8: usatoInpsRigo });
  else Object.assign(r, { RR8_4: 0, RR8_5: usatoInpsRigo });
  if (usatoInps > credInps * 100) avvisi.push({ codice: 'CREDITO_INPS_ECCEDENTE', gravita: 'errore', messaggio: `Credito INPS ${anno - 1} usato per ${euro(usatoInps)}, disponibile ${euro(credInps * 100)}.`, importo_cent: usatoInps - credInps * 100, azione: 'Riversare l’eccedenza all’INPS dopo aver controllato il quadro RR presentato.' });
  else if (usatoInps < credInps * 100) avvisi.push({ codice: 'CREDITO_INPS_RESIDUO', gravita: 'info', messaggio: `Credito INPS ${anno - 1} non usato del tutto: non riduce il saldo ${anno}. Si recupera solo con F24 (anno ${anno - 1}) o con istanza di rimborso.`, importo_cent: credInps * 100 - usatoInps, azione: 'Usarlo in F24 entro la dichiarazione o chiedere il rimborso all’INPS.' });

  // ---- Controllo 4: contributi dedotti e poi recuperati in F24
  if (compensatoCent) {
    const no = cascata(compensiCent, 0), si = cascata(compensiCent, compensatoCent), diff = si.LM39 - no.LM39;
    avvisi.push({ codice: 'CREDITO_INPS_GIA_DEDOTTO', gravita: riduce ? 'info' : 'attenzione', messaggio: `Nel ${anno} è stato compensato in F24 un credito INPS di ${euro(compensatoCent)}, nato da contributi già dedotti. Applicato: ${riduce ? 'riduce_LM35' : 'non_riduce_LM35, contro la prassi ufficiale'}. LM35 ${no.LM35_1} € se non riduce, ${si.LM35_1} € se riduce; imposta ${no.LM39} € contro ${si.LM39} € (${diff >= 0 ? '+' : ''}${diff} €).`, importo_cent: compensatoCent, azione: 'Risposta Agenzia delle Entrate n. 400/2019: il credito compensato si sottrae dai contributi in LM35.' });
  }

  // ---- Acconti, bollo, scadenze
  let accontiSuccessivi = [];
  if (succOk) accontiSuccessivi = calcolaAcconti({ differenza: r.LM42, redditoInps: r.LM34_3, altraPrevidenza: profilo.altra_previdenza, succ: parametriSuccessivi });
  else { provvisorio = true; avvisi.push({ codice: 'PARAMETRI_SUCCESSIVI_ASSENTI', gravita: 'errore', messaggio: `Mancano i parametri del ${anno + 1}: acconti ${anno + 1} e scadenza del saldo ${anno} non calcolati.`, importo_cent: null, azione: `Creare parametri/${anno + 1}.json dalle fonti ufficiali.` }); }
  if (parametriSuccessivi?.provvisori) { provvisorio = true; avvisi.push({ codice: 'PARAMETRI_SUCCESSIVI_PROVVISORI', gravita: 'info', messaggio: `Acconti ${anno + 1} e scadenza del saldo ${anno} provvisori. ${parametriSuccessivi.provvisori}`, importo_cent: null, azione: `Aggiornare parametri/${anno + 1}.json quando escono le fonti.` }); }
  if (esce && accontiSuccessivi.length) avvisi.push({ codice: 'ACCONTI_CAMBIO_REGIME', gravita: 'attenzione', messaggio: `Gli acconti ${anno + 1} sono calcolati come se il forfetario continuasse, ma dal ${anno + 1} cessa.`, importo_cent: null, azione: 'Rideterminarli secondo le regole IRPEF.' });
  const b = calcolaBollo({ anno, oggi, fatture, versamenti, parametri: P, conferme });
  avvisi.push(...b.avvisi);

  const scadenze = [], agg = (data, descrizione, codice, anno_rif, importo_cent) => scadenze.push({ data, descrizione, codice, anno_rif, importo_cent, passata: data < oggi });
  for (const t of b.bollo) if (t.dovuto_cent) agg(t.scadenza, `Bollo fatture elettroniche, ${t.trimestre}° trimestre ${anno}`, t.codice, anno, t.dovuto_cent);
  if (succOk) {
    if (r.LM46) agg(term.data, `Saldo imposta sostitutiva ${anno}`, K.imposta_saldo.valore, anno, r.LM46 * 100);
    if (r.RR7) agg(term.data, `Saldo contributi gestione separata ${anno}`, (profilo.altra_previdenza ? K.contributi_altra_previdenza : K.contributi).valore, anno, r.RR7 * 100);
    for (const a of accontiSuccessivi) agg(a.scadenza, `Acconto ${anno + 1} ${a.tributo === 'imposta_sostitutiva' ? 'imposta sostitutiva' : 'gestione separata'}, rata ${a.rata}`, a.codice, a.anno_rif, a.importo_cent);
    agg(spostaScadenza(parametriSuccessivi.scadenze.dichiarazione.valore, parametriSuccessivi.calendario), `Dichiarazione dei redditi ${anno}`, null, anno, null);
  }
  scadenze.sort((x, y) => (x.data < y.data ? -1 : x.data > y.data ? 1 : 0));

  // ---- Stato
  if (anno > inizio && precedente.stato === 'PROVVISORIO') { provvisorio = true; avvisi.push({ codice: 'ANNO_PRECEDENTE_PROVVISORIO', gravita: 'info', messaggio: `Il ${anno - 1} è provvisorio: crediti e acconti riportati possono cambiare.`, importo_cent: null, azione: `Chiudere prima i dubbi del ${anno - 1}.` }); }
  if (!P.istruzioni_definitive) { provvisorio = true; avvisi.push({ codice: 'ISTRUZIONI_NON_DEFINITIVE', gravita: 'attenzione', messaggio: `Le istruzioni definitive per il ${anno} non sono nei parametri.`, importo_cent: null, azione: 'Aggiornare i parametri quando l’Agenzia le pubblica.' }); }
  if (oggi <= `${anno}-12-31`) {
    provvisorio = true;
    avvisi.push({ codice: 'ANNO_NON_CHIUSO', gravita: 'info', messaggio: `Al ${oggi} il ${anno} non è finito: fatture, incassi e versamenti possono ancora cambiare.`, importo_cent: null, azione: 'Ricalcolare dopo il 31 dicembre.' });
  }

  return {
    anno, stato: provvisorio ? 'PROVVISORIO' : 'DEFINITIVO', righi: r,
    saldi: { imposta: { debito_cent: r.LM46 * 100, credito_cent: r.RX31_5 * 100 }, inps: { debito_cent: r.RR7 * 100, credito_cent: r.RR8_1 * 100 } },
    accontiSuccessivi, bollo: b.bollo, scadenze, avvisi,
    spiegazioni: spiega({ r, P, coeff, aliquotaImposta, aliquotaInps, compensiCent, contributiCent, rimborsatoCent, riduzione: riduce ? compensatoCent : 0, usatoImposta, usatoInps, saldoVersato, prec, mov, anno }),
    regime: { esce_anno_dopo: esce, iva_anno_dopo: ivaDopo, compensi_ragguagliati_cent: annuo, aliquota_bp: aliquotaImposta, coefficiente_bp: coeff.bp },
  };
}

function spiega(x) {
  const { r, P, anno } = x, S = {};
  const s = (k, formula, valori) => { if (k in r) S[k] = { formula, valori, risultato: r[k], fonte: P.fonti_righi[k]?.fonte ?? null, riga: P.fonti_righi[k]?.riga ?? null }; };
  s('LM22_3', 'somma degli incassi dell’anno al netto delle note di credito, in euro interi', { compensi_cent: x.compensiCent, movimenti: x.mov.filter(m => annoDi(m.data) === anno).map(m => ({ id: m.id, data: m.data, importo_cent: m.importo, data_ipotizzata: m.ipotesi })) });
  s('LM22_5', 'LM22 col. 3 × coefficiente', { LM22_3: r.LM22_3, coefficiente_bp: x.coeff.bp, gruppo: x.coeff.gruppo });
  s('LM34_3', 'somma di LM22 col. 5', { LM22_5: r.LM22_5 });
  s('LM35_1', 'contributi versati nell’anno (cassa) meno contributi rimborsati e, se deciso, compensati', { versati_cent: x.contributiCent, rimborsati_cent: x.rimborsatoCent, compensati_sottratti_cent: x.riduzione });
  s('LM35_2', 'minore tra LM35 col. 1 e LM34 col. 3', { LM35_1: r.LM35_1, LM34_3: r.LM34_3 });
  s('LM36', 'LM34 col. 3 − LM35 col. 2', { LM34_3: r.LM34_3, LM35_2: r.LM35_2 });
  s('LM38', 'LM36 − LM37 (nessuna perdita pregressa)', { LM36: r.LM36, LM37: 0 });
  s('LM39', 'LM38 × aliquota, se positivo', { LM38: r.LM38, aliquota_bp: x.aliquotaImposta });
  s('LM42', 'LM39 − crediti d’imposta (LM40) − ritenute (LM41)', { LM39: r.LM39, LM40: 0, LM41: 0 });
  s('LM43', 'RX31 col. 5 dell’anno prima', { RX31_5_anno_prima: x.prec.RX31_5 ?? 0 });
  s('LM44', 'credito dell’anno prima usato in F24, al massimo LM43', { usato_cent: x.usatoImposta, LM43: r.LM43 });
  s('LM45_2', 'acconti versati con 1790 e 1791 per l’anno, senza maggiorazioni', { LM45_2: r.LM45_2 });
  const f = { LM42: r.LM42, LM43: r.LM43, LM44: r.LM44, LM45_2: r.LM45_2 };
  s('LM46', 'LM42 − LM43 + LM44 − LM45, se positivo', f); s('LM47', 'LM42 − LM43 + LM44 − LM45, se negativo', f);
  s('LM49', 'LM35 col. 1 − LM35 col. 2', { LM35_1: r.LM35_1, LM35_2: r.LM35_2 });
  s('RX31_1', 'LM46', { LM46: r.LM46 }); s('RX31_2', 'LM47', { LM47: r.LM47 });
  s('RX31_3', 'saldo versato − LM46, se positivo', { saldo_versato_cent: x.saldoVersato, LM46: r.LM46 });
  s('RX31_4', 'rimborso richiesto (decisioni)', { RX31_4: r.RX31_4 }); s('RX31_5', 'col. 2 + col. 3 − col. 4, al lordo degli usi già fatti', { RX31_2: r.RX31_2, RX31_3: r.RX31_3, RX31_4: r.RX31_4 });
  s('RR5_11', 'LM34 col. 2 (lordo dei contributi), entro il massimale', { LM34: r.LM34_3, massimale: P.gestione_separata.massimale_euro.valore });
  s('RR5_15', 'RR5 col. 11 × aliquota', { RR5_11: r.RR5_11, aliquota_bp: x.aliquotaInps });
  s('RR5_16', 'acconti versati in F24 per l’anno', { RR5_16: r.RR5_16 });
  s('RR6_1', 'RR5 col. 15', { RR5_15: r.RR5_15 }); s('RR6_2', 'RR5 col. 16', { RR5_16: r.RR5_16 });
  const g = { RR6_1: r.RR6_1, RR6_2: r.RR6_2 };
  s('RR7', 'RR6 col. 1 − col. 2, se positivo', g); s('RR8_1', 'RR6 col. 1 − col. 2, se negativo', g);
  s('RR8_2', 'credito da compensare in F24', { RR8_1: r.RR8_1, RR8_3: r.RR8_3 }); s('RR8_3', 'credito da chiedere a rimborso (decisioni)', { RR8_3: r.RR8_3 });
  s('RR12_1', 'RR5 col. 15', { RR5_15: r.RR5_15 }); s('RR12_2', 'RR7', { RR7: r.RR7 }); s('RR12_3', 'RR8 col. 1', { RR8_1: r.RR8_1 }); s('RR12_4', 'RR8 col. 2', { RR8_2: r.RR8_2 }); s('RR12_5', 'RR8 col. 3', { RR8_3: r.RR8_3 });
  s('RR12_6', 'RR8 col. 2 dell’anno prima', { RR8_2_anno_prima: x.prec.RR8_2 ?? 0 });
  const h = { credito_anno_prima: x.prec.RR8_2 ?? 0, usato_cent: x.usatoInps };
  s('RR12_7', 'credito dell’anno prima chiesto a rimborso: zero, nessuna richiesta', h); s('RR12_8', 'credito dell’anno prima usato in F24, al massimo RR12 col. 6', h);
  s('RR8_4', 'credito dell’anno prima chiesto a rimborso: zero, nessuna richiesta', h); s('RR8_5', 'credito dell’anno prima usato in F24', h);
  return S;
}
