import { dividi, percento, spostaScadenza } from './util.mjs';

/** Due termini utili per saldo e primo acconto nell'anno dei parametri dati. */
export function terminiSaldo(parametri) {
  const s = parametri.scadenze.saldo_e_primo_acconto;
  return { data: spostaScadenza(s.forfetari.valore, parametri.calendario), differita: spostaScadenza(s.differita.valore, parametri.calendario), maggiorazione_bp: s.differita.maggiorazione_bp };
}

/**
 * Acconti per l'anno di `succ` (metodo storico).
 * Imposta: 100% di LM42, niente sotto 52 euro, unica rata se la prima non supera 103 euro, altrimenti 50% e 50%.
 * INPS: aliquota del nuovo anno sull'80% del reddito dell'anno appena chiuso, in due rate uguali.
 */
export function calcolaAcconti({ differenza, redditoInps, altraPrevidenza, succ }) {
  const A = succ.acconti_imposta, G = succ.gestione_separata, C = succ.codici, out = [];
  const t1 = terminiSaldo(succ).data, t2 = spostaScadenza(succ.scadenze.secondo_acconto.valore, succ.calendario), anno = succ.anno;
  if (differenza >= A.soglia_minima_euro.valore) {
    const tot = percento(differenza * 100, A.percentuale_bp.valore), prima = percento(tot, A.prima_rata_bp.valore);
    if (prima <= A.prima_rata_minima_cent.valore) out.push({ tributo: 'imposta_sostitutiva', rata: 'unica', importo_cent: tot, scadenza: t2, codice: C.imposta_acconto_2.valore, anno_rif: anno });
    else out.push(
      { tributo: 'imposta_sostitutiva', rata: 1, importo_cent: prima, scadenza: t1, codice: C.imposta_acconto_1.valore, anno_rif: anno },
      { tributo: 'imposta_sostitutiva', rata: 2, importo_cent: tot - prima, scadenza: t2, codice: C.imposta_acconto_2.valore, anno_rif: anno });
  }
  const base = Math.min(redditoInps, G.massimale_euro.valore), n = G.acconto_rate.valore;
  const aliq = (altraPrevidenza ? G.aliquota_altra_previdenza_bp : G.aliquota_bp).valore;
  // euro * bp * bp * 100 / (10^8 * rate): un solo arrotondamento, al centesimo
  const rata = dividi(base * aliq * (G.acconto_percentuale_bp.valore / 100), 10000 * n);
  if (rata > 0) for (let r = 1; r <= n; r++) out.push({ tributo: 'inps_gestione_separata', rata: r, importo_cent: rata, scadenza: r === 1 ? t1 : t2, codice: (altraPrevidenza ? C.contributi_altra_previdenza : C.contributi).valore, anno_rif: anno });
  return out;
}
