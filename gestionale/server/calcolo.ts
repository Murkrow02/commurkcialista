import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
// @ts-ignore modulo JavaScript senza dichiarazioni di tipo
import { calcolaStorico } from '../../sistema/motore/index.mjs';
import type { Db } from './db.ts';
import { perMotore } from './dati.ts';

const SISTEMA = resolve(import.meta.dirname, '../../sistema');
export const oggi = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date());
export const parametri: Record<string, any> = Object.fromEntries(readdirSync(join(SISTEMA, 'parametri')).filter(f => /^\d{4}\.json$/.test(f)).map(f => [f.slice(0, 4), JSON.parse(readFileSync(join(SISTEMA, 'parametri', f), 'utf8'))]));
export function calcola(db: Db, data = oggi()) {
  const x = perMotore(db), inizio = Number((x.profilo as any)?.inizio_attivita?.slice(0, 4) ?? data.slice(0, 4)), fine = +data.slice(0, 4);
  return calcolaStorico({ ...x, oggi: data, parametri, anni: Array.from({ length: fine - inizio + 1 }, (_, i) => inizio + i) });
}
export function ultimoControlloNorme(): string | null { try { return Object.values(JSON.parse(readFileSync(join(SISTEMA, 'norme/registro.json'), 'utf8')) as Record<string, { controllata: string }>).map(x => x.controllata).sort()[0] ?? null; } catch { return null; } }
