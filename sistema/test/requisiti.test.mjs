import test from 'node:test';
import assert from 'node:assert/strict';
import { RISPOSTE, calcolaAnno, calcolaStorico, valutaRequisiti } from '../motore/index.mjs';
import { P, avviso, base, codici, conferma, fatt, prima, profilo } from './aiuti.mjs';

const anno26 = (euro, x = {}) => calcolaAnno(base(2026, { oggi: '2027-01-02', fatture: [fatt('2026/1', '2026-05-04', euro)], ...x }));
const BENE = { personale: 'no', lavoro: 'no', datore: 'no', societa: 'no', srl: 'no', residenza: 'italia', regimi: 'no', immobili: 'no' };
const valuta = (x = {}) => valutaRequisiti({ anno: 2027, parametri: P[2027], precedente: anno26(20000), profilo, risposte: BENE, ...x });

test('compensi 2026: 85.000 senza IVA, fino a 100.000 forfetario con IVA, oltre fuori già nel 2026', () => {
  assert.deepEqual([85000, 85000.01, 100000].map(e => { const r = anno26(e).regime; return [r.esce_anno_dopo, r.iva_anno_dopo]; }), [[false, false], [false, true], [false, true]]);
  assert.ok(codici(anno26(90000)).includes('SOGLIA_IVA_ANNO_SUCCESSIVO')); assert.ok(codici(anno26(100000.01)).includes('SOGLIA_USCITA_IMMEDIATA'));
});
test('gli anni prima del 2026 tengono le soglie vecchie', () => {
  const r = calcolaAnno(base(2025, { fatture: [fatt('2025/1', '2025-05-05', 90000)] })); assert.equal(r.regime.esce_anno_dopo, true); assert.equal(r.regime.iva_anno_dopo, false);
});
test('compensi 2027: IVA oltre 100.000, fuori oltre 115.000', () => {
  const con = (e, x = {}) => calcolaAnno(base(2027, { oggi: '2027-12-31', fatture: [fatt('2027/1', '2027-05-04', e)], ...x }));
  assert.ok(!codici(con(100000)).includes('SOGLIA_IVA_IMMEDIATA')); const r = con(110000); assert.ok(codici(r).includes('SOGLIA_IVA_IMMEDIATA')); assert.equal(r.regime.esce_anno_dopo, true); assert.equal(r.stato, 'PROVVISORIO');
  assert.notEqual(con(115000).stato, 'BLOCCATO'); assert.equal(con(115000.01).stato, 'BLOCCATO');
  assert.ok(codici(con(1000, { precedente: prima(2026, {}, { regime: { esce_anno_dopo: false, iva_anno_dopo: true } }) })).includes('IVA_DOVUTA'));
});
test('2027: saldo 2026 e acconti hanno data, e dicono di essere provvisori', () => {
  const f = [fatt('2026/1', '2026-05-04', 20000)], r = calcolaStorico({ anni: [2026], oggi: '2027-01-02', profilo: { ...profilo, inizio_attivita: '2026-01-01' }, fatture: f, versamenti: [], parametri: P, conferme: conferma(f) }).anni[2026];
  // 20.000 × 67% = 13.400; imposta 5% = 670, acconti 335 + 335; INPS 13.400 × 80% × 26,07% / 2 = 1.397,35
  assert.equal(r.righi.LM39, 670); assert.deepEqual(r.accontiSuccessivi.map(a => [a.tributo, a.importo_cent, a.scadenza]), [['imposta_sostitutiva', 33500, '2027-06-30'], ['imposta_sostitutiva', 33500, '2027-11-30'], ['inps_gestione_separata', 139735, '2027-06-30'], ['inps_gestione_separata', 139735, '2027-11-30']]);
  assert.match(avviso(r, 'PARAMETRI_SUCCESSIVI_PROVVISORI').messaggio, /INPS/); assert.equal(r.stato, 'PROVVISORIO'); assert.equal(r.scadenze.find(s => !s.codice).data, '2027-11-02'); // 31 ottobre domenica, 1° novembre festa
});
test('requisiti: tutto a posto, e ogni risposta che esclude', () => {
  assert.equal(valuta().esito, 'ok');
  for (const [k, d] of Object.entries(RISPOSTE)) {
    for (const r of d.ammesse) assert.equal(valuta({ risposte: { ...BENE, [k]: r } }).esito, d.fuori.includes(r) ? 'fuori' : r === 'non_so' ? 'dubbio' : 'ok', `${k} ${r}`);
    for (const r of [undefined, 'forse']) assert.equal(valuta({ risposte: { ...BENE, [k]: r } }).punti[k], 'manca', k);
    assert.ok(P[2027].requisiti.fonti[d.regola], d.regola);
  }
});
test('requisiti: fatture, incassi e compensi', () => {
  assert.equal(valuta({ precedente: anno26(20000, { conferme: {} }) }).esito, 'manca'); assert.equal(valuta({ precedente: anno26(20000, { conferme: { 2026: { fatture: 2, note_credito: 0 } } }) }).punti.documenti, 'dubbio');
  assert.equal(valuta({ attesa: ['2026/1'] }).punti.incassi, 'manca'); assert.equal(valuta({ attesa: ['2026/1'], attesaConfermata: ['2026/1', '2026/2'] }).esito, 'ok');
  assert.equal(valuta({ precedente: anno26(90000) }).esito, 'iva'); assert.equal(valuta({ precedente: anno26(100001) }).esito, 'fuori');
  assert.equal(valuta({ parametri: undefined }).esito, 'senza_regole'); assert.throws(() => valuta({ precedente: prima(2025) }));
});
test('requisiti: durata del 5%', () => {
  assert.equal(valuta().ridotta, true); assert.equal(valuta({ profilo: { ...profilo, inizio_attivita: '2022-06-01' } }).ridotta, false); assert.equal(valuta({ profilo: { ...profilo, nuova_attivita: false } }).ridotta, null);
});
