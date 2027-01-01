import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { apri, imposta } from '../server/db.ts';
import { Documenti } from '../server/documenti.ts';
import { calcola } from '../server/calcolo.ts';
import { salvaCliente } from '../server/clienti.ts';
import { salvaProfilo } from '../server/profilo.ts';
import { salvaProgetto, progetti } from '../server/progetti.ts';
import { creaFattura, creaStorno, normaForfetario } from '../server/fattura.ts';
import { datiCopia, pdfCopia, testoCopia } from '../server/copia.ts';
import { leggi } from '../server/leggi.ts';
import { requisiti } from '../server/requisiti.ts';

const OGGI = '2027-03-10', emetti = (x: ReturnType<typeof nuovo>, id: string) => x.db.prepare(`UPDATE fatture SET stato = 'emessa' WHERE id = ?`).run(id);
function nuovo() {
  const dir = mkdtempSync(join(tmpdir(), 'storno-')), db = apri(dir), doc = new Documenti(dir, db);
  salvaProfilo(db, { nome: 'Mario', cognome: 'Rossi', cf: 'RSSMRA80A01H501U', piva: '12345678903', via: 'Via Inventata 1', cap: '00100', comune: 'Roma', provincia: 'RM', inizio_attivita: '2026-01-01', ateco_2007: '620100', altra_previdenza: false, nuova_attivita: true });
  const cliente = salvaCliente(db, { nome: 'Panificio Esempio srl', piva: '00000000018', via: 'Via di Prova 1', cap: '00100', comune: 'Roma', provincia: 'RM' });
  const a = salvaProgetto(db, { nome: 'A' }), b = salvaProgetto(db, { nome: 'B' });
  const fattura = (data: string, cent: number, quote: [number, number][] = []) => { const f = creaFattura(db, doc, { cliente_id: cliente, nome: 'Lavoro', data, righe: [{ descrizione: 'Lavoro', importo_cent: cent }], giorni_pagamento: 30, progetti: quote.map(([progetto_id, importo_cent]) => ({ progetto_id, importo_cent })) }, data, true) as any; db.prepare(`UPDATE fatture SET stato = 'emessa' WHERE id = ?`).run(f.id); return f; };
  return { db, doc, a, b, fattura };
}
const storno = (id: string, importo_cent: number, k: object = {}) => ({ id, importo_cent, motivo: 'accordo', descrizione: 'Storno', data: OGGI, ...k });

test('storno: file TD04 con importi positivi, fattura citata, bollo e legge giusti', () => {
  const x = nuovo(), f = x.fattura('2027-03-01', 100000), p = creaStorno(x.db, x.doc, storno(f.id, 100000), OGGI) as any;
  assert.deepEqual([p.id, p.bollo, p.resta_cent, p.documento], ['2027/NC1', true, 0, undefined]); assert.equal((x.db.prepare('SELECT count(*) n FROM fatture').get() as any).n, 1, 'l’anteprima non scrive');
  const n = creaStorno(x.db, x.doc, storno(f.id, 100000), OGGI, true) as any, dati = x.doc.leggi(n.documento)!.dati, xml = dati.toString(); if (process.env.SALVA_XML) { writeFileSync(process.env.SALVA_XML + '-nota.xml', xml); writeFileSync(process.env.SALVA_XML + '-fattura.xml', x.doc.leggi(f.documento)!.dati); }
  for (const t of ['<TipoDocumento>TD04<', '<Numero>NC1<', '<DatiFattureCollegate><IdDocumento>1</IdDocumento><Data>2027-03-01</Data></DatiFattureCollegate>', '<BolloVirtuale>SI<', '<ImportoTotaleDocumento>1000.00<', 'art. 92 D.Lgs. 10/2026', 'artt. 232-243 D.Lgs. 117/2026', '<Natura>N2.2<']) assert.ok(xml.includes(t), t);
  assert.ok(!xml.includes('DatiPagamento') && !xml.includes('>-')); assert.notEqual(n.file, f.file);
  const l = leggi(n.file, dati, '12345678903').fatture![0]!; assert.deepEqual([l.id, l.tipo, l.importo_cent, l.storna], ['2027/NC1', 'nota_credito', 100000, '2027/1']);
  assert.match(normaForfetario('2026-12-31'), /190\/2014/); assert.ok(normaForfetario('2027-01-01').length <= 100);
});
test('storno: conta solo dopo l’emissione; una fattura non pagata e stornata non entra nei compensi né tra quelle in attesa', () => {
  const x = nuovo(), f = x.fattura('2026-12-20', 50000), pagata = x.fattura('2026-12-21', 90000); x.db.prepare(`UPDATE fatture SET data_incasso = '2026-12-28' WHERE id = ?`).run(pagata.id);
  const incassi = (a: number) => (calcola(x.db, '2027-04-01') as any).anni[a].righi.LM22_3, attesa = () => requisiti(x.db, undefined, '2027-04-01')!.attesa.map(y => y.id);
  assert.equal(incassi(2026), 900); assert.deepEqual(attesa(), [f.id]);
  const uno = creaStorno(x.db, x.doc, storno(f.id, 50000), OGGI, true) as any; assert.deepEqual(attesa(), [f.id], 'la bozza non conta'); emetti(x, uno.id); assert.deepEqual(attesa(), []); assert.equal(incassi(2026), 900); assert.equal(incassi(2027), 0);
  const due = creaStorno(x.db, x.doc, storno(pagata.id, 30000), OGGI, true) as any; assert.equal(due.id, '2027/NC2'); const nuova = x.fattura('2027-03-11', 100000); x.db.prepare(`UPDATE fatture SET data_incasso = '2027-03-12' WHERE id = ?`).run(nuova.id);
  assert.equal(incassi(2027), 1000); emetti(x, due.id); assert.equal(incassi(2026), 900, 'l’anno della fattura non cambia'); assert.equal(incassi(2027), 700, 'riduce l’anno del rimborso');
});
test('storno: limiti su importo, data, termine di un anno e stato', () => {
  const x = nuovo(), f = x.fattura('2026-03-05', 20000), no = (k: object, r: RegExp, c = 20000) => assert.throws(() => creaStorno(x.db, x.doc, storno(f.id, c, k), OGGI, true), r);
  no({}, /un anno/); no({ motivo: 'errore' }, /un anno/); no({ motivo: 'toString' }, /motivo/); no({ motivo: 'contratto' }, /supera/, 20001); no({ motivo: 'contratto' }, /non valido/, 0); no({ motivo: 'contratto' }, /non valido/, 1.5); no({ motivo: 'contratto', data: '2027-03-11' }, /futuro/); no({ motivo: 'contratto', data: '2027-02-01' }, /12 giorni/); no({ motivo: 'contratto', descrizione: ' ' }, /descrizione/); no({ id: '2026/9' }, /non trovata/);
  const n = creaStorno(x.db, x.doc, storno(f.id, 5000, { motivo: 'contratto' }), OGGI, true) as any; assert.equal(n.bollo, false); no({ motivo: 'contratto' }, /supera/, 15001); no({ id: n.id }, /non trovata/);
  creaStorno(x.db, x.doc, storno(f.id, 15000, { motivo: 'contratto' }), OGGI, true); no({ motivo: 'contratto' }, /già stornata/, 1);
  const g = x.fattura('2027-03-09', 1000); no({ id: g.id, data: '2027-03-08' }, /precedente alla fattura/, 1000); x.db.prepare(`UPDATE fatture SET stato = 'da_inviare' WHERE id = ?`).run(g.id); no({ id: g.id }, /non è ancora emessa/, 1000);
});
test('storno: progetti in proporzione e alla fine esatti; copia per il cliente senza estremi di pagamento', async () => {
  const x = nuovo(), f = x.fattura('2027-03-01', 10000, [[x.a, 3333], [x.b, 6667]]), fatturato = () => (progetti(x.db, OGGI) as any[]).map(p => p.fatturato_cent);
  const uno = creaStorno(x.db, x.doc, storno(f.id, 5001), OGGI, true) as any; emetti(x, uno.id); assert.deepEqual(fatturato(), [3333 - 1667, 6667 - 3334]);
  const due = creaStorno(x.db, x.doc, storno(f.id, 4999), OGGI, true) as any; emetti(x, due.id); assert.deepEqual(fatturato(), [0, 0]);
  x.db.prepare(`UPDATE fatture SET data_incasso = ? WHERE id = ?`).run(OGGI, uno.id); const d = datiCopia(x.db, x.doc, uno.id), t = testoCopia(d); assert.match(t, /nota di credito NC1\/2027/); assert.match(t, /Importo stornato/); assert.ok(!/pagata|pagare|IBAN/i.test(t)); assert.ok((await pdfCopia(d)).length > 1000);
});
