#!/usr/bin/env node
// Sostituisce i dati identificativi prima di passare materiale a un agente e li rimette nella risposta.
//   node privacy/anonimizza.mjs prepara <cartella nuova>        copia ripulita del sistema
//   node privacy/anonimizza.mjs ripristina <id> <file risposta> stampa la risposta con i dati veri
// Restano veri importi e date. Elenco dei dati noti: privacy/sensibili.json. Le mappe restano in privacy/mappe/.
import { chmodSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const QUI = dirname(fileURLToPath(import.meta.url)), SISTEMA = resolve(QUI, '..');
const SEGNAPOSTO = /(?:PERSONA|CLIENTE|INDIRIZZO|ALTRO|CF|PIVA|IBAN|EMAIL)_\d{2,}/g;
// Riconosciuti dalla forma, anche se non sono nell'elenco.
const FORME = [
  ['EMAIL', /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gi],
  ['IBAN', /\bIT\d{2} ?[A-Z] ?(?:[0-9A-Z] ?){21,22}(?![0-9A-Z])/gi],
  ['CF', /(?<![A-Z0-9])[A-Z]{6}[0-9LMNP-V]{2}[A-EHLMPR-T][0-9LMNP-V]{2}[A-Z][0-9LMNP-V]{3}[A-Z](?![A-Z0-9])/gi],
  ['PIVA', /(?<!\d)\d{11}(?!\d)/g],
];
const fuga = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const nota = v => new RegExp(`(?<![\\p{L}\\p{N}])${v.trim().split(/\s+/).map(fuga).join('\\s+')}(?![\\p{L}\\p{N}])`, 'giu');

/** sensibili: { PERSONA: ["Nome Cognome"], CLIENTE: [...], ... }. Ogni forma esatta trovata ha il suo segnaposto, così il ritorno è identico. */
export function creaAnonimizzatore(sensibili = {}, mappa = {}) {
  const avanti = new Map(Object.entries(mappa).map(([k, v]) => [v, k])), conta = {};
  for (const k of Object.keys(mappa)) { const [t, n] = k.split('_'); conta[t] = Math.max(conta[t] ?? 0, +n); }
  const voci = Object.entries(sensibili).flatMap(([t, vs]) => vs.filter(v => v?.trim()).map(v => [t, v])).sort((a, b) => b[1].length - a[1].length);
  const metti = (tipo, valore) => {
    if (!avanti.has(valore)) { conta[tipo] = (conta[tipo] ?? 0) + 1; const k = `${tipo}_${String(conta[tipo]).padStart(2, '0')}`; avanti.set(valore, k); mappa[k] = valore; }
    return avanti.get(valore);
  };
  return {
    mappa,
    pulisci(testo) {
      if ((testo.match(SEGNAPOSTO) ?? []).length) throw new Error('Il testo contiene già segnaposto: non si può garantire il ritorno.');
      for (const [t, v] of voci) testo = testo.replace(nota(v), m => metti(t, m));
      for (const [t, re] of FORME) testo = testo.replace(re, m => metti(t, m));
      return testo;
    },
    /** Dati ancora presenti: deve essere vuoto prima di avviare un agente. Riporta il tipo, non il valore. */
    residui(testo) {
      return [...voci.filter(([, v]) => testo.toLowerCase().replace(/\s+/g, ' ').includes(v.toLowerCase().trim().replace(/\s+/g, ' '))).map(([t]) => t), ...FORME.filter(([, re]) => new RegExp(re.source, re.flags).test(testo)).map(([t]) => t)];
    },
    ripristina(testo) {
      const ignoti = new Set();
      const esito = testo.replace(SEGNAPOSTO, k => { if (k in mappa) return mappa[k]; ignoti.add(k); return k; });
      return { testo: esito, ignoti: [...ignoti] };
    },
  };
}

const elenca = d => readdirSync(d).flatMap(n => { const p = join(d, n); return statSync(p).isDirectory() ? elenca(p) : [p]; });

export function prepara(dest, { sistema = SISTEMA, sensibili, mappe = join(QUI, 'mappe') }) {
  dest = resolve(dest);
  if (existsSync(dest)) throw new Error('La cartella esiste già: serve una cartella nuova.');
  if (!relative(resolve(sistema, '..'), dest).startsWith('..')) throw new Error('La cartella deve stare fuori dal progetto, lontano dagli originali.');
  const a = creaAnonimizzatore(sensibili), pronti = [];
  // Prima si pulisce tutto in memoria, poi si scrive: se resta un dato non esce nulla.
  for (const d of ['dati', 'motore', 'parametri', 'agenti']) for (const p of elenca(join(sistema, d))) {
    const nome = relative(sistema, p);
    if (!/\.(json|mjs|md|py|txt|csv)$/.test(p)) throw new Error(`Formato non ripulibile: ${nome}. PDF e immagini non passano.`);
    const t = a.pulisci(readFileSync(p, 'utf8')), resto = [...a.residui(t), ...a.residui(nome)];
    if (resto.length) throw new Error(`Dati ancora presenti in ${nome}: ${[...new Set(resto)].join(', ')}. Agente non avviabile.`);
    pronti.push([nome, t]);
  }
  for (const [nome, t] of pronti) { mkdirSync(dirname(join(dest, nome)), { recursive: true }); writeFileSync(join(dest, nome), t); }
  cpSync(join(sistema, 'norme'), join(dest, 'norme'), { recursive: true }); // solo documenti pubblici
  const id = randomUUID(); mkdirSync(mappe, { recursive: true, mode: 0o700 });
  const f = join(mappe, `${id}.json`); writeFileSync(f, JSON.stringify(a.mappa, null, 1), { mode: 0o600 }); chmodSync(f, 0o600);
  return { id, file: pronti.length, sostituiti: Object.keys(a.mappa).length };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, x, y] = process.argv.slice(2), leggi = f => JSON.parse(readFileSync(f, 'utf8'));
  try {
    if (cmd === 'prepara' && x) console.log(JSON.stringify(prepara(x, { sensibili: leggi(join(QUI, 'sensibili.json')) })));
    else if (cmd === 'ripristina' && /^[0-9a-f-]{36}$/.test(x ?? '') && y) {
      const r = creaAnonimizzatore({}, leggi(join(QUI, 'mappe', `${x}.json`))).ripristina(readFileSync(y, 'utf8'));
      process.stdout.write(r.testo); if (r.ignoti.length) { console.error('Segnaposto sconosciuti:', r.ignoti.join(', ')); process.exitCode = 1; }
    } else { console.error('Uso: prepara <cartella nuova> | ripristina <id> <file>'); process.exitCode = 2; }
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
