import { strToU8, zipSync, type Zippable } from 'fflate';
import type { Db } from './db.ts';
import type { Allegati } from './allegati.ts';
import type { Documenti } from './documenti.ts';
import { calcola, oggi } from './calcolo.ts';
import { progetti } from './progetti.ts';

type Cella = string | number | null | { euro: number } | { data: string };
type Foglio = { nome: string; testa: string[]; larghe: number[]; righe: Cella[][] };
const esc = (s: string) => s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const col = (i: number) => String.fromCharCode(65 + i); // meno di 26 colonne
/** Scrive un file Excel vero: importi come numeri, date come date, testi mai interpretati come formule. */
export function xlsx(fogli: Foglio[]): Uint8Array {
  const cella = (v: Cella, r: number, c: number, s = 0) => { const a = `${col(c)}${r}`; if (v === null || v === '') return ''; if (typeof v === 'number') return `<c r="${a}"><v>${v}</v></c>`; if (typeof v === 'string') return `<c r="${a}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`; if ('euro' in v) return `<c r="${a}" s="2"><v>${v.euro / 100}</v></c>`; return `<c r="${a}" s="3"><v>${Date.parse(v.data) / 864e5 + 25569}</v></c>`; };
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'http://schemas.openxmlformats.org/', M = NS + 'spreadsheetml/2006/main', D = NS + 'officeDocument/2006/relationships', P = NS + 'package/2006/', T = 'application/vnd.openxmlformats-officedocument.spreadsheetml.', f: Zippable = {};
  fogli.forEach((x, i) => { f[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(`${X}<worksheet xmlns="${M}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${x.larghe.map((w, k) => `<col min="${k + 1}" max="${k + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${[x.testa as Cella[], ...x.righe].map((r, k) => `<row r="${k + 1}">${r.map((v, c) => cella(v, k + 1, c, k ? 0 : 1)).join('')}</row>`).join('')}</sheetData><autoFilter ref="A1:${col(x.testa.length - 1)}${x.righe.length + 1}"/></worksheet>`); });
  f['xl/workbook.xml'] = strToU8(`${X}<workbook xmlns="${M}" xmlns:r="${D}"><sheets>${fogli.map((x, i) => `<sheet name="${esc(x.nome)}" sheetId="${i + 1}" r:id="r${i + 1}"/>`).join('')}</sheets></workbook>`);
  f['xl/_rels/workbook.xml.rels'] = strToU8(`${X}<Relationships xmlns="${P}relationships">${fogli.map((_, i) => `<Relationship Id="r${i + 1}" Type="${D}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="s" Type="${D}/styles" Target="styles.xml"/></Relationships>`);
  f['xl/styles.xml'] = strToU8(`${X}<styleSheet xmlns="${M}"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00\\ &quot;€&quot;"/><numFmt numFmtId="165" formatCode="dd/mm/yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/><xf xfId="0" numFmtId="164" applyNumberFormat="1"/><xf xfId="0" numFmtId="165" applyNumberFormat="1"/></cellXfs></styleSheet>`);
  f['_rels/.rels'] = strToU8(`${X}<Relationships xmlns="${P}relationships"><Relationship Id="w" Type="${D}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  f['[Content_Types].xml'] = strToU8(`${X}<Types xmlns="${P}content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${T}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${T}styles+xml"/>${fogli.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${T}worksheet+xml"/>`).join('')}</Types>`);
  return zipSync(f);
}
const e = (euro: number | null): Cella => euro === null ? null : { euro }, d = (data: string | null): Cella => data ? { data } : null;
const corto = (t: string | null) => t && t.length > 32000 ? t.slice(0, 32000) + '…' : t; // limite di Excel per cella
export function foglio(db: Db, anno: number | null): Uint8Array {
  const r = calcola(db), pr = progetti(db, oggi()), legate = (id: string) => pr.filter(p => p.fatture.some((f: any) => f.id === id)).map(p => p.nome).join(', ') || null, q = (sql: string) => db.prepare(sql).all({ a: anno === null ? null : String(anno) }) as any[];
  const fatture = q(`SELECT f.*, c.nome cliente, c.piva FROM fatture f LEFT JOIN clienti c ON c.id = f.cliente_id WHERE f.stato = 'emessa' AND ($a IS NULL OR substr(f.data, 1, 4) = $a OR substr(f.data_incasso, 1, 4) = $a) ORDER BY f.data, f.id`), segno = (f: any) => f.tipo === 'fattura' ? 1 : -1;
  return xlsx([
    { nome: 'Riepilogo', testa: ['Anno', 'Stato', 'Incassato', 'Reddito', 'Imposta', 'Contributi INPS', 'Resta'], larghe: [8, 14, 14, 14, 14, 16, 14], righe: Object.entries<any>(r.anni).filter(([a]) => !anno || +a === anno).map(([a, x]) => { const v = (k: string) => (x.righi?.[k] ?? 0) * 100; return x.stato === 'BLOCCATO' ? [+a, 'Bloccato', null, null, null, null, null] : [+a, x.stato === 'DEFINITIVO' ? 'Definitivo' : 'Provvisorio', e(v('LM22_3')), e(v('LM38')), e(v('LM39')), e(v('RR5_15')), e(v('LM22_3') - v('LM39') - v('RR5_15'))]; }) },
    { nome: 'Fatture', testa: ['Numero', 'Nome', 'Riga in fattura', 'Cliente', 'Partita IVA', 'Data', 'Incassata il', 'Importo', 'Bollo', 'Storna', 'Progetti'], larghe: [11, 28, 52, 28, 15, 12, 12, 13, 9, 11, 24], righe: fatture.flatMap(f => { const v: any[] = f.righe ? JSON.parse(f.righe) : [{ descrizione: f.descrizione, importo_cent: f.importo_cent }]; return v.map((x, i) => [f.id, f.nome, x.descrizione, f.cliente, f.piva, d(f.data), d(f.data_incasso), e(segno(f) * x.importo_cent), f.bollo_virtuale && !i ? e(200) : null, f.storna, legate(f.id)] as Cella[]); }) },
    { nome: 'Pagamenti F24', testa: ['Pagato il', 'Codice', 'Anno di riferimento', 'Pagato', 'Credito usato'], larghe: [12, 10, 20, 13, 14], righe: q('SELECT * FROM versamenti WHERE $a IS NULL OR substr(data, 1, 4) = $a ORDER BY data, id').map(v => [d(v.data), v.codice, v.anno_rif, e(v.debito_cent), e(v.credito_cent)]) },
    { nome: 'Fatture ricevute', testa: ['Numero', 'Data', 'Fornitore', 'Partita IVA', 'Imponibile', 'IVA'], larghe: [18, 12, 34, 18, 13, 12], righe: q('SELECT * FROM fatture_ricevute WHERE $a IS NULL OR substr(data, 1, 4) = $a ORDER BY data').map(v => [v.numero, d(v.data), v.fornitore, v.fornitore_piva, e(v.imponibile_cent), e(v.imposta_cent)]) },
    // Un progetto attraversa più anni: questi due fogli sono sempre completi, anche quando se ne esporta uno solo.
    { nome: 'Progetti', testa: ['Progetto', 'Stato', 'Cliente', 'Inizio', 'Fine', 'Preventivi', 'Fatturato', 'Da fatturare', 'Note'], larghe: [26, 14, 28, 12, 12, 13, 13, 13, 60], righe: pr.map(p => [p.nome, p.stato, p.cliente, d(p.inizio), d(p.fine), e(p.preventivato_cent), e(p.fatturato_cent), e(p.resto_cent), corto(p.note)]) },
    { nome: 'Preventivi', testa: ['Progetto', 'Preventivo', 'Data', 'Stato', 'Voce', 'Fatta', 'Ore', 'Tariffa', 'Valore', 'Già fatturato', 'Note', 'Issue'], larghe: [26, 40, 12, 12, 48, 8, 8, 11, 13, 13, 60, 60], righe: pr.flatMap(p => p.preventivi.flatMap((x: any) => [[p.nome, x.titolo, d(x.data), { attivo: 'Attivo', in_pausa: 'In pausa', annullato: 'Annullato' }[x.stato as string]!, null, null, x.minuti_totali === null ? null : x.minuti_totali / 60, e(x.tariffa_cent), e(x.valore_cent), e(x.coperto_cent), corto(x.testo)] as Cella[], ...x.voci.map((v: any): Cella[] => [p.nome, x.titolo, null, null, v.testo, v.fatta ? 'Sì' : 'No', v.minuti === null ? null : v.minuti / 60, null, null, null, null, v.issue.map((i: any) => i.link).join(' ') || null])])) },
  ]);
}
/** Foglio Excel più tutti i documenti, in chiaro, divisi per tipo. */
export function pacchetto(db: Db, doc: Documenti, anno: number | null, all?: Allegati): Uint8Array {
  const f: Zippable = { 'riepilogo.xlsx': [foglio(db, anno), { level: 0 }] };
  for (const x of db.prepare('SELECT id, nome, tipo, anno FROM documenti WHERE $a IS NULL OR anno = $a ORDER BY id').all({ a: anno }) as { id: number; nome: string; tipo: string; anno: number | null }[]) {
    const nome = x.nome.replace(/[/\\]/g, '_').replace(/^\.+/, ''); let p = `${anno ? '' : `${x.anno ?? 'senza anno'}/`}${x.tipo}/${nome}`; if (p in f) p = p.replace(/([^/]+)$/, `${x.id}_$1`); f[p] = [new Uint8Array(doc.leggi(x.id)!.dati), { level: /\.(pdf|png|jpe?g|xlsx)$/i.test(nome) ? 0 : 6 }];
  }
  if (anno === null && all) for (const a of all.tutti()) { const p = a.percorso in f ? a.percorso.replace(/([^/]+)$/, `${a.id}_$1`) : a.percorso; f[p] = [new Uint8Array(all.leggi(a.id)!.dati), { level: 0 }]; }
  return zipSync(f);
}
