import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { confronta, salva } from '../server/dati.ts';
import { apri } from '../server/db.ts';
import { leggiDichiarazione } from '../server/dichiarazione.ts';
import { Documenti } from '../server/documenti.ts';

const CF = 'RSSMRA80A01H501U';
/** Numeri inventati, disposti come nei PDF veri: `s` è lo spazio che la copia del Cassetto mette prima dei centesimi. */
const pdf = (o: { s?: string; debito?: number; credito?: number; versato?: number; coda?: string; testa?: string; lm36?: string } = {}) => {
  const s = o.s ?? '', c = o.credito ?? 100, saldo = o.debito ?? 220, v = o.versato ?? 0;
  return `${o.testa ?? ''} REDDITI PERSONE FISICHE 2026 ${CF}\n PERIODO D’IMPOSTA 2025\n spese oltre euro 129,11\n LM22 1 2 3\n 620100   67,000 %   10.000${s},00   ,00   6.700,00  2\n LM23   %   ,00  ,00  ,00\n LM34 Reddito lordo   (   ,00   6.700,00 )   6.700${s},00\n   1   2\n LM35 Contributi previdenziali e assistenziali   300,00   300${s},00\n LM36 Reddito netto   ${o.lm36 ?? '6.400'}${s},00\n LM37 pregresse  ,00\n LM38 Reddito al netto   6.400${s},00\n LM39 Imposta sostitutiva\n   320${s},00\n LM40 Crediti  ,00\n LM42 Differenza   320${s},00\n LM43 Eccedenza d’imposta   ${c}${s},00\n LM44 Eccedenza d’imposta compensata   100${s},00\n LM45 Acconti  (di cui sospesi  ) ,00 ) 2   ${320 - c + 100 - saldo}${s},00\n LM46 Imposta a debito  SEZ I e III   ${saldo}${s},00\n LM47 Imposta a credito  SEZ I e III   ,00\n LM48 Eccedenza ,00\n LM49 di cui al rigo LM7 e LM35  ,00\n\f RR5 11 12 13\n  6.700${s},00  1 12 C  1.746${s},00  500${s},00  ,00\n RR6 Totali  1.746,00  versato 500${s},00\n RR7 Contributo a debito  1.246${s},00\n RR8 1 2 3\n  ,00 ,00 ,00\n a debito di cui al rigo RR7\n RR9 ,00\n ,00 ,00\n RR12 5 6 7 8\n  ,00  50${s},00  ,00  50${s},00\n\f RX31 forfetari (LM46 e LM47)  ${saldo}${s},00  ,00  ${v || ''}${v ? s : ''},00  ,00  ${v || ''}${v ? s : ''},00\n RX33 ,00\n${o.coda ?? ''}`;
};
const ricevuta = (il: string, tipo: string, esito = "LA DICHIARAZIONE E' STATA ACCOLTA") => `\f PROTOCOLLO N.   2612301 - 000001 DICHIARAZIONE presentata il ${il}\n${esito}\n Dichiarazione integrativa : ${tipo}\n Dichiarazione integrativa errori contabili: NO\n artt. 15,17,18\n`;
const CASSETTO = ' Identificativo dichiarazione: 1038 - 0000001 del 3/6/2026\n';

test('dichiarazione: copia del Cassetto e copia con ricevuta danno gli stessi righi', () => {
  const a = leggiDichiarazione(pdf({ s: ' ', testa: CASSETTO }), CF)!, b = leggiDichiarazione(pdf({ coda: ricevuta('30/12/2026', '1') }), CF)!; assert.equal(a.tipo, 'dichiarazione'); assert.equal(a.anno, 2025); assert.deepEqual(a.dichiarazione!.righi, b.dichiarazione!.righi);
  assert.deepEqual(a.dichiarazione!.righi, { LM22_3: 10000, LM34_3: 6700, LM35_1: 300, LM38: 6400, LM39: 320, LM43: 100, LM44: 100, LM45_2: 100, LM46: 220, LM47: 0, RX31_3: 0, RX31_4: 0, RX31_5: 0, RR5_11: 6700, RR5_15: 1746, RR5_16: 500, RR7: 1246, RR8_1: 0, RR12_6: 50, RR12_8: 50 });
  assert.equal(a.dichiarazione!.presentata_il, '2026-06-03'); assert.equal(a.dichiarazione!.integrativa, null); assert.equal(b.dichiarazione!.presentata_il, '2026-12-30'); assert.equal(b.dichiarazione!.integrativa, true); assert.equal(leggiDichiarazione(pdf({ coda: ricevuta('30/12/2026', 'NO') }), CF)!.dichiarazione!.integrativa, false);
});
test('dichiarazione: bozza, scarto, totali sbagliati e altro intestatario non toccano i numeri', () => {
  for (const x of [pdf(), pdf({ coda: ricevuta('30/12/2026', '1', "LA DICHIARAZIONE E' STATA SCARTATA") })]) { const l = leggiDichiarazione(x, CF)!; assert.equal(l.tipo, 'altro'); assert.equal(l.dichiarazione, undefined); assert.match(l.avvisi[0]!, /senza ricevuta/); }
  assert.throws(() => leggiDichiarazione(pdf({ testa: CASSETTO, lm36: '6.500' }), CF), /totali.*a mano/); assert.throws(() => leggiDichiarazione(pdf({ testa: CASSETTO, coda: ' LM42 Differenza 1,00\n' }), CF), /ripetuto.*a mano/); assert.throws(() => leggiDichiarazione(pdf({ testa: CASSETTO }), 'BNCLGU80A01H501X'), /altro codice fiscale/); assert.equal(leggiDichiarazione('una bolletta'), null);
});
test('dichiarazione: l’integrativa sostituisce, una più vecchia si archivia soltanto', () => {
  const a = join(mkdtempSync(join(tmpdir(), 'dic-')), 'archivio'), db = apri(a), doc = new Documenti(a, db), ora = () => { const r = db.prepare('SELECT * FROM dichiarazioni').get() as any; return { ...r, righi: JSON.parse(r.righi) }; };
  const vecchia = leggiDichiarazione(pdf({ testa: CASSETTO, credito: 0, debito: 320 }), CF)!, nuova = leggiDichiarazione(pdf({ versato: 100, coda: ricevuta('30/12/2026', '1') }), CF)!;
  assert.equal(confronta(db, vecchia).dichiarazione!.prima, null); salva(db, doc, 'a.pdf', Buffer.from('a'), vecchia); assert.equal(ora().righi.LM46, 320);
  assert.equal(confronta(db, nuova).dichiarazione!.prima!.LM46, 320); assert.equal(ora().righi.LM46, 320, 'l’anteprima non scrive'); salva(db, doc, 'b.pdf', Buffer.from('b'), nuova); assert.equal(ora().righi.LM46, 220); assert.equal(ora().righi.RX31_5, 100); assert.equal(ora().integrativa, 1); assert.equal(ora().documento_id, 2);
  assert.match(confronta(db, vecchia).avvisi[0]!, /più vecchia/); salva(db, doc, 'c.pdf', Buffer.from('c'), vecchia); assert.equal(ora().righi.LM46, 220); assert.equal((db.prepare('SELECT count(*) n FROM documenti').get() as any).n, 3);
});
