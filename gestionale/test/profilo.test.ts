import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { apri, impostazione, imposta } from '../server/db.ts';
import { profilo, salvaProfilo } from '../server/profilo.ts';
import { calcola } from '../server/calcolo.ts';

const giusto = { nome: 'Mario', cognome: 'Rossi', cf: 'RSSMRA80A01H501U', piva: '12345678903', via: 'Via Inventata 1', cap: '00100', comune: 'Roma', provincia: 'rm', inizio_attivita: '2025-01-01', ateco_2007: '62.01.00', altra_previdenza: false, nuova_attivita: true };
const nuovo = () => apri(join(mkdtempSync(join(tmpdir(), 'prof-')), 'archivio'));

test('da un archivio vuoto, con il profilo il motore calcola', () => {
  const db = nuovo(); assert.equal(profilo(db).completo, false); assert.equal((calcola(db, '2025-12-31') as any).anni[2025].stato, 'BLOCCATO');
  salvaProfilo(db, giusto); assert.equal(profilo(db).completo, true); assert.notEqual((calcola(db, '2025-12-31') as any).anni[2025].stato, 'BLOCCATO');
  assert.deepEqual(impostazione(db, 'profilo', null), { inizio_attivita: '2025-01-01', ateco_2007: '620100', regime: 'RF19', cassa: 'gestione_separata', altra_previdenza: false, nuova_attivita: true });
});
test('dati sbagliati: errore e niente di salvato', () => {
  const db = nuovo(); for (const [k, v] of Object.entries({ cf: 'RSSMRA80A01H501X', piva: '12345678900', cap: '1', provincia: 'ROM', inizio_attivita: '2019-01-01', ateco_2007: '62', altra_previdenza: 'no', nuova_attivita: undefined })) assert.throws(() => salvaProfilo(db, { ...giusto, [k]: v }), Error, k);
  assert.throws(() => salvaProfilo(db, { ...giusto, inizio_attivita: '2019-01-01' }), /solo dal 2023/); assert.equal(profilo(db).completo, false);
});
test('modificare i dati conserva gli altri campi già presenti', () => {
  const db = nuovo(); imposta(db, 'anagrafica', { regime: 'RF19', nome: 'X' }); imposta(db, 'profilo', { nota: 'resta' }); salvaProfilo(db, giusto);
  assert.equal(impostazione<any>(db, 'anagrafica', {}).regime, 'RF19'); assert.equal(impostazione<any>(db, 'profilo', {}).nota, 'resta');
});
