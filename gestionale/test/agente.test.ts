import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chiedi, pulisci } from '../server/agente.ts';
import { apri } from '../server/db.ts';

const prepara = () => { const db = apri(join(mkdtempSync(join(tmpdir(), 'age-')), 'archivio'));
  db.prepare("INSERT INTO impostazioni VALUES ('anagrafica', ?)").run(JSON.stringify({ nome: 'Mario', cognome: 'Rossi', cf: 'RSSMRA80A01H501U', piva: '12345678903', sede: { via: 'Via Inventata 7', cap: '00100', comune: 'Roma' } }));
  db.prepare("INSERT INTO clienti (nome, piva, via, email, sdi) VALUES ('Panificio Finto S.r.l.', '98765432109', 'Piazza Prova 1', 'info@finto.example', 'ABC1234')").run(); db.prepare("INSERT INTO progetti (nome, url_produzione) VALUES ('Zeta', 'https://app.finto.example/x')").run();
  db.prepare("INSERT INTO progetto_repo (progetto_id, nome, url, ordine) VALUES (1, 'gestione-forno', 'https://gitlab.com/finto/gestione-forno', 0)").run(); return db; };
const TESTO = 'Mario Rossi (rossi, RSSMRA80A01H501U) ha fatturato 1.250,00 € il 2026-03-01 a PANIFICIO  FINTO srl e al Panificio Finto S.r.l., P.IVA 98765432109, Piazza Prova 1, info@finto.example, altro@posta.example, tel. 333 1234567, SDI ABC1234. Progetto Zeta, azzeta no, https://gitlab.com/finto/gestione-forno e app.finto.example. IT60X0542811101000000123456';
test('agente: escono solo segnaposto, importi e date; la risposta torna con i nomi veri', async () => {
  const db = prepara(), p = pulisci(db, { istruzioni: TESTO, file: { 'nota.md': 'Per Rossi: Zeta' } }), u = p.compito.istruzioni + p.compito.file['nota.md'];
  for (const x of ['mario', 'rossi', 'panificio', 'finto', 'inventata', 'prova 1', 'rssmra', '98765432109', 'posta.example', '333 1234567', 'abc1234', 'gestione-forno', 'it60', 'Progetto Zeta']) assert.ok(!u.toLowerCase().includes(x.toLowerCase()), x);
  assert.equal(pulisci(db, { istruzioni: 'n. 2020/3 del 2020-05-10, 12.345,67 €, 1792 e 020' }).sostituiti, 0);
  assert.match(u, /1\.250,00 € il 2026-03-01/); assert.match(u, /azzeta no/); assert.equal(p.ripristina(p.compito.istruzioni), TESTO);
  let inviato = ''; const rete = (async (url: string, o: any) => { if (o.method === 'POST') { inviato = o.body; return Response.json({ id: 'x', stato: 'in_coda' }, { status: 202 }); } return Response.json({ id: 'x', stato: 'finito', risposta: `Ciao ${/PERSONA_\d+/.exec(inviato)![0]}` }); }) as any;
  assert.match(await chiedi(db, { istruzioni: TESTO }, { url: 'http://finto', chiave: 'k' }, rete), /^Ciao Mario Rossi$/i); assert.ok(!/rossi|finto\b/i.test(inviato));
});
test('agente: se qualcosa non si ripulisce non parte nulla', async () => {
  const db = prepara(); let chiamate = 0; const rete = (async () => { chiamate++; return Response.json({}); }) as any, conf = { url: 'http://finto', chiave: 'k' };
  await assert.rejects(chiedi(db, { istruzioni: 'vedi exPanificio Fintone' }, conf, rete), /Non ho inviato nulla/); await assert.rejects(chiedi(db, { istruzioni: 'x', file: { 'mario.md': 'Panificio Fintox' } }, conf, rete), /Non ho inviato nulla/); await assert.rejects(chiedi(db, { istruzioni: 'CLIENTE_01' }, conf, rete), /segnaposto/); await assert.rejects(chiedi(db, { istruzioni: 'x' }, null, rete), /non sono collegati/); assert.equal(chiamate, 0);
});
