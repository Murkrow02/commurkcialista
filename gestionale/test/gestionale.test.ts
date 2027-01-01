import test from 'node:test';
import nodemailer from 'nodemailer';
import { Pec, type Lettera, type Rete } from '../server/pec.ts';
import { strFromU8, unzipSync } from 'fflate';
import assert from 'node:assert/strict';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { apri, imposta } from '../server/db.ts';
import { Documenti } from '../server/documenti.ts';
import { centesimi, csv, dataIso, leggi } from '../server/leggi.ts';
import { crea } from '../server/app.ts';
import { leggiPdf } from '../server/pdf.ts';
import { impostaPassword } from '../server/accesso.ts';
import { ics } from '../server/calendario.ts';
import { calcola } from '../server/calcolo.ts';
import { baseRepo, pagineIssue, unaIssue } from '../server/issue.ts';
import Database from 'better-sqlite3-multiple-ciphers';
import { execFileSync } from 'node:child_process';
import { ibanValido } from '../server/conti.ts';
import { datiCopia, pdfCopia, perPdf } from '../server/copia.ts';

const O = 'http://localhost:4170', PW = 'una password lunga di prova';
const TESTA = '"Tipo fattura";"Tipo documento";"Numero fattura / Documento";"Data emissione";"Codice fiscale cliente";"Partita IVA cliente";"Denominazione cliente";"Imponibile/Importo (totale in euro)";"Sdi/file";"Bollo virtuale"\n';
const riga = (n: string, d: string, i: string, t = 'Fattura') => `"'Fattura tra privati'";"${t}";"'${n}'";"${d}";"'Non presente'";"'01234567890'";"'ACME; ""SRL""'";"${i}";"'123'";"SI"\n`;
function nuovo() { const d = mkdtempSync(join(tmpdir(), 'gest-')), a = join(d, 'archivio'), db = apri(a), doc = new Documenti(a, db); imposta(db, 'profilo', { inizio_attivita: '2025-01-01', ateco_2007: '631100', regime: 'RF19', cassa: 'gestione_separata', altra_previdenza: false, nuova_attivita: true }); return { d, a, db, doc, app: crea(db, doc, { origine: O, pec: new Pec(db, doc, { file: join(d, 'nessuna-pec.json') }) }) }; }
async function dentro(x: ReturnType<typeof nuovo>) {
  await impostaPassword(x.db, PW); const r = await x.app.request('/api/entra', { method: 'POST', headers: { host: 'localhost:4170', origin: O }, body: JSON.stringify({ password: PW }) }); assert.equal(r.status, 200);
  const cookie = r.headers.get('set-cookie')!.split(';')[0]!;
  return { set: r.headers.get('set-cookie')!, get: (u: string) => x.app.request(u, { headers: { host: 'localhost:4170', cookie } }), post: (u: string, b: unknown, h = {}) => x.app.request(u, { method: 'POST', headers: { host: 'localhost:4170', origin: O, cookie, ...h }, body: b instanceof FormData ? b : JSON.stringify(b) }) };
}
const modulo = (nome: string, t: string | Buffer, extra: Record<string, string> = {}) => { const f = new FormData(); f.set('file', new File([new Uint8Array(Buffer.from(t))], nome)); for (const k in extra) f.set(k, extra[k]!); return f; };

test('importi e date', () => {
  assert.equal(centesimi('000000000777,00'), 77700); assert.equal(centesimi('1.111,05'), 111105); assert.equal(centesimi('2222.0'), 222200); assert.equal(centesimi('-3,7'), -370);
  for (const x of ['', 'abc', '1,234', '1e3']) assert.throws(() => centesimi(x)); assert.equal(dataIso('29/02/2024'), '2024-02-29'); for (const x of ['29/02/2023', '2023-13-01', '']) assert.throws(() => dataIso(x));
});
test('CSV: virgolette, punti e virgola, righe rotte', () => { assert.deepEqual(csv('\uFEFF"a";"b"\r\n"x;1";"d""q"\r\n'), [{ a: 'x;1', b: 'd"q' }]); assert.throws(() => csv('a;b\n1')); });
test('documenti: originali leggibili per nome, omonimi separati, percorsi innocui, file rovinato scoperto', () => {
  const x = nuovo(), s = (n: string, c: string, anno: number | null = 2025) => x.doc.salva(n, Buffer.from(c), 'cu', { anno }).id, dove = (id: number) => (x.db.prepare('SELECT file FROM documenti WHERE id = ?').get(id) as { file: string }).file;
  const a = s('a.pdf', 'uno'), b = s('a.pdf', 'due'), c = s('../../fuori/..\\x.pdf', 'tre', null), l = s('è'.repeat(300) + '.pdf', 'lungo');
  assert.equal(dove(a), '2025/cu/a.pdf'); assert.equal(readFileSync(join(x.doc.dir, dove(a)), 'utf8'), 'uno'); assert.match(dove(b), /^2025\/cu\/[0-9a-f]{8}_a\.pdf$/); assert.match(dove(c), /^senza-anno\/cu\/[^/\\]+\.pdf$/); assert.ok(dove(l).endsWith('.pdf'));
  assert.deepEqual([a, b, c, l].map(i => x.doc.leggi(i)!.dati.toString()), ['uno', 'due', 'tre', 'lungo']); assert.equal(x.doc.salva('altro.pdf', Buffer.from('uno'), 'cu').nuovo, false);
  writeFileSync(join(x.doc.dir, dove(a)), 'unO'); assert.throws(() => x.doc.leggi(a), /rovinato/); x.doc.elimina(b);  assert.equal(x.doc.leggi(b), null); assert.equal(x.doc.leggi(c)!.dati.toString(), 'tre');
});
test('accesso: senza sessione niente dati; origine e host estranei rifiutati; blocco dopo 8 errori', async () => {
  const x = nuovo(), H = { host: 'localhost:4170' };
  for (const u of ['/api/stato', '/api/documenti/1', '/api/calendario.ics', '/api/nulla']) assert.equal((await x.app.request(u, { headers: H })).status, 401);
  assert.equal((await x.app.request('/api/stato', { headers: { host: 'cattivo.it' } })).status, 421);
  const s = await dentro(x); assert.match(s.set, /HttpOnly/i); assert.match(s.set, /SameSite=Strict/i); assert.equal((await s.get('/api/stato')).status, 200);
  assert.equal((await s.post('/api/conferme', { anno: 2025, fatture: 1, note_credito: 0 }, { origin: 'https://cattivo.it' })).status, 403);
  const e = () => x.app.request('/api/entra', { method: 'POST', headers: { ...H, origin: O }, body: JSON.stringify({ password: 'sbagliata' }) }); for (let i = 0; i < 8; i++) assert.equal((await e()).status, 401); assert.equal((await e()).status, 429);
  await s.post('/api/esci', {}); assert.equal((await s.get('/api/stato')).status, 401);
});
test('importa: anteprima senza scrivere, doppione innocuo, conflitto rifiutato per intero', async () => {
  const x = nuovo(), s = await dentro(x), t = TESTA + riga('1/2025', '10/02/2025', '000000000777,00') + riga('2', '12/03/2025', '1.000,50'), n = () => (x.db.prepare('SELECT count(*) n FROM fatture').get() as any).n;
  const a = await (await s.post('/api/importa/anteprima', modulo('e.csv', t))).json() as any; assert.deepEqual(a.confronto.nuove, ['2025/1', '2025/2']); assert.equal(a.lettura.periodo, '2025-T1'); assert.equal(n(), 0);
  assert.equal((await s.post('/api/importa', modulo('e.csv', t))).status, 200); assert.equal(n(), 2); assert.equal((await s.post('/api/importa', modulo('e.csv', t))).status, 200); assert.equal(n(), 2);
  const r = await s.post('/api/importa', modulo('e2.csv', TESTA + riga('3', '20/03/2025', '5,00') + riga('1', '10/02/2025', '999,00'))); assert.equal(r.status, 400); assert.equal(n(), 2); assert.equal((x.db.prepare('SELECT count(*) n FROM documenti').get() as any).n, 1);
  const attesa = await (await s.get('/api/stato')).json() as any; assert.equal(attesa.calcolo.anni['2025'].righi.LM22_3, 0, 'senza incasso non conta'); assert.ok(attesa.calcolo.anni['2025'].avvisi.some((z: any) => z.codice === 'INCASSO_IN_ATTESA'));
  for (const f of attesa.fatture.filter((z: any) => z.tipo === 'fattura')) assert.equal((await s.post('/api/fatture/incasso', { id: f.id, data: f.data })).status, 200);
  const st = await (await s.get('/api/stato')).json() as any; assert.equal(st.calcolo.anni['2025'].righi.LM22_3, 1778); assert.ok(st.attivita.find((z: any) => z.id === 'fatture_emesse_csv-2025-T1').fatto);
});
test('incasso: salva, rifiuta il futuro, lascia traccia', async () => {
  const x = nuovo(), s = await dentro(x); await s.post('/api/importa', modulo('e.csv', TESTA + riga('1', '30/12/2025', '100,00')));
  assert.equal((await s.post('/api/fatture/incasso', { id: '2025/1', data: '2026-01-05' })).status, 200); assert.equal((await s.post('/api/fatture/incasso', { id: '2025/1', data: '2999-01-01' })).status, 400); assert.equal((await s.post('/api/fatture/incasso', { id: "x' OR 1=1", data: null })).status, 400);
  const st = await (await s.get('/api/stato')).json() as any; assert.equal(st.calcolo.anni['2025'].righi.LM22_3, 0); assert.equal((x.db.prepare(`SELECT count(*) n FROM registro WHERE azione = 'incasso'`).get() as any).n, 1);
});
test('versamenti: campi non validi rifiutati', async () => { const x = nuovo(), s = await dentro(x), v = { data: '2025-06-30', codice: '1792', anno_rif: 2025, debito_cent: 100, credito_cent: 0 }; assert.equal((await s.post('/api/versamenti', v)).status, 200); for (const k of [{ data: '2025-02-30' }, { codice: '<b>' }, { anno_rif: '2025' }, { debito_cent: 1.5 }, { credito_cent: 5 }, { debito_cent: 0 }]) assert.equal((await s.post('/api/versamenti', { ...v, ...k })).status, 400, JSON.stringify(k)); });
test('file non sicuri o sconosciuti', () => { assert.throws(() => leggi('a.xml', Buffer.from('<!DOCTYPE x [<!ENTITY a "b">]><x>&a;</x>')), /DOCTYPE/); assert.throws(() => leggi('a.exe', Buffer.from('x'))); assert.throws(() => leggi('a.csv', Buffer.from('a;b\n1;2'))); });
test('documento scaricato solo come allegato e identico', async () => { const x = nuovo(), s = await dentro(x); await s.post('/api/importa', modulo('p.pdf', '%PDF-x', { tipo: 'cu', anno: '2025' })); const r = await s.get('/api/documenti/1'); assert.match(r.headers.get('content-disposition')!, /^attachment/); assert.equal(await r.text(), '%PDF-x'); });
test('calendario: righe entro 75 ottetti e testo protetto', () => { const t = ics([{ id: 'a', data: '2027-02-28', titolo: 'Perché; pagare, ora', nota: 'è'.repeat(200) }]); assert.ok(t.split('\r\n').every(r => Buffer.byteLength(r) <= 75)); assert.match(t, /DTEND;VALUE=DATE:20270301/); assert.match(t, /Perché\\; pagare\\, ora/); });

const XML = (n: string, d: string, extra = '') => `<?xml version="1.0"?><p:FatturaElettronica xmlns:p="x" versione="FPR12"><FatturaElettronicaHeader><DatiTrasmissione><CodiceDestinatario>0000000</CodiceDestinatario><PECDestinatario>a@b.it</PECDestinatario></DatiTrasmissione><CedentePrestatore><DatiAnagrafici><IdFiscaleIVA><IdPaese>IT</IdPaese><IdCodice>09876543210</IdCodice></IdFiscaleIVA><CodiceFiscale>RSSMRA80A01H501U</CodiceFiscale><Anagrafica><Nome>Mario</Nome><Cognome>Rossi</Cognome></Anagrafica></DatiAnagrafici><Sede><Indirizzo>Via Uno 1</Indirizzo><CAP>00100</CAP><Comune>Roma</Comune><Provincia>RM</Provincia></Sede></CedentePrestatore><CessionarioCommittente><DatiAnagrafici><IdFiscaleIVA><IdPaese>IT</IdPaese><IdCodice>01234567890</IdCodice></IdFiscaleIVA><Anagrafica><Denominazione>Bianchi &amp; Figli "SRL"</Denominazione></Anagrafica></DatiAnagrafici><Sede><Indirizzo>Via Due</Indirizzo><NumeroCivico>2</NumeroCivico><CAP>20100</CAP><Comune>Milano</Comune><Provincia>MI</Provincia></Sede></CessionarioCommittente></FatturaElettronicaHeader><FatturaElettronicaBody><DatiGenerali><DatiGeneraliDocumento><TipoDocumento>TD01</TipoDocumento><Data>${d}</Data><Numero>${n}</Numero>${extra}</DatiGeneraliDocumento></DatiGenerali><DatiBeniServizi><DettaglioLinee><Descrizione>Lavoro</Descrizione></DettaglioLinee><DatiRiepilogo><ImponibileImporto>500.00</ImponibileImporto></DatiRiepilogo></DatiBeniServizi><DatiPagamento><DettaglioPagamento><IBAN>IT60X0542811101000000123456</IBAN></DettaglioPagamento></DatiPagamento></FatturaElettronicaBody></p:FatturaElettronica>`;
test('nuova fattura: anteprima, file valido, fuori dai calcoli finché non è inviata', async () => {
  const x = nuovo(); imposta(x.db, 'anagrafica', { piva: '09876543210' }); const s = await dentro(x), oggi = (await (await s.get('/api/stato')).json() as any).oggi as string, a = oggi.slice(0, 4);
  assert.equal((await s.post('/api/importa', modulo('f.xml', XML('1', `${a}-01-01`)))).status, 200);
  const b = { cliente_id: 1, nome: 'Nome solo mio', data: oggi, righe: [{ descrizione: 'Sviluppo “app” – <fase> & collaudo, 50€', importo_cent: 7700 }, { descrizione: 'Dominio', importo_cent: 48 }], giorni_pagamento: 30 }, n = () => (x.db.prepare('SELECT count(*) n FROM fatture').get() as any).n;
  const p = await (await s.post('/api/fatture/nuova', b)).json() as any; assert.equal(p.id, `${a}/2`); assert.equal(p.bollo, true); assert.equal(n(), 1);
  const g = await (await s.post('/api/fatture/nuova', { ...b, salva: true })).json() as any, xml = x.doc.leggi(g.documento)!.dati; if (process.env.SALVA_XML) writeFileSync(process.env.SALVA_XML, xml);
  assert.ok(!xml.includes('Nome solo mio')); const l = leggi(g.file, xml, '09876543210').fatture![0]!; assert.deepEqual([l.id, l.importo_cent, l.bollo_virtuale, l.descrizione], [`${a}/2`, 7748, true, 'Sviluppo &quot;app&quot; - &lt;fase&gt; &amp; collaudo, 50EUR'.replaceAll('&quot;', '"').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&') + '; Dominio']); assert.deepEqual(l.righe!.map(r => r.importo_cent), [7700, 48]);
  assert.equal(l.cliente.nome, 'Bianchi & Figli "SRL"'); const conta = async () => (await (await s.get('/api/stato')).json() as any).calcolo.anni[a].avvisi.find((z: any) => z.codice === 'DOCUMENTI_NON_CONFERMATI')?.messaggio;
  assert.match(await conta(), /risultano 1 fattur/); assert.equal((await s.post('/api/fatture/inviata', { id: g.id })).status, 200); assert.match(await conta(), /risultano 2 fattur/); assert.equal((await s.post('/api/fatture/annulla-bozza', { id: g.id })).status, 400);
  assert.equal((await (await s.post('/api/fatture/nuova', { ...b, righe: [{ descrizione: 'x', importo_cent: 7747 }] })).json() as any).bollo, false);
  for (const k of [{ righe: [] }, { righe: null }, { righe: [{ descrizione: 'x', importo_cent: 0 }] }, { righe: [{ descrizione: 'x', importo_cent: 1.5 }] }, { righe: [b.righe[0], { descrizione: '', importo_cent: 5 }] }, { data: '2999-01-01' }, { data: '2020-01-01' }, { cliente_id: 99 }, { righe: [{ descrizione: 'emoji 🎉', importo_cent: 5 }] }, { giorni_pagamento: -1 }, { nome: ' ' }]) assert.equal((await s.post('/api/fatture/nuova', { ...b, ...k })).status, 400, JSON.stringify(k));
});
test('passkey: opzioni pubbliche, risposta inventata rifiutata, gestione solo da dentro', async () => {
  const x = nuovo(), H = { host: 'localhost:4170', origin: O }; assert.equal((await x.app.request('/api/passkey/entra', { headers: H })).status, 200); assert.equal((await x.app.request('/api/passkey/nuova', { headers: H })).status, 401);
  for (const b of [{}, { id: 'x' }, { id: "' OR 1=1" }]) assert.equal((await x.app.request('/api/passkey/entra', { method: 'POST', headers: H, body: JSON.stringify(b) })).status, 401);
});
test('backup: copia SQLite normale, si riapre e ha gli stessi dati', async () => {
  const { backup } = await import('../server/backup.ts'); const x = nuovo(); x.db.prepare('INSERT INTO clienti (nome) VALUES (?)').run('SEGRETO-VISIBILE'); const f = backup(x.db, x.a, '2026-12-29'); assert.ok(readFileSync(f).subarray(0, 16).toString().startsWith('SQLite format 3'));
  const d2 = join(x.d, 'ripristino'); mkdirSync(d2); copyFileSync(f, join(d2, 'gestionale.db')); assert.deepEqual(apri(d2).prepare('SELECT nome FROM clienti').all(), [{ nome: 'SEGRETO-VISIBILE' }]);
});

const QUIET = (saldo: string, righe: string, cf = 'R S S M R A 8 0 A 0 1 H 5 0 1 U') => `   QUIETANZA DI VERSAMENTO\nPROTOCOLLO TELEMATICO   1    000001     Saldo delega\n     ${saldo}\n      giorno  mese  anno\nDATA DEL VERSAMENTO    1 5 0 9   2 0 2 5    ABI  00000\nCODICE FISCALE    ${cf}\nDETTAGLIO DEI TRIBUTI\n${righe}\n`;
test('quietanza F24: righe, crediti, saldo che non torna, altro intestatario, riga ignota', () => {
  const r = ' ERARIO    1792      01/01 2024     0,00    20,05\n INPS  7000   PXX    1 2025 12 2025    1.456,23    0,00\n', cf = 'RSSMRA80A01H501U';
  assert.deepEqual(leggiPdf(QUIET('1 . 4 3 6 ,,1 8', r), cf)!.versamenti, [{ data: '2025-09-15', codice: '1792', anno_rif: 2024, debito_cent: 0, credito_cent: 2005 }, { data: '2025-09-15', codice: 'PXX', anno_rif: 2025, debito_cent: 145623, credito_cent: 0 }]);
  assert.throws(() => leggiPdf(QUIET('9 ,,0 0', r), cf), /saldo/); assert.throws(() => leggiPdf(QUIET('1 . 4 3 6 ,,1 8', r), 'BNCLGU80A01H501X'), /altro codice fiscale/); assert.throws(() => leggiPdf(QUIET('1 . 4 3 6 ,,1 8', r + ' REGIONI  05  3801  2024   0,00   0,00\n'), cf), /non riconosciuta/); assert.equal(leggiPdf('una bolletta'), null);
});
test('modello F24: senza data resta da pagare; crediti separati; totali sbagliati rifiutati', () => {
  const M = (tot: string, data = '') => `MODELLO DI PAGAMENTO\n CODICE FISCALE R S S M R A 8 0 A 0 1 H 5 0 1 U\nSEZIONE ERARIO\n${'codice tributo'.padEnd(40)}importi a debito versati       importi a credito compensati\n${'   1792     0101    2025'.padEnd(52)}700,00\n${'   1791     0101    2024'.padEnd(84)}80,00\n${`   TOTALE   A`.padEnd(52)}${tot} B${' '.repeat(24)}80,00  +   620,00\nESTREMI DEL VERSAMENTO\n${data}\n`;
  const a = leggiPdf(M('700,00'))!; assert.equal(a.tipo, 'f24_predisposto'); assert.equal(a.versamenti, undefined);
  assert.deepEqual(leggiPdf(M('700,00', '   1 0 0 9 2 0 2 5    00000'))!.versamenti!.map(v => [v.data, v.codice, v.debito_cent, v.credito_cent]), [['2025-09-10', '1792', 70000, 0], ['2025-09-10', '1791', 0, 8000]]); assert.throws(() => leggiPdf(M('701,00')), /totali/);
});
test('nome e riga: il nome si cambia sempre, la riga solo se non viene dal file XML', async () => {
  const x = nuovo(); imposta(x.db, 'anagrafica', { piva: '09876543210' }); const s = await dentro(x); await s.post('/api/importa', modulo('f.xml', XML('1', '2025-01-01'))); await s.post('/api/importa', modulo('e.csv', TESTA + riga('2', '12/03/2025', '10,00')));
  const f = (id: string) => x.db.prepare('SELECT nome, descrizione FROM fatture WHERE id = ?').get(id);
  assert.equal((await s.post('/api/fatture/testo', { id: '2025/1', nome: ' Sito  nuovo ' })).status, 200); assert.deepEqual(f('2025/1'), { nome: 'Sito nuovo', descrizione: 'Lavoro' }); assert.equal((await s.post('/api/fatture/testo', { id: '2025/1', nome: 'a', descrizione: 'altro' })).status, 400); assert.deepEqual(f('2025/1'), { nome: 'Sito nuovo', descrizione: 'Lavoro' });
  assert.equal((await s.post('/api/fatture/testo', { id: '2025/2', nome: 'App', descrizione: 'Acconto app' })).status, 200); assert.deepEqual(f('2025/2'), { nome: 'App', descrizione: 'Acconto app' }); assert.equal((await s.post('/api/fatture/testo', { id: '2025/9', nome: 'x' })).status, 400);
});
test('bozza eliminata: spariscono anche il file e la riga in archivio', async () => {
  const x = nuovo(); imposta(x.db, 'anagrafica', { piva: '09876543210' }); const s = await dentro(x), oggi = (await (await s.get('/api/stato')).json() as any).oggi as string; await s.post('/api/importa', modulo('f.xml', XML('1', `${oggi.slice(0, 4)}-01-01`)));
  const prima = readdirSync(x.doc.dir, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).length, g = await (await s.post('/api/fatture/nuova', { cliente_id: 1, nome: 'n', data: oggi, righe: [{ descrizione: 'r', importo_cent: 5 }], giorni_pagamento: 0, salva: true })).json() as any; assert.equal(readdirSync(x.doc.dir, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).length, prima + 1);
  assert.equal((await s.post('/api/fatture/annulla-bozza', { id: g.id })).status, 200); assert.equal(readdirSync(x.doc.dir, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).length, prima); assert.equal((await s.get(`/api/documenti/${g.documento}`)).status, 404); assert.equal((await s.post('/api/fatture/annulla-bozza', { id: `${oggi.slice(0, 4)}/1` })).status, 400);
});
test('esporta: Excel e ZIP con dati giusti, solo dopo l’accesso', async () => {
  const x = nuovo(), s = await dentro(x); assert.equal((await x.app.request('/api/esporta/tutto.zip', { headers: { host: 'localhost:4170' } })).status, 401);
  await s.post('/api/importa', modulo('e.csv', TESTA + riga('1', '10/02/2025', '1.000,50'))); await s.post('/api/fatture/testo', { id: '2025/1', nome: '=1+1', descrizione: 'A & <b>' }); await s.post('/api/importa', modulo('p.pdf', '%PDF-x', { tipo: 'cu', anno: '2024' }));
  const z = unzipSync(new Uint8Array(await (await s.get('/api/esporta/tutto.zip')).arrayBuffer())); assert.deepEqual(Object.keys(z).sort(), ['2024/cu/p.pdf', '2025/fatture_emesse_csv/e.csv', 'riepilogo.xlsx']); assert.equal(strFromU8(z['2024/cu/p.pdf']!), '%PDF-x');
  const f = strFromU8(unzipSync(z['riepilogo.xlsx']!)['xl/worksheets/sheet2.xml']!); assert.match(f, /<t xml:space="preserve">=1\+1<\/t>/); assert.match(f, /A &amp; &lt;b&gt;/); assert.match(f, /<v>1000\.5<\/v>/); assert.match(f, /<v>45698<\/v>/); if (process.env.SALVA_XLSX) writeFileSync(process.env.SALVA_XLSX, z['riepilogo.xlsx']!);
  assert.equal((await s.get('/api/esporta/2024.zip')).status, 200); for (const n of ['x.zip', '2024.exe', '..%2f2024.zip']) assert.equal((await s.get('/api/esporta/' + n)).status, 404);
});
test('promemoria: crea, modifica, segna fatto, calendario, link pericolosi rifiutati', async () => {
  const x = nuovo(), s = await dentro(x), lista = async () => (await (await s.get('/api/stato')).json() as any).promemoria, P = '/api/promemoria';
  assert.equal((await s.post(P, { titolo: 'Senza data', nota: 'segreto' })).status, 200); assert.equal((await s.post(P, { titolo: 'Con data', data: '2099-01-31', link: 'https://example.org/' })).status, 200);
  for (const b of [{ titolo: ' ' }, { titolo: 'x', data: '2027-02-30' }, { titolo: 'x', link: 'javascript:alert(1)' }, { titolo: 'x', id: 99 }]) assert.equal((await s.post(P, b)).status, 400);
  let l = await lista(); assert.deepEqual(l.map((p: any) => p.titolo), ['Con data', 'Senza data']);
  const ics = await (await s.get('/api/calendario.ics')).text(); assert.match(ics, /DTSTART;VALUE=DATE:20990131/); assert.ok(!ics.includes('segreto') && !ics.includes('Senza data'));
  await s.post(P, { id: l[1].id, titolo: 'Ora con data', data: '2098-01-01' }); await s.post(P + '/fatto', { id: l[0].id, fatto: true }); l = await lista(); assert.equal(l[0].titolo, 'Ora con data'); assert.ok(l[1].fatto_il); assert.ok(!(await (await s.get('/api/calendario.ics')).text()).includes('Con data'));
  await s.post(P + '/elimina', { id: l[0].id }); assert.equal((await lista()).length, 1); const st = await (await s.get('/api/stato')).json() as any; assert.match(st.attivita.find((a: any) => a.id === 'cu-2025').link, /Ric=CUK&Anno=2026$/);
});
const MIA = 'io@pec.example', eml = async (o: any) => (await nodemailer.createTransport({ streamTransport: true, buffer: true }).sendMail(o)).message as Buffer;
const dalGestore = (rif: string, tipo: string) => eml({ from: 'posta-certificata@pec.aruba.it', to: MIA, subject: tipo, text: 'x', headers: { 'X-Ricevuta': tipo, 'X-Riferimento-Message-ID': rif } });
const dalloSdi = async (file: string, tipo: 'RC' | 'NS' | 'MC', o: { da?: string; trasporto?: string; testo?: string; nel?: string } = {}) => {
  const el = { RC: 'RicevutaConsegna', NS: 'RicevutaScarto', MC: 'RicevutaImpossibilitaRecapito' }[tipo], xml = `<?xml version="1.0"?><t:${el} xmlns:t="http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fattura/messaggi/v1.0" versione="1.0"><IdentificativoSdI>12345</IdentificativoSdI><NomeFile>${o.nel ?? file}</NomeFile>${tipo === 'NS' ? '<ListaErrori><Errore><Codice>00305</Codice><Descrizione>Partita IVA non valida</Descrizione><Suggerimento>Verifica</Suggerimento></Errore></ListaErrori>' : ''}<MessageId>1</MessageId></t:${el}>`;
  const dentroB = await eml({ from: o.da ?? 'sdi01@pec.fatturapa.it', to: MIA, subject: 'esito', text: o.testo ?? 'Per i prossimi invii usare sdi42@pec.fatturapa.it', attachments: [{ filename: file.replace('.xml', `_${tipo}_001.xml`), content: xml, contentType: 'application/xml' }] });
  return eml({ from: 'posta-certificata@pec.fatturapa.it', to: MIA, subject: 'POSTA CERTIFICATA: esito', text: 'busta', headers: { 'X-Trasporto': o.trasporto ?? 'posta-certificata' }, attachments: [{ filename: 'daticert.xml', content: '<a/>' }, { filename: 'postacert.eml', content: dentroB, contentType: 'message/rfc822' }] });
};
async function conPec() {
  const x = nuovo(); imposta(x.db, 'anagrafica', { piva: '09876543210' }); const spedite: Lettera[] = [], arrivo: { id: string; dati: Buffer }[] = [], r = { rotto: null as any, chiusa: false };
  const rete: Rete = { async verifica(c) { if (c.password !== 'giusta') throw Object.assign(new Error('535 giusta'), { code: 'EAUTH' }); }, async spedisci(_, l) { if (r.rotto) throw r.rotto; spedite.push(l); }, async *leggi(_c, _d, nuovo) { if (r.chiusa) throw new Error('rete'); for (const m of arrivo) if (nuovo(m.id)) yield m; } };
  const file = join(x.d, 'conf/pec.json'), pec = new Pec(x.db, x.doc, { rete, file }), y = { ...x, app: crea(x.db, x.doc, { origine: O, pec }) }, s = await dentro(y), stato = async () => await (await s.get('/api/stato')).json() as any, oggi = (await stato()).oggi as string;
  await s.post('/api/importa', modulo('f.xml', XML('1', `${oggi.slice(0, 4)}-01-01`)));
  const bozza = async () => await (await s.post('/api/fatture/nuova', { cliente_id: 1, nome: 'n', data: oggi, righe: [{ descrizione: 'r', importo_cent: 500 }], giorni_pagamento: 0, salva: true })).json() as any, arriva = async (d: Buffer) => { arrivo.push({ id: String(arrivo.length), dati: d }); return s.post('/api/pec/controlla', {}); }, manda = (id: string) => s.post('/api/fatture/invia', { id }), fattura = async (id: string) => (await stato()).fatture.find((f: any) => f.id === id), invio = async (id: string) => (await stato()).invii.find((i: any) => i.fattura_id === id);
  return { ...x, s, oggi, pec, file, spedite, r, rete, stato, bozza, arriva, manda, fattura, invio, collega: () => s.post('/api/pec', { indirizzo: MIA, password: 'giusta', scade: '1' }) };
}
test('PEC: password fuori dall’archivio, mai mostrata; prova e ricevuta', async () => {
  const x = await conPec(), b = await x.bozza(); assert.equal((await x.manda(b.id)).status, 400); const no = await x.s.post('/api/pec', { indirizzo: MIA, password: 'sbagliata' }); assert.equal(no.status, 400); assert.ok(!existsSync(x.file)); assert.ok(!(await no.text()).includes('535'));
  assert.equal((await x.collega()).status, 200); assert.equal(statSync(x.file).mode & 0o777, 0o600); assert.ok(!(await (await x.s.get('/api/stato')).text()).includes('giusta')); x.db.pragma('wal_checkpoint(TRUNCATE)'); assert.ok(!readFileSync(join(x.a, 'gestionale.db')).includes('giusta')); assert.equal((await x.stato()).promemoria.length, 1);
  for (const a of ['', 'a b@c.it', 'a@b.it, c@d.it', 'sdi01@pec.fatturapa.it']) assert.equal((await x.s.post('/api/pec/prova', { a })).status, 400);
  assert.equal((await x.s.post('/api/pec/prova', { a: 'amico@example.org' })).status, 200); assert.equal(x.spedite[0]!.to, 'amico@example.org'); assert.equal(x.spedite[0]!.attachments.length, 0); await x.arriva(await dalGestore(x.spedite[0]!.messageId, 'accettazione')); assert.equal((await x.stato()).pec.prove[0].stato, 'accettata');
});
test('PEC: fattura emessa solo con l’esito dell’Agenzia, mai due volte, indirizzo assegnato usato dopo', async () => {
  const x = await conPec(); await x.collega(); const b = await x.bozza(), due = await Promise.all([x.manda(b.id), x.manda(b.id)]); assert.deepEqual(due.map(r => r.status).sort(), [200, 400]); assert.equal(x.spedite.length, 1);
  const l = x.spedite[0]!; assert.equal(l.to, 'sdi01@pec.fatturapa.it'); assert.equal(l.attachments[0]!.filename, b.file); assert.deepEqual(l.attachments[0]!.content, x.doc.leggi(b.documento)!.dati);
  for (const u of ['invia', 'inviata', 'annulla-bozza']) assert.equal((await x.s.post('/api/fatture/' + u, { id: b.id })).status, 400); const c = await x.bozza(); assert.equal((await x.manda(c.id)).status, 400, 'la seconda aspetta la prima risposta');
  await x.arriva(await dalGestore(l.messageId, 'accettazione')); await x.arriva(await dalGestore(l.messageId, 'avvenuta-consegna')); assert.equal((await x.invio(b.id)).stato, 'consegnata'); assert.equal((await x.fattura(b.id)).stato, 'da_inviare');
  await x.arriva(await dalloSdi(b.file, 'RC', { da: 'truffa@pec.example' })); await x.arriva(await dalloSdi(b.file, 'RC', { trasporto: 'errore' })); await x.arriva(await dalloSdi(b.file, 'RC', { nel: 'IT_altro.xml' })); assert.equal((await x.fattura(b.id)).stato, 'da_inviare', 'ricevute false ignorate');
  await x.arriva(await dalloSdi(b.file, 'RC')); const f = await x.fattura(b.id); assert.equal(f.stato, 'emessa'); assert.equal(f.sdi, '12345'); assert.equal((await x.stato()).pec.sdi, 'sdi42@pec.fatturapa.it'); await x.arriva(await dalloSdi(b.file, 'NS')); assert.equal((await x.fattura(b.id)).stato, 'emessa');
  assert.equal((await x.manda(c.id)).status, 200); assert.equal(x.spedite[1]!.to, 'sdi42@pec.fatturapa.it'); await x.arriva(await dalloSdi(c.file, 'MC')); assert.equal((await x.fattura(c.id)).stato, 'emessa'); assert.equal((await x.invio(c.id)).stato, 'non_recapitata');
});
test('PEC: un archivio di prova non usa, non cambia e non cancella le credenziali', async () => {
  const x = await conPec(); await x.collega(); const b = await x.bozza(), prima = readFileSync(x.file, 'utf8'); imposta(x.db, 'demo', true);
  assert.equal((await x.stato()).pec.indirizzo, null); assert.equal((await x.manda(b.id)).status, 400); assert.equal((await x.collega()).status, 400); assert.equal((await x.s.post('/api/pec/prova', { a: 'amico@example.org' })).status, 400); assert.throws(() => x.pec.scollega(), /archivio di prova/);
  assert.equal(x.spedite.length, 0); assert.equal(readFileSync(x.file, 'utf8'), prima);
});
test('PEC: nota di credito creata dall’app, inviata come una fattura, emessa solo con la ricevuta', async () => {
  const x = await conPec(); await x.collega(); const a = x.oggi.slice(0, 4), b = { id: `${a}/1`, importo_cent: 100, motivo: 'contratto', descrizione: 'Storno', data: x.oggi }, c = (k: object) => x.s.post('/api/fatture/storna', { ...b, ...k });
  const p = await (await c({})).json() as any; assert.equal(p.id, `${a}/NC1`); assert.equal(await x.fattura(p.id), undefined); assert.equal((await c({ importo_cent: 1e9 })).status, 400);
  const n = await (await c({ salva: true })).json() as any; assert.equal((await x.fattura(n.id)).stato, 'da_inviare'); assert.equal((await x.manda(n.id)).status, 200); assert.equal(x.spedite.length, 1); assert.equal(x.spedite[0]!.attachments[0]!.filename, n.file); assert.match(x.spedite[0]!.attachments[0]!.content.toString(), /<TipoDocumento>TD04</);
  await x.arriva(await dalloSdi(n.file, 'RC')); const f = await x.fattura(n.id); assert.deepEqual([f.stato, f.tipo, f.storna], ['emessa', 'nota_credito', `${a}/1`]); assert.equal((await x.manda(n.id)).status, 400);
});
test('PEC: scarto non emette, si ricrea con lo stesso numero e un altro file', async () => {
  const x = await conPec(); await x.collega(); const b = await x.bozza(); await x.manda(b.id); await x.arriva(await dalloSdi(b.file, 'NS')); const i = await x.invio(b.id); assert.equal(i.stato, 'scartata'); assert.equal(i.dettaglio.errori[0].codice, '00305'); assert.equal((await x.fattura(b.id)).stato, 'da_inviare'); assert.equal((await x.manda(b.id)).status, 400, 'stesso file rifiutato');
  assert.equal((await x.s.post('/api/fatture/annulla-bozza', { id: b.id })).status, 200); assert.ok(x.doc.leggi(b.documento)); const c = await x.bozza(); assert.equal(c.id, b.id); assert.notEqual(c.file, b.file); assert.equal((await x.manda(c.id)).status, 200); assert.equal((await x.invio(c.id)).stato, 'spedita');
});
test('PEC: rete caduta. Errore certo si riprova, errore dubbio blocca; spegnimento a metà resta dubbio', async () => {
  const x = await conPec(); await x.collega(); const b = await x.bozza(); x.r.rotto = Object.assign(new Error('x'), { code: 'EAUTH' }); assert.equal((await x.manda(b.id)).status, 400); assert.equal((await x.invio(b.id)).stato, 'errore');
  x.r.rotto = Object.assign(new Error('x'), { code: 'ETIMEDOUT', command: 'DATA' }); await x.manda(b.id); assert.equal((await x.invio(b.id)).stato, 'incerta'); x.r.rotto = null; assert.equal((await x.manda(b.id)).status, 400); assert.equal((await x.s.post('/api/fatture/non-partita', { id: b.id })).status, 400, 'troppo presto');
  x.db.prepare(`UPDATE invii SET creato_il = '2026-01-01T00:00:00.000Z' WHERE stato = 'incerta'`).run(); x.r.chiusa = true; assert.equal((await x.s.post('/api/fatture/non-partita', { id: b.id })).status, 400, 'posta non letta'); x.r.chiusa = false; assert.equal((await x.s.post('/api/fatture/non-partita', { id: b.id })).status, 200); assert.equal((await x.manda(b.id)).status, 200);
  x.db.prepare(`UPDATE invii SET stato = 'in_corso' WHERE stato = 'spedita'`).run(); new Pec(x.db, x.doc, { rete: x.rete, file: x.file }); assert.equal((await x.invio(b.id)).stato, 'incerta'); await x.arriva(await dalGestore(x.spedite[0]!.messageId, 'accettazione')); assert.equal((await x.invio(b.id)).stato, 'accettata');
});
const IBAN = 'IT60X0542811101000000123456', IBAN2 = 'DE89370400440532013000', testoDi = (b: Buffer) => execFileSync('pdftotext', ['-layout', '-', '-'], { input: b }).toString('utf8');
const CLIENTE = { a: 'cliente@example.org', testo: 'Buongiorno, ecco la copia.' };
/** Come conPec, con la casella collegata, un conto e una bozza già pronta. */
async function conCopia() { const x = await conPec(); await x.collega(); if (!(await x.stato()).conti.length) await x.s.post('/api/conti', { intestatario: 'Mario Rossi', iban: IBAN }); const b = await x.bozza(), copia = async (id = b.id) => (await x.stato()).copie.find((c: any) => c.fattura_id === id), copie = () => x.spedite.filter(l => /^Copia di cortesia/.test(l.subject)); return { ...x, b, copia, copie, conCopia: (k: any = CLIENTE) => x.s.post('/api/fatture/invia', { id: b.id, copia: k }), adesso: (k: any = CLIENTE) => x.s.post('/api/fatture/copia', { id: b.id, ...k }) }; }
test('conti: IBAN controllato, uno solo predefinito, mai intero nel registro', async () => {
  assert.ok(ibanValido(IBAN) && ibanValido(IBAN2)); for (const t of ['IT61X0542811101000000123456', 'IT60X054281110100000012345', 'IT60X0542811101000000123465', '', 'it60']) assert.ok(!ibanValido(t), t);
  const x = nuovo(), s = await dentro(x), c = { intestatario: 'Mario Rossi', iban: 'it60 x054 2811 1010 0000 0123 456' }, conti = async () => (await (await s.get('/api/stato')).json() as any).conti;
  for (const k of [{ iban: 'IT00X0542811101000000123456' }, { intestatario: ' ' }, { bic: 'ABC' }, { paypal: 'http://paypal.me/x' }, { paypal: 'https://paypal.me.example.org/x' }, { paypal: 'javascript:alert(1)' }]) assert.equal((await s.post('/api/conti', { ...c, ...k })).status, 400, JSON.stringify(k));
  assert.equal((await s.post('/api/conti', { ...c, paypal: 'https://paypal.me/prova' })).status, 200); assert.equal((await s.post('/api/conti', c)).status, 400, 'doppione'); assert.equal((await s.post('/api/conti', { ...c, iban: IBAN2, predefinito: true })).status, 200);
  assert.deepEqual((await conti()).map((k: any) => [k.iban, k.predefinito]), [[IBAN2, 1], [IBAN, 0]]); assert.equal((await s.post('/api/conti/elimina', { id: 2 })).status, 200); assert.deepEqual((await conti()).map((k: any) => [k.iban, k.predefinito]), [[IBAN, 1]]);
  const r = JSON.stringify(x.db.prepare('SELECT * FROM registro').all()); assert.match(r, /IT…3456/); assert.ok(!r.includes(IBAN) && !r.includes(IBAN2));
});
test('conti: in fattura va quello scelto e un file già creato non cambia più', async () => {
  const x = await conCopia(); await x.s.post('/api/conti', { intestatario: 'Mario Rossi', iban: IBAN2, paypal: 'https://paypal.me/prova' }); const st = await x.stato(), due = st.conti.find((c: any) => c.iban === IBAN2).id, n = { cliente_id: 1, nome: 'n', data: st.oggi, righe: [{ descrizione: 'r', importo_cent: 500 }], giorni_pagamento: 30, salva: true };
  assert.equal((await x.s.post('/api/fatture/nuova', { ...n, conto_id: 99 })).status, 400); const f = await (await x.s.post('/api/fatture/nuova', { ...n, conto_id: due })).json() as any, xml = () => x.doc.leggi(f.documento)!.dati.toString(); assert.ok(xml().includes(`<IBAN>${IBAN2}</IBAN>`) && !xml().includes('paypal'));
  const prima = xml(); await x.s.post('/api/conti/elimina', { id: due }); assert.equal(xml(), prima); const d = datiCopia(x.db, x.doc, f.id); assert.equal(d.conto!.iban, IBAN2); assert.equal(d.conto!.paypal, 'https://paypal.me/prova'); assert.equal(d.scadenza, f.scadenza);
});
test('migrazione 9: gli invii restano tutti e l’IBAN passa nei conti', () => {
  const d = mkdtempSync(join(tmpdir(), 'mig-')), f = join(d, 'gestionale.db'); apri(d).close(); const v = new Database(f);
  v.exec(`DROP TABLE noti; ALTER TABLE dichiarazioni DROP COLUMN presentata_il; ALTER TABLE dichiarazioni DROP COLUMN integrativa; DROP TABLE allegati; DROP TABLE progetto_immagini; DROP TABLE conti; ALTER TABLE clienti DROP COLUMN email; ALTER TABLE clienti DROP COLUMN disattivato; ALTER TABLE fatture DROP COLUMN pagamento; DROP TABLE invii; CREATE TABLE invii (id INTEGER PRIMARY KEY, tipo TEXT NOT NULL CHECK (tipo IN ('prova','fattura')), fattura_id TEXT, file TEXT, destinatario TEXT NOT NULL, message_id TEXT NOT NULL UNIQUE, stato TEXT NOT NULL, creato_il TEXT NOT NULL, dettaglio TEXT NOT NULL DEFAULT '{}');
    INSERT INTO invii VALUES (3, 'prova', NULL, NULL, 'a@b.it', '<1>', 'accettata', '2026-01-01', '{}'), (7, 'fattura', '2026/1', 'f.xml', 's@b.it', '<2>', 'recapitata', '2026-01-02', '{"sdi":"1"}'); INSERT INTO impostazioni VALUES ('anagrafica', '{"nome":"Mario","cognome":"Rossi","piva":"1","iban":"${IBAN}"}');`);
  const prima = v.prepare('SELECT * FROM invii').all(); v.pragma('user_version = 8'); v.close(); const db = apri(d); assert.deepEqual(db.prepare('SELECT * FROM invii').all(), prima); assert.deepEqual(db.prepare('SELECT intestatario, iban, predefinito FROM conti').all(), [{ intestatario: 'Mario Rossi', iban: IBAN, predefinito: 1 }]);
  assert.deepEqual(JSON.parse((db.prepare(`SELECT valore FROM impostazioni WHERE chiave = 'anagrafica'`).get() as any).valore), { nome: 'Mario', cognome: 'Rossi', piva: '1' }); assert.deepEqual(db.pragma('foreign_key_check'), []); assert.equal(db.pragma('integrity_check', { simple: true }), 'ok');
});
test('copia PDF: dati giusti, avviso, caratteri strani, molte righe', async () => {
  const x = await conCopia(), r = await x.s.get('/api/fatture/copia.pdf?id=' + encodeURIComponent(x.b.id)); assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'application/pdf'); const t = testoDi(Buffer.from(await r.arrayBuffer())), iban = (await x.stato()).conti[0].iban as string;
  for (const m of [/Bozza, non ancora emessa/, /priva di valore fiscale/, /Sistema di Interscambio/, /Bianchi & Figli "SRL"/, /5,00 €/, /Causale\s+Fattura \d+\/\d{4} del/, /L\. 190\/2014|D\.Lgs\. 117\/2026/]) assert.match(t, m); assert.ok(t.replace(/ /g, '').includes(iban)); assert.equal((await x.app.request('/api/fatture/copia.pdf?id=x', { headers: { host: 'localhost:4170' } })).status, 401); assert.equal((await x.s.get('/api/fatture/copia.pdf?id=2020%2F9')).status, 400);
  const d = datiCopia(x.db, x.doc, x.b.id); d.cliente.nome = 'Łódź 漢字 🎉 Čapek\u0000'; d.righe = Array.from({ length: 80 }, (_, i) => ({ descrizione: `Riga ${i} ` + 'lunga '.repeat(i % 30), importo_cent: 100 })); assert.equal(perPdf('Čapek 漢 è €'), 'Čapek ? è €');
  const l = testoDi(await pdfCopia(d)); assert.match(l, /Łódź \?\? \? Čapek/); assert.match(l, /Riga 79/); assert.match(l, /Pagina 1 di \d/); const pagine = +/Pagina 1 di (\d+)/.exec(l)![1]!; assert.equal(l.split('\f').length - 1, pagine);
});
test('copia: parte una volta sola e solo dopo la consegna dell’Agenzia', async () => {
  const x = await conCopia(); assert.equal((await x.conCopia()).status, 200); assert.equal(x.copie().length, 0); assert.equal((await x.copia()).stato, 'in_attesa'); assert.equal((await x.adesso()).status, 400, 'fattura non ancora emessa');
  await x.arriva(await dalGestore(x.spedite[0]!.messageId, 'accettazione')); await x.arriva(await dalGestore(x.spedite[0]!.messageId, 'avvenuta-consegna')); assert.equal(x.copie().length, 0);
  await x.arriva(await dalloSdi(x.b.file, 'RC')); await x.arriva(await dalloSdi(x.b.file, 'RC')); await Promise.all([x.pec.controlla(), x.pec.controlla()]); await new Pec(x.db, x.doc, { rete: x.rete, file: x.file }).controlla(); assert.equal(x.copie().length, 1);
  const l = x.copie()[0]!; assert.equal(l.to, CLIENTE.a); assert.equal(l.text, CLIENTE.testo); assert.match(l.subject, /^Copia di cortesia fattura \d+\/\d{4}$/); assert.match(l.attachments[0]!.filename, /\.pdf$/); assert.ok(!testoDi(l.attachments[0]!.content as Buffer).includes('Bozza'));
  await x.arriva(await dalGestore(l.messageId, 'accettazione')); assert.equal((await x.copia()).stato, 'accettata'); assert.equal(x.pec.attende(), false, 'la consegna non si aspetta'); assert.equal((await x.fattura(x.b.id)).stato, 'emessa'); assert.equal((await x.invio(x.b.id)).stato, 'recapitata');
  assert.equal((await (await x.s.get('/api/fatture/copia?id=' + encodeURIComponent(x.b.id))).json() as any).a, CLIENTE.a, 'indirizzo ricordato'); assert.equal((await x.stato()).copia_cliente, true); assert.equal((await x.adesso()).status, 400, 'già mandata'); assert.equal((await x.adesso({ ...CLIENTE, ripeti: true })).status, 200); assert.equal(x.copie().length, 2);
  await x.arriva(await dalGestore(x.copie()[1]!.messageId, 'errore-consegna')); assert.equal((await x.copia()).stato, 'errore'); assert.equal((await x.fattura(x.b.id)).stato, 'emessa'); assert.ok(!(await (await x.s.get('/api/stato')).text()).includes('giusta')); x.db.pragma('wal_checkpoint(TRUNCATE)'); assert.ok(!readFileSync(join(x.a, 'gestionale.db')).includes('giusta'));
});
test('copia: niente dopo uno scarto; mancata consegna spiegata al cliente', async () => {
  const x = await conCopia(); await x.conCopia(); await x.arriva(await dalloSdi(x.b.file, 'NS')); await x.pec.controlla(); assert.equal(x.copie().length, 0); assert.equal(await x.copia(), undefined); assert.equal((await x.s.post('/api/fatture/annulla-bozza', { id: x.b.id })).status, 200);
  const y = await conCopia(); await y.conCopia(); await y.arriva(await dalloSdi(y.b.file, 'MC')); assert.equal(y.copie().length, 1); assert.match(y.copie()[0]!.text, /area riservata/); assert.equal((await y.invio(y.b.id)).stato, 'non_recapitata');
});
test('copia: spegnimento o rete caduta non la ripetono e non toccano la fattura', async () => {
  const x = await conCopia(); await x.conCopia(); x.r.rotto = Object.assign(new Error('x'), { code: 'ETIMEDOUT', command: 'DATA' }); await x.arriva(await dalloSdi(x.b.file, 'RC')); assert.equal((await x.copia()).stato, 'incerta'); assert.equal((await x.fattura(x.b.id)).stato, 'emessa'); x.r.rotto = null; await x.pec.controlla(); assert.equal(x.copie().length, 0);
  const y = await conCopia(); await y.conCopia(); await y.arriva(await dalloSdi(y.b.file, 'RC')); y.db.prepare(`UPDATE invii SET stato = 'in_corso' WHERE tipo = 'copia'`).run(); const p = new Pec(y.db, y.doc, { rete: y.rete, file: y.file }); await p.controlla(); assert.equal(y.copie().length, 1); assert.equal((await y.copia()).stato, 'incerta');
  const z = await conCopia(); await z.conCopia(); z.db.prepare(`UPDATE invii SET stato = 'recapitata' WHERE tipo = 'fattura'`).run(); z.db.prepare(`UPDATE fatture SET stato = 'emessa' WHERE id = ?`).run(z.b.id); await new Pec(z.db, z.doc, { rete: z.rete, file: z.file }).controlla(); assert.equal(z.copie().length, 1, 'spento tra esito e copia: parte alla ripresa');
});
test('copia: un solo indirizzo, niente intestazioni in più, fattura libera', async () => {
  const x = await conCopia(); for (const a of ['', 'a@b.it, c@d.it', 'a@b.it\nBcc: c@d.it', 'a@b.it\r\nBcc:c@d.it', 'Nome <a@b.it>', 'sdi01@pec.fatturapa.it']) assert.equal((await x.conCopia({ ...CLIENTE, a })).status, 400, a); assert.equal((await x.conCopia({ ...CLIENTE, testo: ' ' })).status, 400); assert.equal(x.spedite.length, 0); assert.equal((await x.stato()).invii.length, 0);
  await x.s.post('/api/fatture/inviata', { id: x.b.id }); const due = await Promise.all([x.adesso(), x.adesso()]); assert.deepEqual(due.map(r => r.status).sort(), [200, 400]); assert.equal(x.copie().length, 1); assert.equal((await x.stato()).invii.length, 0); const c = await x.bozza(); assert.equal((await x.manda(c.id)).status, 200, 'una copia non blocca le fatture');
});
/** Un progetto con due preventivi attivi (100 € e 200 €) e uno in pausa, più due fatture emesse da 1000,50 €. */
async function conProgetto() {
  const x = nuovo(), s = await dentro(x), ok = async (u: string, b: unknown) => { const r = await s.post('/api/' + u, b); assert.equal(r.status, 200, u + ' ' + await r.clone().text()); return await r.json() as any; }, no = async (u: string, b: unknown, m: RegExp) => { const r = await s.post('/api/' + u, b); assert.equal(r.status, 400, u); assert.match(await r.text(), m); };
  await s.post('/api/importa', modulo('e.csv', TESTA + riga('1', '10/02/2025', '1000,50') + riga('2', '11/03/2025', '1000,50')));
  const stato = async () => await (await s.get('/api/stato')).json() as any, prog = async (id: number) => (await stato()).progetti.find((p: any) => p.id === id), id = (await ok('progetti', { nome: 'Alfa' })).id as number, q = (b: any) => ok('preventivi', { progetto_id: id, data: '2025-01-01', ...b });
  const uno = (await q({ titolo: 'Uno', fisso_cent: 10000 })).id as number, due = (await q({ titolo: 'Due', data: '2025-02-01', tariffa_cent: 2000, minuti: 5, voci: [{ testo: 'a', minuti: 510 }, { testo: 'b', minuti: 90 }] })).id as number; await q({ titolo: 'Fermo', data: '2024-01-01', fisso_cent: 50000, stato: 'in_pausa' });
  return { ...x, s, ok, no, stato, prog, id, q, uno, due, lega: (f: string, ...l: [number, number][]) => ok('fatture/progetti', { id: f, progetti: l.map(([progetto_id, importo_cent]) => ({ progetto_id, importo_cent })) }) };
}
test('progetti: gli acconti coprono dal preventivo più vecchio, in pausa e annullati non contano', async () => {
  const x = await conProgetto(), copre = async () => { const p = await x.prog(x.id); return [p.stato, p.preventivato_cent, p.fatturato_cent, p.resto_cent, p.senza_preventivo_cent, ...p.preventivi.map((q: any) => q.coperto_cent)]; };
  assert.deepEqual(await copre(), ['Da fatturare', 30000, 0, 30000, 0, 0, 0, 0]); await x.lega('2025/1', [x.id, 15000]); assert.deepEqual(await copre(), ['Da fatturare', 30000, 15000, 15000, 0, 0, 10000, 5000]);
  await x.lega('2025/2', [x.id, 20000]); assert.deepEqual(await copre(), ['In pari', 30000, 35000, 0, 5000, 0, 10000, 20000]);
  await x.ok('preventivi', { id: x.uno, titolo: 'Uno', data: '2025-01-01', fisso_cent: 10000, stato: 'annullato' }); assert.deepEqual((await copre()).slice(0, 5), ['In pari', 20000, 35000, 0, 15000]);
  const v = (await x.prog(x.id)).preventivi.find((q: any) => q.id === x.due).voci; assert.deepEqual(v.map((y: any) => [y.testo, y.minuti]), [['a', 510], ['b', 90]]); await x.ok('preventivi/voce', { id: v[1].id, fatta: true }); assert.equal((await x.prog(x.id)).preventivi.find((q: any) => q.id === x.due).voci[1].fatta, 1);
  const vuoto = (await x.ok('progetti', { nome: 'Beta' })).id; assert.equal((await x.prog(vuoto)).stato, 'Da stimare'); await x.q({ progetto_id: vuoto, titolo: 'P', fisso_cent: 100, stato: 'in_pausa' }); assert.equal((await x.prog(vuoto)).stato, 'In pausa');
  await x.ok('progetti', { id: vuoto, nome: 'Beta', fine: '2025-01-01' }); assert.equal((await x.prog(vuoto)).stato, 'Chiuso');
});
test('progetti: fattura divisa entro il totale, nota di credito sottratta, nessun effetto sui calcoli', async () => {
  const x = await conProgetto(), b = (await x.ok('progetti', { nome: 'Beta' })).id, conti = () => JSON.stringify(calcola(x.db, '2026-01-15')), prima = conti();
  await x.lega('2025/1', [x.id, 60000], [b, 40050]); assert.equal((await x.prog(b)).fatturato_cent, 40050); assert.equal(conti(), prima);
  for (const [l, m] of [[[[x.id, 60000], [b, 40051]], /superano/], [[[x.id, 1], [x.id, 1]], /due volte/], [[[x.id, 0]], /quanto/], [[[x.id, -5]], /quanto/], [[[x.id, 1.5]], /quanto/], [[[999, 5]], /non trovato/]] as any) await x.no('fatture/progetti', { id: '2025/1', progetti: l.map(([progetto_id, importo_cent]: number[]) => ({ progetto_id, importo_cent })) }, m);
  await x.no('fatture/progetti', { id: '2099/1', progetti: [] }, /non trovata/); assert.equal((await x.prog(b)).fatturato_cent, 40050, 'gli errori non cambiano nulla');
  await x.s.post('/api/importa', modulo('e2.csv', TESTA + riga('1', '10/02/2025', '1000,50') + riga('2', '11/03/2025', '1000,50') + riga('3', '12/04/2025', '10,00'))); assert.equal((await x.prog(b)).fatturato_cent, 40050, 'reimportare non scollega');
  x.db.prepare(`UPDATE fatture SET tipo = 'nota_credito' WHERE id = '2025/2'`).run(); await x.lega('2025/2', [x.id, 10000]); assert.equal((await x.prog(x.id)).fatturato_cent, 50000);
});
test('progetti: bozza collegata alla creazione, eliminata e ricreata dopo uno scarto senza orfani', async () => {
  const x = await conPec(); await x.collega(); const id = (await (await x.s.post('/api/progetti', { nome: 'Alfa' })).json() as any).id, oggi = (await x.stato()).oggi, legami = () => (x.db.prepare('SELECT count(*) n FROM fattura_progetti').get() as any).n;
  const n = (c: number, salva: boolean) => x.s.post('/api/fatture/nuova', { cliente_id: 1, nome: 'n', data: oggi, righe: [{ descrizione: 'r', importo_cent: 500 }], giorni_pagamento: 0, progetti: [{ progetto_id: id, importo_cent: c }], salva }), p = async () => (await x.stato()).progetti[0];
  for (const salva of [false, true]) assert.equal((await n(501, salva)).status, 400); assert.equal((await n(500, false)).status, 200); assert.equal(legami(), 0, 'l’anteprima non salva');
  const b = await (await n(500, true)).json() as any; assert.deepEqual([(await p()).bozze_cent, (await p()).fatturato_cent], [500, 0]); await x.manda(b.id); await x.arriva(await dalloSdi(b.file, 'NS')); assert.equal((await x.s.post('/api/fatture/annulla-bozza', { id: b.id })).status, 200); assert.equal(legami(), 0);
  const c = await (await n(300, true)).json() as any; assert.equal(c.id, b.id); await x.manda(c.id); await x.arriva(await dalloSdi(c.file, 'RC')); assert.deepEqual([(await p()).bozze_cent, (await p()).fatturato_cent], [0, 300]); assert.equal(legami(), 1);
});
test('GitHub e simili: proprietario e nome, issue senza "/-/"', () => {
  for (const h of ['github.com', 'codeberg.org', 'gitea.example.org', 'bitbucket.org']) {
    const R = `https://${h}/finto/app`; for (const c of ['', '.git', '/issues', '/issues/7', '/tree/main/src', '/pull/3']) assert.equal(baseRepo(R + c), R, h + c);
    assert.deepEqual(unaIssue(R + '/issues/7#nota'), { base: R, numero: 7 }); assert.equal(unaIssue(R + '/pull/3'), null); assert.equal(pagineIssue(R), R + '/issues');
  }
  for (const u of ['https://github.com/finto', 'https://github.com/orgs/finto/repositories']) assert.equal(baseRepo(u), null, u); assert.equal(pagineIssue('https://git.example.org/a/b'), 'https://git.example.org/a/b/-/issues'); assert.equal(baseRepo('https://nongithub.example/a/b/c'), 'https://nongithub.example/a/b/c');
});
test('GitLab: base del repository da qualunque indirizzo', () => {
  const R = 'https://git.example.org:8443/gruppo/sotto/app'; for (const c of ['', '/', '.git', '.git/', '/issues', '/issues/', '/issues/7', '/work_items/7', '/-/issues', '/-/issues/?state=opened', '/-/issues/7#note_5', '/-/work_items/7', '/-/boards', '/-/tree/main/issues']) assert.equal(baseRepo(R + c), R, c);
  assert.equal(baseRepo('https://git.example.org/gruppo/issues'), 'https://git.example.org/gruppo/issues', 'un repository può chiamarsi issues'); for (const u of ['', 'x', 'javascript:alert(1)', 'git@git.example.org:a/b.git', 'https://git.example.org', 'https://git.example.org/a', 'https://git.example.org/groups/a/-/issues', 'https://git.example.org/a/.git']) assert.equal(baseRepo(u), null, u);
  for (const c of ['/issues/7', '/-/issues/7', '/-/work_items/7/', '/-/issues/7?a=1#note_5']) assert.deepEqual(unaIssue(R + c), { base: R, numero: 7 }); assert.equal(unaIssue(R + '/-/issues'), null); assert.equal(unaIssue(R + '/-/merge_requests/7'), null);
});
test('progetti: repository con nome, issue per numero mai indovinate, indirizzo che cambia, eliminazione bloccata', async () => {
  const x = await conProgetto(), A = 'https://git.example.org/a/sotto/app', B = 'https://gitlab.example.com/a/backend', salva = (repo: any[]) => ({ id: x.id, nome: 'Alfa', repo }), q = (...issue: any[]) => ({ id: x.uno, titolo: 'Uno', data: '2025-01-01', fisso_cent: 10000, voci: [{ testo: 'v', issue }] }), voce = async () => (await x.prog(x.id)).preventivi.find((y: any) => y.id === x.uno).voci[0].issue.map((i: any) => [i.nome, i.link]);
  await x.no('preventivi', q({ testo: '12' }), /aggiungi un repository/); await x.ok('preventivi', q({ testo: B + '/-/work_items/9' }, { testo: 'https://example.org/x' })); assert.deepEqual(await voce(), [['backend #9', B + '/-/work_items/9'], ['Issue', 'https://example.org/x']]);
  await x.ok('progetti', salva([{ nome: 'App', url: A + '.git' }])); await x.ok('preventivi', q({ testo: '#12' }, { testo: '13' })); assert.deepEqual(await voce(), [['#12', A + '/-/issues/12'], ['#13', A + '/-/issues/13']]);
  await x.ok('preventivi', q({ testo: '12' }, { testo: B + '/-/issues/4' })); const app = (await x.prog(x.id)).repo[0]; await x.ok('progetti', salva([app, { nome: '', url: B + '/-/issues/1' }])); const [, back] = (await x.prog(x.id)).repo; assert.equal(back.nome, 'backend'); assert.equal(back.issue, B + '/-/issues'); assert.deepEqual(await voce(), [['App #12', A + '/-/issues/12'], ['backend #4', B + '/-/issues/4']]);
  await x.no('preventivi', q({ testo: '12' }), /Scegli il repository.*#12.*App, backend/); await x.no('preventivi', q({ testo: '12', repo_id: 999 }), /non trovato/); for (const testo of ['abc', '#', '-1', 'javascript:alert(1)', 'https://']) await x.no('preventivi', q({ testo, repo_id: app.id }), /numero/);
  await x.ok('preventivi', q({ testo: '5', repo_id: back.id }, { testo: A.toUpperCase().replace('HTTPS', 'https') + '/-/work_items/6' }, { testo: '7', repo_id: app.id })); assert.deepEqual((await voce()).map((v: any) => v[0]), ['backend #5', 'App #6', 'App #7']);
  await x.no('progetti', salva([back]), /“App”: 2 issue/); assert.equal((await x.prog(x.id)).repo.length, 2); await x.no('progetti', salva([app, { ...back, nome: 'APP' }]), /si chiamano/); await x.no('progetti', salva([app, back, { nome: 'Z', url: A + '/' }]), /stesso repository/); await x.no('progetti', salva([{ url: 'javascript:alert(1)' }]), /https/); await x.no('progetti', salva([app, back, { nome: 'Z', url: 'https://git.example.org/groups/a/-/issues' }]), /gruppo/);
  await x.ok('progetti', salva([{ ...app, nome: 'backend' }, { ...back, nome: 'App', url: 'https://nuovo.example.net/z/back' }])); assert.deepEqual((await voce())[0], ['App #5', 'https://nuovo.example.net/z/back/-/issues/5'], 'nomi scambiati e indirizzo seguito');
  const altro = (await x.ok('progetti', { nome: 'Beta' })).id; await x.no('progetti', { id: altro, nome: 'Beta', repo: [app] }, /non trovato/); await x.ok('progetti', { id: x.id, nome: 'Alfa' }); assert.equal((await x.prog(x.id)).repo.length, 2, 'senza elenco i repository restano'); await x.ok('progetti/elimina', { id: x.id }); for (const t of ['progetto_repo', 'voce_issue']) assert.equal((x.db.prepare(`SELECT count(*) n FROM ${t}`).get() as any).n, 0, t);
});
test('progetti: accesso, link, icone, dati non validi, eliminazioni', async () => {
  const x = await conProgetto(), H = { host: 'localhost:4170', origin: O };
  for (const u of ['progetti', 'progetti/elimina', 'preventivi', 'preventivi/elimina', 'preventivi/voce', 'fatture/progetti']) assert.equal((await x.app.request('/api/' + u, { method: 'POST', headers: H, body: '{}' })).status, 401);
  for (const l of ['javascript:alert(1)', 'data:text/html,x', 'example.org', 'https://']) for (const c of ['url_produzione', 'url_stage']) await x.no('progetti', { nome: 'Z', [c]: l }, /https/);
  assert.deepEqual([(await x.prog(x.id)).icona, (await x.prog(x.id)).colore], ['cartella', 'verde']); for (const b of [{ icona: '<svg>' }, { icona: 'constructor' }, { colore: '#fff' }, { colore: 'verde;' }]) await x.no('progetti', { nome: 'Z', ...b }, /Icona o colore/); await x.ok('progetti', { id: x.id, nome: 'Alfa', icona: 'pizza', colore: 'rosso' }); assert.equal((await x.prog(x.id)).icona, 'pizza');
  await x.no('progetti', { nome: ' ' }, /nome/); await x.no('progetti', { nome: 'ALFA' }, /già/); await x.no('progetti', { nome: 'Z', inizio: '2025-02-01', fine: '2025-01-01' }, /fine/); await x.no('progetti', { nome: 'Z', cliente_id: 99 }, /Cliente/); await x.no('progetti', { id: 99, nome: 'Z' }, /non trovato/);
  await x.no('preventivi', { progetto_id: x.id, titolo: 'Z', data: '2025-01-01', fisso_cent: 1, tariffa_cent: 1 }, /oppure/); for (const b of [{ progetto_id: 99 }, { id: 99 }]) await x.no('preventivi', { titolo: 'Z', data: '2025-01-01', ...b }, /non trovato/); await x.no('preventivi', { progetto_id: x.id, titolo: 'Z', data: '2025-01-01', minuti: -1 }, /ore/); await x.no('preventivi', { progetto_id: x.id, titolo: 'Z', data: '2025-01-01', stato: 'x' }, /Stato/); await x.no('preventivi/voce', { id: 99, fatta: true }, /Voce/);
  await x.no('preventivi', { id: x.due, titolo: 'Due', data: '2025-01-01', voci: [{ testo: 'ok' }, { testo: '' }] }, /vuota/); assert.equal((await x.prog(x.id)).preventivi.find((q: any) => q.id === x.due).voci.length, 2, 'errore senza perdere le voci');
  await x.lega('2025/1', [x.id, 5000]); await x.ok('preventivi/elimina', { id: x.uno }); assert.equal((await x.prog(x.id)).preventivi.length, 2); const f = JSON.stringify((await x.stato()).fatture); await x.ok('progetti/elimina', { id: x.id }); assert.equal(JSON.stringify((await x.stato()).fatture), f); for (const t of ['progetti', 'preventivi', 'preventivo_voci', 'fattura_progetti']) assert.equal((x.db.prepare(`SELECT count(*) n FROM ${t}`).get() as any).n, 0, t);
  assert.match((x.db.prepare(`SELECT dettaglio FROM registro WHERE azione = 'progetto_eliminato'`).get() as any).dettaglio, /"Due"/);
});
test('progetti: nell’Excel ci sono progetti, preventivi e voci', async () => {
  const x = await conProgetto(); await x.lega('2025/1', [x.id, 15000]); const z = unzipSync(unzipSync(new Uint8Array(await (await x.s.get('/api/esporta/tutto.zip')).arrayBuffer()))['riepilogo.xlsx']!), fogli = strFromU8(z['xl/workbook.xml']!); assert.match(fogli, /name="Progetti"/); assert.match(fogli, /name="Preventivi"/);
  const tutto = Object.keys(z).filter(k => /sheet\d+\.xml$/.test(k)).map(k => strFromU8(z[k]!)).join(''); assert.match(tutto, />Alfa</); assert.match(tutto, />Due</); assert.match(tutto, /<v>8\.5<\/v>/);
});
test('app installabile: file pubblici senza accesso, HTML mai conservato, service worker lontano dai dati', async () => {
  const x = nuovo(), W = join(import.meta.dirname, '../web'), web = join(x.d, 'web'); mkdirSync(join(web, 'assets'), { recursive: true }); for (const n of readdirSync(join(W, 'public'))) copyFileSync(join(W, 'public', n), join(web, n)); copyFileSync(join(W, 'sw.js'), join(web, 'sw.js')); copyFileSync(join(W, 'index.html'), join(web, 'index.html')); writeFileSync(join(web, 'assets/a-123.js'), '1');
  const app = crea(x.db, x.doc, { origine: O, web, pec: new Pec(x.db, x.doc, { file: join(x.d, 'no.json') }) }), g = async (u: string) => { const r = await app.request(u, { headers: { host: 'localhost:4170' } }); return { s: r.status, t: r.headers.get('content-type') ?? '', c: r.headers.get('cache-control'), corpo: Buffer.from(await r.arrayBuffer()) }; };
  const m = await g('/manifest.webmanifest'), j = JSON.parse(m.corpo.toString()); assert.equal(m.s, 200); assert.match(m.t, /^application\/manifest\+json/); assert.deepEqual([j.lang, j.display, j.start_url, j.scope], ['it', 'standalone', '/', '/']); assert.deepEqual(j.icons.map((i: any) => `${i.sizes} ${i.purpose}`), ['192x192 any', '512x512 any', '512x512 maskable']);
  for (const [u, lato] of [...j.icons.map((i: any) => [i.src, parseInt(i.sizes)]), ['/icona-apple-180.png', 180]]) { const r = await g(u); assert.equal(r.s, 200, u); assert.equal(r.t, 'image/png'); assert.deepEqual([r.corpo.readUInt32BE(16), r.corpo.readUInt32BE(20)], [lato, lato], u); }
  const sw = await g('/sw.js'); assert.equal(sw.s, 200); assert.match(sw.t, /javascript/); assert.equal(sw.c, 'no-cache'); const t = sw.corpo.toString(); assert.doesNotMatch(t, /\.put\(|sync/); assert.match(t, /startsWith\('\/api\/'\)\) return;/); assert.ok(t.indexOf("'/api/'") < t.indexOf('respondWith'));
  assert.equal((await g('/')).c, 'no-cache'); assert.equal((await g('/non-raggiungibile.html')).s, 200); assert.match((await g('/assets/a-123.js')).c!, /immutable/); const manca = await g('/assets/vecchio-1.js'); assert.equal(manca.s, 404); assert.equal(manca.c, 'no-cache'); assert.equal((await g('/api/stato')).c, 'no-store');
});
test('progetti: icona personale, solo PNG quadrato e piccolo, mai nello stato, sparisce con il progetto', async () => {
  const x = await conProgetto(), png = (w: number, h = w) => { const b = Buffer.alloc(60); Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex').copy(b); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20); return b; }, m = (immagine: unknown) => ({ id: x.id, nome: 'Alfa', immagine }), via = `/api/progetti/${x.id}/icona`;
  for (const no of ['<svg onload=alert(1)>', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'.repeat(3)).toString('base64'), png(256, 100).toString('base64'), png(5000).toString('base64'), 5, 'A'.repeat(800000)]) await x.no('progetti', m(no), /Immagine non valida/); assert.equal((await x.s.get(via)).status, 404);
  await x.ok('progetti', m(png(256).toString('base64'))); const r = await x.s.get(via); assert.equal(r.headers.get('content-type'), 'image/png'); assert.deepEqual(Buffer.from(await r.arrayBuffer()), png(256)); assert.match((await x.prog(x.id)).immagine, /^[0-9a-f]{12}$/); assert.equal((await x.app.request(O + via, { headers: { host: new URL(O).host } })).status, 401);
  await x.ok('progetti', { id: x.id, nome: 'Alfa' }); assert.ok((await x.prog(x.id)).immagine, 'senza campo resta'); await x.ok('progetti', m(null)); assert.equal((await x.prog(x.id)).immagine, null);
  await x.ok('progetti', m(png(64).toString('base64'))); await x.ok('progetti/elimina', { id: x.id }); assert.equal((x.db.prepare('SELECT count(*) n FROM progetto_immagini').get() as any).n, 0);
});
test('allegati: si aggiungono, si scaricano identici, spariscono con il preventivo o il progetto', async () => {
  const x = await conProgetto(), cartella = join(x.a, 'allegati'), file = () => existsSync(cartella) ? readdirSync(cartella, { recursive: true }).filter(f => /_/.test(String(f))).length : 0, su = (n: string, t: string | Buffer, preventivo = x.uno) => x.s.post('/api/allegati', modulo(n, t, { preventivo: String(preventivo) })), lista = async (i: number) => (await x.prog(x.id)).preventivi.find((q: any) => q.id === i).allegati;
  const r = await su('../bozza e\u0300 <b>.html', '<script>1</script>'), { id } = await r.json() as any; assert.equal(r.status, 200); const [a] = await lista(x.uno); assert.equal(a.nome, '.._bozza è _b_.html'); assert.equal(a.dimensione, 18);
  const g = await x.s.get(`/api/allegati/${id}`); assert.equal(await g.text(), '<script>1</script>'); assert.equal(g.headers.get('content-type'), 'application/octet-stream'); assert.match(g.headers.get('content-disposition')!, /^attachment;/); assert.equal((await x.app.request(O + `/api/allegati/${id}`, { headers: { host: new URL(O).host } })).status, 401); assert.equal((await x.s.get('/api/allegati/99')).status, 404);
  assert.match(await (await su('altro.html', '<script>1</script>')).text(), /già allegato/); assert.match(await (await su('x', 'x', 99)).text(), /non trovato/); assert.match(await (await su('grande.bin', Buffer.alloc(26 * 1024 * 1024))).text(), /troppo grande/); assert.equal(file(), 1);
  await su('due.txt', 'due', x.due); await su('due.txt', 'tre', x.due); const z = Object.keys(unzipSync(new Uint8Array(await (await x.s.get('/api/esporta/tutto.zip')).arrayBuffer()))).filter(n => n.startsWith('allegati/')); assert.equal(z.length, 3); assert.ok(z.includes('allegati/Alfa/Due/due.txt')); assert.ok(!Object.keys(unzipSync(new Uint8Array(await (await x.s.get('/api/esporta/2025.zip')).arrayBuffer()))).some(n => n.startsWith('allegati/')));
  await x.ok('preventivi', { id: x.uno, titolo: 'Uno bis', data: '2025-01-01', fisso_cent: 10000 }); assert.equal((await lista(x.uno)).length, 1, 'modificare il preventivo non tocca gli allegati'); await x.no('preventivi/elimina', { id: 99 }, /non trovato/); assert.equal(file(), 3);
  await x.ok('allegati/elimina', { id }); assert.equal(file(), 2); await x.ok('preventivi/elimina', { id: x.due }); assert.equal(file(), 0); await su('ultimo.txt', 'u'); await x.ok('progetti/elimina', { id: x.id }); assert.equal(file(), 0); assert.equal((x.db.prepare('SELECT count(*) n FROM allegati').get() as any).n, 0);
});
