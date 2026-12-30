import { spawnSync } from 'node:child_process';
import { leggiDichiarazione } from './dichiarazione.ts';
import { centesimi, dataIso, type Lettura, type Versamento } from './leggi.ts';

/** Testo del PDF con le colonne al loro posto (poppler). Il file passa da stdin: nessuna copia in chiaro su disco. */
export function testoPdf(dati: Buffer): string | null {
  if (dati.subarray(0, 1024).indexOf('%PDF-') < 0) throw new Error('Il file non è un PDF.');
  const r = spawnSync('pdftotext', ['-layout', '-enc', 'UTF-8', '-', '-'], { input: dati, timeout: 20e3, maxBuffer: 20e6, env: { PATH: process.env.PATH ?? '' } });
  if (r.error && (r.error as NodeJS.ErrnoException).code === 'ENOENT') throw new Error('Manca il programma pdftotext (pacchetto poppler).');
  return r.status === 0 ? r.stdout.toString('utf8') : null;
}
const IMP = /\d{1,3}(?:\.\d{3})*,\d{2}(?!\d)/g;
const cifre = (s: string) => { const x = s.replace(/\s/g, ''); if (!/^\d{8}$/.test(x)) throw new Error('Data del versamento non leggibile.'); return dataIso(`${x.slice(0, 2)}/${x.slice(2, 4)}/${x.slice(4)}`); };
const somma = (v: Versamento[], k: 'debito_cent' | 'credito_cent') => v.reduce((t, x) => t + x[k], 0);

/** Riconosce quietanza telematica, modello F24, attestazione del bollo e dichiarazione dei redditi. Se i conti non tornano con i totali stampati, si ferma. */
export function leggiPdf(tutto: string, mioCf?: string): Lettura | null {
  const pagine = tutto.split('\f'), t = pagine[0]!, compatto = t.replace(/(?<=\b[A-Z0-9]) (?=[A-Z0-9]\b)/g, '');
  const mio = () => { if (mioCf && !compatto.includes(mioCf)) throw new Error('Il documento è intestato a un altro codice fiscale.'); };
  if (/QUIETANZA DI VERSAMENTO/.test(t)) {
    mio(); if (pagine.slice(1).some(p => /^\s*(ERARIO|INPS|REGIONI|IMU)\s+\S/m.test(p))) throw new Error('Quietanza su più pagine: inserire le righe a mano.');
    const data = cifre(/DATA DEL VERSAMENTO\s+((?:\d\s+){8})/.exec(t)?.[1] ?? ''), v: Versamento[] = [], corpo = t.slice(t.indexOf('DETTAGLIO DEI TRIBUTI'));
    for (const r of corpo.split('\n')) {
      const imp = r.match(IMP); if (!imp) continue; const e = /^\s*ERARIO\s+([A-Z0-9]{4})\s+(?:[\d/ ]+\s)?(20\d\d)\s/.exec(r), i = /^\s*INPS\s+\d{4}\s+([A-Z0-9]{3,5})\s.*?\d{1,2}\s+20\d\d\s+\d{1,2}\s+(20\d\d)\s/.exec(r), m = e ?? i;
      if (!m || imp.length !== 2) throw new Error('Riga della quietanza non riconosciuta: inserirla a mano.');
      v.push({ data, codice: m[1]!, anno_rif: +m[2]!, debito_cent: centesimi(imp[0]!), credito_cent: centesimi(imp[1]!) });
    }
    const s = /Saldo delega\s+([\d\s.,]+?)\n\s*giorno/.exec(t)?.[1]?.replace(/\s/g, '').replace(/,+/g, ',');
    if (!v.length || !s || centesimi(s) !== somma(v, 'debito_cent') - somma(v, 'credito_cent')) throw new Error('Le righe lette non corrispondono al saldo della quietanza.');
    return { tipo: 'f24_quietanza', anno: +data.slice(0, 4), versamenti: v, avvisi: [] };
  }
  if (/MODELLO DI PAGAMENTO/.test(t) && /SEZIONE ERARIO/.test(t)) {
    mio(); const v: Omit<Versamento, 'data'>[] = []; let colCredito = 0, tot = 0, totC = 0;
    for (const r of t.split('\n')) {
      const h = r.indexOf('importi a credito'); if (h >= 0) colCredito = h;
      const imp = [...r.matchAll(IMP)]; if (!imp.length || !colCredito) continue;
      const lato = (x: RegExpMatchArray) => x.index! + x[0].length > colCredito + 2 ? 'c' : 'd';
      if (/TOTALE\s+[A-Z]\s/.test(r)) { // debito, credito (se c'è), saldo della sezione
        const cr = imp.filter(x => lato(x) === 'c'); for (const x of imp) if (lato(x) === 'd') tot += centesimi(x[0]); if (cr.length > 1) totC += centesimi(cr[0]![0]); continue;
      }
      const e = /(?:^|\s)([A-Z0-9]{4})\s+(?:\d\d ?\/? ?\d\d\s+)?(20\d\d)\s+(?=[\d.]+,\d\d)/.exec(r), i = /(?:^|\s)\d{4}\s+([A-Z]{2,4}\w?)\s.*?\d{1,2}\s*20\d\d\s+\d{1,2}\s*(20\d\d)\s+(?=[\d.]+,\d\d)/.exec(r), m = i ?? e;
      if (!m) continue; const x = imp.find(y => y.index! >= m.index + m[0].trimEnd().length)!, c = centesimi(x[0]);
      v.push({ codice: m[1]!, anno_rif: +m[2]!, debito_cent: lato(x) === 'd' ? c : 0, credito_cent: lato(x) === 'c' ? c : 0 });
    }
    if (!v.length || v.reduce((s, x) => s + x.debito_cent, 0) !== tot || v.reduce((s, x) => s + x.credito_cent, 0) !== totC) throw new Error('Le righe lette non corrispondono ai totali del modello F24: inserirle a mano.');
    const g = t.slice(t.indexOf('ESTREMI DEL VERSAMENTO')).match(/^\s*((?:\d ){7}\d)(?=\s|$)/m)?.[1]; if (!g) return { tipo: 'f24_predisposto', anno: v[0]!.anno_rif, campi: { righe: v }, avvisi: ['F24 senza data di pagamento: archiviato come da pagare, nessun versamento registrato.'] };
    const data = cifre(g), avvisi = v.some(x => x.credito_cent) ? ['Il modello contiene crediti: controllare gli importi prima di confermare.'] : [];
    return { tipo: 'f24_quietanza', anno: +data.slice(0, 4), versamenti: v.map(x => ({ data, ...x })), avvisi };
  }
  if (/Attestazione di pagamento/.test(t) && /Imposta di bollo/i.test(t)) {
    mio(); const c = (k: string) => new RegExp(`${k}[^:\\n]*:\\s*(.+?)\\s*$`, 'm').exec(t)?.[1] ?? ''; if (!/^Pagamento avvenuto$/.test(c('Stato'))) throw new Error('Il pagamento del bollo non risulta avvenuto.');
    const data = dataIso(c('Data addebito')), anno = +c('Anno'), codice = c('Codice tributo imposta'), q = +codice.slice(3); if (!/^252[1-4]$/.test(codice)) throw new Error('Codice tributo del bollo non riconosciuto.');
    if (centesimi(c('Totale imposta calcolata')) !== centesimi(c('Totale pagamento'))) throw new Error('Il pagamento comprende sanzioni o interessi: inserire le righe a mano.');
    return { tipo: 'bollo', anno, periodo: `${anno}-T${q}`, versamenti: [{ data, codice, anno_rif: anno, debito_cent: centesimi(c('Totale pagamento')), credito_cent: 0 }], avvisi: [] };
  }
  return leggiDichiarazione(tutto, mioCf);
}
