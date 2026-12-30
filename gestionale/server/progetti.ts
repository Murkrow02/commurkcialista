import { createHash } from 'node:crypto';
import type { Db } from './db.ts';
import { registra } from './db.ts';
import { dataIso } from './leggi.ts';
import { COLORI, ICONE, baseRepo, linkValido, nomeRepo, pagineIssue, stessaBase, unaIssue } from './issue.ts';

export type Quota = { progetto_id: number; importo_cent: number };
const STATI = ['attivo', 'in_pausa', 'annullato'];
const testo = (v: unknown, max: number, campo: string) => { const t = String(v ?? '').replace(/\r\n?/g, '\n').trim(); if (t.length > max) throw new Error(`Troppo lungo: ${campo} (massimo ${max} caratteri).`); return t || null; };
/** Solo http e https: un link "javascript:" salvato nelle note non deve poter partire. */
const link = (v: unknown) => { const t = testo(v, 500, 'il link'); if (t && !linkValido(t)) throw new Error('Il link deve iniziare con https://'); return t; };
const intero = (v: unknown, campo: string, max: number) => { if (v === null || v === undefined || v === '') return null; if (!Number.isSafeInteger(v) || (v as number) < 0 || (v as number) > max) throw new Error(`Valore non valido: ${campo}.`); return v as number; };
const esiste = (db: Db, id: unknown) => { const p = db.prepare('SELECT * FROM progetti WHERE id = ?').get(Number(id)); if (!p) throw new Error('Progetto non trovato.'); return p as any; };

type Repo = { id: number; nome: string; url: string };
const repoDi = (db: Db, progetto: number) => db.prepare('SELECT id, nome, url FROM progetto_repo WHERE progetto_id = ? ORDER BY ordine, id').all(progetto) as Repo[];
/** Repository del progetto. Le issue puntano al repository, quindi se cambia indirizzo lo seguono; un repository usato non si toglie. */
function salvaRepo(db: Db, progetto: number, lista: unknown) {
  if (!Array.isArray(lista) || lista.length > 30) throw new Error('Repository non validi.'); const prima = repoDi(db, progetto);
  const nuovi = lista.map((r: any) => { const url = baseRepo(testo(r?.url, 500, 'il link') ?? ''); if (!url) throw new Error('Scrivi l’indirizzo di un repository, che inizia con https://. La pagina di un gruppo o di un utente non basta.'); const id = r.id ? Number(r.id) : null; if (id && !prima.some(p => p.id === id)) throw new Error('Repository non trovato: ricarica la pagina.'); return { id, url, nome: testo(r.nome, 60, 'il nome del repository')?.replace(/\s+/g, ' ') ?? nomeRepo(url) }; });
  nuovi.forEach((r, i) => { for (const a of nuovi.slice(0, i)) { if (a.nome.toLowerCase() === r.nome.toLowerCase()) throw new Error(`Due repository si chiamano “${r.nome}”: cambia un nome.`); if (stessaBase(a.url, r.url)) throw new Error(`“${a.nome}” e “${r.nome}” sono lo stesso repository.`); } });
  for (const p of prima) if (!nuovi.some(r => r.id === p.id)) { const { n } = db.prepare('SELECT count(*) n FROM voce_issue WHERE repo_id = ?').get(p.id) as { n: number }; if (n) throw new Error(`Non posso togliere “${p.nome}”: ${n === 1 ? 'una issue lo usa' : `${n} issue lo usano`} nei preventivi. Prima toglile dalle voci.`); db.prepare('DELETE FROM progetto_repo WHERE id = ?').run(p.id); }
  db.prepare(`UPDATE progetto_repo SET nome = char(10) || id WHERE progetto_id = ?`).run(progetto); // così due nomi si possono scambiare
  nuovi.forEach((r, i) => r.id ? db.prepare('UPDATE progetto_repo SET nome = ?, url = ?, ordine = ? WHERE id = ?').run(r.nome, r.url, i, r.id) : db.prepare('INSERT INTO progetto_repo (nome, url, ordine, progetto_id) VALUES (?, ?, ?, ?)').run(r.nome, r.url, i, progetto));
  const dopo = repoDi(db, progetto); // un link intero che ora appartiene a un repository del progetto diventa un riferimento
  for (const v of db.prepare('SELECT i.id, i.url FROM voce_issue i JOIN preventivo_voci v ON v.id = i.voce_id JOIN preventivi q ON q.id = v.preventivo_id WHERE q.progetto_id = ? AND i.url IS NOT NULL').all(progetto) as { id: number; url: string }[]) { const x = unaIssue(v.url), r = x && dopo.find(y => stessaBase(y.url, x.base)); if (r) db.prepare('UPDATE voce_issue SET repo_id = ?, numero = ?, url = NULL WHERE id = ?').run(r.id, x.numero, v.id); }
}
type Issue = { repo_id: number | null; numero: number | null; url: string | null };
/** Una issue scritta come numero (con il repository, se il progetto ne ha più di uno) o come link intero. Non indovina mai il repository. */
function leggiIssue(x: any, repo: Repo[]): Issue {
  const t = testo(x?.testo, 500, 'il link') ?? '', n = /^#?(\d{1,9})$/.exec(t);
  if (n) {
    if (!repo.length) throw new Error('Per usare solo il numero aggiungi un repository al progetto, oppure incolla il link intero.'); if (!x.repo_id && repo.length > 1) throw new Error(`Scegli il repository della issue #${n[1]}: ${repo.map(r => r.nome).join(', ')}.`);
    const r = x.repo_id ? repo.find(y => y.id === Number(x.repo_id)) : repo[0]; if (!r) throw new Error('Repository non trovato: ricarica la pagina.'); return { repo_id: r.id, numero: +n[1]!, url: null };
  }
  if (!linkValido(t)) throw new Error('Scrivi il numero della issue, oppure un link che inizia con https://'); const y = unaIssue(t), r = y && repo.find(z => stessaBase(z.url, y.base)); return r ? { repo_id: r.id, numero: y.numero, url: null } : { repo_id: null, numero: null, url: t };
}
/** Link e nome breve: "#12" con un solo repository, "App #12" con più di uno. Un link esterno porta sempre il nome del suo repository. */
function mostraIssue(i: Issue, repo: Repo[]) { const r = repo.find(y => y.id === i.repo_id); if (r) return { ...i, link: `${pagineIssue(r.url)}/${i.numero}`, nome: repo.length > 1 ? `${r.nome} #${i.numero}` : `#${i.numero}` }; const x = unaIssue(i.url!); return { ...i, link: i.url!, nome: x ? `${nomeRepo(x.base)} #${x.numero}` : 'Issue' }; }

/** Icona personale: PNG quadrato già ridotto dal browser. Assente: resta com'è. Null: si toglie. Il tipo si controlla dal contenuto, non dal nome. */
function salvaImmagine(db: Db, progetto: number, v: unknown) {
  if (v === undefined) return; if (v === null) { db.prepare('DELETE FROM progetto_immagini WHERE progetto_id = ?').run(progetto); return; }
  const b = typeof v === 'string' && v.length < 700_000 && /^[A-Za-z0-9+/]+={0,2}$/.test(v) ? Buffer.from(v, 'base64') : null, lato = b && b.length > 33 && b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) && b.toString('latin1', 12, 16) === 'IHDR' ? [b.readUInt32BE(16), b.readUInt32BE(20)] : null;
  if (!lato || lato[0] !== lato[1] || lato[0]! < 16 || lato[0]! > 512) throw new Error('Immagine non valida: scegline un’altra.');
  db.prepare('INSERT INTO progetto_immagini VALUES (?, ?, ?) ON CONFLICT (progetto_id) DO UPDATE SET sha256 = excluded.sha256, png = excluded.png').run(progetto, createHash('sha256').update(b!).digest('hex'), b);
}
export const immagine = (db: Db, id: unknown) => (db.prepare('SELECT png FROM progetto_immagini WHERE progetto_id = ?').get(Number(id)) as { png: Buffer } | undefined)?.png ?? null;
export function salvaProgetto(db: Db, b: any): number {
  const nome = testo(b.nome, 120, 'il nome')?.replace(/\s+/g, ' '); if (!nome) throw new Error('Dai un nome al progetto.');
  const cliente = b.cliente_id ? Number(b.cliente_id) : null, inizio = b.inizio ? dataIso(String(b.inizio)) : null, fine = b.fine ? dataIso(String(b.fine)) : null, v = [nome, cliente, inizio, fine, link(b.url_produzione), link(b.url_stage), testo(b.note, 50000, 'le note'), b.icona || ICONE[0], b.colore || COLORI[0]];
  if (!ICONE.includes(v[7]) || !COLORI.includes(v[8])) throw new Error('Icona o colore non valido.');
  if (cliente && !db.prepare('SELECT 1 FROM clienti WHERE id = ?').get(cliente)) throw new Error('Cliente non trovato.'); if (inizio && fine && fine < inizio) throw new Error('La fine è prima dell’inizio.');
  const doppio = db.prepare('SELECT id FROM progetti WHERE nome = ? COLLATE NOCASE').get(nome) as { id: number } | undefined; if (doppio && doppio.id !== Number(b.id)) throw new Error('Esiste già un progetto con questo nome.');
  return db.transaction(() => {
    let id = Number(b.id) || 0; if (id) { esiste(db, id); db.prepare('UPDATE progetti SET nome = ?, cliente_id = ?, inizio = ?, fine = ?, url_produzione = ?, url_stage = ?, note = ?, icona = ?, colore = ? WHERE id = ?').run(...v, id); }
    else id = Number(db.prepare('INSERT INTO progetti (nome, cliente_id, inizio, fine, url_produzione, url_stage, note, icona, colore) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(...v).lastInsertRowid);
    salvaImmagine(db, id, b.immagine); if (b.repo !== undefined) salvaRepo(db, id, b.repo); registra(db, 'progetto', { id, nome }); return id;
  })();
}
const vociDi = (db: Db, id: number) => (db.prepare('SELECT id, testo, minuti, fatta FROM preventivo_voci WHERE preventivo_id = ? ORDER BY ordine, id').all(id) as any[]).map(v => ({ ...v, issue: (db.prepare('SELECT i.url, i.numero, r.url base FROM voce_issue i LEFT JOIN progetto_repo r ON r.id = i.repo_id WHERE i.voce_id = ? ORDER BY i.id').all(v.id) as { url: string | null; numero: number; base: string }[]).map(i => i.url ?? `${pagineIssue(i.base)}/${i.numero}`) }));
/** Elimina progetto e preventivi. Le fatture restano, solo senza progetto. Quello che sparisce rimane scritto nel registro. */
export function eliminaProgetto(db: Db, id: unknown) {
  const p = esiste(db, id), repo = repoDi(db, p.id), preventivi = (db.prepare('SELECT * FROM preventivi WHERE progetto_id = ?').all(p.id) as any[]).map(q => ({ ...q, voci: vociDi(db, q.id) })), fatture = db.prepare('SELECT fattura_id, importo_cent FROM fattura_progetti WHERE progetto_id = ?').all(p.id);
  db.transaction(() => { db.prepare('DELETE FROM progetti WHERE id = ?').run(p.id); registra(db, 'progetto_eliminato', { ...p, repo, preventivi, fatture }); })();
}
export function salvaPreventivo(db: Db, b: any): number {
  const titolo = testo(b.titolo, 200, 'il titolo')?.replace(/\s+/g, ' '); if (!titolo) throw new Error('Dai un titolo al preventivo.'); if (!STATI.includes(b.stato ?? 'attivo')) throw new Error('Stato non valido.');
  const data = dataIso(String(b.data)), minuti = intero(b.minuti, 'le ore', 6e6), tariffa = intero(b.tariffa_cent, 'la tariffa', 1e8), fisso = intero(b.fisso_cent, 'il prezzo', 1e10); if (fisso !== null && tariffa !== null) throw new Error('Scegli prezzo fisso oppure tariffa oraria.');
  const vecchio = b.id ? db.prepare('SELECT progetto_id FROM preventivi WHERE id = ?').get(Number(b.id)) as { progetto_id: number } | undefined : null; if (vecchio === undefined) throw new Error('Preventivo non trovato.'); const progetto = esiste(db, vecchio?.progetto_id ?? b.progetto_id), repo = repoDi(db, progetto.id);
  const lista = b.voci ?? []; if (!Array.isArray(lista) || lista.length > 300) throw new Error('Troppe voci.');
  const voci = lista.map((x: any) => { const t = testo(x?.testo, 500, 'la voce'); if (!t) throw new Error('Una voce è vuota.'); const issue = x.issue ?? []; if (!Array.isArray(issue) || issue.length > 20) throw new Error('Troppe issue in una voce.'); return { issue: issue.map(y => leggiIssue(y, repo)), v: [t, intero(x.minuti, 'le ore di una voce', 6e6), x.fatta ? 1 : 0] }; });
  return db.transaction(() => {
    let id = Number(b.id) || 0; const v = [titolo, data, minuti, tariffa, fisso, b.stato ?? 'attivo', testo(b.testo, 50000, 'le note')];
    if (id) { db.prepare('UPDATE preventivi SET titolo = ?, data = ?, minuti = ?, tariffa_cent = ?, fisso_cent = ?, stato = ?, testo = ? WHERE id = ?').run(...v, id); db.prepare('DELETE FROM preventivo_voci WHERE preventivo_id = ?').run(id); }
    else id = Number(db.prepare('INSERT INTO preventivi (titolo, data, minuti, tariffa_cent, fisso_cent, stato, testo, progetto_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(...v, progetto.id).lastInsertRowid);
    const m = db.prepare('INSERT INTO preventivo_voci (preventivo_id, ordine, testo, minuti, fatta) VALUES (?, ?, ?, ?, ?)'), mi = db.prepare('INSERT INTO voce_issue (voce_id, repo_id, numero, url) VALUES (?, ?, ?, ?)');
    voci.forEach((x, i) => { const voce = m.run(id, i, ...x.v).lastInsertRowid; for (const y of x.issue) mi.run(voce, y.repo_id, y.numero, y.url); });
    registra(db, 'preventivo', { id, titolo, minuti, tariffa_cent: tariffa, fisso_cent: fisso, stato: v[5], voci: voci.length }); return id;
  })();
}
export function eliminaPreventivo(db: Db, id: unknown) {
  const q = db.prepare('SELECT * FROM preventivi WHERE id = ?').get(Number(id)) as any; if (!q) throw new Error('Preventivo non trovato.');
  db.transaction(() => { const voci = vociDi(db, q.id); db.prepare('DELETE FROM preventivi WHERE id = ?').run(q.id); registra(db, 'preventivo_eliminato', { ...q, voci }); })();
}
export function segnaVoce(db: Db, id: unknown, fatta: unknown) { if (!db.prepare('UPDATE preventivo_voci SET fatta = ? WHERE id = ?').run(fatta ? 1 : 0, Number(id)).changes) throw new Error('Voce non trovata: ricarica la pagina.'); }

/** Le quote di una fattura: progetti esistenti, mai ripetuti, importi positivi che insieme non superano il totale. */
export function controllaQuote(db: Db, lista: unknown, totale: number): Quota[] {
  if (lista === undefined || lista === null) return []; if (!Array.isArray(lista) || lista.length > 50) throw new Error('Progetti non validi.');
  const q = lista.map((x: any): Quota => { const progetto_id = esiste(db, x?.progetto_id).id; if (!Number.isSafeInteger(x.importo_cent) || x.importo_cent <= 0) throw new Error('Scrivi quanto della fattura va a ogni progetto.'); return { progetto_id, importo_cent: x.importo_cent }; });
  if (new Set(q.map(x => x.progetto_id)).size !== q.length) throw new Error('Lo stesso progetto compare due volte.'); if (q.reduce((t, x) => t + x.importo_cent, 0) > totale) throw new Error('Gli importi dei progetti superano il totale della fattura.'); return q;
}
export function collega(db: Db, fattura: string, quote: Quota[]) {
  db.prepare('DELETE FROM fattura_progetti WHERE fattura_id = ?').run(fattura); const m = db.prepare('INSERT INTO fattura_progetti (fattura_id, progetto_id, importo_cent) VALUES (?, ?, ?)'); for (const q of quote) m.run(fattura, q.progetto_id, q.importo_cent);
}
export function collegaFattura(db: Db, id: string, lista: unknown) {
  const f = db.prepare('SELECT importo_cent FROM fatture WHERE id = ?').get(id) as { importo_cent: number } | undefined; if (!f) throw new Error('Fattura non trovata.'); const q = controllaQuote(db, lista ?? [], f.importo_cent);
  db.transaction(() => { collega(db, id, q); registra(db, 'fattura_progetti', { id, progetti: q }); })();
}

/** Ore di un preventivo: la somma delle voci, se almeno una ha le ore; altrimenti quelle scritte a mano. */
export const minutiDi = (q: { minuti: number | null; voci: { minuti: number | null }[] }) => q.voci.some(v => v.minuti !== null) ? q.voci.reduce((t, v) => t + (v.minuti ?? 0), 0) : q.minuti;
/**
 * Progetti con i conti già fatti. Niente di questo è salvato.
 * Le fatture emesse coprono i preventivi attivi dal più vecchio; le note di credito si sottraggono; le bozze si mostrano a parte.
 */
export function progetti(db: Db, oggi: string) {
  const collegate = db.prepare(`SELECT p.fattura_id, p.progetto_id, p.importo_cent, f.tipo, f.stato FROM fattura_progetti p JOIN fatture f ON f.id = p.fattura_id ORDER BY f.data DESC, f.id DESC`).all() as any[];
  const tutti = db.prepare('SELECT * FROM preventivi ORDER BY data, id').all() as any[], voci = Map.groupBy(db.prepare('SELECT * FROM preventivo_voci ORDER BY ordine, id').all() as any[], v => v.preventivo_id), issue = Map.groupBy(db.prepare('SELECT * FROM voce_issue ORDER BY id').all() as any[], i => i.voce_id);
  const allegati = Map.groupBy(db.prepare('SELECT id, preventivo_id, nome, dimensione FROM allegati ORDER BY id').all() as any[], a => a.preventivo_id);
  return (db.prepare('SELECT p.*, c.nome cliente, substr(m.sha256, 1, 12) immagine FROM progetti p LEFT JOIN clienti c ON c.id = p.cliente_id LEFT JOIN progetto_immagini m ON m.progetto_id = p.id ORDER BY p.nome COLLATE NOCASE').all() as any[]).map(p => {
    const repo = repoDi(db, p.id).map(r => ({ ...r, issue: pagineIssue(r.url) })), mie = collegate.filter(f => f.progetto_id === p.id), somma = (s: string) => mie.filter(f => f.stato === s).reduce((t, f) => t + (f.tipo === 'nota_credito' ? -1 : 1) * f.importo_cent, 0), fatturato = somma('emessa'); let avanzo = Math.max(0, fatturato);
    const preventivi = tutti.filter(q => q.progetto_id === p.id).map(q => {
      const x = { ...q, voci: (voci.get(q.id) ?? []).map(v => ({ ...v, issue: (issue.get(v.id) ?? []).map(i => mostraIssue(i, repo)) })) }, minuti = minutiDi(x), valore: number | null = q.fisso_cent ?? (minuti === null || q.tariffa_cent === null ? null : Math.round(minuti * q.tariffa_cent / 60)), coperto = q.stato === 'attivo' ? Math.min(avanzo, valore ?? 0) : 0; avanzo -= coperto;
      return { ...x, allegati: allegati.get(q.id) ?? [], minuti_totali: minuti, valore_cent: valore, coperto_cent: coperto };
    }), attivi = preventivi.filter(q => q.stato === 'attivo'), preventivato = attivi.reduce((t, q) => t + (q.valore_cent ?? 0), 0), resto = attivi.reduce((t, q) => t + (q.valore_cent ?? 0) - q.coperto_cent, 0);
    const stato = resto > 0 ? 'Da fatturare' : p.fine && p.fine <= oggi ? 'Chiuso' : attivi.some(q => q.valore_cent === null) || (!preventivi.length && !mie.length) ? 'Da stimare' : !attivi.length && preventivi.some(q => q.stato === 'in_pausa') ? 'In pausa' : 'In pari';
    return { ...p, repo, stato, preventivi, fatture: mie.map(f => ({ id: f.fattura_id, importo_cent: f.importo_cent })), preventivato_cent: preventivato, fatturato_cent: fatturato, bozze_cent: somma('da_inviare'), resto_cent: resto, senza_preventivo_cent: avanzo };
  });
}
