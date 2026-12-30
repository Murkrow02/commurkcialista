import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Db } from './db.ts';
import { registra } from './db.ts';
import { pezzo } from './documenti.ts';

const MB = 1024 * 1024, MASSIMO = 25 * MB, TOTALE = 200 * MB; // il disco del server è piccolo e l'esportazione passa dalla memoria
const impronta = (b: Buffer) => createHash('sha256').update(b).digest('hex');
/** File allegati ai preventivi, in allegati/<preventivo>/. Non sono documenti fiscali: non entrano nei conti né nella pagina Documenti. */
export class Allegati {
  readonly dir: string; private db: Db;
  constructor(cartella: string, db: Db) { this.dir = join(cartella, 'allegati'); this.db = db; }
  aggiungi(preventivo: unknown, nome: string, dati: Buffer): number {
    const q = this.db.prepare('SELECT id FROM preventivi WHERE id = ?').get(Number(preventivo)) as { id: number } | undefined; if (!q) throw new Error('Preventivo non trovato: ricarica la pagina.');
    if (dati.length > MASSIMO) throw new Error(`${nome} è troppo grande: massimo 25 MB.`); const sha = impronta(dati), t = this.db.prepare('SELECT coalesce(sum(dimensione), 0) n FROM allegati').get() as { n: number }; if (t.n + dati.length > TOTALE) throw new Error('Gli allegati occupano già quasi 200 MB: togline qualcuno.');
    if (this.db.prepare('SELECT 1 FROM allegati WHERE preventivo_id = ? AND sha256 = ?').get(q.id, sha)) throw new Error(`${nome} è già allegato.`);
    const file = `${q.id}/${sha.slice(0, 16)}_${pezzo(nome)}`, f = join(this.dir, file); mkdirSync(dirname(f), { recursive: true, mode: 0o700 }); writeFileSync(f + '.tmp', dati, { mode: 0o600 }); renameSync(f + '.tmp', f);
    try { return this.db.transaction(() => { const id = Number(this.db.prepare('INSERT INTO allegati (preventivo_id, nome, sha256, dimensione, caricato_il, file) VALUES (?, ?, ?, ?, ?, ?)').run(q.id, nome, sha, dati.length, new Date().toISOString(), file).lastInsertRowid); registra(this.db, 'allegato', { id, preventivo: q.id, nome }); return id; })(); } catch (e) { rmSync(f, { force: true }); throw e; }
  }
  leggi(id: unknown): { nome: string; dati: Buffer } | null {
    const a = this.db.prepare('SELECT nome, sha256, file FROM allegati WHERE id = ?').get(Number(id)) as { nome: string; sha256: string; file: string } | undefined; if (!a) return null;
    let dati: Buffer; try { dati = readFileSync(join(this.dir, a.file)); } catch { throw new Error(`Il file ${a.nome} non c’è più: recuperalo da una copia.`); } if (impronta(dati) !== a.sha256) throw new Error(`Il file ${a.nome} è rovinato: recuperalo da una copia.`); return { nome: a.nome, dati };
  }
  elimina(id: unknown) {
    const a = this.db.prepare('SELECT id, preventivo_id, nome, file FROM allegati WHERE id = ?').get(Number(id)) as { id: number; preventivo_id: number; nome: string; file: string } | undefined; if (!a) throw new Error('Allegato non trovato: ricarica la pagina.');
    this.db.transaction(() => { this.db.prepare('DELETE FROM allegati WHERE id = ?').run(a.id); registra(this.db, 'allegato_eliminato', a); })(); rmSync(join(this.dir, a.file), { force: true });
  }
  /** Elimina un preventivo o un progetto e, solo se riesce, i file che gli appartenevano. */
  con(dove: 'preventivo' | 'progetto', id: unknown, elimina: () => void) {
    const f = this.db.prepare(`SELECT a.file FROM allegati a JOIN preventivi q ON q.id = a.preventivo_id WHERE ${dove === 'progetto' ? 'q.progetto_id' : 'q.id'} = ?`).pluck().all(Number(id)) as string[]; elimina(); for (const x of f) rmSync(join(this.dir, x), { force: true });
  }
  /** Tutti gli allegati con il posto che avranno nell'esportazione completa. */
  tutti() { return (this.db.prepare('SELECT a.id, a.nome, q.titolo, p.nome progetto FROM allegati a JOIN preventivi q ON q.id = a.preventivo_id JOIN progetti p ON p.id = q.progetto_id ORDER BY a.id').all() as { id: number; nome: string; titolo: string; progetto: string }[]).map(a => ({ id: a.id, percorso: `allegati/${pezzo(a.progetto)}/${pezzo(a.titolo)}/${pezzo(a.nome)}` })); }
}
