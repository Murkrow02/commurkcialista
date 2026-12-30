// Valori attesi calcolati a mano dalle regole citate nei commenti, con i parametri ufficiali.
import test from 'node:test';
import assert from 'node:assert/strict';
import { calcolaAnno, calcolaStorico } from '../motore/index.mjs';
import { calcolaAcconti } from '../motore/acconti.mjs';
import { conferma, P, avviso, base, codici, fatt, nc, prima, profilo, vers } from './aiuti.mjs';

const ha = (r, attesi) => { for (const [k, v] of Object.entries(attesi)) assert.equal(r.righi[k], v, k); };

test('anno semplice: 10.000 € nel 2023', () => {
  // 10.000 × 67% = 6.700; × 5% = 335; × 26,23% = 1.757,41 -> 1.757
  const r = calcolaAnno(base(2023, { fatture: [fatt('2023/1', '2023-03-01', 10000)] }));
  assert.equal(r.stato, 'DEFINITIVO');
  ha(r, { LM22_3: 10000, LM22_5: 6700, LM34_3: 6700, LM35_1: 0, LM36: 6700, LM38: 6700, LM39: 335, LM42: 335, LM46: 335, LM47: 0, RX31_1: 335, RX31_5: 0, RR5_11: 6700, RR5_15: 1757, RR7: 1757 });
  // acconti 2024: 335 / 2 = 167,50; 6.700 × 80% × 26,07% / 2 = 698,676 -> 698,68
  assert.deepEqual(r.accontiSuccessivi.map(a => [a.codice, a.rata, a.importo_cent, a.scadenza]), [
    ['1790', 1, 16750, '2024-07-31'], ['1791', 2, 16750, '2024-12-02'], ['PXX', 1, 69868, '2024-07-31'], ['PXX', 2, 69868, '2024-12-02']]);
});

test('arrotondamento: 50 centesimi per eccesso, 49 per difetto', () => {
  // 1.000,50 -> 1.001 × 67% = 670,67 -> 671;  1.000,49 -> 1.000 -> 670 × 5% = 33,50 -> 34
  ha(calcolaAnno(base(2023, { fatture: [fatt('2023/1', '2023-03-01', 1000.5)] })), { LM22_3: 1001, LM22_5: 671 });
  ha(calcolaAnno(base(2023, { fatture: [fatt('2023/1', '2023-03-01', 1000.49)] })), { LM22_3: 1000, LM22_5: 670, LM39: 34 });
});

test('LM22 col. 5 parte dal rigo arrotondato, non dai centesimi', () => {
  // 1.149,60 -> 1.150 × 67% = 770,50 -> 771; dai centesimi sarebbe 770,23 -> 770
  ha(calcolaAnno(base(2023, { fatture: [fatt('2023/1', '2023-03-01', 1149.6)] })), { LM22_3: 1150, LM22_5: 771 });
});

test('nota di credito nello stesso anno riduce i compensi', () => {
  // 1.000 + 500 − 200 = 1.300 × 67% = 871; × 5% = 43,55 -> 44; × 26,23% = 228,46 -> 228
  const r = calcolaAnno(base(2023, { fatture: [fatt('2023/1', '2023-03-01', 1000), fatt('2023/2', '2023-04-01', 500), nc('2023/NC1', '2023-04-10', 200, '2023/2')] }));
  ha(r, { LM22_3: 1300, LM22_5: 871, LM39: 44, RR5_15: 228 });
});

test('nota di credito dopo l’incasso, nell’anno dopo: riduce l’anno della restituzione', () => {
  const fatture = [fatt('2023/1', '2023-12-01', 1000, '2023-12-10'), fatt('2024/1', '2024-02-01', 3000), nc('2024/NC1', '2024-01-20', 400, '2023/1')];
  const s = calcolaStorico({ anni: [2023, 2024], oggi: '2026-12-31', profilo, fatture, versamenti: [], parametri: P });
  assert.equal(s.anni[2023].righi.LM22_3, 1000); assert.equal(s.anni[2024].righi.LM22_3, 2600);
});

test('nota di credito prima dell’incasso: conta il netto nell’anno dell’incasso', () => {
  const fatture = [fatt('2023/1', '2023-12-01', 1000, '2024-01-15'), nc('2023/NC1', '2023-12-20', 400, '2023/1')];
  const s = calcolaStorico({ anni: [2023, 2024], oggi: '2026-12-31', profilo, fatture, versamenti: [], parametri: P });
  assert.equal(s.anni[2023].righi.LM22_3, 0); assert.equal(s.anni[2024].righi.LM22_3, 600);
});

test('nota di credito senza fattura: bloccato', () => {
  for (const storna of [null, '2023/99']) {
    const r = calcolaAnno(base(2023, { fatture: [fatt('2023/1', '2023-03-01', 1000), nc('2023/NC1', '2023-04-10', 200, storna)] }));
    assert.equal(r.stato, 'BLOCCATO'); assert.deepEqual(r.righi, {});
    assert.equal(avviso(r, 'NC_SENZA_FATTURA').importo_cent, 20000);
    // 800 × 67% = 536: imposta 27 contro 34 (670 × 5% = 33,5); contributi 141 (140,59) contro 176 (175,74)
    assert.match(avviso(r, 'NC_SENZA_FATTURA').messaggio, /imposta -7 €, contributi -35 €/);
  }
});

test('fattura di dicembre incassata l’anno dopo', () => {
  const fatture = [fatt('2023/1', '2023-12-20', 2000, '2024-01-05')];
  const s = calcolaStorico({ anni: [2023, 2024], oggi: '2026-12-31', profilo, fatture, versamenti: [], parametri: P, conferme: conferma(fatture) });
  ha(s.anni[2023], { LM22_3: 0, LM39: 0, RR5_15: 0, LM46: 0 });
  // 2.000 × 67% = 1.340; × 5% = 67; × 26,07% = 349,34 -> 349
  ha(s.anni[2024], { LM22_3: 2000, LM22_5: 1340, LM39: 67, RR5_15: 349 });
  assert.ok(codici(s.anni[2023]).includes('INCASSO_ALTRO_ANNO')); assert.ok(codici(s.anni[2024]).includes('INCASSO_ALTRO_ANNO'));
  assert.equal(s.anni[2023].stato, 'DEFINITIVO');
  assert.equal(s.anni[2023].bollo[3].dovuto_cent, 200, 'il bollo segue l’emissione, non l’incasso');
});

test('giorno per giorno sul confine d’anno dell’incasso', () => {
  const giorni = [...Array(7)].map((_, i) => `2023-12-${25 + i}`).concat([...Array(7)].map((_, i) => `2024-01-0${1 + i}`));
  for (const g of giorni) {
    const s = calcolaStorico({ anni: [2023, 2024], oggi: '2026-12-31', profilo, fatture: [fatt('2023/1', '2023-12-24', 2000, g)], versamenti: [], parametri: P });
    assert.deepEqual([s.anni[2023].righi.LM22_3, s.anni[2024].righi.LM22_3], g < '2024' ? [2000, 0] : [0, 2000], g);
  }
});

test('data di incasso mancante: ipotesi, provvisorio, effetto dello spostamento', () => {
  const r = calcolaAnno(base(2023, { fatture: [fatt('2023/1', '2023-03-01', 1000, null), fatt('2023/2', '2023-12-20', 1000, null)] }));
  assert.equal(r.stato, 'PROVVISORIO'); assert.equal(r.righi.LM22_3, 2000);
  assert.equal(avviso(r, 'INCASSO_DATA_MANCANTE').importo_cent, 200000);
  const rischio = r.avvisi.filter(a => a.codice === 'INCASSO_POSSIBILE_ANNO_DOPO');
  assert.equal(rischio.length, 1);
  // da 2.000 a 1.000: imposta 67 -> 34 (33,5); contributi 351 (351,48) -> 176 (175,74)
  assert.match(rischio[0].messaggio, /2023\/2 .*imposta -33 €, contributi -175 €/);
});

// 10.000 nel 2024 -> 6.700 -> imposta 335. LM46 = 335 − LM43 + LM44 − 0
const conCredito = usato => calcolaAnno(base(2024, { fatture: [fatt('2024/1', '2024-03-01', 10000)], precedente: prima(2023, { RX31_5: 100, RR8_2: 50 }),
  versamenti: usato ? [vers('2024-07-20', '1792', 2023, 0, usato)] : [] }));
test('credito d’imposta dell’anno prima non usato', () => ha(conCredito(0), { LM43: 100, LM44: 0, LM46: 235 }));
test('credito d’imposta usato in parte', () => ha(conCredito(40), { LM43: 100, LM44: 40, LM46: 275 }));
test('credito d’imposta usato tutto', () => { const r = conCredito(100); ha(r, { LM43: 100, LM44: 100, LM46: 335 }); assert.ok(!codici(r).some(c => c.startsWith('CREDITO_IMPOSTA'))); });
test('credito d’imposta usato oltre il disponibile', () => { const r = conCredito(130); ha(r, { LM44: 100, LM46: 335 }); assert.equal(avviso(r, 'CREDITO_IMPOSTA_ECCEDENTE').importo_cent, 3000); });

test('credito non usato più grande dell’imposta: si riporta ancora', () => {
  // 1.000 -> 670 -> 34 (33,5); 34 − 100 = −66
  const r = calcolaAnno(base(2024, { fatture: [fatt('2024/1', '2024-03-01', 1000)], precedente: prima(2023, { RX31_5: 100 }) }));
  ha(r, { LM42: 34, LM46: 0, LM47: 66, RX31_2: 66, RX31_5: 66 });
});

test('credito INPS dell’anno prima: non riduce il saldo, si divide tra usato e da chiedere', () => {
  const r = calcolaAnno(base(2024, { fatture: [fatt('2024/1', '2024-03-01', 10000)], precedente: prima(2023, { RR8_2: 50 }), versamenti: [vers('2024-07-20', 'PXX', 2023, 0, 20)] }));
  // 6.700 × 26,07% = 1.746,69 -> 1.747
  ha(r, { RR5_15: 1747, RR7: 1747, RR12_1: 1747, RR12_2: 1747, RR12_3: 0, RR12_6: 50, RR12_7: 0, RR12_8: 20 });
});

test('acconti versati e contributi per cassa', () => {
  const versamenti = [vers('2024-07-20', '1790', 2024, 200), vers('2024-11-20', '1791', 2024, 200), vers('2024-07-20', 'PXX', 2023, 500), vers('2024-07-20', 'PXX', 2024, 1000.6), vers('2024-11-20', 'PXX', 2024, 1000.6), vers('2024-07-20', 'DPPI', 2024, 9)];
  const r = calcolaAnno(base(2024, { fatture: [fatt('2024/1', '2024-03-01', 10000)], versamenti }));
  // LM35: 500 + 2.001,20 = 2.501,20 -> 2.501, interessi esclusi. 6.700 − 2.501 = 4.199 × 5% = 209,95 -> 210. 210 − 400 = −190
  // RR: 1.747 − 2.001 (2.001,20) = −254
  ha(r, { LM35_1: 2501, LM36: 4199, LM39: 210, LM45_2: 400, LM46: 0, LM47: 190, RX31_2: 190, RX31_5: 190, RR5_16: 2001, RR7: 0, RR8_1: 254, RR8_2: 254, RR12_3: 254, RR12_4: 254 });
});

test('contributi maggiori del reddito', () => {
  // 1.000 -> 670; versati 900: LM35 col. 2 = 670, reddito 0, eccedenza 230 in LM49. L’INPS resta sul lordo: 670 × 26,07% = 174,67 -> 175
  const r = calcolaAnno(base(2024, { fatture: [fatt('2024/1', '2024-03-01', 1000)], versamenti: [vers('2024-07-01', 'PXX', 2023, 900)] }));
  ha(r, { LM35_1: 900, LM35_2: 670, LM36: 0, LM38: 0, LM39: 0, LM42: 0, LM46: 0, LM49: 230, RR5_15: 175 });
  assert.deepEqual(r.accontiSuccessivi.map(a => a.codice), ['PXX', 'PXX']);
});

test('credito INPS già dedotto e compensato: le due scelte', () => {
  const x = { fatture: [fatt('2024/1', '2024-03-01', 10000)], precedente: prima(2023, { RR8_2: 300 }), versamenti: [vers('2024-07-20', 'PXX', 2023, 1000), vers('2024-07-21', 'PXX', 2023, 0, 300)] };
  // non riduce: 6.700 − 1.000 = 5.700 × 5% = 285. Riduce: 6.700 − 700 = 6.000 × 5% = 300
  const si = calcolaAnno(base(2024, x)), senza = calcolaAnno(base(2024, { ...x, decisioni: { creditoInpsCompensato: 'non_riduce_LM35' } }));
  ha(senza, { LM35_1: 1000, LM39: 285 }); ha(si, { LM35_1: 700, LM39: 300 });
  assert.equal(avviso(senza, 'CREDITO_INPS_GIA_DEDOTTO').importo_cent, 30000); assert.match(avviso(senza, 'CREDITO_INPS_GIA_DEDOTTO').messaggio, /\+15 €/);
  assert.equal(calcolaAnno(base(2024, { ...x, decisioni: { creditoInpsCompensato: 'boh' } })).stato, 'BLOCCATO');
});

test('acconti d’imposta attorno alle soglie minime', () => {
  const imp = d => calcolaAcconti({ differenza: d, redditoInps: 0, altraPrevidenza: false, succ: P[2025] }).map(a => [a.codice, a.rata, a.importo_cent]);
  assert.deepEqual(imp(51), []);
  assert.deepEqual(imp(52), [['1791', 'unica', 5200]]);
  assert.deepEqual(imp(206), [['1791', 'unica', 20600]]); // prima rata 103,00: non supera 103
  assert.deepEqual(imp(207), [['1790', 1, 10350], ['1791', 2, 10350]]);
});

test('acconti: la base è LM42, non il saldo dopo crediti e acconti', () => {
  // LM42 335, credito 300 non usato: saldo 35, ma acconti su 335
  const r = calcolaAnno(base(2024, { fatture: [fatt('2024/1', '2024-03-01', 10000)], precedente: prima(2023, { RX31_5: 300 }) }));
  assert.equal(r.righi.LM46, 35); assert.equal(r.accontiSuccessivi[0].importo_cent, 16750);
});

test('numero fattura mancante e numero doppio', () => {
  const buco = calcolaAnno(base(2023, { fatture: [fatt('2023/1', '2023-01-10', 100), fatt('2023/4', '2023-04-10', 100)] }));
  assert.equal(buco.stato, 'BLOCCATO'); assert.match(avviso(buco, 'NUMERO_MANCANTE').messaggio, /2023\/2, 2023\/3/);
  assert.ok(codici(calcolaAnno(base(2023, { fatture: [fatt('2023/1', '2023-01-10', 100), fatt('2023/1', '2023-01-11', 100)] }))).includes('NUMERO_DOPPIO'));
});

test('parametri assenti o di un altro anno: bloccato', () => {
  for (const parametri of [null, undefined, P[2024]]) { const r = calcolaAnno(base(2023, { parametri })); assert.equal(r.stato, 'BLOCCATO'); assert.ok(codici(r).includes('PARAMETRI_ASSENTI')); assert.deepEqual(r.righi, {}); }
  const s = calcolaStorico({ anni: [2023, 2024], oggi: '2026-12-31', profilo, fatture: [], versamenti: [], parametri: { 2024: P[2024] } });
  assert.equal(s.stato, 'BLOCCATO'); assert.ok(codici(s.anni[2024]).includes('ANNO_PRECEDENTE_BLOCCATO'));
});

test('parametri dell’anno dopo assenti: righi sì, acconti no', () => {
  const r = calcolaAnno(base(2025, { parametriSuccessivi: null, fatture: [fatt('2025/1', '2025-03-01', 10000)] }));
  assert.equal(r.stato, 'PROVVISORIO'); assert.equal(r.righi.LM39, 335); assert.deepEqual(r.accontiSuccessivi, []);
  assert.ok(codici(r).includes('PARAMETRI_SUCCESSIVI_ASSENTI'));
});

test('anno precedente mancante o sbagliato: bloccato', () => {
  assert.ok(codici(calcolaAnno(base(2024, { precedente: null }))).includes('ANNO_PRECEDENTE_MANCANTE'));
  assert.equal(calcolaAnno(base(2025, { precedente: prima(2023) })).stato, 'BLOCCATO');
  assert.equal(calcolaStorico({ anni: [2024], oggi: '2026-12-31', profilo, fatture: [], versamenti: [], parametri: P }).stato, 'BLOCCATO');
});

test('dati del profilo che cambiano il risultato: bloccato', () => {
  for (const k of ['altra_previdenza', 'nuova_attivita', 'ateco_2007', 'inizio_attivita', 'regime', 'cassa']) assert.equal(calcolaAnno(base(2023, { profilo: { ...profilo, [k]: undefined } })).stato, 'BLOCCATO', k);
});

test('soglie 85.000 e 100.000', () => {
  const con = (e, p = profilo) => calcolaAnno(base(2023, { profilo: p, fatture: [fatt('2023/1', '2023-09-01', e)] }));
  assert.equal(con(85000).regime.esce_anno_dopo, false); assert.equal(con(85000.01).regime.esce_anno_dopo, true);
  assert.notEqual(con(100000).stato, 'BLOCCATO'); assert.equal(con(100000.01).stato, 'BLOCCATO');
  // inizio 1° luglio: 184 giorni. 42.800 × 365 / 184 = 84.902; 43.000 × 365 / 184 = 85.299
  const luglio = { ...profilo, inizio_attivita: '2023-07-01' };
  assert.equal(con(42800, luglio).regime.esce_anno_dopo, false); assert.equal(con(43000, luglio).regime.esce_anno_dopo, true);
  const s = calcolaStorico({ anni: [2023, 2024], oggi: '2026-12-31', profilo, fatture: [fatt('2023/1', '2023-09-01', 90000)], versamenti: [], parametri: P });
  assert.ok(codici(s.anni[2024]).includes('FUORI_REGIME'));
});

test('aliquota ridotta: anno di inizio più quattro, poi 15%', () => {
  const con = inizio => calcolaAnno(base(2024, { profilo: { ...profilo, inizio_attivita: inizio }, fatture: [fatt('2024/1', '2024-03-01', 10000)] })).righi.LM39;
  assert.equal(con('2020-12-31'), 335); assert.equal(con('2019-01-01'), 1005); // 6.700 × 15%
  assert.equal(calcolaAnno(base(2024, { profilo: { ...profilo, nuova_attivita: false }, fatture: [fatt('2024/1', '2024-03-01', 10000)] })).righi.LM39, 1005);
});

test('massimale e aliquota con altra previdenza', () => {
  const p = { ...profilo, ateco_2007: '620100', altra_previdenza: true };
  assert.equal(calcolaAnno(base(2023, { profilo: p, fatture: [fatt('2023/1', '2023-03-01', 10000)] })).righi.RR5_15, 1608); // 6.700 × 24%
  // acconti su reddito oltre il massimale 2025: 120.607 × 80% × 26,07% / 2 = 12.576,898 -> 12.576,90
  assert.equal(calcolaAcconti({ differenza: 0, redditoInps: 130000, altraPrevidenza: false, succ: P[2025] })[0].importo_cent, 1257690);
});

test('saldo versato due volte: eccedenza in RX31 col. 3 e credito', () => {
  const r = calcolaAnno(base(2023, { fatture: [fatt('2023/1', '2023-03-01', 10000)], versamenti: [vers('2024-07-01', '1792', 2023, 335), vers('2024-07-02', '1792', 2023, 335)] }));
  ha(r, { LM46: 335, RX31_1: 335, RX31_3: 335, RX31_5: 335 });
});

test('saldo con maggiorazione dello 0,40%: non è un’eccedenza', () => {
  // 335 × 0,4% = 1,34
  const r = calcolaAnno(base(2023, { fatture: [fatt('2023/1', '2023-03-01', 10000)], versamenti: [vers('2024-08-20', '1792', 2023, 336.34)] }));
  assert.equal(r.righi.RX31_3, 0);
});

test('fattura in attesa: non conta, nemmeno la sua nota di credito, finché non c’è l’incasso', () => {
  const f = (d, x) => ({ ...fatt('2024/2', '2024-05-01', 500, d), ...x }), n = nc('2024/NC1', '2024-06-01', 100, '2024/2');
  const calcola = fatture => calcolaAnno(base(2024, { fatture, conferme: { 2024: { fatture: 2, note_credito: 1 } } }));
  const a = calcola([fatt('2024/1', '2024-02-01', 1000), f(null, { in_attesa: true }), n]); assert.equal(a.righi.LM22_3, 1000); assert.equal(a.stato, 'PROVVISORIO'); assert.equal(avviso(a, 'INCASSO_IN_ATTESA').importo_cent, 50000); assert.equal(a.bollo[1].dovuto_cent, 400, 'il bollo è dovuto comunque');
  const b = calcola([fatt('2024/1', '2024-02-01', 1000), f('2024-05-03', { in_attesa: true }), n]); assert.equal(b.righi.LM22_3, 1400); assert.ok(!codici(b).includes('INCASSO_IN_ATTESA'));
});
