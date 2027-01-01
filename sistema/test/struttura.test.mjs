import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { calcolaStorico } from '../motore/index.mjs';
import { P, base, fatt, radice } from './aiuti.mjs';
import { calcolaAnno } from '../motore/index.mjs';

const leggi = f => readFileSync(new URL(f, radice), 'utf8');

test('il motore è puro: niente node:, rete, orologio, casualità', () => {
  for (const f of readdirSync(new URL('motore/', radice)).filter(f => f !== 'cli.mjs')) {
    const t = leggi(`motore/${f}`);
    assert.doesNotMatch(t, /node:|require\(|\bprocess\.|fetch\(|Date\.now|new Date\(\)|Math\.random|globalThis|parseFloat|toFixed/, f);
  }
});

test('ogni parametro verificato cita una riga esistente della fonte', () => {
  const fonti = new Set(JSON.parse(leggi('norme/fonti.json')).fonti.map(f => f.id)), testi = {}; let n = 0;
  const visita = (o, dove) => {
    if (!o || typeof o !== 'object') return;
    if ('estratto' in o) {
      assert.ok(fonti.has(o.fonte), dove);
      testi[o.fonte] ??= leggi(`norme/testo/${o.fonte}.txt`).split('\n').map(l => l.replace(/\s+/g, ' ').trim());
      assert.equal(testi[o.fonte][o.riga - 1].slice(0, 160).trim(), o.estratto.trim(), dove); n++;
    } else if ('valore' in o) assert.equal(o.verificato, false, `${dove}: senza fonte deve essere non verificato`);
    else for (const [k, x] of Object.entries(o)) visita(x, `${dove}.${k}`);
  };
  for (const a in P) visita(P[a], a);
  assert.ok(n > 200);
});

test('2027: i valori presi da fonti del 2026 non risultano verificati, e non esiste il 2028', () => {
  const visita = o => { if (!o || typeof o !== 'object') return; if ('valore' in o && /^(ade|inps)_.*_2026$/.test(o.fonte ?? '')) assert.equal(o.verificato, false, o.estratto); Object.values(o).forEach(visita); };
  visita(P[2027]); assert.ok(P[2027].provvisori); assert.equal(P[2027].istruzioni_definitive, false); assert.ok(!existsSync(new URL('parametri/2028.json', radice)));
});

test('ogni rigo ha una spiegazione con fonte e riga', () => {
  for (const a of [2023, 2024, 2025]) {
    const r = calcolaAnno(base(a, { fatture: [fatt(`${a}/1`, `${a}-03-01`, 10000)] }));
    for (const k in r.righi) { assert.ok(r.spiegazioni[k]?.formula, k); assert.ok(r.spiegazioni[k].fonte && r.spiegazioni[k].riga, `${a} ${k}`); assert.ok(Number.isInteger(r.righi[k]), k); }
  }
});

test('30 casi inventati della seconda prova: il motore dà ancora i risultati validati', () => {
  const v = JSON.parse(leggi('test/casi_validati.json')); let n = 0;
  for (const f of readdirSync(new URL('test/casi/', radice))) {
    const c = JSON.parse(leggi(`test/casi/${f}`)), s = calcolaStorico({ ...c, parametri: P });
    for (const a of c.anni) { const x = s.anni[a], y = v[f.slice(0, 7)].anni[a]; assert.equal(x.stato, y.stato, `${f} ${a}`); assert.deepEqual(x.righi, y.righi, `${f} ${a}`); n++; }
  }
  assert.equal(n, 82);
});
