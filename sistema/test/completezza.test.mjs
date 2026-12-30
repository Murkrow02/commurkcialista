import test from 'node:test';
import assert from 'node:assert/strict';
import { calcolaAnno, calcolaStorico } from '../motore/index.mjs';
import { P, avviso, base, codici, fatt, nc, profilo } from './aiuti.mjs';
const F = [fatt('2023/1', '2023-02-01', 1000), fatt('2023/2', '2023-03-01', 500)], N = nc('2023/NC1', '2023-04-01', 500, '2023/2');

test('nota di credito mancante: bloccato', () => {
  const conferme = { 2023: { fatture: 2, note_credito: 1 } };
  assert.equal(calcolaAnno(base(2023, { fatture: [...F, N], conferme })).righi.LM22_3, 1000);
  const r = calcolaAnno(base(2023, { fatture: F, conferme }));
  assert.equal(r.stato, 'BLOCCATO'); assert.ok(codici(r).includes('DOCUMENTI_NON_COINCIDONO')); assert.deepEqual(r.righi, {});
});
test('ultima fattura mancante: bloccato', () => assert.equal(calcolaAnno(base(2023, { fatture: F.slice(0, 1), conferme: { 2023: { fatture: 2, note_credito: 0 } } })).stato, 'BLOCCATO'));
test('documenti mai confermati: provvisorio', () => { const r = calcolaAnno(base(2023, { fatture: F, conferme: {} })); assert.equal(r.stato, 'PROVVISORIO'); assert.ok(codici(r).includes('DOCUMENTI_NON_CONFERMATI')); });
test('numero saltato con prova: non blocca', () => { const f = [F[0], fatt('2023/3', '2023-03-01', 500)]; assert.equal(calcolaAnno(base(2023, { fatture: f })).stato, 'BLOCCATO'); assert.equal(calcolaAnno(base(2023, { fatture: f, decisioni: { numeriNonUsati: ['2023/2'] } })).stato, 'DEFINITIVO'); });
test('dichiarato diverso: avviso, e anno dopo dipendente dall’integrativa', () => {
  const s = calcolaStorico({ anni: [2023, 2024], oggi: '2026-12-31', profilo, fatture: F, versamenti: [], parametri: P, conferme: { 2023: { fatture: 2, note_credito: 0, dichiarato: { LM39: 1 } }, 2024: { fatture: 0, note_credito: 0 } } });
  assert.match(avviso(s.anni[2023], 'DICHIARATO_DIVERSO').messaggio, /dichiarato 1, calcolato 50/);
  assert.ok(codici(s.anni[2024]).includes('CREDITI_DA_INTEGRATIVA')); assert.equal(s.anni[2024].stato, 'PROVVISORIO');
});
test('incasso entro 3 giorni: basta a metà dicembre, non il 29', () => {
  const prova = data => { const fatture = [fatt('2023/1', data, 1000, null)]; return calcolaAnno(base(2023, { fatture, conferme: { 2023: { fatture: 1, note_credito: 0, incasso_entro_giorni: 3 } } })); };
  assert.equal(prova('2023-12-15').stato, 'DEFINITIVO'); assert.equal(prova('2023-12-28').stato, 'DEFINITIVO');
  assert.equal(prova('2023-12-29').stato, 'PROVVISORIO'); assert.ok(codici(prova('2023-12-29')).includes('INCASSO_DATA_MANCANTE'));
});
test('credito dichiarato maggiore del calcolato: si usa al massimo il calcolato', () => {
  const con = dichiarato => calcolaStorico({ anni: [2023, 2024], oggi: '2026-12-31', profilo, fatture: F, versamenti: [], parametri: P, conferme: { 2023: { fatture: 2, note_credito: 0, dichiarato }, 2024: { fatture: 0, note_credito: 0 } } }).anni[2024];
  const r = con({ LM39: 1, RX31_5: 12, RR8_1: 0 });
  assert.equal(avviso(r, 'CREDITO_DICHIARATO_MAGGIORE').importo_cent, 1200); assert.match(avviso(r, 'CREDITO_DICHIARATO_MAGGIORE').azione, /massimo 0 €/);
  assert.ok(!codici(r).includes('CREDITI_DA_INTEGRATIVA')); assert.equal(r.stato, 'PROVVISORIO');
  assert.ok(codici(con({ LM39: 1, RX31_5: 12 })).includes('CREDITI_DA_INTEGRATIVA'));
});
