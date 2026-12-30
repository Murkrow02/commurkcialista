import test from 'node:test';
import assert from 'node:assert/strict';
import { calcolaAnno, calcolaStorico } from '../motore/index.mjs';
import { pasqua, spostaScadenza } from '../motore/util.mjs';
import { P, avviso, base, fatt, nc, profilo, vers } from './aiuti.mjs';

test('scadenze in giorni festivi, sabato e agosto', () => {
  const s = (d, a = 2025, o) => spostaScadenza(d, P[a].calendario, o);
  assert.equal(s('2024-11-30', 2024), '2024-12-02'); // sabato (anche nelle istruzioni 2024)
  assert.equal(s('2025-11-30'), '2025-12-01');       // domenica (circolare INPS 105/2025)
  assert.equal(s('2026-10-31', 2026), '2026-11-02'); // sabato; domenica 1/11 (istruzioni 2026)
  assert.equal(s('2025-04-20'), '2025-04-22');       // Pasqua e lunedì
  assert.equal(s('2025-12-25'), '2025-12-29');       // giovedì, venerdì 26, fine settimana
  assert.equal(s('2024-08-05', 2024), '2024-08-20');
  assert.equal(s('2024-08-05', 2024, { agosto: false }), '2024-08-05');
  assert.equal(s('2027-10-04', 2026), '2027-10-05'); // lunedì, festivo dal 2026
  assert.equal(s('2022-10-04', 2025), '2022-10-04'); // martedì, prima non festivo
  assert.equal(s('2025-06-30'), '2025-06-30');
  assert.deepEqual([2024, 2025, 2026].map(pasqua), ['2024-03-31', '2025-04-20', '2026-04-05']);
});

test('bollo: trimestri, soglia 77,47, elenco B, documenti cartacei', () => {
  const fatture = [
    fatt('2023/1', '2023-01-10', 100), fatt('2023/2', '2023-03-31', 100), fatt('2023/3', '2023-04-01', 100),
    fatt('2023/4', '2023-07-10', 77.47, undefined, { bollo_virtuale: false }), fatt('2023/5', '2023-08-10', 77.48, undefined, { bollo_virtuale: false }),
    fatt('2023/6', '2023-11-10', 500, undefined, { elettronica: false, bollo_virtuale: false })];
  const r = calcolaAnno(base(2023, { fatture, versamenti: [vers('2023-11-30', '2521', 2023, 4)] }));
  assert.deepEqual(r.bollo.map(b => b.dovuto_cent), [400, 200, 200, 0]);
  assert.deepEqual(r.bollo.map(b => b.residuo_cent), [0, 200, 200, 0]);
  assert.deepEqual(r.bollo.map(b => b.scadenza), ['2023-11-30', '2023-11-30', '2023-11-30', '2024-02-29']);
  assert.ok(avviso(r, 'BOLLO_NON_INDICATO') && avviso(r, 'BOLLO_CARTACEO'));
});

test('bollo: oltre 5.000 € niente rinvio', () => {
  // 2.501 fatture nel primo trimestre = 5.002 €: scade il 31 maggio 2025, sabato; poi domenica 1 e festa del 2 giugno
  const fatture = Array.from({ length: 2501 }, (_, i) => fatt(`2025/${i + 1}`, '2025-01-10', 10));
  const r = calcolaAnno(base(2025, { fatture }));
  assert.equal(r.bollo[0].dovuto_cent, 500200); assert.equal(r.bollo[0].scadenza, '2025-06-03'); assert.equal(r.bollo[1].scadenza, '2025-09-30');
});

test('bollo sulle note di credito oltre soglia', () => {
  const r = calcolaAnno(base(2023, { fatture: [fatt('2023/1', '2023-10-10', 200), { ...nc('2023/NC1', '2023-10-11', 200, '2023/1'), bollo_virtuale: false }] }));
  assert.equal(r.bollo[3].elenco_a_cent, 200); assert.equal(r.bollo[3].elenco_b_cent, 200);
});

test('bollo: i conteggi letti nel portale prevalgono sulla stima', () => {
  const fatture = [fatt('2023/1', '2023-10-10', 200), { ...nc('2023/NC1', '2023-10-11', 200, '2023/1'), bollo_virtuale: false }], versamenti = [vers('2024-02-20', '2524', 2023, 2)];
  const con = b => calcolaAnno(base(2023, { fatture, versamenti, conferme: { 2023: { fatture: 1, note_credito: 1, bollo: b } } }));
  const r = con({ 4: { elenco_a: 1, elenco_b: 0 } }); assert.equal(r.bollo[3].dovuto_cent, 200); assert.equal(r.bollo[3].residuo_cent, 0); assert.deepEqual(r.bollo[3].documenti, ['2023/1']); assert.ok(!avviso(r, 'BOLLO_NON_INDICATO') && !avviso(r, 'BOLLO_DA_VERSARE'));
  assert.ok(avviso(con({ 4: { elenco_a: 2, elenco_b: 0 } }), 'BOLLO_ELENCO_A_DIVERSO'));
  const n = con({ 4: { elenco_a: 'x', elenco_b: 0 } }); assert.equal(n.bollo[3].dovuto_cent, 400); assert.ok(avviso(n, 'BOLLO_CONFERMA_NON_VALIDA'));
  assert.equal(con({ 3: { elenco_a: 0, elenco_b: 0 } }).bollo[3].dovuto_cent, 400);
});

const storico = (versamenti, x = {}) => calcolaStorico({ anni: [2023, 2024], oggi: '2026-12-31', profilo, fatture: [fatt('2023/1', '2023-03-01', 10000)], versamenti, parametri: P, ...x });
const trova = (s, c) => s.riconciliazione.avvisi.filter(a => a.codice === c);

test('riconciliazione: tutto pari', () => {
  const s = storico([vers('2024-07-10', '1792', 2023, 335), vers('2024-07-10', 'PXX', 2023, 1757), vers('2024-07-10', '1790', 2024, 167.5), vers('2024-11-20', '1791', 2024, 167.5), vers('2024-07-10', 'PXX', 2024, 698.68), vers('2024-11-20', 'PXX', 2024, 698.68), vers('2023-11-20', '2521', 2023, 2)]);
  assert.deepEqual(trova(s, 'DIFFERENZA_F24').map(a => a.messaggio), []); assert.deepEqual(trova(s, 'VERSAMENTO_DOPPIO'), []);
});

test('riconciliazione: doppio, codice insolito, IVA estera, tardivo, maggiorazione', () => {
  const s = storico([vers('2024-07-10', '1792', 2023, 335), vers('2024-07-11', '1792', 2023, 335), vers('2024-05-10', '6004', 2024, 22), vers('2024-05-10', '9999', 2024, 5),
    vers('2024-08-20', 'PXX', 2023, 1757), vers('2024-12-10', 'PXX', 2024, 698.68)]);
  assert.equal(trova(s, 'VERSAMENTO_DOPPIO')[0].importo_cent, 33500);
  assert.equal(trova(s, 'IVA_ACQUISTI_ESTERI')[0].importo_cent, 2200);
  assert.equal(trova(s, 'CODICE_INSOLITO').length, 1);
  assert.equal(trova(s, 'VERSAMENTO_TARDIVO').length, 1);
  assert.equal(trova(s, 'MAGGIORAZIONE_MANCANTE')[0].importo_cent, 703); // 1.757 × 0,4% = 7,028
});
