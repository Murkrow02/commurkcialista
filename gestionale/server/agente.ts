import { existsSync, readFileSync } from 'node:fs';
// @ts-ignore modulo JavaScript condiviso con il motore
import { creaAnonimizzatore } from '../../sistema/privacy/anonimizza.mjs';
import type { Db } from './db.ts';

export type Compito = { istruzioni: string; file?: Record<string, string>; strumenti?: 'nessuno' | 'web'; domini?: string[]; modello?: 'haiku' | 'sonnet' | 'opus'; secondi?: number };
const SOCIETA = /[\s,]+(?:s\.?\s?r\.?\s?l\.?\s?s?\.?|s\.?\s?p\.?\s?a\.?|s\.?\s?n\.?\s?c\.?|s\.?\s?a\.?\s?s\.?|soc\.? coop\.?.*|di .+)$/i;
const TELEFONO = /(?<!\d|\d[.,/-])(?:\+39[ .]?)?(?:3\d{2}|0\d{1,3})[ .-]?\d{3}[ .-]?\d{3,4}(?!\d|[.,/-]\d)/g;

/** Tutto quello che nel database identifica qualcuno: titolare, clienti, conti, progetti, repository. */
export function sensibili(db: Db): Record<string, string[]> {
  const out: Record<string, Set<string>> = {}, metti = (tipo: string, ...vv: unknown[]) => { for (const v of vv) if (typeof v === 'string' && v.trim().length > 1) (out[tipo] ??= new Set()).add(v.trim()); };
  const a = JSON.parse((db.prepare("SELECT valore FROM impostazioni WHERE chiave = 'anagrafica'").get() as { valore: string } | undefined)?.valore ?? '{}'); metti('PERSONA', a.nome && a.cognome && `${a.nome} ${a.cognome}`, a.nome && a.cognome && `${a.cognome} ${a.nome}`, a.nome, a.cognome); metti('CF', a.cf); metti('PIVA', a.piva);
  const foglie = (v: unknown): unknown[] => v && typeof v === 'object' ? Object.values(v).flatMap(foglie) : [v]; metti('INDIRIZZO', ...foglie(a.sede).filter(v => typeof v === 'string' && v.length > 3));
  for (const c of db.prepare('SELECT * FROM clienti').all() as any[]) { metti('CLIENTE', c.nome, c.nome?.replace(SOCIETA, '')); metti('PIVA', c.piva); metti('CF', c.cf); metti('INDIRIZZO', c.via, c.comune, c.cap); metti('EMAIL', c.email, c.pec); if (c.sdi && !/^0+$/.test(c.sdi)) metti('ALTRO', c.sdi); }
  for (const c of db.prepare('SELECT * FROM conti').all() as any[]) { metti('PERSONA', c.intestatario); metti('IBAN', c.iban); metti('ALTRO', c.paypal); }
  const sito = (u: unknown) => { try { return new URL(String(u)).hostname; } catch { return null; } };
  for (const p of db.prepare('SELECT * FROM progetti').all() as any[]) metti('ALTRO', p.nome, sito(p.url_produzione), sito(p.url_stage));
  for (const r of db.prepare('SELECT nome, url FROM progetto_repo').all() as any[]) metti('ALTRO', r.url, r.url.replace(/^https?:\/\/[^/]+\//, ''), r.nome.length > 4 ? r.nome : null);
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v]]));
}
/**
 * Ripulisce un compito. Se resta un dato noto si ferma: non parte nulla.
 * Riconosce i dati del database e le forme tipiche (codice fiscale, partita IVA, IBAN, email, telefono).
 * Non può riconoscere il nome di una persona scritto in una nota libera: quel testo va mostrato al titolare prima dell'invio.
 */
export function pulisci(db: Db, c: Compito) {
  const noti = sensibili(db), testi = [c.istruzioni, ...Object.values(c.file ?? {})]; (noti.ALTRO ??= []).push(...new Set(testi.flatMap(t => t.match(TELEFONO) ?? [])));
  // La mappa inizia vuota e resta in memoria: serve solo a rimettere i nomi nella risposta.
  const a = creaAnonimizzatore(noti), istruzioni: string = a.pulisci(c.istruzioni), file = Object.fromEntries(Object.entries(c.file ?? {}).map(([n, t]) => [n, a.pulisci(t) as string]));
  // Il controllo cerca anche dentro le parole: per i nomi cortissimi darebbe falsi allarmi ("eta" in "zeta").
  const controllo = creaAnonimizzatore(Object.fromEntries(Object.entries(noti).map(([k, v]) => [k, v.filter(x => x.length > 4)]))), resto = new Set([istruzioni, ...Object.entries(file).flat()].flatMap(t => controllo.residui(t) as string[]));
  if (resto.size) throw new Error(`Non ho inviato nulla: nel testo resta un dato personale (${[...resto].join(', ')}).`);
  return { compito: { ...c, istruzioni, file }, sostituiti: Object.keys(a.mappa).length, ripristina: (t: string) => (a.ripristina(t).testo as string).replace(/\b(?:PERSONA|CLIENTE|INDIRIZZO|ALTRO|CF|PIVA|IBAN|EMAIL)_\d{2,}/g, '(nome non riconosciuto)') };
}
const segreto = () => { const f = process.env.FILE_AGENTI; return f && existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) as { url: string; chiave: string } : null; };
export const agentiConfigurati = () => !!segreto();
/** Manda il compito ripulito all'esecutore e restituisce la risposta con i nomi veri. È testo di un modello: si mostra, non si esegue. */
export async function chiedi(db: Db, c: Compito, conf = segreto(), rete: typeof fetch = fetch): Promise<string> {
  if (!conf) throw new Error('Gli agenti non sono collegati.'); const p = pulisci(db, c), intesta = { Authorization: `Bearer ${conf.chiave}`, 'Content-Type': 'application/json' }, limite = Date.now() + ((c.secondi ?? 300) + 600) * 1000;
  const chiama = async (via: string, o: RequestInit = {}) => { let r: Response; try { r = await rete(conf.url + via, { ...o, headers: intesta, signal: AbortSignal.timeout(20e3) }); } catch { throw new Error('Gli agenti non rispondono.'); } const b = await r.json().catch(() => ({})) as any; if (!r.ok) throw new Error(b.errore ?? `Gli agenti rispondono ${r.status}.`); return b; };
  let v = await chiama('/lavori', { method: 'POST', body: JSON.stringify(p.compito) });
  while (v.stato === 'in_coda' || v.stato === 'in_corso') { if (Date.now() > limite) throw new Error('La risposta non arriva: riprova più tardi.'); await new Promise(r => setTimeout(r, 1500)); v = await chiama(`/lavori/${v.id}`); }
  if (v.stato !== 'finito') throw new Error(v.errore ?? 'L’agente si è fermato.'); return p.ripristina(v.risposta);
}
