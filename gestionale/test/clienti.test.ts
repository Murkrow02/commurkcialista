import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { cfValido, clienti, disattivaCliente, eliminaCliente, pivaValida, salvaCliente } from '../server/clienti.ts';
import { apri, imposta } from '../server/db.ts';
import { Documenti } from '../server/documenti.ts';
import { creaFattura } from '../server/fattura.ts';
import { datiCopia, testoCopia } from '../server/copia.ts';

const nuovo = () => { const a = join(mkdtempSync(join(tmpdir(), 'cli-')), 'archivio'), db = apri(a); return { db, doc: new Documenti(a, db) }; }, base = { nome: 'Alfa S.r.l.', piva: 'IT 12345678903', via: 'Via Roma 1', cap: '00100', comune: 'Roma', provincia: 'rm', sdi: 'abc1234', pec: 'Alfa@PEC.example.it' };
test('clienti: partita IVA e codice fiscale con carattere di controllo', () => {
  assert.ok(pivaValida('12345678903')); for (const x of ['12345678901', '00000000000', '1234567890', '1234567890A']) assert.ok(!pivaValida(x), x);
  assert.ok(cfValido('RSSMRA80A01H501U')); for (const x of ['RSSMRA80A01H501A', 'RSSMRA80A01H501', 'RSSMRA80F01H501U']) assert.ok(!cfValido(x), x);
});
test('clienti: si crea, si corregge, si elimina solo se non serve più', () => {
  const { db } = nuovo(), id = salvaCliente(db, base), c = () => clienti(db).find(x => x.id === id); assert.deepEqual([c().piva, c().provincia, c().sdi, c().pec, c().cf], ['12345678903', 'RM', 'ABC1234', 'alfa@pec.example.it', null]);
  for (const [b, e] of [[{ piva: '' }, /Serve la partita IVA/], [{ piva: '12345678901' }, /Partita IVA sbagliata/], [{ cf: 'X' }, /Codice fiscale sbagliato/], [{ sdi: 'ABC123' }, /uffici pubblici/], [{ cap: '1' }, /CAP/], [{ provincia: 'R' }, /provincia/], [{ via: '' }, /indirizzo/], [{ nome: 'Ω' }, /non ammesso/], [{ email: 'a@b' }, /Email/]] as const) assert.throws(() => salvaCliente(db, { ...base, id, ...b }), e);
  assert.throws(() => salvaCliente(db, { ...base, nome: 'Copia' }), /C’è già: Alfa/); const p = salvaCliente(db, { ...base, nome: 'Mario Rossi', piva: '', sdi: '0000000', cf: 'rssmra80a01h501u' }); assert.equal(clienti(db).find(x => x.id === p).sdi, null); eliminaCliente(db, p); assert.equal(clienti(db).length, 1);
  db.prepare("INSERT INTO fatture (id, tipo, data, cliente_id, importo_cent, elettronica, bollo_virtuale) VALUES ('2026/1', 'fattura', '2026-01-02', ?, 100, 1, 0)").run(id); assert.throws(() => eliminaCliente(db, id), /ha fatture/); assert.throws(() => salvaCliente(db, { ...base, id, piva: '01234567897' }), /cliente nuovo/); salvaCliente(db, { ...base, id, nome: 'Alfa S.p.A.' }); assert.equal(c().nome, 'Alfa S.p.A.');
});
test('clienti: uno aggiunto a mano basta per creare la fattura', () => {
  const { db, doc } = nuovo(); imposta(db, 'anagrafica', { piva: '12345678903', cf: 'RSSMRA80A01H501U', nome: 'Mario', cognome: 'Rossi', sede: { via: 'Via A 1', cap: '00100', comune: 'Roma', provincia: 'RM' } }); const id = salvaCliente(db, base);
  const f = creaFattura(db, doc, { cliente_id: id, nome: 'x', data: '2026-02-01', righe: [{ descrizione: 'y', importo_cent: 100 }], giorni_pagamento: 30 }, '2026-02-01', true) as any, xml = doc.leggi(f.documento)!.dati.toString(); assert.match(xml, /<CodiceDestinatario>ABC1234</); assert.match(xml, /<IdCodice>12345678903<\/IdCodice><\/IdFiscaleIVA><Anagrafica><Denominazione>Alfa S.r.l.<.*<Indirizzo>Via Roma 1<.*<CAP>00100<.*<Comune>Roma<.*<Provincia>RM</); assert.equal(f.cliente, 'Alfa S.r.l.');
  const altra = () => creaFattura(db, doc, { cliente_id: id, nome: 'x', data: '2026-02-02', righe: [{ descrizione: 'y', importo_cent: 100 }], giorni_pagamento: 30 }, '2026-02-02', false); disattivaCliente(db, id, true); assert.throws(altra, /disattivato/); assert.equal(clienti(db)[0].fatture, 1, 'lo storico resta'); salvaCliente(db, { ...base, id }); assert.equal(clienti(db)[0].disattivato, 1, 'modificarlo non lo riattiva'); disattivaCliente(db, id, false); altra(); assert.throws(() => disattivaCliente(db, 99, true), /non trovato/);
});
test('copia: l’email arriva dalla scheda del cliente e il testo inizia con Salve', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cli-')), db = apri(dir), doc = new Documenti(dir, db); imposta(db, 'anagrafica', { piva: '12345678903', cf: 'RSSMRA80A01H501U', nome: 'Mario', cognome: 'Rossi', sede: { via: 'Via Inventata 1', cap: '00100', comune: 'Roma', provincia: 'RM' } });
  const id = salvaCliente(db, { nome: 'Studio Fittizio', piva: '00000000026', via: 'Via di Prova 2', cap: '00100', comune: 'Roma', provincia: 'RM', email: 'Studio@example.org' }), f = creaFattura(db, doc, { cliente_id: id, nome: 'x', data: '2027-02-01', righe: [{ descrizione: 'y', importo_cent: 100 }], giorni_pagamento: 30 }, '2027-02-01', true), d = datiCopia(db, doc, f.id);
  assert.equal(d.cliente.email, 'studio@example.org'); assert.match(testoCopia(d), /^Salve,\n/);
});
