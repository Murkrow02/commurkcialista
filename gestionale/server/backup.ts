import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from './db.ts';

/** Copia coerente del database, una al giorno, ultime 30. I documenti non cambiano mai: basta copiare la cartella. */
export function backup(db: Db, cartella: string, giorno: string): string {
  const d = join(cartella, 'backup'), f = join(d, `${giorno}.db`); mkdirSync(d, { recursive: true, mode: 0o700 });
  if (!existsSync(f)) { rmSync(f + '.tmp', { force: true }); db.prepare('VACUUM INTO ?').run(f + '.tmp'); renameSync(f + '.tmp', f); }
  for (const n of readdirSync(d).filter(n => /^\d{4}-\d{2}-\d{2}\.db$/.test(n)).sort().slice(0, -30)) rmSync(join(d, n)); return f;
}
