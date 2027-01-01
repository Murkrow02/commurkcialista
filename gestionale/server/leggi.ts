import { XMLParser } from 'fast-xml-parser';
import type { Dichiarazione } from './dichiarazione.ts';
import { leggiPdf, testoPdf } from './pdf.ts';

export type Sede = { via: string; cap: string; comune: string; provincia: string | null };
export type Emittente = { piva: string; cf: string; nome: string; cognome: string; sede: Sede; iban: string | null };
export type Riga = { descrizione: string; importo_cent: number };
export type Fattura = { righe?: Riga[] | null; id: string; tipo: 'fattura' | 'nota_credito'; data: string; importo_cent: number; elettronica: boolean; bollo_virtuale: boolean; sdi: string | null; descrizione: string | null; /** Nota di credito: la fattura citata nel file, da confermare. */ storna?: string | null; cliente: { piva: string | null; cf: string | null; nome: string; sdi?: string | null; pec?: string | null; sede?: Sede } };
export type Ricevuta = { numero: string; data: string; fornitore_piva: string; fornitore: string; imponibile_cent: number; imposta_cent: number; sdi: string };
export type Versamento = { data: string; codice: string; anno_rif: number; debito_cent: number; credito_cent: number };
export type Lettura = { tipo: string; anno: number | null; periodo?: string | null; fatture?: Fattura[]; ricevute?: Ricevuta[]; versamenti?: Versamento[]; inps?: { anno: number; reddito_cent: number; contributi_cent: number; mesi: number | null }[]; emittente?: Emittente | null; dichiarazione?: Dichiarazione; campi?: Record<string, unknown>; avvisi: string[] };

/** "1.234,56", "1234.56" o "000000000123,00" in centesimi, senza virgola mobile. */
export function centesimi(s: string): number {
  let t = s.trim().replace(/[€\s']/g, ''); if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(t); if (!m) throw new Error(`Importo non leggibile: ${s}`);
  const dec = (m[3] ?? '').padEnd(2, '0'); if (/[1-9]/.test(dec.slice(2))) throw new Error(`Importo con più di due decimali: ${s}`);
  return (m[1] ? -1 : 1) * (Number(m[2]) * 100 + Number(dec.slice(0, 2)));
}
export function dataIso(s: string): string {
  const t = s.trim(), m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t), r = m ? `${m[3]}-${m[2]}-${m[1]}` : t.slice(0, 10), d = new Date(r + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r) || Number.isNaN(+d) || d.toISOString().slice(0, 10) !== r) throw new Error(`Data non valida: ${s}`);
  return r;
}
export function csv(testo: string): Record<string, string>[] {
  const righe: string[][] = []; let r: string[] = [], c = '', q = false; const t = testo.replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i++) {
    const x = t[i]!;
    if (q) { if (x === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += x; }
    else if (x === '"' && c === '') q = true; else if (x === ';') { r.push(c); c = ''; }
    else if (x === '\n') { r.push(c.replace(/\r$/, '')); if (r.some(Boolean)) righe.push(r); r = []; c = ''; } else c += x;
  }
  r.push(c.replace(/\r$/, '')); if (r.some(Boolean)) righe.push(r);
  const [testa, ...corpo] = righe; if (!testa) return [];
  return corpo.map(v => { if (v.length !== testa.length) throw new Error('Riga CSV con un numero di colonne diverso dall’intestazione.'); return Object.fromEntries(testa.map((k, i) => [k.trim(), v[i]!.trim().replace(/^'(.*)'$/s, '$1').trim()])); });
}
const vuoto = (s?: string) => !s || s === 'Non presente' ? null : s;
/** "2/2023" o "18" diventano "2023/2". Il formato resta quello che il motore usa per trovare i buchi. */
function identificativo(numero: string, data: string, nota: boolean) {
  const n = /^(?:NC\/?)?(\d+)(?:\/(\d{4}))?$/i.exec(numero.trim()); if (!n) throw new Error(`Numero documento non riconosciuto: ${numero}`);
  return `${n[2] ?? data.slice(0, 4)}/${nota ? 'NC' : ''}${Number(n[1])}`;
}
function trimestre(date: string[]) { const p = new Set(date.map(d => `${d.slice(0, 4)}-T${Math.ceil(+d.slice(5, 7) / 3)}`)); return p.size === 1 ? [...p][0]! : null; }

function leggiCsv(testo: string): Lettura {
  const r = csv(testo); if (!r.length) throw new Error('CSV senza righe.');
  if ('Partita IVA cliente' in r[0]!) {
    const fatture = r.map((x): Fattura => {
      const data = dataIso(x['Data emissione']!), nota = /credito/i.test(x['Tipo documento'] ?? '');
      return { id: identificativo(x['Numero fattura / Documento']!, data, nota), tipo: nota ? 'nota_credito' : 'fattura', data, importo_cent: Math.abs(centesimi(x['Imponibile/Importo (totale in euro)']!)), elettronica: true, bollo_virtuale: /^s/i.test(x['Bollo virtuale'] ?? ''), sdi: vuoto(x['Sdi/file']), descrizione: null, cliente: { piva: vuoto(x['Partita IVA cliente']), cf: vuoto(x['Codice fiscale cliente']), nome: vuoto(x['Denominazione cliente']) ?? 'Senza nome' } };
    });
    return { tipo: 'fatture_emesse_csv', anno: +fatture[0]!.data.slice(0, 4), periodo: trimestre(fatture.map(f => f.data)), fatture, avvisi: [] };
  }
  if ('Identificativo Fornitore' in r[0]!) {
    const ricevute = r.map(x => ({ numero: x['Numero fattura / Documento']!, data: dataIso(x['Data emissione fattura']!), fornitore_piva: x['Identificativo Fornitore']!, fornitore: x['Denominazione fornitore']!, imponibile_cent: centesimi(x['Imponibile / Importo']!), imposta_cent: centesimi(x['Imposta (totale in euro)']!), sdi: x['Sdi/file']! }));
    return { tipo: 'fatture_ricevute_csv', anno: +ricevute[0]!.data.slice(0, 4), periodo: trimestre(ricevute.map(f => f.data)), ricevute, avvisi: [] };
  }
  throw new Error('CSV non riconosciuto: non è un’esportazione di fatture dal portale.');
}

const sede = (s: any): Sede => ({ via: [s.Indirizzo, s.NumeroCivico].filter(Boolean).join(' '), cap: s.CAP, comune: s.Comune, provincia: s.Provincia ?? null });
const lista = <T>(x: T | T[] | undefined): T[] => x === undefined ? [] : Array.isArray(x) ? x : [x];
function leggiXml(testo: string, mia?: string): Lettura {
  if (/<!DOCTYPE|<!ENTITY/i.test(testo)) throw new Error('XML con DOCTYPE: rifiutato.');
  const x = new XMLParser({ removeNSPrefix: true, parseTagValue: false, ignoreAttributes: true }).parse(testo);
  const fe = x.FatturaElettronica;
  if (fe) {
    const h = fe.FatturaElettronicaHeader, ced = h.CedentePrestatore.DatiAnagrafici.IdFiscaleIVA.IdCodice as string, avvisi: string[] = [];
    if (mia && ced !== mia) throw new Error('La fattura è emessa da un’altra partita IVA: non è una tua fattura attiva.');
    const cc = h.CessionarioCommittente, a = cc.DatiAnagrafici, io = h.CedentePrestatore, ia = io.DatiAnagrafici;
    const fatture = lista<any>(fe.FatturaElettronicaBody).map((b): Fattura => {
      const g = b.DatiGenerali.DatiGeneraliDocumento, nota = g.TipoDocumento === 'TD04', data = dataIso(g.Data), righe = lista<any>(b.DatiBeniServizi.DettaglioLinee);
      if (!['TD01', 'TD04', 'TD06'].includes(g.TipoDocumento)) throw new Error(`Tipo documento ${g.TipoDocumento} non gestito: va inserito a mano.`);
      const tot = lista<any>(b.DatiBeniServizi.DatiRiepilogo).reduce((t, r) => t + centesimi(r.ImponibileImporto), 0);
      if (nota) avvisi.push('Nota di credito: controlla quale fattura storna.');
      let dett: Riga[] | null = null; try { dett = righe.map(r => ({ descrizione: String(r.Descrizione), importo_cent: Math.abs(centesimi(r.PrezzoTotale)) })); } catch { /* prezzi con più di due decimali: restano solo le descrizioni */ }
      if (dett && dett.reduce((s, r) => s + r.importo_cent, 0) !== Math.abs(tot)) dett = null;
      const col = lista<any>(b.DatiGenerali.DatiFattureCollegate); let storna: string | null = null; if (nota && col.length === 1) try { storna = identificativo(String(col[0].IdDocumento), col[0].Data ? dataIso(col[0].Data) : data, false); } catch { /* numero con un altro formato: lo scrive il titolare */ }
      return { ...(nota ? { storna } : {}), righe: dett, id: identificativo(g.Numero, data, nota), tipo: nota ? 'nota_credito' : 'fattura', data, importo_cent: Math.abs(tot), elettronica: true, bollo_virtuale: g.DatiBollo?.BolloVirtuale === 'SI', sdi: null, descrizione: righe.map(r => r.Descrizione).join('; '), cliente: { piva: a.IdFiscaleIVA?.IdCodice ?? null, cf: a.CodiceFiscale ?? null, nome: a.Anagrafica.Denominazione ?? `${a.Anagrafica.Nome} ${a.Anagrafica.Cognome}`, sdi: h.DatiTrasmissione?.CodiceDestinatario ?? null, pec: h.DatiTrasmissione?.PECDestinatario ?? null, sede: sede(cc.Sede) } };
    });
    const pag = lista<any>(lista<any>(fe.FatturaElettronicaBody)[0].DatiPagamento)[0], iban = lista<any>(pag?.DettaglioPagamento)[0]?.IBAN ?? null;
    const emittente = mia && ia.Anagrafica.Nome && ia.CodiceFiscale ? { piva: ced, cf: ia.CodiceFiscale, nome: ia.Anagrafica.Nome, cognome: ia.Anagrafica.Cognome, sede: sede(io.Sede), iban } : null;
    return { tipo: 'fattura_xml', anno: +fatture[0]!.data.slice(0, 4), fatture, emittente, avvisi };
  }
  if (x.EstrattoConto) {
    const inps = lista<any>(x.EstrattoConto.RegimeParasubordinati?.Parasubordinati?.RigaParasubordinati).filter(r => r.TipoAttivitaOContribuzione?.Codice === 'P').map(r => ({ anno: +r.AnnoSolare, reddito_cent: centesimi(r.RedditoImponibile), contributi_cent: centesimi(r.ContributiVersati), mesi: Number(Object.entries(r).find(([k]) => /mesi/i.test(k))?.[1]) || null }));
    const d = x.EstrattoConto.Aggiornamento.DataEmissioneEstratto;
    return { tipo: 'inps_estratto', anno: +d.Anno, periodo: `${d.Anno}-${d.Mese}-${d.Giorno}`, inps, avvisi: [] };
  }
  return { tipo: 'altro', anno: null, avvisi: ['XML archiviato, ma senza dati letti: tipo non riconosciuto.'] };
}

/** Riconosce un file e ne estrae i campi. Non scrive nulla: la conferma spetta al titolare. */
export function leggi(nome: string, dati: Buffer, mia?: string, mioCf?: string): Lettura {
  const est = nome.toLowerCase().split('.').at(-1);
  if (est === 'csv') return leggiCsv(dati.toString('utf8'));
  if (est === 'xml') return leggiXml(dati.toString('utf8'), mia);
  if (est === 'pdf') {
    const t = testoPdf(dati);
    try { const l = t && leggiPdf(t, mioCf); if (l) return l; }
    catch (e) { const m = (e as Error).message; if (!m.includes('a mano')) throw e; return { tipo: 'altro', anno: null, avvisi: [`${m} Il file si può comunque archiviare.`] }; }
  }
  if (['pdf', 'png', 'jpg', 'jpeg', 'xlsx'].includes(est ?? '')) return { tipo: 'altro', anno: null, avvisi: ['File archiviato: scegliere il tipo e inserire a mano i campi principali.'] };
  throw new Error('Formato non accettato.');
}
