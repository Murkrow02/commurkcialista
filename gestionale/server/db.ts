import Database from 'better-sqlite3-multiple-ciphers';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const SCHEMA = [`
CREATE TABLE clienti (id INTEGER PRIMARY KEY, piva TEXT UNIQUE, cf TEXT, nome TEXT NOT NULL, sdi TEXT, indirizzo TEXT);
CREATE TABLE documenti (id INTEGER PRIMARY KEY, sha256 TEXT NOT NULL UNIQUE, nome TEXT NOT NULL, tipo TEXT NOT NULL, anno INTEGER, periodo TEXT, dimensione INTEGER NOT NULL, campi TEXT NOT NULL DEFAULT '{}', caricato_il TEXT NOT NULL);
CREATE INDEX documenti_tipo ON documenti (tipo, anno);
CREATE TABLE fatture (id TEXT PRIMARY KEY, tipo TEXT NOT NULL CHECK (tipo IN ('fattura','nota_credito')), data TEXT NOT NULL, cliente_id INTEGER REFERENCES clienti, descrizione TEXT, importo_cent INTEGER NOT NULL CHECK (importo_cent >= 0), data_incasso TEXT, elettronica INTEGER NOT NULL, bollo_virtuale INTEGER NOT NULL, storna TEXT REFERENCES fatture, sdi TEXT, documento_id INTEGER REFERENCES documenti);
CREATE INDEX fatture_data ON fatture (data); CREATE INDEX fatture_incasso ON fatture (data_incasso);
CREATE TABLE fatture_ricevute (id INTEGER PRIMARY KEY, numero TEXT NOT NULL, data TEXT NOT NULL, fornitore_piva TEXT NOT NULL, fornitore TEXT NOT NULL, imponibile_cent INTEGER NOT NULL, imposta_cent INTEGER NOT NULL, sdi TEXT, UNIQUE (fornitore_piva, numero, data));
CREATE TABLE versamenti (id INTEGER PRIMARY KEY, data TEXT NOT NULL, codice TEXT NOT NULL, anno_rif INTEGER NOT NULL, debito_cent INTEGER NOT NULL DEFAULT 0 CHECK (debito_cent >= 0), credito_cent INTEGER NOT NULL DEFAULT 0 CHECK (credito_cent >= 0), documento_id INTEGER REFERENCES documenti);
CREATE TABLE dichiarazioni (anno INTEGER PRIMARY KEY, righi TEXT NOT NULL, documento_id INTEGER REFERENCES documenti);
CREATE TABLE inps (anno INTEGER PRIMARY KEY, reddito_cent INTEGER, contributi_cent INTEGER, mesi INTEGER, documento_id INTEGER REFERENCES documenti);
CREATE TABLE impostazioni (chiave TEXT PRIMARY KEY, valore TEXT NOT NULL);
CREATE TABLE utente (id INTEGER PRIMARY KEY CHECK (id = 1), password TEXT NOT NULL);
CREATE TABLE sessioni (hash TEXT PRIMARY KEY, scade INTEGER NOT NULL);
CREATE TABLE registro (id INTEGER PRIMARY KEY, quando TEXT NOT NULL, azione TEXT NOT NULL, dettaglio TEXT NOT NULL);
`, `
ALTER TABLE clienti DROP COLUMN indirizzo;
ALTER TABLE clienti ADD COLUMN pec TEXT; ALTER TABLE clienti ADD COLUMN via TEXT; ALTER TABLE clienti ADD COLUMN cap TEXT; ALTER TABLE clienti ADD COLUMN comune TEXT; ALTER TABLE clienti ADD COLUMN provincia TEXT;
ALTER TABLE fatture ADD COLUMN stato TEXT NOT NULL DEFAULT 'emessa' CHECK (stato IN ('da_inviare','emessa'));
CREATE TABLE passkey (id TEXT PRIMARY KEY, chiave BLOB NOT NULL, contatore INTEGER NOT NULL, trasporti TEXT NOT NULL, nome TEXT NOT NULL, creata_il TEXT NOT NULL);
`, `
ALTER TABLE fatture ADD COLUMN nome TEXT;
`, `
ALTER TABLE fatture ADD COLUMN righe TEXT;
`, `
ALTER TABLE documenti ADD COLUMN file TEXT;
`, `
CREATE TABLE promemoria (id INTEGER PRIMARY KEY, titolo TEXT NOT NULL, nota TEXT, data TEXT, link TEXT, fatto_il TEXT);
`, `
CREATE TABLE invii (id INTEGER PRIMARY KEY, tipo TEXT NOT NULL CHECK (tipo IN ('prova','fattura')), fattura_id TEXT, file TEXT, destinatario TEXT NOT NULL, message_id TEXT NOT NULL UNIQUE, stato TEXT NOT NULL, creato_il TEXT NOT NULL, dettaglio TEXT NOT NULL DEFAULT '{}');
CREATE TABLE pec_visti (id TEXT PRIMARY KEY);
`, `
CREATE TABLE progetti (id INTEGER PRIMARY KEY, nome TEXT NOT NULL UNIQUE COLLATE NOCASE, cliente_id INTEGER REFERENCES clienti, inizio TEXT, fine TEXT, url_produzione TEXT, url_stage TEXT, note TEXT, icona TEXT NOT NULL DEFAULT 'cartella', colore TEXT NOT NULL DEFAULT 'verde');
CREATE TABLE preventivi (id INTEGER PRIMARY KEY, progetto_id INTEGER NOT NULL REFERENCES progetti ON DELETE CASCADE, titolo TEXT NOT NULL, data TEXT NOT NULL, minuti INTEGER CHECK (minuti >= 0), tariffa_cent INTEGER CHECK (tariffa_cent >= 0), fisso_cent INTEGER CHECK (fisso_cent >= 0), stato TEXT NOT NULL DEFAULT 'attivo' CHECK (stato IN ('attivo','in_pausa','annullato')), testo TEXT);
CREATE INDEX preventivi_progetto ON preventivi (progetto_id);
CREATE TABLE preventivo_voci (id INTEGER PRIMARY KEY, preventivo_id INTEGER NOT NULL REFERENCES preventivi ON DELETE CASCADE, ordine INTEGER NOT NULL, testo TEXT NOT NULL, minuti INTEGER CHECK (minuti >= 0), fatta INTEGER NOT NULL DEFAULT 0);
CREATE INDEX voci_preventivo ON preventivo_voci (preventivo_id);
CREATE TABLE progetto_repo (id INTEGER PRIMARY KEY, progetto_id INTEGER NOT NULL REFERENCES progetti ON DELETE CASCADE, nome TEXT NOT NULL COLLATE NOCASE, url TEXT NOT NULL, ordine INTEGER NOT NULL, UNIQUE (progetto_id, nome));
CREATE TABLE voce_issue (id INTEGER PRIMARY KEY, voce_id INTEGER NOT NULL REFERENCES preventivo_voci ON DELETE CASCADE, repo_id INTEGER REFERENCES progetto_repo, numero INTEGER, url TEXT, CHECK ((repo_id IS NULL) = (numero IS NULL) AND (repo_id IS NULL) = (url IS NOT NULL)));
CREATE INDEX issue_voce ON voce_issue (voce_id);
CREATE INDEX issue_repo ON voce_issue (repo_id);
CREATE TABLE fattura_progetti (fattura_id TEXT NOT NULL REFERENCES fatture ON DELETE CASCADE, progetto_id INTEGER NOT NULL REFERENCES progetti ON DELETE CASCADE, importo_cent INTEGER NOT NULL CHECK (importo_cent > 0), PRIMARY KEY (fattura_id, progetto_id));
CREATE INDEX fattura_progetti_progetto ON fattura_progetti (progetto_id);
`, `
CREATE TABLE conti (id INTEGER PRIMARY KEY, intestatario TEXT NOT NULL, iban TEXT NOT NULL UNIQUE, banca TEXT, bic TEXT, paypal TEXT, altro TEXT, predefinito INTEGER NOT NULL DEFAULT 0);
CREATE UNIQUE INDEX un_predefinito ON conti (predefinito) WHERE predefinito = 1;
INSERT INTO conti (intestatario, iban, predefinito) SELECT json_extract(valore, '$.nome') || ' ' || json_extract(valore, '$.cognome'), upper(replace(json_extract(valore, '$.iban'), ' ', '')), 1 FROM impostazioni WHERE chiave = 'anagrafica' AND json_extract(valore, '$.iban') <> '' AND json_extract(valore, '$.nome') || json_extract(valore, '$.cognome') IS NOT NULL;
UPDATE impostazioni SET valore = json_remove(valore, '$.iban') WHERE chiave = 'anagrafica' AND EXISTS (SELECT 1 FROM conti);
ALTER TABLE clienti ADD COLUMN email TEXT;
ALTER TABLE fatture ADD COLUMN pagamento TEXT;
CREATE TABLE invii_nuova (id INTEGER PRIMARY KEY, tipo TEXT NOT NULL CHECK (tipo IN ('prova','fattura','copia')), fattura_id TEXT, file TEXT, destinatario TEXT NOT NULL, message_id TEXT NOT NULL UNIQUE, stato TEXT NOT NULL, creato_il TEXT NOT NULL, dettaglio TEXT NOT NULL DEFAULT '{}');
INSERT INTO invii_nuova SELECT id, tipo, fattura_id, file, destinatario, message_id, stato, creato_il, dettaglio FROM invii;
DROP TABLE invii; ALTER TABLE invii_nuova RENAME TO invii;
`, `
CREATE TABLE progetto_immagini (progetto_id INTEGER PRIMARY KEY REFERENCES progetti ON DELETE CASCADE, sha256 TEXT NOT NULL, png BLOB NOT NULL);
`, `
ALTER TABLE clienti ADD COLUMN disattivato INTEGER NOT NULL DEFAULT 0;
`, `
CREATE TABLE allegati (id INTEGER PRIMARY KEY, preventivo_id INTEGER NOT NULL REFERENCES preventivi ON DELETE CASCADE, nome TEXT NOT NULL, sha256 TEXT NOT NULL, dimensione INTEGER NOT NULL, caricato_il TEXT NOT NULL, file TEXT NOT NULL UNIQUE, UNIQUE (preventivo_id, sha256));
`, `
ALTER TABLE dichiarazioni ADD COLUMN presentata_il TEXT; ALTER TABLE dichiarazioni ADD COLUMN integrativa INTEGER;
CREATE TABLE noti (id INTEGER PRIMARY KEY, punto TEXT NOT NULL UNIQUE, motivo TEXT, creato_il TEXT NOT NULL);
`];
export type Db = Database.Database;

export function apri(cartella: string): Db {
  mkdirSync(cartella, { recursive: true, mode: 0o700 });
  const db = new Database(join(cartella, 'gestionale.db'));
  db.pragma('journal_mode = WAL'); db.pragma('foreign_keys = ON');
  const v = db.pragma('user_version', { simple: true }) as number;
  db.transaction(() => { for (let i = v; i < SCHEMA.length; i++) { db.exec(SCHEMA[i]!); db.pragma(`user_version = ${i + 1}`); } })();
  return db;
}
export const registra = (db: Db, azione: string, dettaglio: unknown) => { db.prepare('INSERT INTO registro (quando, azione, dettaglio) VALUES (?, ?, ?)').run(new Date().toISOString(), azione, JSON.stringify(dettaglio)); };
export const impostazione = <T>(db: Db, k: string, base: T): T => { const r = db.prepare('SELECT valore FROM impostazioni WHERE chiave = ?').get(k) as { valore: string } | undefined; return r ? JSON.parse(r.valore) as T : base; };
export const imposta = (db: Db, k: string, v: unknown) => { db.prepare('INSERT INTO impostazioni VALUES (?, ?) ON CONFLICT (chiave) DO UPDATE SET valore = excluded.valore').run(k, JSON.stringify(v)); };
