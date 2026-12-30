import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { chmodSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { argomenti, crea, leggi, personali } from './server.mjs';

const T = 'a'.repeat(40), U = 'b'.repeat(40), h = t => createHash('sha256').update(t).digest('hex');
/** Un finto Claude: restituisce quello che riceve, oppure si blocca o fallisce a comando. */
async function su(o = {}) {
  const d = mkdtempSync(join(tmpdir(), 'ese-')), finto = join(d, 'claude'), cartella = mkdtempSync(join(tmpdir(), 'lav-')), log = [];
  writeFileSync(finto, `#!/usr/bin/env node
const fs=require('fs');let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{if(s==='dormi')return setTimeout(()=>{},6e4);if(s==='rompi')process.exit(3);if(s==='limite')return console.log(JSON.stringify({type:'result',subtype:'success',is_error:true,result:'Limite raggiunto'}));console.log(JSON.stringify({type:'result',subtype:'success',is_error:false,result:JSON.stringify({s,file:fs.readdirSync('.'),env:Object.keys(process.env),arg:process.argv.slice(2)})}))})`); chmodSync(finto, 0o755);
  const s = crea({ clienti: () => ({ uno: { impronta: h(T), ip: '127.0.0.1', web: true, al_giorno: 5 }, due: { impronta: h(U), ip: '127.0.0.1' }, lontano: { impronta: h('c'.repeat(40)), ip: '10.0.0.9' } }), cartella, claude: finto, gettone: () => 'segreto', registro: x => log.push(x), ...o });
  await new Promise(r => s.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${s.address().port}`, vai = async (via, b, t = T) => { const r = await fetch(base + via, { method: b ? 'POST' : 'GET', headers: { authorization: `Bearer ${t}` }, body: b && JSON.stringify(b) }); return { s: r.status, b: await r.json() }; };
  return { vai, cartella, log, chiudi: () => { s.closeAllConnections(); s.close(); } };
}
test('risponde, isola l’ambiente e non lascia nulla', async () => {
  const x = await su(); try {
    const r = await x.vai('/lavori?attendi=1', { istruzioni: 'ciao', file: { 'a.txt': 'x' } }); assert.equal(r.s, 200); const d = JSON.parse(r.b.risposta); assert.equal(d.s, 'ciao'); assert.deepEqual(d.file, ['a.txt']); assert.ok(d.arg.includes('--restricted')); assert.ok(!d.env.some(k => /^(npm|SSH|USER)/.test(k)));
    assert.deepEqual(readdirSync(x.cartella), []); assert.ok(!x.log.join().includes('ciao'), 'il registro non contiene il testo');
    const a = await x.vai('/lavori', { istruzioni: 'dopo' }); assert.equal(a.s, 202); let v; for (let i = 0; i < 50; i++) { v = await x.vai(`/lavori/${a.b.id}`); if (v.b.stato === 'finito') break; await new Promise(r => setTimeout(r, 50)); } assert.equal(v.b.stato, 'finito'); assert.equal((await x.vai(`/lavori/${a.b.id}`, null, U)).s, 404, 'un altro cliente non lo vede');
  } finally { x.chiudi(); }
});
test('rifiuta chi non conosce, i dati personali e le richieste storte', async () => {
  const x = await su(); try {
    assert.equal((await x.vai('/salute', null, 'z'.repeat(40))).s, 401); assert.equal((await x.vai('/salute', null, 'c'.repeat(40))).s, 401, 'chiave giusta da un indirizzo sbagliato'); assert.equal((await x.vai('/salute')).b.pronto, true);
    for (const t of ['scrivi a a.b@example.it', 'IT60 X054 2811 1010 0000 0123 456', 'RSSMRA80A01H501U', 'P.IVA 12345678903']) { const r = await x.vai('/lavori', { istruzioni: t }); assert.equal(r.s, 422, t); assert.ok(!r.b.errore.includes(t)); }
    assert.equal((await x.vai('/lavori', { istruzioni: 'x', file: { '../a': 'x' } })).s, 422); assert.equal((await x.vai('/lavori', { istruzioni: 'x', strumenti: 'web' }, U)).s, 422); assert.equal((await x.vai('/lavori', { istruzioni: 'x', strumenti: 'Bash' })).s, 422); assert.deepEqual(personali('Fattura 2020/3 del 2020-05-10, 321,00 €, codice 1792'), []);
  } finally { x.chiudi(); }
});
test('errori, tempo scaduto e limite al giorno', async () => {
  const x = await su(); try {
    assert.match((await x.vai('/lavori?attendi=1', { istruzioni: 'rompi' })).b.errore, /codice 3/); assert.match((await x.vai('/lavori?attendi=1', { istruzioni: 'limite' })).b.errore, /Limite raggiunto/);
    const l = leggi({ istruzioni: 'x', strumenti: 'web', domini: ['inps.it'], file: { 'a.md': '' } }, { web: true }), a = argomenti(l); assert.equal(a[a.indexOf('--tools') + 1], 'Read,Grep,Glob,WebSearch,WebFetch'); assert.equal(a[a.indexOf('--allowedTools') + 1], 'WebSearch,WebFetch(domain:inps.it)'); assert.equal(argomenti(leggi({ istruzioni: 'x' }, {}))[argomenti(l).indexOf('--tools') + 1], '');
    assert.throws(() => leggi({ istruzioni: 'x', secondi: 5 }, {}), /Durata/); for (let i = 0; i < 3; i++) await x.vai('/lavori?attendi=1', { istruzioni: 'x' }); assert.equal((await x.vai('/lavori', { istruzioni: 'x' })).s, 429); assert.deepEqual(readdirSync(x.cartella), []);
  } finally { x.chiudi(); }
});
test('un lavoro bloccato viene fermato', async () => {
  const x = await su(); try { const r = await x.vai('/lavori?attendi=1', { istruzioni: 'dormi', secondi: 10 }); assert.match(r.b.errore, /Tempo scaduto/); assert.deepEqual(readdirSync(x.cartella), []); } finally { x.chiudi(); }
});
