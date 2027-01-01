import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { apri, impostazione, type Db } from '../server/db.ts';
import { calcola } from '../server/calcolo.ts';
import { salvaProfilo } from '../server/profilo.ts';
import { requisiti, salvaRequisiti } from '../server/requisiti.ts';

const OGGI = '2027-01-08', BENE = { lavoro: 'no', datore: 'no', societa: 'no', srl: 'no', personale: 'no', residenza: 'italia', regimi: 'no', immobili: 'no' };
const nuovo = (inizio = '2026-01-01') => { const db = apri(join(mkdtempSync(join(tmpdir(), 'req-')), 'archivio')); salvaProfilo(db, { nome: 'Mario', cognome: 'Rossi', cf: 'RSSMRA80A01H501U', piva: '12345678903', via: 'Via Inventata 1', cap: '00100', comune: 'Roma', provincia: 'RM', inizio_attivita: inizio, ateco_2007: '620100', altra_previdenza: false, nuova_attivita: true }); return db; };
const fattura = (db: Db, n: number, cent: number, incasso: string | null) => db.prepare(`INSERT INTO fatture (id, tipo, data, importo_cent, data_incasso, elettronica, bollo_virtuale, stato) VALUES (?, 'fattura', '2026-05-04', ?, ?, 1, 1, 'emessa')`).run(`2026/${n}`, cent, incasso);
const vedi = (db: Db) => requisiti(db, calcola(db, OGGI), OGGI)!, corpo = (x = {}) => ({ anno: 2027, fatture: 1, note_credito: 0, attesa: false, risposte: BENE, ...x });

test('dal primo avvio all’esito, con i conteggi salvati nelle conferme', () => {
  const db = nuovo(); fattura(db, 1, 2000000, '2026-05-10'); const r = vedi(db); assert.equal(r.esito, 'manca'); assert.equal(r.domande.length, 8); assert.deepEqual(r.conteggi, { fatture: 1, note_credito: 0, bozze: 0, confermate: null });
  assert.match(r.domande[0]!.scelte[1]![1], /35\.000/); salvaRequisiti(db, corpo(), OGGI); const d = vedi(db); assert.equal(d.esito, 'ok'); assert.equal(d.quando, OGGI); assert.equal(d.ridotta, true);
  assert.deepEqual(impostazione<any>(db, 'conferme', {})[2026], { fatture: 1, note_credito: 0 });
  salvaRequisiti(db, corpo({ risposte: { ...BENE, lavoro: 'entro' } }), OGGI); assert.equal(vedi(db).previdenza_da_rivedere, true); salvaRequisiti(db, corpo({ risposte: { ...BENE, srl: 'si' } }), OGGI); assert.equal(vedi(db).esito, 'fuori');
});
test('una fattura in meno rispetto al portale ferma tutto, e importarla sblocca', () => {
  const db = nuovo(); fattura(db, 1, 100000, '2026-05-10'); salvaRequisiti(db, corpo({ fatture: 2 }), OGGI); const r = vedi(db); assert.equal(r.esito, 'dubbio'); assert.equal(r.compensi_cent, null); assert.match(r.blocchi[0], /confermate 2/);
  fattura(db, 2, 100000, '2026-05-10'); assert.equal(vedi(db).esito, 'ok');
});
test('fatture non pagate: vanno confermate, e una nuova riapre la domanda', () => {
  const db = nuovo(); fattura(db, 1, 100000, null); assert.throws(() => salvaRequisiti(db, corpo(), OGGI), /non ancora pagate/); salvaRequisiti(db, corpo({ attesa: true }), OGGI); assert.equal(vedi(db).esito, 'ok');
  db.prepare(`UPDATE fatture SET data_incasso = '2027-01-05'`).run(); assert.equal(vedi(db).esito, 'ok'); fattura(db, 2, 100000, null); assert.equal(vedi(db).punti.incassi, 'manca');
});
test('oltre 85.000 resta forfetario ma con IVA', () => { const db = nuovo(); fattura(db, 1, 9000000, '2026-05-10'); salvaRequisiti(db, corpo(), OGGI); assert.equal(vedi(db).esito, 'iva'); });
test('richieste sbagliate: errore e niente di salvato', () => {
  const db = nuovo(); fattura(db, 1, 100000, '2026-05-10');
  for (const x of [{ anno: 2026 }, { fatture: null }, { fatture: -1 }, { note_credito: 1.5 }, { risposte: {} }, { risposte: { ...BENE, srl: 'boh' } }]) assert.throws(() => salvaRequisiti(db, corpo(x), OGGI), Error, JSON.stringify(x));
  assert.deepEqual(impostazione(db, 'requisiti', {}), {}); assert.deepEqual(impostazione(db, 'conferme', {}), {});
});
test('primo anno di attività: nessun controllo; anno senza regole: lo dice', () => {
  const db = nuovo('2027-01-01'); assert.equal(requisiti(db, calcola(db, OGGI), OGGI), null); const v = nuovo(); assert.equal(requisiti(v, calcola(v, '2028-01-02'), '2028-01-02')!.esito, 'senza_regole');
});
