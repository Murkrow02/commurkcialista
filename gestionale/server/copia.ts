import { join } from 'node:path';
import { XMLParser } from 'fast-xml-parser';
import PDFDocument from 'pdfkit';
import type { Db } from './db.ts';
import { impostazione } from './db.ts';
import type { Documenti } from './documenti.ts';
import type { Emittente, Riga } from './leggi.ts';
import { conti, ibanASpazi, type Conto } from './conti.ts';

export type Pagamento = { scadenza: string | null; conto: Omit<Conto, 'id' | 'predefinito'> | null };
const euro = (c: number) => (c / 100).toLocaleString('it-IT', { minimumFractionDigits: 2, useGrouping: 'always' }) + ' €', giorno = (d: string) => d.split('-').reverse().join('/');
const primo = (x: any) => Array.isArray(x) ? x[0] : x;
/** Scadenza, IBAN e diciture si leggono dall'XML: la copia deve dire quello che dice l'originale. */
function daXml(dati: Buffer): { scadenza: string | null; iban: string | null; norme: string[] } {
  const b = primo(new XMLParser({ removeNSPrefix: true, parseTagValue: false, ignoreAttributes: true }).parse(dati.toString('utf8')).FatturaElettronica.FatturaElettronicaBody), p = primo(primo(b.DatiPagamento)?.DettaglioPagamento), r = [b.DatiBeniServizi?.DatiRiepilogo].flat();
  return { scadenza: /^\d{4}-\d\d-\d\d/.exec(p?.DataScadenzaPagamento ?? '')?.[0] ?? null, iban: p?.IBAN ?? null, norme: [...new Set([...[b.DatiGenerali?.DatiGeneraliDocumento?.Causale].flat(), ...r.map((x: any) => x?.RiferimentoNormativo)].filter(Boolean).map(String))] };
}
export function datiCopia(db: Db, doc: Documenti, id: string) {
  const f = db.prepare('SELECT f.*, d.tipo documento_tipo FROM fatture f LEFT JOIN documenti d ON d.id = f.documento_id WHERE f.id = ?').get(id) as any; if (!f) throw new Error('Fattura non trovata.');
  const io = impostazione<Partial<Emittente>>(db, 'anagrafica', {}), c = db.prepare('SELECT * FROM clienti WHERE id = ?').get(f.cliente_id) as any, righe: Riga[] = f.righe ? JSON.parse(f.righe) : f.descrizione ? [{ descrizione: f.descrizione, importo_cent: f.importo_cent }] : [];
  if (!io.nome || !io.cognome || !io.piva) throw new Error('Mancano i tuoi dati: importa una tua fattura XML già emessa.'); if (!righe.length || !c) throw new Error('Manca la riga della fattura: scrivila, oppure importa il file XML.');
  let x: ReturnType<typeof daXml> | null = null; if (f.documento_tipo === 'fattura_xml') try { x = daXml(doc.leggi(f.documento_id)!.dati); } catch { /* file particolare: bastano i dati dell'archivio */ }
  const mio = `${io.nome} ${io.cognome}`, salvato = f.pagamento ? JSON.parse(f.pagamento) as Pagamento : null, tutti = conti(db);
  const conto: Pagamento['conto'] = salvato ? salvato.conto : x?.iban ? tutti.find(k => k.iban === x.iban) ?? { intestatario: mio, iban: x.iban, banca: null, bic: null, paypal: null, altro: null } : tutti[0] ?? null;
  const numero = id.split('/')[1]!, nota = f.tipo === 'nota_credito', nome = `${nota ? 'nota di credito' : 'fattura'} ${numero}/${id.slice(0, 4)}`;
  const mc = (db.prepare(`SELECT stato FROM invii WHERE tipo = 'fattura' AND fattura_id = ? ORDER BY id DESC LIMIT 1`).get(id) as { stato: string } | undefined)?.stato === 'non_recapitata';
  return { id, nome, nota, bozza: f.stato !== 'emessa', elettronica: !!f.elettronica, data: f.data as string, righe, totale: f.importo_cent as number, bollo: !!f.bollo_virtuale, storna: f.storna as string | null, io: { ...io, nome: mio }, cliente: c, norme: x?.norme ?? [], pagata: nota ? null : f.data_incasso as string | null, scadenza: salvato?.scadenza ?? x?.scadenza ?? null, conto: nota || f.data_incasso ? null : conto, causale: `Fattura ${numero}/${id.slice(0, 4)} del ${giorno(f.data)}`, mc, file: `copia-cortesia-${numero}-${id.slice(0, 4)}.pdf` };
}
export type Copia = ReturnType<typeof datiCopia>;
const estremi = (d: Copia): [string, string][] => { const c = d.conto; return c ? ([['Intestatario', c.intestatario], ['IBAN', ibanASpazi(c.iban)], ['Banca', c.banca], ['BIC', c.bic], ['Causale', d.causale], ['PayPal', c.paypal], ['Oppure', c.altro]] as [string, string | null][]).filter((r): r is [string, string] => !!r[1]) : []; };

export const oggettoCopia = (d: Copia) => `Copia di cortesia ${d.nome}`;
export const FRASE_MC = 'Il Sistema di Interscambio non è riuscito a recapitare l’originale: è disponibile nell’area riservata del sito dell’Agenzia delle Entrate, sezione Fatture e Corrispettivi.';
export const conFraseMc = (t: string) => t.includes(FRASE_MC) ? t : `${t}\n\n${FRASE_MC}`;
export function testoCopia(d: Copia): string {
  const t = [`Buongiorno,`, '', `in allegato la copia di cortesia della ${d.nome} del ${giorno(d.data)}.`, '', `Importo${d.nota ? ' stornato' : ''}: ${euro(d.totale)}`, ...(d.pagata ? ['Già pagata, grazie.'] : d.scadenza && !d.nota ? [`Da pagare entro il ${giorno(d.scadenza)}`] : [])], e = estremi(d);
  if (e.length) t.push('', ...e.map(([k, v]) => `${k}: ${v}`)); t.push('', d.elettronica ? 'La copia non ha valore fiscale: vale l’originale trasmesso al Sistema di Interscambio.' : 'La copia non ha valore fiscale: vale l’originale già emesso.', '', d.io.nome); return d.mc ? conFraseMc(t.join('\n')) : t.join('\n');
}

/** Onest, lo stesso carattere dell'app: copre l'alfabeto latino esteso. Le altre lettere perdono l'accento o diventano "?", senza far fallire la copia. */
const CARATTERI = { normale: 'Onest-Regular.ttf', grasso: 'Onest-SemiBold.ttf' }, carattere = (f: string) => join(import.meta.dirname, 'caratteri', f);
const AMMESSI = /[\x20-\x7e\xa0-\xa3\xa5\xa7-\xab\xae-\xb4\xb6-\u017fȘșȚț€‚„…‹›‘’“”•–—™−]/;
export const perPdf = (t: string) => [...t.normalize('NFC').replace(/\s+/g, ' ')].map(c => { if (AMMESSI.test(c)) return c; const s = c.normalize('NFKD').replace(/\p{M}/gu, ''); return s && [...s].every(x => AMMESSI.test(x)) ? s : '?'; }).join('');
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const perEsteso = (d: string) => { const [a, m, g] = d.split('-').map(Number); return `${g}${g === 1 ? '°' : ''} ${MESI[m! - 1]} ${a}`; };
type Stile = { dim?: number; c?: string; b?: boolean; destra?: boolean; link?: string };
/** Foglio bianco con il pagamento in fondo. Se le righe sono tante continua su altre pagine, e il blocco finale resta sempre intero. */
export async function pdfCopia(d: Copia): Promise<Buffer> {
  const M = 56, L = 595.28 - 2 * M, ALTO = 841.89, FONDO = ALTO - 56, VERDE = '#00695a', TESTO = '#10282b', TENUE = '#53686c', p = new PDFDocument({ size: 'A4', margin: 0, bufferPages: true, lang: 'it', info: { Title: perPdf(oggettoCopia(d)), Author: perPdf(d.io.nome) } }), pezzi: Buffer[] = [];
  const fine = new Promise<Buffer>((ok, no) => { p.on('data', (b: Buffer) => pezzi.push(b)); p.on('end', () => ok(Buffer.concat(pezzi))); p.on('error', no); });
  for (const [k, f] of Object.entries(CARATTERI)) p.registerFont(k, carattere(f));
  const stile = ({ dim = 10, c = TESTO, b = false }: Stile) => p.font(b ? 'grasso' : 'normale').fontSize(dim).fillColor(c), alto = (t: string, w: number, s: Stile = {}) => { stile(s); return p.heightOfString(perPdf(t), { width: w, lineGap: 2.5 }); };
  /** Scrive e restituisce l'altezza occupata. */
  const scrivi = (t: string, x: number, y: number, w: number, s: Stile = {}) => { const h = alto(t, w, s); p.text(perPdf(t), x, y, { width: w, lineGap: 2.5, align: s.destra ? 'right' : 'left', ...(s.link ? { link: s.link } : {}) }); return h; };
  const linea = (y: number, c = '#dbe4e4', s = 0.8) => p.moveTo(M, y).lineTo(M + L, y).lineWidth(s).strokeColor(c).stroke();
  let y = 54; const spazio = (h: number) => { if (y + h > FONDO) { p.addPage(); y = M; return true; } return false; };
  scrivi('Copia di cortesia', M + 300, y + 2, L - 300, { c: TENUE, destra: true }); y += Math.max(64, scrivi(d.io.nome, M, y, 290, { dim: 13, b: true }) + 47);
  y += scrivi(d.nome[0]!.toUpperCase() + d.nome.slice(1), M, y, L, { dim: 32, b: true }) + 2; const data = perEsteso(d.data) + (d.nota && d.storna ? `, storna la fattura ${d.storna.split('/').reverse().join('/')}` : ''); scrivi(data, M, y, L, { dim: 12, c: TENUE });
  if (d.bozza) { const t = 'Bozza, non ancora emessa', x = M + p.widthOfString(data) + 14; stile({ dim: 8.5, b: true }); p.roundedRect(x, y - 1, p.widthOfString(t) + 20, 19, 9.5).fill('#fbeadd'); scrivi(t, x + 10, y + 3, 200, { dim: 8.5, b: true, c: '#87390a' }); }
  y += 40; linea(y); y += 20;
  const parte = (titolo: string, nome: string, s: any, piva: string | null, cf: string | null, x: number) => {
    const w = L / 2 - 16; let z = y; scrivi(titolo, x, z, w, { dim: 9, c: TENUE }); z += 16; z += scrivi(nome, x, z, w, { dim: 12, b: true }) + 3;
    for (const r of [s?.via, [s?.cap, s?.comune, s?.provincia && `(${s.provincia})`].filter(Boolean).join(' '), piva && `Partita IVA ${piva}`, cf && cf !== piva && `Codice fiscale ${cf}`]) if (r) z += scrivi(r, x, z, w, { dim: 9.5, c: TENUE }) + 1; return z;
  };
  y = Math.max(parte('Da', d.io.nome, d.io.sede, d.io.piva ?? null, d.io.cf ?? null, M), parte('Per', d.cliente.nome, d.cliente, d.cliente.piva, d.cliente.cf, M + L / 2 + 16)) + 32;
  const testa = () => { scrivi('Descrizione', M, y, 200, { dim: 9, c: TENUE }); scrivi('Prezzo', M + L - 110, y, 110, { dim: 9, c: TENUE, destra: true }); y += 18; linea(y, TESTO, 1); }; testa();
  for (const r of d.righe) { const h = alto(r.descrizione, L - 130, { dim: 11 }); if (spazio(h + 22)) testa(); scrivi(r.descrizione, M, y + 12, L - 130, { dim: 11 }); scrivi(euro(r.importo_cent), M + L - 120, y + 12, 120, { dim: 11, destra: true }); y += h + 22; linea(y); }
  spazio(62); y += 20; scrivi(d.nota ? 'Totale stornato' : 'Totale', M, y + 9, L / 2, { dim: 13, b: true }); scrivi(euro(d.totale), M + 150, y, L - 150, { dim: 26, b: true, c: VERDE, destra: true }); y += 42;
  const quando: [string, string][] = d.pagata ? [['Pagata il', perEsteso(d.pagata)]] : d.scadenza && !d.nota ? [['Entro il', perEsteso(d.scadenza)]] : [], voci = [...quando, ...estremi(d)], X = M + 230, forte = (k: string): Stile => ({ dim: 11, b: ['IBAN', 'Entro il', 'Pagata il'].includes(k) });
  const note = [...d.norme.map(t => t.replace(/\.?$/, '.')), ...(d.bollo ? ['Imposta di bollo da 2,00 € assolta in modo virtuale.'] : []), `Copia di cortesia priva di valore fiscale. ${d.bozza ? 'L’originale sarà quello trasmesso al Sistema di Interscambio dell’Agenzia delle Entrate.' : d.elettronica ? 'L’originale è quello trasmesso al Sistema di Interscambio dell’Agenzia delle Entrate.' : 'L’originale è la fattura già emessa.'}`];
  const piccolo: Stile = { dim: 8.5, c: TENUE }, hVoci = voci.reduce((t, [k, v]) => t + alto(v, M + L - X, forte(k)) + 7, 0), hNote = note.reduce((t, n) => t + alto(n, L, piccolo) + 2, 0), hFine = (voci.length ? hVoci + 36 : 0) + hNote + 13;
  spazio(hFine + 24); y = Math.max(y + 24, FONDO - hFine);
  if (voci.length) { linea(y, TESTO, 1); y += 18; scrivi(d.pagata ? 'Pagamento' : 'Come pagare', M, y, 140, { dim: 13, b: true }); for (const [k, v] of voci) { scrivi(k, M + 150, y + 1, 78, { c: TENUE }); y += scrivi(v, X, y, M + L - X, { ...forte(k), ...(k === 'PayPal' ? { link: v } : {}) }) + 7; } y += 18; }
  linea(y); y += 13; for (const t of note) y += scrivi(t, M, y, L, piccolo) + 2;
  const { count } = p.bufferedPageRange(); if (count > 1) for (let i = 0; i < count; i++) { p.switchToPage(i); scrivi(`Copia di cortesia ${d.nome}, priva di valore fiscale`, M, ALTO - 38, 360, piccolo); scrivi(`Pagina ${i + 1} di ${count}`, M + 360, ALTO - 38, L - 360, { ...piccolo, destra: true }); }
  p.end(); return fine;
}
