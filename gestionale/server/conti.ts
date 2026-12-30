import type { Db } from './db.ts';
import { registra } from './db.ts';
import { linkValido } from './issue.ts';

export type Conto = { id: number; intestatario: string; iban: string; banca: string | null; bic: string | null; paypal: string | null; altro: string | null; predefinito: number };
/** Lunghezza per i paesi più comuni; per gli altri vale il limite generale. Il controllo vero è il resto 97 (ISO 13616). */
const LUNGO: Record<string, number> = { IT: 27, SM: 27, FR: 27, DE: 22, ES: 24, IE: 22, GB: 22, NL: 18, BE: 16, LT: 20, LU: 20, MT: 31, PT: 25, AT: 20, CH: 21 };
export function ibanValido(t: string): boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(t) || (LUNGO[t.slice(0, 2)] ?? t.length) !== t.length) return false; let r = 0;
  for (const c of t.slice(4) + t.slice(0, 4)) for (const n of String(parseInt(c, 36))) r = (r * 10 + +n) % 97; return r === 1;
}
export const ibanASpazi = (t: string) => t.replace(/(.{4})(?=.)/g, '$1 ');
/** Nel registro non va mai l'IBAN intero. */
const coperto = (t: string) => `${t.slice(0, 2)}…${t.slice(-4)}`;
const riga = (v: unknown, max: number, campo: string) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); if (t.length > max) throw new Error(`Troppo lungo: ${campo} (massimo ${max} caratteri).`); return t || null; };

export const conti = (db: Db) => db.prepare('SELECT * FROM conti ORDER BY predefinito DESC, id').all() as Conto[];
export function contoScelto(db: Db, id: unknown): Conto | null {
  const l = conti(db); if (id === undefined || id === null) return l[0] ?? null; const c = l.find(x => x.id === Number(id)); if (!c) throw new Error('Conto non trovato: ricarica la pagina.'); return c;
}
export function salvaConto(db: Db, b: any): number {
  const intestatario = riga(b.intestatario, 100, 'l’intestatario'), iban = String(b.iban ?? '').replace(/\s/g, '').toUpperCase(), bic = riga(b.bic, 20, 'il BIC')?.toUpperCase() ?? null, paypal = riga(b.paypal, 300, 'il link PayPal');
  if (!intestatario) throw new Error('Scrivi a chi è intestato il conto.'); if (!ibanValido(iban)) throw new Error('IBAN sbagliato: ricontrolla le cifre.'); if (bic && !/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(bic)) throw new Error('BIC sbagliato: ha 8 o 11 caratteri.');
  if (paypal && (!/^https:/i.test(paypal) || !linkValido(paypal) || !/(^|\.)paypal\.(me|com)$/i.test(new URL(paypal).hostname))) throw new Error('Il link PayPal deve iniziare con https://paypal.me/ o https://www.paypal.com/');
  const v = [intestatario, iban, riga(b.banca, 100, 'la banca'), bic, paypal, riga(b.altro, 300, 'l’altro metodo')], doppio = db.prepare('SELECT id FROM conti WHERE iban = ?').get(iban) as { id: number } | undefined; if (doppio && doppio.id !== Number(b.id)) throw new Error('Questo IBAN c’è già.');
  return db.transaction(() => {
    let id = Number(b.id) || 0; if (id) { if (!db.prepare('UPDATE conti SET intestatario = ?, iban = ?, banca = ?, bic = ?, paypal = ?, altro = ? WHERE id = ?').run(...v, id).changes) throw new Error('Conto non trovato: ricarica la pagina.'); }
    else id = Number(db.prepare('INSERT INTO conti (intestatario, iban, banca, bic, paypal, altro) VALUES (?, ?, ?, ?, ?, ?)').run(...v).lastInsertRowid);
    if (b.predefinito || !db.prepare('SELECT 1 FROM conti WHERE predefinito = 1').get()) { db.prepare('UPDATE conti SET predefinito = 0').run(); db.prepare('UPDATE conti SET predefinito = 1 WHERE id = ?').run(id); }
    registra(db, 'conto', { id, iban: coperto(iban), predefinito: !!b.predefinito, paypal: !!paypal }); return id;
  })();
}
export function eliminaConto(db: Db, id: unknown) {
  const c = db.prepare('SELECT * FROM conti WHERE id = ?').get(Number(id)) as Conto | undefined; if (!c) throw new Error('Conto non trovato: ricarica la pagina.');
  db.transaction(() => { db.prepare('DELETE FROM conti WHERE id = ?').run(c.id); if (c.predefinito) db.prepare('UPDATE conti SET predefinito = 1 WHERE id = (SELECT min(id) FROM conti)').run(); registra(db, 'conto_eliminato', { id: c.id, iban: coperto(c.iban) }); })();
}
/** L'IBAN letto da una fattura importata serve solo se non ce n'è ancora nessuno. */
export function contoDaXml(db: Db, iban: string | null, intestatario: string) { const t = iban?.replace(/\s/g, '').toUpperCase(); if (t && ibanValido(t) && !db.prepare('SELECT 1 FROM conti').get()) salvaConto(db, { iban: t, intestatario, predefinito: true }); }
