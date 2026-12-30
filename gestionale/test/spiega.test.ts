import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { daScaricare } from '../server/calendario.ts';
import { apri } from '../server/db.ts';
import { spiega } from '../server/spiega.ts';
test('scadenze: ogni descrizione del motore ha una spiegazione semplice', () => {
  const s = (descrizione: string, codice: string | null, anno_rif = 2026) => spiega({ descrizione, codice, anno_rif }).titolo;
  assert.equal(s('Bollo fatture elettroniche, 4° trimestre 2026', '2524'), 'Marca da bollo sulle fatture di ottobre, novembre e dicembre 2026'); assert.equal(s('Saldo imposta sostitutiva 2026', '1792'), 'Tasse 2026: quello che manca'); assert.equal(s('Saldo contributi gestione separata 2026', 'PXX'), 'Contributi per la pensione 2026: quello che manca');
  assert.equal(s('Acconto 2027 imposta sostitutiva, rata unica', '1791', 2027), 'Anticipo delle tasse 2027'); assert.equal(s('Acconto 2027 gestione separata, rata 2', 'PXX', 2027), 'Anticipo dei contributi per la pensione 2027, seconda parte'); assert.equal(s('Dichiarazione dei redditi 2026', null), 'Invia la dichiarazione dei redditi 2026');
});
test('scadenze: un elenco fatture scaricato prima della fine del trimestre va rifatto', () => {
  const db = apri(join(mkdtempSync(join(tmpdir(), 'sca-')), 'archivio')), t4 = () => daScaricare(db, [2026], '2026-12-30').find(x => x.periodo === '2026-T4')!, metti = (h: string, il: string) => db.prepare("INSERT INTO documenti (sha256, nome, tipo, anno, periodo, dimensione, caricato_il) VALUES (?, 'x.csv', 'fatture_emesse_csv', 2026, '2026-T4', 1, ?)").run(h, il);
  metti('a', '2026-12-29T10:00:00.000Z'); assert.equal(t4().fatto, false); metti('b', '2027-01-07T10:00:00.000Z'); assert.equal(t4().fatto, true);
});
