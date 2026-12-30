import type { Db } from './db.ts';
import { contoDaXml } from './conti.ts';
import { imposta, impostazione, registra } from './db.ts';
import { confrontaDichiarazione } from './dichiarazione.ts';
import type { Documenti } from './documenti.ts';
import type { Fattura, Lettura } from './leggi.ts';

function cliente(db: Db, c: Fattura['cliente']): number {
  const s = c.sede, resto = [c.pec ?? null, s?.via ?? null, s?.cap ?? null, s?.comune ?? null, s?.provincia ?? null];
  const t = db.prepare('SELECT id FROM clienti WHERE (piva IS NOT NULL AND piva = ?) OR (piva IS NULL AND nome = ?)').get(c.piva, c.nome) as { id: number } | undefined;
  if (t) { db.prepare('UPDATE clienti SET cf = coalesce(cf, ?), sdi = coalesce(?, sdi), pec = coalesce(?, pec), via = coalesce(?, via), cap = coalesce(?, cap), comune = coalesce(?, comune), provincia = coalesce(?, provincia) WHERE id = ?').run(c.cf, c.sdi ?? null, ...resto, t.id); return t.id; }
  return Number(db.prepare('INSERT INTO clienti (piva, cf, nome, sdi, pec, via, cap, comune, provincia) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(c.piva, c.cf, c.nome, c.sdi ?? null, ...resto).lastInsertRowid);
}
type Riga = { id: string; tipo: string; data: string; importo_cent: number };
/** Che cosa cambierebbe salvando: nuove, già presenti uguali, in conflitto. Un conflitto non viene mai sovrascritto. */
export function confronta(db: Db, l: Lettura) {
  const nuove: string[] = [], uguali: string[] = [], conflitti: string[] = [];
  for (const f of l.fatture ?? []) {
    const e = db.prepare('SELECT id, tipo, data, importo_cent FROM fatture WHERE id = ?').get(f.id) as Riga | undefined;
    if (!e) nuove.push(f.id); else if (e.tipo === f.tipo && e.data === f.data && e.importo_cent === f.importo_cent) uguali.push(f.id); else conflitti.push(f.id);
  }
  const avvisi: string[] = [];
  for (const v of l.versamenti ?? []) {
    const n = `${v.codice}/${v.anno_rif} del ${v.data.split('-').reverse().join('/')}`, e = db.prepare('SELECT debito_cent, credito_cent FROM versamenti WHERE data = ? AND codice = ? AND anno_rif = ?').all(v.data, v.codice, v.anno_rif) as { debito_cent: number; credito_cent: number }[];
    if (e.some(x => x.debito_cent === v.debito_cent && x.credito_cent === v.credito_cent)) uguali.push(n); else if (e.length) conflitti.push(n);
    else { nuove.push(n); const d = db.prepare(`SELECT data FROM versamenti WHERE codice = ? AND anno_rif = ? AND debito_cent = ? AND credito_cent = ? AND abs(julianday(data) - julianday(?)) <= 15`).get(v.codice, v.anno_rif, v.debito_cent, v.credito_cent, v.data) as { data: string } | undefined; if (d) avvisi.push(`${n}: esiste già un versamento uguale del ${d.data.split('-').reverse().join('/')}. Controllare che non sia lo stesso.`); }
  }
  const dichiarazione = l.dichiarazione ? confrontaDichiarazione(db, l.anno!, l.dichiarazione) : undefined;
  if (dichiarazione && !dichiarazione.sostituisce) avvisi.push('È più vecchia di quella già registrata: la archivio senza cambiare i numeri.');
  return { nuove, uguali, conflitti, avvisi, dichiarazione };
}
export function salva(db: Db, doc: Documenti, nome: string, dati: Buffer, l: Lettura, scelta: { tipo?: string; anno?: number | null; periodo?: string | null; storna?: Record<string, string> } = {}) {
  const c = confronta(db, l); if (c.conflitti.length) throw new Error(`Dati diversi da quelli già salvati: ${c.conflitti.join(', ')}. Niente è stato importato.`);
  return db.transaction(() => {
    const d = doc.salva(nome, dati, l.tipo === 'altro' ? scelta.tipo ?? 'altro' : l.tipo, { anno: scelta.anno ?? l.anno, periodo: scelta.periodo ?? l.periodo ?? null, campi: l.campi });
    for (const f of l.fatture ?? []) {
      const cid = cliente(db, f.cliente), storna = scelta.storna?.[f.id] ?? null;
      if (storna && !db.prepare(`SELECT 1 FROM fatture WHERE id = ? AND tipo = 'fattura'`).get(storna)) throw new Error(`La fattura stornata ${storna} non esiste.`);
      db.prepare(`INSERT INTO fatture (id, tipo, data, cliente_id, descrizione, importo_cent, elettronica, bollo_virtuale, storna, sdi, documento_id, righe) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (id) DO UPDATE SET righe = coalesce(excluded.righe, fatture.righe), descrizione = CASE WHEN excluded.righe IS NULL THEN coalesce(fatture.descrizione, excluded.descrizione) ELSE excluded.descrizione END, sdi = coalesce(fatture.sdi, excluded.sdi), storna = coalesce(fatture.storna, excluded.storna), documento_id = coalesce(fatture.documento_id, excluded.documento_id), stato = 'emessa'`)
        .run(f.id, f.tipo, f.data, cid, f.descrizione, f.importo_cent, +f.elettronica, +f.bollo_virtuale, storna, f.sdi, d.id, f.righe ? JSON.stringify(f.righe) : null);
    }
    if (l.emittente) { const a = impostazione<any>(db, 'anagrafica', {}); const { iban, ...e } = l.emittente; imposta(db, 'anagrafica', { ...a, ...e }); contoDaXml(db, iban, `${e.nome} ${e.cognome}`); }
    for (const v of l.versamenti ?? []) {
      const e = db.prepare('SELECT id FROM versamenti WHERE data = ? AND codice = ? AND anno_rif = ? AND debito_cent = ? AND credito_cent = ?').get(v.data, v.codice, v.anno_rif, v.debito_cent, v.credito_cent) as { id: number } | undefined;
      if (e) db.prepare('UPDATE versamenti SET documento_id = coalesce(documento_id, ?) WHERE id = ?').run(d.id, e.id); else db.prepare('INSERT INTO versamenti (data, codice, anno_rif, debito_cent, credito_cent, documento_id) VALUES (?, ?, ?, ?, ?, ?)').run(v.data, v.codice, v.anno_rif, v.debito_cent, v.credito_cent, d.id);
    }
    for (const r of l.ricevute ?? []) db.prepare('INSERT INTO fatture_ricevute (numero, data, fornitore_piva, fornitore, imponibile_cent, imposta_cent, sdi) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING').run(r.numero, r.data, r.fornitore_piva, r.fornitore, r.imponibile_cent, r.imposta_cent, r.sdi);
    for (const r of l.inps ?? []) db.prepare('INSERT INTO inps (anno, reddito_cent, contributi_cent, mesi, documento_id) VALUES (?, ?, ?, ?, ?) ON CONFLICT (anno) DO UPDATE SET reddito_cent = excluded.reddito_cent, contributi_cent = excluded.contributi_cent, documento_id = excluded.documento_id').run(r.anno, r.reddito_cent, r.contributi_cent, r.mesi, d.id);
    if (l.dichiarazione && c.dichiarazione!.sostituisce) {
      registra(db, 'dichiarazione', { anno: l.anno, prima: c.dichiarazione!.prima, documento: d.id });
      db.prepare('INSERT INTO dichiarazioni (anno, righi, documento_id, presentata_il, integrativa) VALUES (?, ?, ?, ?, ?) ON CONFLICT (anno) DO UPDATE SET righi = excluded.righi, documento_id = excluded.documento_id, presentata_il = excluded.presentata_il, integrativa = excluded.integrativa').run(l.anno, JSON.stringify(l.dichiarazione.righi), d.id, l.dichiarazione.presentata_il, l.dichiarazione.integrativa === null ? null : +l.dichiarazione.integrativa);
    }
    registra(db, 'importa', { documento: d.id, tipo: l.tipo, nuove: c.nuove }); return { documento: d.id, giaArchiviato: !d.nuovo, ...c };
  })();
}
/** Ingresso del motore fiscale, dalle tabelle. */
export function perMotore(db: Db) {
  // Senza data è in attesa, a meno che il titolare abbia confermato gli incassi di tutto l'anno: stessa regola dell'interfaccia.
  const conferme = impostazione<Record<string, any>>(db, 'conferme', {});
  const fatture = (db.prepare('SELECT id, tipo, data, importo_cent, data_incasso, elettronica, bollo_virtuale, storna FROM fatture WHERE stato = \'emessa\' ORDER BY data, id').all() as any[]).map(f => ({ ...f, in_attesa: f.tipo === 'fattura' && !f.data_incasso && conferme[f.data.slice(0, 4)]?.incasso_entro_giorni == null, elettronica: !!f.elettronica, bollo_virtuale: !!f.bollo_virtuale }));
  const versamenti = db.prepare('SELECT data, codice, anno_rif, debito_cent, credito_cent FROM versamenti ORDER BY data, id').all();
  for (const d of db.prepare('SELECT anno, righi FROM dichiarazioni').all() as { anno: number; righi: string }[]) conferme[d.anno] = { ...conferme[d.anno], dichiarato: JSON.parse(d.righi) };
  return { fatture, versamenti, conferme, profilo: impostazione(db, 'profilo', null), decisioni: impostazione(db, 'decisioni', {}) };
}
