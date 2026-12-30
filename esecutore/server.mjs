// Esecutore di agenti usa e getta. Riceve un compito, lo passa a `claude -p` in una cartella nuova, restituisce la risposta e cancella tutto.
// Nessuna dipendenza. Nel registro finiscono solo cliente, durata ed esito: mai il contenuto.
import { spawn } from 'node:child_process';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const MODELLI = ['haiku', 'sonnet', 'opus'], MAX = 2 * 1024 * 1024, CODA = 20, DURATA = 3600e3;
// Dati personali riconoscibili dalla forma. È la seconda rete: ripulire è compito di chi chiama.
const FORME = { email: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/i, IBAN: /\b[A-Z]{2}\d{2} ?[A-Z0-9]{4}(?: ?[A-Z0-9]{4}){2,}/, 'codice fiscale': /(?<![A-Z0-9])[A-Z]{6}[0-9LMNP-V]{2}[A-EHLMPR-T][0-9LMNP-V]{2}[A-Z][0-9LMNP-V]{3}[A-Z](?![A-Z0-9])/i, 'partita IVA': /(?<!\d)\d{11}(?!\d)/ };
export const personali = t => Object.entries(FORME).filter(([, r]) => r.test(t)).map(([n]) => n);
const impronta = t => createHash('sha256').update(t).digest();

/** Controlla la richiesta e la riduce ai campi noti. */
export function leggi(b, c) {
  const no = m => { throw Object.assign(new Error(m), { codice: 422 }); };
  if (typeof b?.istruzioni !== 'string' || !b.istruzioni.trim()) no('Mancano le istruzioni.');
  const file = b.file ?? {}, strumenti = b.strumenti ?? 'nessuno', modello = b.modello ?? 'sonnet', secondi = b.secondi ?? 300, domini = b.domini ?? [];
  if (typeof file !== 'object' || Array.isArray(file) || Object.keys(file).length > 50 || Object.entries(file).some(([n, t]) => !/^[\w-][\w.-]{0,99}$/.test(n) || typeof t !== 'string')) no('File non validi: servono nomi semplici e solo testo.');
  if (!['nessuno', 'web'].includes(strumenti)) no('Strumenti ammessi: nessuno, web.'); if (strumenti === 'web' && !c.web) no('Questo cliente non può usare il web.');
  if (!Array.isArray(domini) || domini.length > 30 || domini.some(d => typeof d !== 'string' || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d))) no('Domini non validi.');
  if (!MODELLI.includes(modello)) no(`Modelli ammessi: ${MODELLI.join(', ')}.`); if (!Number.isInteger(secondi) || secondi < 10 || secondi > 1800) no('Durata da 10 a 1800 secondi.');
  if (b.schema !== undefined && (typeof b.schema !== 'object' || !b.schema)) no('Schema non valido.');
  const trovati = c.dati_personali ? [] : personali([b.istruzioni, ...Object.entries(file).flat(), JSON.stringify(b.schema ?? '')].join('\n')); if (trovati.length) no(`Rifiutato: sembra contenere ${trovati.join(', ')}. Ripulisci prima di inviare.`);
  return { istruzioni: b.istruzioni, file, strumenti, modello, secondi, domini, schema: b.schema };
}
/** Nessuno strumento esegue comandi. I file si leggono solo nella cartella del lavoro. */
export function argomenti(l) {
  const web = l.strumenti === 'web', usa = [...(Object.keys(l.file).length ? ['Read', 'Grep', 'Glob'] : []), ...(web ? ['WebSearch', 'WebFetch'] : [])];
  return ['-p', '--output-format', 'json', '--no-session-persistence', '--restricted', '--strict-mcp-config', '--permission-mode', 'dontAsk', '--model', l.modello, '--tools', usa.join(','), ...(web ? ['--allowedTools', ['WebSearch', ...(l.domini.length ? l.domini.map(d => `WebFetch(domain:${d})`) : ['WebFetch'])].join(',')] : []), ...(l.schema ? ['--json-schema', JSON.stringify(l.schema)] : [])];
}
export function crea({ clienti, cartella, claude = 'claude', gettone = () => process.env.CLAUDE_CODE_OAUTH_TOKEN, insieme = 1, registro = console.log }) {
  const lavori = new Map(), coda = [], oggi = new Map(); let attivi = 0;
  const esegui = l => new Promise(fine => {
    const base = mkdtempSync(join(cartella, 'lavoro-')), casa = join(base, 'casa'), dentro = join(base, 'file'); for (const d of [casa, dentro]) mkdirSync(d, { mode: 0o700 }); for (const [n, t] of Object.entries(l.file)) writeFileSync(join(dentro, n), t, { mode: 0o600 });
    const p = spawn(claude, argomenti(l), { cwd: dentro, detached: true, stdio: ['pipe', 'pipe', 'pipe'], env: { PATH: process.env.PATH, HOME: casa, TMPDIR: base, LANG: 'C.UTF-8', CLAUDE_CODE_OAUTH_TOKEN: gettone() ?? '', DISABLE_AUTOUPDATER: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' } });
    let out = '', chiuso = false, tardi = false; const uccidi = () => { try { process.kill(-p.pid, 'SIGKILL'); } catch { /* già finito */ } }, orologio = setTimeout(() => { tardi = true; uccidi(); }, l.secondi * 1000);
    const chiudi = r => { if (chiuso) return; chiuso = true; clearTimeout(orologio); uccidi(); rmSync(base, { recursive: true, force: true }); fine(r); };
    p.stdout.on('data', d => { out += d; if (out.length > 8 * MAX) uccidi(); }); p.stderr.resume(); p.stdin.on('error', () => {}); p.on('error', () => chiudi({ stato: 'errore', errore: 'Claude non si avvia.' }));
    p.on('close', codice => {
      if (tardi) return chiudi({ stato: 'errore', errore: `Tempo scaduto dopo ${l.secondi} secondi.` }); let r; try { r = JSON.parse(out); } catch { return chiudi({ stato: 'errore', errore: `Claude si è fermato (codice ${codice}).` }); }
      if (r.is_error || r.subtype !== 'success') return chiudi({ stato: 'errore', errore: String(r.result ?? r.subtype ?? 'Errore di Claude.').slice(0, 500) }); chiudi({ stato: 'finito', risposta: r.result, ...(r.structured_output !== undefined && { dati: r.structured_output }) });
    });
    p.stdin.end(l.istruzioni);
  });
  const avanti = () => {
    while (attivi < insieme && coda.length) { const v = coda.shift(); attivi++; v.stato = 'in_corso'; const t = Date.now(), l = v.lavoro; delete v.lavoro;
      esegui(l).catch(() => ({ stato: 'errore', errore: 'Errore interno.' })).then(r => { attivi--; Object.assign(v, r); registro(JSON.stringify({ quando: new Date().toISOString(), cliente: v.cliente, modello: l.modello, strumenti: l.strumenti, secondi: Math.round((Date.now() - t) / 1000), stato: v.stato })); v.pronto(); setTimeout(() => lavori.delete(v.id), DURATA).unref(); avanti(); }); }
  };
  const chi = req => { const ip = (req.socket.remoteAddress ?? '').replace(/^::ffff:/, ''), t = /^Bearer ([\w-]{32,100})$/.exec(req.headers.authorization ?? '')?.[1]; if (!t) return null; const h = impronta(t); return Object.entries(clienti()).find(([, c]) => { const a = Buffer.from(c.impronta, 'hex'); return a.length === h.length && timingSafeEqual(a, h) && (c.ip === ip); }) ?? null; };
  const vista = v => ({ id: v.id, stato: v.stato, ...(v.risposta !== undefined && { risposta: v.risposta }), ...(v.dati !== undefined && { dati: v.dati }), ...(v.errore && { errore: v.errore }) });
  return createServer(async (req, res) => {
    const dai = (s, b) => { if (!res.writableEnded) { res.writeHead(s, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(b)); } };
    try {
      const c = chi(req), u = new URL(req.url, 'http://x'); if (!c) return dai(401, { errore: 'Accesso negato.' });
      if (req.method === 'GET' && u.pathname === '/salute') return dai(200, { pronto: !!gettone(), in_corso: attivi, in_coda: coda.length });
      const m = /^\/lavori\/([\w-]{36})$/.exec(u.pathname); if (req.method === 'GET' && m) { const v = lavori.get(m[1]); return v?.cliente === c[0] ? dai(200, vista(v)) : dai(404, { errore: 'Lavoro non trovato.' }); }
      if (req.method !== 'POST' || u.pathname !== '/lavori') return dai(404, { errore: 'Non esiste.' });
      const pezzi = []; let n = 0; for await (const d of req) { n += d.length; if (n > MAX) return dai(413, { errore: 'Troppo grande: massimo 2 MB.' }); pezzi.push(d); }
      let b; try { b = JSON.parse(Buffer.concat(pezzi)); } catch { return dai(400, { errore: 'JSON non valido.' }); } const l = leggi(b, c[1]);
      if (!gettone()) return dai(503, { errore: 'Claude non è ancora collegato.' }); if (coda.length >= CODA) return dai(429, { errore: 'Troppi lavori in coda.' });
      const g = new Date().toISOString().slice(0, 10), k = `${g} ${c[0]}`; for (const x of oggi.keys()) if (!x.startsWith(g)) oggi.delete(x); if ((oggi.get(k) ?? 0) >= (c[1].al_giorno ?? 50)) return dai(429, { errore: 'Limite giornaliero raggiunto.' }); oggi.set(k, (oggi.get(k) ?? 0) + 1);
      const v = { id: randomUUID(), cliente: c[0], stato: 'in_coda', lavoro: l }; v.fatto = new Promise(r => { v.pronto = r; }); lavori.set(v.id, v); coda.push(v); avanti();
      if (u.searchParams.get('attendi') === '1') { await v.fatto; return dai(v.stato === 'finito' ? 200 : 502, vista(v)); } dai(202, vista(v));
    } catch (e) { dai(e.codice ?? 500, { errore: e.codice ? e.message : 'Errore interno.' }); }
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const s = crea({ clienti: () => JSON.parse(readFileSync('/etc/agenti/clienti.json', 'utf8')), cartella: '/var/lib/agenti' }); s.requestTimeout = 60e3; s.listen(8080, '0.0.0.0', () => console.log('Esecutore pronto sulla porta 8080'));
}
