import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Db } from './db.ts';

const impronta = (b: Buffer) => createHash('sha256').update(b).digest('hex');
/** Un solo pezzo di percorso, valido su ogni sistema: niente barre, punti iniziali o caratteri di controllo. */
export const pezzo = (s: string) => { const t = s.normalize('NFC').replace(/[\x00-\x1f\x7f/\\:*?"<>|]/g, '_').replace(/^[.\s]+|[.\s]+$/g, ''); const m = /^(.*?)(\.[^.]{1,8})?$/s.exec(t)!; return ([...m[1]!].slice(0, 60).join('') || 'documento') + (m[2] ?? ''); };

/** Documenti originali, in chiaro e con nomi leggibili: documenti/anno/tipo/nome. L'impronta nel database scopre i file rovinati. */
export class Documenti {
  readonly dir: string; readonly db: Db;
  constructor(cartella: string, db: Db) { this.dir = join(cartella, 'documenti'); this.db = db; mkdirSync(this.dir, { recursive: true, mode: 0o700 }); }
  salva(nome: string, dati: Buffer, tipo: string, extra: { anno?: number | null; periodo?: string | null; campi?: unknown } = {}): { id: number; nuovo: boolean } {
    const sha = impronta(dati), gia = this.db.prepare('SELECT id FROM documenti WHERE sha256 = ?').get(sha) as { id: number } | undefined;
    if (gia) return { id: gia.id, nuovo: false };
    const file = this.scrivi(nome, dati, sha, tipo, extra.anno ?? null);
    const r = this.db.prepare('INSERT INTO documenti (sha256, nome, tipo, anno, periodo, dimensione, campi, caricato_il, file) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(sha, nome, tipo, extra.anno ?? null, extra.periodo ?? null, dati.length, JSON.stringify(extra.campi ?? {}), new Date().toISOString(), file);
    return { id: Number(r.lastInsertRowid), nuovo: true };
  }
  /** Scrive il file senza mai sovrascriverne uno diverso con lo stesso nome. Restituisce il percorso relativo. */
  scrivi(nome: string, dati: Buffer, sha: string, tipo: string, anno: number | null): string {
    const base = `${anno ?? 'senza-anno'}/${pezzo(tipo)}`, n = pezzo(nome);
    for (const file of [`${base}/${n}`, `${base}/${sha.slice(0, 8)}_${n}`, `${base}/${sha}_${n}`]) {
      const f = join(this.dir, file); if (existsSync(f)) { if (impronta(readFileSync(f)) === sha) return file; continue; }
      mkdirSync(dirname(f), { recursive: true, mode: 0o700 }); writeFileSync(f + '.tmp', dati, { mode: 0o600 }); renameSync(f + '.tmp', f); return file;
    }
    throw new Error(`Non riesco a salvare ${nome}.`);
  }
  /** Cancella un documento generato e mai usato. Il database rifiuta se qualcosa lo cita ancora. */
  elimina(id: number) {
    const d = this.db.prepare('SELECT file FROM documenti WHERE id = ?').get(id) as { file: string } | undefined; if (!d) return;
    this.db.prepare('DELETE FROM documenti WHERE id = ?').run(id); rmSync(join(this.dir, d.file), { force: true });
  }
  leggi(id: number): { nome: string; dati: Buffer } | null {
    const d = this.db.prepare('SELECT sha256, nome, file FROM documenti WHERE id = ?').get(id) as { sha256: string; nome: string; file: string } | undefined;
    if (!d) return null;
    const dati = readFileSync(join(this.dir, d.file)); if (impronta(dati) !== d.sha256) throw new Error(`Il file ${d.nome} è stato modificato o è rovinato: recuperalo da una copia.`);
    return { nome: d.nome, dati };
  }
}
