import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { Compito } from '../server/agente.ts';
import { Aiuto } from '../server/aiuto.ts';
import { oggi } from '../server/calcolo.ts';
import { apri } from '../server/db.ts';
import { salvaPreventivo, salvaProgetto } from '../server/progetti.ts';

const prepara = () => { const db = apri(join(mkdtempSync(join(tmpdir(), 'aiu-')), 'archivio')), a = oggi().slice(0, 4);
  db.prepare("INSERT INTO impostazioni VALUES ('anagrafica', ?), ('profilo', ?)").run(JSON.stringify({ nome: 'Mario', cognome: 'Rossi' }), JSON.stringify({ inizio_attivita: `${a}-01-01` }));
  db.prepare("INSERT INTO clienti (nome) VALUES ('Panificio Finto S.r.l.')").run(); db.prepare("INSERT INTO fatture (id, tipo, stato, data, cliente_id, descrizione, importo_cent, elettronica, bollo_virtuale) VALUES (?, 'fattura', 'emessa', ?, 1, 'Lavoro per Tizio Segreto', 123456, 1, 1)").run(`${a}/1`, `${a}-01-02`);
  const p = salvaProgetto(db, { nome: 'Zeta', cliente_id: 1 }), q = salvaPreventivo(db, { progetto_id: p, titolo: 'Forno', data: `${a}-01-01`, minuti: 480, tariffa_cent: 2000, testo: 'Nota per Rossi' }); return { db, q }; };
const attesa = async (x: Aiuto, id: string) => { for (let i = 0; i < 100; i++) { const r = x.esito(id); if (r.stato !== 'in_corso') return r; await new Promise(r => setTimeout(r, 5)); } throw new Error('fermo'); };
const tu = (testo: string) => ({ messaggi: [{ chi: 'tu', testo }] });
test('aiuto: il quadro generale non porta testi liberi, il preventivo si vede prima già ripulito', () => {
  const { db, q } = prepara(), x = new Aiuto(db, async () => ''), g = x.anteprima(tu('Ciao, sono Rossi')).testo; assert.match(g, /"importo_euro": "1234\.56"/); assert.match(g, /CLIENTE_01/); assert.ok(!/Segreto|Rossi|Panificio|Zeta|_cent"/.test(g));
  const p = x.anteprima({ ...tu('Va bene?'), preventivo: q }).testo; assert.match(p, /Nota per PERSONA_01/); assert.match(p, /"valore_euro": "160\.00"/); assert.ok(!p.includes('righi_dichiarazione')); assert.throws(() => x.anteprima({ ...tu('x'), preventivo: 99 }), /non trovato/); assert.throws(() => x.anteprima({ messaggi: [] }), /Scrivi una domanda/); assert.throws(() => x.anteprima({ messaggi: [{ chi: 'ai', testo: 'x' }] }), /Scrivi una domanda/);
});
test('aiuto: risposta, errore e controllo completo; le norme non ricevono dati del titolare', async () => {
  const { db } = prepara(), visti: Compito[] = []; const x = new Aiuto(db, async (_, c) => { visti.push(c); if (c.istruzioni.includes('rompi')) throw new Error('Limite raggiunto'); return c.strumenti === 'web' ? 'norme ok' : 'conti ok'; });
  assert.equal((await attesa(x, x.chiedi(tu('ciao')).id)).risposta, 'conti ok'); assert.equal((await attesa(x, x.chiedi(tu('rompi')).id)).errore, 'Limite raggiunto'); assert.throws(() => x.esito('boh'), /rifai la domanda/);
  const c = x.controlla(); await attesa(x, c.conti); await attesa(x, c.norme); const s = x.stato().controllo; assert.equal(s.conti!.testo, 'conti ok'); assert.equal(s.norme!.testo, 'norme ok');
  const n = visti.find(v => v.strumenti === 'web')!; assert.ok(!/<dati>|1234|CLIENTE|Finto|Rossi/.test(n.istruzioni)); assert.ok(n.domini!.includes('inps.it') && n.domini!.length <= 30); assert.ok(visti.filter(v => v !== n).every(v => !v.strumenti));
});
test('aiuto: due clic non aprono due controlli', () => { const { db } = prepara(); let n = 0; const x = new Aiuto(db, () => { n++; return new Promise(() => {}); }); assert.deepEqual(x.stato().parti, {}); assert.deepEqual(x.controlla(), x.controlla()); assert.equal(n, 2); assert.equal(x.stato().parti.norme!.stato, 'in_corso', 'una pagina ricaricata lo vede'); });
test('aiuto: note fisse e punti già noti partono ripuliti in chat e controllo, mai nella ricerca sulle norme', async () => {
  const { db, q } = prepara(), visti: Compito[] = [], x = new Aiuto(db, async (_, c) => { visti.push(c); return 'ok'; }), P = '1. **Saldo.**\n   - Mancano 12 € a Panificio Finto.';
  x.salvaNote('Rossi lascia così la fattura 1'); x.segnaNoto({ punto: P, motivo: 'Deciso con Rossi' }); x.segnaNoto({ punto: P, motivo: 'Deciso da Rossi' }); assert.deepEqual(x.stato().noti.map(n => [n.punto, n.motivo]), [[P, 'Deciso da Rossi']]); assert.equal(x.stato().note, 'Rossi lascia così la fattura 1');
  const g = x.anteprima(tu('Ciao')).testo; assert.match(g, /PERSONA_\d+ lascia così/); assert.match(g, /Deciso da PERSONA_/); assert.match(g, /Mancano 12 €/); assert.ok(!/Rossi|Panificio/.test(g)); assert.match(x.anteprima({ ...tu('Va bene?'), preventivo: q }).testo, /lascia così/); assert.match(x.ripulisci('Rossi').testo, /^PERSONA_/);
  const c = x.controlla(); await attesa(x, c.conti); await attesa(x, c.norme); assert.ok(!/lascia così|Deciso/.test(visti.find(v => v.strumenti === 'web')!.istruzioni)); assert.match(visti.find(v => !v.strumenti)!.istruzioni, /lascia così/);
  x.togliNoto(x.stato().noti[0]!.id); assert.deepEqual(x.stato().noti, []); assert.throws(() => x.togliNoto(9), /non trovato/); assert.throws(() => x.segnaNoto({ punto: ' ' }), /motivo|punto/i); assert.throws(() => x.salvaNote('x'.repeat(4001)), /4000/);
});
