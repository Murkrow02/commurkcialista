import { euro, percento, piuGiorni, somma } from './util.mjs';
import { eAccontoInps } from './anno.mjs';
import { terminiSaldo } from './acconti.mjs';

/**
 * Confronta il dovuto calcolato (risultati: { anno: esito di calcolaAnno }) con i versamenti, per codice e anno.
 * parametri: { anno: contenuto di parametri/<anno>.json }.
 */
export function riconciliaF24({ risultati, versamenti, parametri, oggi }) {
  const avvisi = [], righe = [], usati = new Set(), V = versamenti.filter(v => v.data <= oggi);
  const anni = Object.keys(risultati).map(Number).sort((a, b) => a - b).filter(a => risultati[a].stato !== 'BLOCCATO' && parametri[a]);
  const noto = anni.length ? parametri[anni.at(-1)].codici : Object.values(parametri)[0]?.codici;
  const avviso = (codice, gravita, messaggio, importo_cent, azione) => avvisi.push({ codice, gravita, messaggio, importo_cent, azione });

  const voce = (nome, codice, anno_rif, dovuto, scadenza, versati, { differita = null, bp = 0, separata = false } = {}) => {
    versati.forEach(v => usati.add(v));
    let versato = somma(versati, v => v.debito_cent);
    const ultimo = versati.map(v => v.data).sort().at(-1) ?? null;
    let nota = null;
    if (ultimo && scadenza && ultimo > scadenza) {
      if (differita && ultimo <= differita) {
        const inPiu = somma(versati.filter(v => v.data > scadenza), v => percento(v.debito_cent, bp));
        if (separata) {
          const int = somma(V.filter(v => v.codice === noto.interessi_inps.valore && v.data > scadenza && v.data <= differita), v => v.debito_cent);
          nota = int >= inPiu ? 'versato nel termine differito con maggiorazione' : 'versato nel termine differito senza maggiorazione sufficiente';
          if (int < inPiu) avviso('MAGGIORAZIONE_MANCANTE', 'attenzione', `${nome} ${anno_rif}: versato tra ${scadenza} e ${differita} con maggiorazione insufficiente.`, inPiu - int, 'Regolarizzare con ravvedimento.');
        } else if (versato === dovuto + percento(dovuto, bp)) { versato = dovuto; nota = 'versato nel termine differito con maggiorazione'; }
        else { nota = 'versato nel termine differito'; if (dovuto) avviso('MAGGIORAZIONE_MANCANTE', 'attenzione', `${nome} ${anno_rif}: versato dopo il ${scadenza} senza la maggiorazione attesa.`, inPiu, 'Regolarizzare con ravvedimento.'); }
      } else { nota = 'versato in ritardo'; if (dovuto) avviso('VERSAMENTO_TARDIVO', 'attenzione', `${nome} ${anno_rif}: ultimo versamento il ${ultimo}, scadenza ${scadenza}.`, versato, 'Verificare sanzioni e interessi da ravvedimento.'); }
    }
    const diff = versato - dovuto, futuro = scadenza && scadenza >= oggi;
    if (dovuto === 0 && versato === 0) return;
    const stato = diff === 0 ? 'pari' : diff > 0 ? 'versato in più' : futuro ? 'non ancora scaduto' : 'versato in meno';
    righe.push({ voce: nome, codice, anno_rif, dovuto_cent: dovuto, versato_cent: versato, differenza_cent: diff, scadenza, stato, nota });
    if (diff !== 0 && !(diff < 0 && futuro)) avviso('DIFFERENZA_F24', Math.abs(diff) < 100 ? 'info' : 'attenzione', `${nome} ${anno_rif} (${codice}): dovuto ${euro(dovuto)}, versato ${euro(versato)}.`, diff, diff > 0 ? 'Verificare se il dichiarato è diverso dal calcolato; altrimenti recuperare l’eccedenza.' : 'Verificare se il dichiarato è diverso dal calcolato; altrimenti regolarizzare.');
    const visti = new Map();
    for (const v of versati) { const k = `${v.codice}|${v.debito_cent}`; visti.set(k, (visti.get(k) ?? 0) + 1); }
    if (diff > 0) for (const [k, n] of visti) if (n > 1 && +k.split('|')[1] > 0 && +k.split('|')[1] <= diff) avviso('VERSAMENTO_DOPPIO', 'errore', `${nome} ${anno_rif}: ${n} versamenti uguali da ${euro(+k.split('|')[1])} e totale oltre il dovuto.`, +k.split('|')[1], 'Controllare le quietanze F24.');
  };
  const di = (cod, rif) => V.filter(v => v.codice === cod && v.anno_rif === rif && v.debito_cent > 0);

  for (const a of anni) {
    const R = risultati[a], P = parametri[a], K = P.codici, S = parametri[a + 1], t = S ? terminiSaldo(S) : null;
    const inps = V.filter(v => K.contributi_tutti.valore.includes(v.codice) && v.anno_rif === a && v.debito_cent > 0);
    const opz = t ? { differita: t.differita, bp: t.maggiorazione_bp } : {};
    voce('Saldo imposta sostitutiva', K.imposta_saldo.valore, a, R.righi.LM46 * 100, t?.data ?? null, di(K.imposta_saldo.valore, a), opz);
    voce('Saldo gestione separata', K.contributi.valore, a, R.righi.RR7 * 100, t?.data ?? null, inps.filter(v => !eAccontoInps(v, a, P)), { ...opz, separata: true });
    if (!risultati[a - 1]) { // primo anno calcolato: nessun acconto atteso
      for (const c of [K.imposta_acconto_1.valore, K.imposta_acconto_2.valore]) voce('Acconto imposta sostitutiva', c, a, 0, null, di(c, a));
      voce('Acconti gestione separata', K.contributi.valore, a, 0, null, inps.filter(v => eAccontoInps(v, a, P)));
    }
    if (S) {
      const dov = (c, rata) => R.accontiSuccessivi.filter(x => x.codice === c && (rata === undefined || x.rata === rata));
      const c1 = K.imposta_acconto_1.valore, c2 = K.imposta_acconto_2.valore, d1 = dov(c1)[0], d2 = dov(c2)[0];
      voce('Primo acconto imposta sostitutiva', c1, a + 1, d1?.importo_cent ?? 0, d1?.scadenza ?? null, di(c1, a + 1), opz);
      voce('Secondo o unico acconto imposta sostitutiva', c2, a + 1, d2?.importo_cent ?? 0, S.scadenze.secondo_acconto_imposta_rinviabile?.valore ?? d2?.scadenza ?? null, di(c2, a + 1));
      const acc = V.filter(v => v.debito_cent > 0 && eAccontoInps(v, a + 1, P)).sort((x, y) => (x.data < y.data ? -1 : 1));
      const attesi = R.accontiSuccessivi.filter(x => x.tributo === 'inps_gestione_separata');
      // il confine tra le due rate è la fine del termine differito della prima
      const prima = acc.filter(v => v.data <= piuGiorni(t.differita, 30)), seconda = acc.filter(v => !prima.includes(v));
      voce('Primo acconto gestione separata', K.contributi.valore, a + 1, attesi[0]?.importo_cent ?? 0, attesi[0]?.scadenza ?? null, prima, { ...opz, separata: true });
      voce('Secondo acconto gestione separata', K.contributi.valore, a + 1, attesi[1]?.importo_cent ?? 0, attesi[1]?.scadenza ?? null, seconda);
    }
    for (const b of R.bollo) voce(`Bollo ${b.trimestre}° trimestre`, b.codice, a, b.dovuto_cent, b.scadenza, di(b.codice, a));
    // crediti nati nell'anno a e usati in F24
    for (const [nome, cods, disp] of [['Credito imposta sostitutiva', [K.imposta_saldo.valore], R.righi.RX31_5 * 100], ['Credito gestione separata', K.contributi_tutti.valore, R.righi.RR8_2 * 100]]) {
      const us = V.filter(v => cods.includes(v.codice) && v.anno_rif === a && v.credito_cent > 0); us.forEach(v => usati.add(v));
      const u = somma(us, v => v.credito_cent);
      if (disp || u) righe.push({ voce: nome, codice: cods[0], anno_rif: a, disponibile_cent: disp, usato_cent: u, differenza_cent: disp - u, stato: u > disp ? 'usato più del disponibile' : u === disp ? 'usato tutto' : u ? 'usato in parte' : 'non usato' });
      if (u > disp) avviso('CREDITO_ECCEDENTE', 'errore', `${nome} ${a}: usato ${euro(u)}, disponibile ${euro(disp)}.`, u - disp, 'Riversare l’eccedenza dopo aver controllato la dichiarazione presentata.');
    }
  }

  if (noto) {
    const iva = V.filter(v => noto.iva_mensile.valore.includes(v.codice)); iva.forEach(v => usati.add(v));
    if (iva.length) avviso('IVA_ACQUISTI_ESTERI', 'attenzione', `Versamenti IVA (${iva.map(v => `${v.codice}/${v.anno_rif}: ${euro(v.debito_cent)}`).join(', ')}): un forfetario versa IVA mensile di solito per acquisti dall’estero in inversione contabile.`, somma(iva, v => v.debito_cent), 'Cercare le fatture dei fornitori esteri e le integrazioni TD17/TD18/TD19; controllare che non ce ne siano altre senza IVA versata.');
    for (const v of V.filter(v => !usati.has(v))) {
      if ([noto.interessi_inps.valore, noto.interessi_erario.valore, ...noto.bollo_accessori.valore].includes(v.codice)) { usati.add(v); righe.push({ voce: 'Interessi o sanzioni', codice: v.codice, anno_rif: v.anno_rif, dovuto_cent: null, versato_cent: v.debito_cent, differenza_cent: null, scadenza: null, stato: 'accessorio', nota: v.data }); }
      else if (noto.sanzioni.valore.includes(v.codice)) avviso('CODICE_SANZIONE', 'info', `Sanzione ${v.codice}/${v.anno_rif} versata il ${v.data}${iva.some(i => i.data === v.data) ? ', insieme a un versamento IVA: probabile ravvedimento' : ''}.`, v.debito_cent, 'Conservare la quietanza.');
      else avviso('CODICE_INSOLITO', 'attenzione', `Versamento con codice ${v.codice}/${v.anno_rif} del ${v.data} non abbinato a un dovuto calcolato.`, v.debito_cent || v.credito_cent, 'Controllare codice e anno di riferimento sulla quietanza.');
    }
  }
  return { righe, avvisi };
}
