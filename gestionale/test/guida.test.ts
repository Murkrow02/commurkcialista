import test from 'node:test';
import assert from 'node:assert/strict';
import { guida } from '../server/guida.ts';
import { parametri } from '../server/calcolo.ts';
// @ts-ignore modulo JavaScript senza dichiarazioni di tipo
import { calcolaStorico } from '../../sistema/motore/index.mjs';

const profilo = { inizio_attivita: '2024-04-15', ateco_2007: '620100', ateco_2025: '621000', regime: 'RF19', cassa: 'gestione_separata', altra_previdenza: false, nuova_attivita: true };
const fattura = (id: string, data: string, importo_cent: number) => ({ id, tipo: 'fattura', data, cliente_piva: '12345678903', importo_cent, data_incasso: data, elettronica: true, bollo_virtuale: true, storna: null });
const versa = (data: string, codice: string, anno_rif: number, debito_cent: number, credito_cent = 0) => ({ data, codice, anno_rif, debito_cent, credito_cent });
const storico = (p = profilo): any => calcolaStorico({ profilo: p, oggi: '2026-04-01', parametri, anni: [2024, 2025], conferme: { 2024: { fatture: 1, note_credito: 0 }, 2025: { fatture: 1, note_credito: 0 } }, decisioni: {},
  fatture: [fattura('2024/1', '2024-05-10', 1000000), fattura('2025/1', '2025-05-10', 2000000)], versamenti: [versa('2025-06-30', 'PXX', 2024, 200000), versa('2025-06-30', 'PXX', 2025, 80000), versa('2025-06-30', '1792', 2024, 30000), versa('2025-12-01', '1791', 2025, 90000)] }).anni;
const righi = (x: ReturnType<typeof guida>) => x.flatMap(q => q.righi), uno = (x: ReturnType<typeof guida>, rigo: string) => righi(x).find(r => r.rigo === rigo)!;

test('guida: ogni rigo del motore compare una volta, con il suo valore', () => {
  const a = storico(); for (const anno of [2024, 2025]) {
    const c = a[anno]; assert.notEqual(c.stato, 'BLOCCATO', JSON.stringify(c.avvisi)); const g = righi(guida({ anno, calcolo: c, profilo })); assert.equal(new Set(g.map(x => x.rigo)).size, g.length, 'righi ripetuti');
    for (const [k, v] of Object.entries<number>(c.righi)) { if (k === 'LM49' && !v) continue; const [n, col] = k.split('_'), r = g.filter(x => x.rigo === (col ? `${n}, colonna ${col}` : n)); assert.equal(r.length, 1, k); assert.equal(r[0]!.valore, v, k); }
  }
});
test('guida: conti rifatti a mano su 20.000 € incassati', () => {
  const g = guida({ anno: 2025, calcolo: storico()[2025], profilo }), v = (r: string) => uno(g, r).valore;
  // 20.000 × 67% = 13.400; contributi pagati 2.000 + 800; 10.600 × 5% = 530; 13.400 × 26,07% = 3.493
  assert.deepEqual(['LM22, colonna 3', 'LM34, colonna 2', 'LM35, colonna 1', 'LM38', 'LM39', 'RR5, colonna 2', 'RR5, colonna 15', 'RR5, colonna 16', 'RR7'].map(v), [20000, 13400, 2800, 10600, 530, 13400, 3493, 800, 2693]);
  assert.deepEqual(['LM21, colonna 3', 'LM21, colonna 4', 'LM22, colonna 1', 'LM22, colonna 2', 'RR5, colonne 12 e 13', 'RR5, colonna 14'].map(v), ['Barra', '62.10.00', '62.01.00', '67%', '01 e 12', 'C (26,07%)']);
});
test('guida: primo anno, 15%, altra previdenza, anni senza lettera e calcolo fermo', () => {
  const a = storico(); assert.equal(uno(guida({ anno: 2024, calcolo: a[2024], profilo }), 'RR5, colonne 12 e 13').valore, '04 e 12'); assert.equal(uno(guida({ anno: 2024, calcolo: a[2024], profilo }), 'RR5, colonna 14').valore, '26,07%');
  const p = { ...profilo, nuova_attivita: false, altra_previdenza: true, ateco_2025: undefined as any }, g = guida({ anno: 2025, calcolo: storico(p)[2025], profilo: p }); assert.deepEqual([uno(g, 'LM21, colonna 3').valore, uno(g, 'RR5, colonna 14').valore, uno(g, 'LM21, colonna 4').valore], ['Lascia vuota', 'A (24%)', 'Il tuo codice']); assert.match(uno(g, 'LM39').come, /15%/);
  assert.deepEqual(guida({ anno: 2025, calcolo: { stato: 'BLOCCATO', righi: {} }, profilo }), []);
});
test('guida: confronto con la dichiarazione inviata e credito riportato diverso', () => {
  const c = storico()[2025], g = guida({ anno: 2025, calcolo: c, profilo, inviata: { LM39: 531, LM38: 10600 }, precedente: { RX31_5: 1234 } });
  assert.deepEqual([uno(g, 'LM39').inviato, uno(g, 'LM38').inviato, uno(g, 'LM36').inviato], [531, 10600, undefined]); assert.match(uno(g, 'LM43').nota!, /1\.234 €/); assert.equal(uno(guida({ anno: 2025, calcolo: c, profilo, precedente: { RX31_5: c.righi.LM43 } }), 'LM43').nota, undefined);
});
