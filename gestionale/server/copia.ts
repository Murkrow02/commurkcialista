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
  return { id, nome, nota, bozza: f.stato !== 'emessa', elettronica: !!f.elettronica, data: f.data as string, righe, totale: f.importo_cent as number, bollo: !!f.bollo_virtuale, storna: f.storna as string | null, io: { ...io, nome: mio }, cliente: c, norme: x?.norme ?? [], pagata: nota ? null : f.data_incasso as string | null, scadenza: salvato?.scadenza ?? x?.scadenza ?? null, conto: nota || f.data_incasso ? null : conto, causale: `Saldo fattura ${numero} del ${giorno(f.data)}`, mc, file: `copia-cortesia-${numero}-${id.slice(0, 4)}.pdf` };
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

/** I caratteri di serie dei PDF coprono l'alfabeto latino occidentale: gli altri perdono l'accento o diventano "?", senza far fallire la copia. */
const AMMESSI = /[\x20-\x7e\xa0-\xff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/;
export const perPdf = (t: string) => [...t.normalize('NFC').replace(/\s+/g, ' ')].map(c => { if (AMMESSI.test(c)) return c; const s = c.normalize('NFKD').replace(/\p{M}/gu, ''); return s && [...s].every(x => AMMESSI.test(x)) ? s : '?'; }).join('');
export async function pdfCopia(d: Copia): Promise<Buffer> {
  const M = 50, L = 595.28 - 2 * M, FONDO = 841.89 - 70, VERDE = '#00695a', TESTO = '#10282b', TENUE = '#53686c', p = new PDFDocument({ size: 'A4', margin: M, bufferPages: true, lang: 'it', info: { Title: perPdf(oggettoCopia(d)), Author: perPdf(d.io.nome) } }), pezzi: Buffer[] = [];
  const fine = new Promise<Buffer>((ok, no) => { p.on('data', (b: Buffer) => pezzi.push(b)); p.on('end', () => ok(Buffer.concat(pezzi))); p.on('error', no); });
  const stile = (dim: number, colore = TESTO, grasso = false) => p.font(grasso ? 'Helvetica-Bold' : 'Helvetica').fontSize(dim).fillColor(colore), alto = (t: string, w: number) => p.heightOfString(perPdf(t), { width: w }), scrivi = (t: string, x: number, y: number, w: number, o: object = {}) => p.text(perPdf(t), x, y, { width: w, ...o });
  let y = M; const spazio = (h: number) => { if (y + h > FONDO) { p.addPage(); y = M; } };
  stile(24, TESTO, true); scrivi(d.nome[0]!.toUpperCase() + d.nome.slice(1), M, y, L); y += 32; stile(11, TENUE); scrivi(`Del ${giorno(d.data)}${d.nota && d.storna ? `, storna la fattura ${d.storna.split('/').reverse().join('/')}` : ''}`, M, y, L); y += 26;
  const avviso = `${d.bozza ? 'BOZZA, NON ANCORA EMESSA. ' : ''}Copia di cortesia priva di valore fiscale. ${d.bozza ? 'L’originale sarà quello trasmesso al Sistema di Interscambio.' : d.elettronica ? 'L’originale è quello trasmesso al Sistema di Interscambio.' : 'L’originale è la fattura già emessa.'}`;
  stile(10.5, '#87390a', true); const ha = alto(avviso, L - 28) + 20; p.roundedRect(M, y, L, ha, 9).fill('#fbeadd'); stile(10.5, '#87390a', true); scrivi(avviso, M + 14, y + 10, L - 28); y += ha + 24;
  const parte = (titolo: string, nome: string, s: any, piva: string | null, cf: string | null, x: number) => {
    const w = L / 2 - 14; let z = y; stile(9, TENUE); scrivi(titolo, x, z, w); z += 14; stile(12, TESTO, true); scrivi(nome, x, z, w); z += alto(nome, w) + 3; stile(10);
    for (const r of [s?.via, [s?.cap, s?.comune, s?.provincia && `(${s.provincia})`].filter(Boolean).join(' '), piva && `Partita IVA ${piva}`, cf && cf !== piva && `Codice fiscale ${cf}`]) if (r) { scrivi(r, x, z, w); z += alto(r, w) + 2; } return z;
  };
  y = Math.max(parte('Da', d.io.nome, d.io.sede, d.io.piva ?? null, d.io.cf ?? null, M), parte('Per', d.cliente.nome, d.cliente, d.cliente.piva, d.cliente.cf, M + L / 2 + 14)) + 24;
  const linea = (c = '#dfe6e7') => p.moveTo(M, y).lineTo(M + L, y).lineWidth(1).strokeColor(c).stroke();
  stile(9, TENUE); scrivi('Descrizione', M, y, L - 120); scrivi('Prezzo', M + L - 110, y, 110, { align: 'right' }); y += 16; linea('#a9b9bd');
  for (const r of d.righe) { stile(11); const h = alto(r.descrizione, L - 130); spazio(h + 20); stile(11); scrivi(r.descrizione, M, y + 9, L - 130); scrivi(euro(r.importo_cent), M + L - 120, y + 9, 120, { align: 'right' }); y += h + 18; linea(); }
  spazio(44); stile(16, VERDE, true); scrivi(d.nota ? 'Totale stornato' : 'Totale', M, y + 13, L / 2); scrivi(euro(d.totale), M + L / 2, y + 13, L / 2, { align: 'right' }); y += 46;
  const e = estremi(d), scad = d.pagata ? `Pagata il ${giorno(d.pagata)}` : d.scadenza && !d.nota ? `Da pagare entro il ${giorno(d.scadenza)}` : null;
  if (e.length) {
    stile(10.5); const alte = e.map(([, v]) => alto(v, L - 130) + 6), h = alte.reduce((a, b) => a + b, 0) + (scad ? 52 : 34); spazio(h + 10); p.roundedRect(M, y, L, h, 11).fill('#e3f2ef'); let z = y + 16; if (scad) { stile(12, TESTO, true); scrivi(scad, M + 16, z, L - 32); z += 21; }
    e.forEach(([k, v], i) => { stile(10.5, TENUE); scrivi(k, M + 16, z, 80); stile(10.5, TESTO, k === 'IBAN'); scrivi(v, M + 100, z, L - 116, k === 'PayPal' ? { link: v } : {}); z += alte[i]!; }); y += h + 20;
  } else if (scad) { spazio(24); stile(12, TESTO, true); scrivi(scad, M, y, L); y += 26; }
  for (const t of [...d.norme, ...(d.bollo ? ['Imposta di bollo assolta in modo virtuale: 2,00 €'] : [])]) { stile(9, TENUE); const h = alto(t, L); spazio(h + 4); stile(9, TENUE); scrivi(t, M, y, L); y += h + 4; }
  const { count } = p.bufferedPageRange(); for (let i = 0; i < count; i++) { p.switchToPage(i); p.page.margins.bottom = 0; stile(8.5, TENUE); scrivi(`Copia di cortesia priva di valore fiscale. Pagina ${i + 1} di ${count}`, M, 841.89 - 42, L, { align: 'center', lineBreak: false }); }
  p.end(); return fine;
}
