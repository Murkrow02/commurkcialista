import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { creaAnonimizzatore, prepara } from '../privacy/anonimizza.mjs';
const S = { PERSONA: ['Mario Rossi'], CLIENTE: ["ACME DI D'ESEMPIO"], INDIRIZZO: ['Via Finta 1'] };
const T = `Mario Rossi, MARIO  ROSSI, RSSMRA80A01H501U, piva 01234567890 e IT01234567890; ACME DI D'ESEMPIO in via finta 1, mario@esempio.it, IT60X0542811101000000123456, 1.111,00 € il 2020-03-09 (111100)`;
test('andata e ritorno identici, importi e date intatti', () => {
  const a = creaAnonimizzatore(S), p = a.pulisci(T);
  for (const x of [/rossi/i, /RSSMRA/, /01234567890/, /acme/i, /finta/i, /@/, /IT60/]) assert.doesNotMatch(p, x);
  assert.match(p, /1\.111,00 € il 2020-03-09 \(111100\)/); assert.deepEqual(a.residui(p), []); assert.equal(a.ripristina(p).testo, T);
});
test('più di 99 valori: nessuno scambio', () => { const t = Array.from({ length: 130 }, (_, i) => String(10000000000 + i)).join(' '), a = creaAnonimizzatore(); assert.equal(a.ripristina(a.pulisci(t)).testo, t); });
test('segnaposto inventato dall’agente: segnalato', () => assert.deepEqual(creaAnonimizzatore(S).ripristina('PIVA_77').ignoti, ['PIVA_77']));
test('segnaposto già nel testo: rifiutato', () => assert.throws(() => creaAnonimizzatore(S).pulisci('PIVA_01')));
const finto = dati => { const r = mkdtempSync(join(tmpdir(), 'priv-')), s = join(r, 'progetto', 'sistema'); for (const d of ['dati', 'motore', 'parametri', 'agenti', 'norme']) mkdirSync(join(s, d), { recursive: true }); for (const [n, t] of Object.entries(dati)) writeFileSync(join(s, 'dati', n), t); return { r, o: { sistema: s, sensibili: S, mappe: join(r, 'mappe') } }; };
test('prepara: copia pulita, mappa privata fuori dalla copia', () => {
  const { r, o } = finto({ 'x.json': T }), e = prepara(join(r, 'fuori'), o);
  assert.doesNotMatch(readFileSync(join(r, 'fuori/dati/x.json'), 'utf8'), /rossi|01234567890/i);
  assert.equal(statSync(join(r, 'mappe', `${e.id}.json`)).mode & 0o777, 0o600); assert.ok(!existsSync(join(r, 'fuori/privacy')));
});
test('dato sfuggito o file non ripulibile: non esce nulla', () => {
  for (const d of [{ 'a.json': 'ok', 'b.json': 'xMario Rossix' }, { 'a.pdf': 'x' }]) { const { r, o } = finto(d); assert.throws(() => prepara(join(r, 'fuori'), o)); assert.ok(!existsSync(join(r, 'fuori'))); }
});
test('cartella dentro il progetto: rifiutata', () => { const { o } = finto({ 'a.json': 'x' }); assert.throws(() => prepara(join(o.sistema, 'copia'), o)); });
