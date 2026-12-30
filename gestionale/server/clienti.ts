import type { Db } from './db.ts';
import { registra } from './db.ts';
import { testo } from './fattura.ts';

const pulito = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim(), codice = (v: unknown) => String(v ?? '').replace(/\s/g, '').toUpperCase();
/** Partita IVA italiana: 11 cifre, l'ultima di controllo. Vale anche per il codice fiscale di società ed enti. */
export function pivaValida(t: string): boolean {
  if (!/^\d{11}$/.test(t) || /^0+$/.test(t)) return false; const s = [...t].reduce((x, c, i) => { const n = +c * (i % 2 ? 2 : 1); return x + (n > 9 ? n - 9 : n); }, 0); return s % 10 === 0;
}
const DISPARI = [1, 0, 5, 7, 9, 13, 15, 17, 19, 21, 2, 4, 18, 20, 11, 3, 6, 8, 12, 14, 16, 10, 22, 25, 24, 23]; // D.M. 23/12/1976
/** Codice fiscale di una persona: 16 caratteri, anche con lettere al posto delle cifre (omocodia). */
export function cfValido(t: string): boolean {
  if (!/^[A-Z]{6}[\dLMNP-V]{2}[A-EHLMPR-T][\dLMNP-V]{2}[A-Z][\dLMNP-V]{3}[A-Z]$/.test(t)) return false;
  const v = (c: string) => /\d/.test(c) ? +c : c.charCodeAt(0) - 65, s = [...t.slice(0, 15)].reduce((x, c, i) => x + (i % 2 ? v(c) : DISPARI[v(c)]!), 0); return String.fromCharCode(65 + s % 26) === t[15];
}
const email = (v: unknown, campo: string) => { const t = pulito(v).toLowerCase(); if (t && (t.length > 254 || !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[a-z]{2,}$/.test(t))) throw new Error(`${campo} non valida.`); return t || null; };

export const clienti = (db: Db) => db.prepare('SELECT c.*, (SELECT count(*) FROM fatture WHERE cliente_id = c.id) fatture, (SELECT count(*) FROM progetti WHERE cliente_id = c.id) progetti FROM clienti c ORDER BY (SELECT max(data) FROM fatture WHERE cliente_id = c.id) DESC, c.nome').all() as any[];
/** Solo clienti italiani: la fattura che generiamo ha la nazione IT e il formato per i privati, non per la pubblica amministrazione. */
export function salvaCliente(db: Db, b: any): number {
  const nome = testo(pulito(b.nome), 80, 'il nome del cliente'), piva = codice(b.piva).replace(/^IT(?=\d{11}$)/, '') || null, cf = codice(b.cf) || null, sdi = codice(b.sdi).replace(/^0{7}$/, '') || null, cap = codice(b.cap), prov = codice(b.provincia);
  if (!piva && !cf) throw new Error('Serve la partita IVA o il codice fiscale.'); if (piva && !pivaValida(piva)) throw new Error('Partita IVA sbagliata: ricontrolla le 11 cifre.'); if (cf && !cfValido(cf) && !pivaValida(cf)) throw new Error('Codice fiscale sbagliato: ricontrollalo.');
  if (sdi && !/^[A-Z0-9]{7}$/.test(sdi)) throw new Error(sdi.length === 6 ? 'I codici di 6 caratteri sono degli uffici pubblici: per loro non so ancora fare la fattura.' : 'Il codice SDI ha 7 caratteri.');
  const via = testo(pulito(b.via), 60, 'l’indirizzo'), comune = testo(pulito(b.comune), 60, 'il comune'); if (!/^\d{5}$/.test(cap)) throw new Error('Il CAP ha 5 cifre.'); if (!/^[A-Z]{2}$/.test(prov)) throw new Error('La provincia ha 2 lettere, come NA.');
  const v = [nome, piva, cf, sdi, email(b.pec, 'PEC'), email(b.email, 'Email'), via, cap, comune, prov], id = Number(b.id) || 0, prima = id ? db.prepare('SELECT * FROM clienti WHERE id = ?').get(id) as any : null; if (id && !prima) throw new Error('Cliente non trovato: ricarica la pagina.');
  const doppio = db.prepare('SELECT nome FROM clienti WHERE id <> ? AND (piva = ? OR (cf = ? AND (piva IS NULL OR ? IS NULL)))').get(id, piva, cf, piva) as { nome: string } | undefined; if (doppio) throw new Error(`C’è già: ${doppio.nome}.`);
  if (prima?.piva && prima.piva !== piva && db.prepare('SELECT 1 FROM fatture WHERE cliente_id = ?').get(id)) throw new Error('Ha già delle fatture con questa partita IVA: se è cambiata, crea un cliente nuovo.');
  return db.transaction(() => {
    const n = id || Number(db.prepare('INSERT INTO clienti (nome) VALUES (?)').run(nome).lastInsertRowid); db.prepare('UPDATE clienti SET nome = ?, piva = ?, cf = ?, sdi = ?, pec = ?, email = ?, via = ?, cap = ?, comune = ?, provincia = ? WHERE id = ?').run(...v, n);
    registra(db, 'cliente', { id: n, nome, nuovo: !id }); return n;
  })();
}
/** Un cliente disattivato non si può scegliere per cose nuove. Fatture, progetti e conti restano come sono. */
export function disattivaCliente(db: Db, id: unknown, si: unknown) {
  if (typeof si !== 'boolean') throw new Error('Richiesta non valida.'); const c = db.prepare('SELECT id, nome FROM clienti WHERE id = ?').get(Number(id)) as { id: number; nome: string } | undefined; if (!c) throw new Error('Cliente non trovato: ricarica la pagina.');
  db.transaction(() => { db.prepare('UPDATE clienti SET disattivato = ? WHERE id = ?').run(si ? 1 : 0, c.id); registra(db, si ? 'cliente_disattivato' : 'cliente_riattivato', { id: c.id, nome: c.nome }); })();
}
export function eliminaCliente(db: Db, id: unknown) {
  const c = clienti(db).find(x => x.id === Number(id)); if (!c) throw new Error('Cliente non trovato: ricarica la pagina.'); if (c.fatture || c.progetti) throw new Error(`Non posso eliminare ${c.nome}: ha fatture o progetti.`);
  db.transaction(() => { db.prepare('DELETE FROM clienti WHERE id = ?').run(c.id); registra(db, 'cliente_eliminato', { id: c.id, nome: c.nome }); })();
}
