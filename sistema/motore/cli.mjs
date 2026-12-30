#!/usr/bin/env node
// Uso: node motore/cli.mjs --oggi AAAA-MM-GG --anni 2023,2024,2025 [--dati dati] [--parametri parametri] [--decisioni file.json] [--uscita file.json]
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { calcolaStorico } from './index.mjs';

const radice = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const { values: o } = parseArgs({ options: { oggi: { type: 'string' }, anni: { type: 'string' }, dati: { type: 'string', default: join(radice, 'dati') }, parametri: { type: 'string', default: join(radice, 'parametri') }, decisioni: { type: 'string' }, uscita: { type: 'string' } } });
if (!o.oggi || !o.anni) { console.error('Servono --oggi AAAA-MM-GG e --anni 2023,2024,...'); process.exit(2); }
const leggi = f => JSON.parse(readFileSync(f, 'utf8'));
const parametri = Object.fromEntries(readdirSync(o.parametri).filter(f => /^\d{4}\.json$/.test(f)).map(f => [f.slice(0, 4), leggi(join(o.parametri, f))]));
const esito = calcolaStorico({
  anni: o.anni.split(',').map(Number), oggi: o.oggi, parametri,
  profilo: leggi(join(o.dati, 'profilo.json')), fatture: leggi(join(o.dati, 'fatture.json')), versamenti: leggi(join(o.dati, 'versamenti.json')),
  decisioni: o.decisioni ? leggi(o.decisioni) : {},
  conferme: existsSync(join(o.dati, 'conferme.json')) ? leggi(join(o.dati, 'conferme.json')) : {},
});
const testo = JSON.stringify(esito, null, 1) + '\n';
if (o.uscita) writeFileSync(o.uscita, testo); else process.stdout.write(testo);
