import { Hono } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { bodyLimit } from 'hono/body-limit';
import { serveStatic } from '@hono/node-server/serve-static';
import type { Db } from './db.ts';
import { impostazione, imposta, registra } from './db.ts';
import type { Documenti } from './documenti.ts';
import { Accesso, Passkey } from './accesso.ts';
import { spiega } from './spiega.ts';
import { clienti, disattivaCliente, eliminaCliente, salvaCliente } from './clienti.ts';
import { creaFattura, nomeFattura, prossimoNumero, type NuovaFattura, creaStorno, type NuovoStorno } from './fattura.ts';
import { calcola, oggi, ultimoControlloNorme } from './calcolo.ts';
import { confronta, salva } from './dati.ts';
import { dataIso, leggi } from './leggi.ts';
import { collegamenti, daScaricare, ics } from './calendario.ts';
import { Pec } from './pec.ts';
import { conti, eliminaConto, salvaConto } from './conti.ts';
import { FRASE_MC, datiCopia, oggettoCopia, pdfCopia, testoCopia } from './copia.ts';
import { collegaFattura, eliminaPreventivo, eliminaProgetto, progetti, salvaPreventivo, salvaProgetto, segnaVoce, immagine } from './progetti.ts';
import { profilo, salvaProfilo } from './profilo.ts';
import { requisiti, salvaRequisiti } from './requisiti.ts';
import { Aiuto } from './aiuto.ts';
import { Allegati } from './allegati.ts';
import { dirname } from 'node:path';
import { foglio, pacchetto } from './esporta.ts';

const TIPI = ['cu', 'dichiarazione', 'f24_quietanza', 'f24_predisposto', 'bollo', 'inps_estratto', 'fattura_pdf', 'anagrafica', 'altro'];
export function crea(db: Db, doc: Documenti, o: { origine: string; web?: string; pec?: Pec; aiuto?: Aiuto }) {
  const app = new Hono(), all = new Allegati(dirname(doc.dir), db), aiuto = o.aiuto ?? new Aiuto(db), pec = o.pec ?? new Pec(db, doc), acc = new Accesso(db), pk = new Passkey(db, o.origine), sicuro = o.origine.startsWith('https:'), host = new URL(o.origine).host, NOME = sicuro ? '__Host-sessione' : 'sessione';
  app.use(async (c, next) => {
    // Host e Origin fissi: un altro sito aperto nel browser non può parlare con il gestionale.
    if (c.req.header('host') !== host) return c.text('Host non ammesso', 421);
    if (!['GET', 'HEAD'].includes(c.req.method) && c.req.header('origin') !== o.origine) return c.json({ errore: 'Origine non ammessa' }, 403);
    await next();
    const h = c.res.headers; h.set('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'");
    h.set('X-Content-Type-Options', 'nosniff'); h.set('Referrer-Policy', 'no-referrer'); h.set('Cross-Origin-Opener-Policy', 'same-origin'); if (sicuro) h.set('Strict-Transport-Security', 'max-age=31536000');
    if (c.req.path.startsWith('/api/')) h.set('Cache-Control', 'no-store'); else h.set('Cache-Control', c.req.path.startsWith('/assets/') && c.res.ok ? 'public, max-age=31536000, immutable' : 'no-cache');
  });
  app.onError((e, c) => { const noto = e.constructor === Error; if (!noto) console.error(e.name, e.stack?.split('\n')[1]); return c.json({ errore: noto ? e.message : 'Errore interno' }, noto ? 400 : 500); });
  const biscotto = (c: any, t: string) => setCookie(c, NOME, t, { httpOnly: true, secure: sicuro, sameSite: 'Strict', path: '/', maxAge: 12 * 3600 });
  app.post('/api/entra', bodyLimit({ maxSize: 4096 }), async c => {
    const { password } = await c.req.json<{ password: unknown }>(); if (typeof password !== 'string' || password.length > 500) return c.json({ errore: 'Richiesta non valida' }, 400);
    const r = await acc.entra(password); if (!r) return c.json({ errore: 'Password errata' }, 401); if ('attesa' in r) return c.json({ errore: 'Troppi tentativi: riprova tra 15 minuti' }, 429);
    biscotto(c, r.token); return c.json({ ok: true });
  });
  app.get('/api/passkey/entra', async c => c.json(await pk.opzioniEntra()));
  app.post('/api/passkey/entra', bodyLimit({ maxSize: 65536 }), async c => { if (!await pk.entra(await c.req.json())) return c.json({ errore: 'Passkey non riconosciuta' }, 401); biscotto(c, acc.sessione()); return c.json({ ok: true }); });
  app.use('/api/*', async (c, next) => { if (!acc.valida(getCookie(c, NOME))) return c.json({ errore: 'Accesso richiesto' }, 401); await next(); });
  app.use('/api/*', bodyLimit({ maxSize: 35 * 1024 * 1024 }));
  app.post('/api/esci', c => { acc.esci(getCookie(c, NOME)); deleteCookie(c, NOME, { path: '/', secure: sicuro }); return c.json({ ok: true }); });

  app.get('/api/passkey/nuova', async c => c.json(await pk.opzioniNuova()));
  app.post('/api/passkey/nuova', async c => { const { risposta, nome } = await c.req.json<any>(); await pk.nuova(risposta, String(nome ?? '')); registra(db, 'passkey_nuova', { nome }); return c.json({ ok: true }); });
  app.post('/api/passkey/elimina', async c => { const { id } = await c.req.json<any>(); db.prepare('DELETE FROM passkey WHERE id = ?').run(String(id)); registra(db, 'passkey_eliminata', { id }); return c.json({ ok: true }); });

  const anni = () => { const i = impostazione<any>(db, 'profilo', null)?.inizio_attivita?.slice(0, 4), f = +oggi().slice(0, 4), a = +(i ?? f); return Array.from({ length: f - a + 1 }, (_, k) => a + k); };
  app.get('/api/stato', c => { const calcolo = calcola(db); return c.json({
    profilo: profilo(db), aiuto: aiuto.stato(), dichiarazioni: (db.prepare('SELECT anno, presentata_il, integrativa, righi FROM dichiarazioni ORDER BY anno').all() as any[]).map(d => ({ ...d, righi: JSON.parse(d.righi) })), oggi: oggi(), norme: ultimoControlloNorme(), calcolo, requisiti: requisiti(db, calcolo), attivita: daScaricare(db, anni(), oggi()), collegamenti: collegamenti(oggi()), pec: pec.stato(), invii: pec.invii(), copie: pec.copie(), copia_cliente: impostazione(db, 'copia_cliente', false), conti: conti(db), progetti: progetti(db, oggi()), promemoria: db.prepare('SELECT * FROM promemoria ORDER BY data IS NULL, data, id').all(),
    fatture: db.prepare('SELECT f.*, c.nome cliente, d.tipo documento_tipo FROM fatture f LEFT JOIN clienti c ON c.id = f.cliente_id LEFT JOIN documenti d ON d.id = f.documento_id ORDER BY f.data DESC, f.id DESC').all().map((f: any) => ({ ...f, pagamento: undefined, righe: f.righe ? JSON.parse(f.righe) : null })),
    versamenti: db.prepare('SELECT * FROM versamenti ORDER BY data DESC, id').all(), inps: db.prepare('SELECT * FROM inps ORDER BY anno').all(),
    documenti: db.prepare('SELECT id, nome, tipo, anno, periodo, dimensione, caricato_il FROM documenti ORDER BY anno DESC, tipo, nome').all(), conferme: impostazione(db, 'conferme', {}),
    clienti: clienti(db), prossima: prossimoNumero(db, +oggi().slice(0, 4)), passkey: db.prepare('SELECT id, nome, creata_il FROM passkey').all(),
  }); });
  app.post('/api/fatture/incasso', async c => {
    const { id, data } = await c.req.json<{ id: string; data: string | null }>(), f = db.prepare('SELECT data, data_incasso FROM fatture WHERE id = ?').get(id) as { data: string; data_incasso: string | null } | undefined;
    if (!f) throw new Error('Fattura non trovata.'); const d = data === null ? null : dataIso(String(data)); if (d && d > oggi()) throw new Error('La data di incasso è nel futuro.');
    db.transaction(() => { db.prepare('UPDATE fatture SET data_incasso = ? WHERE id = ?').run(d, id); registra(db, 'incasso', { id, prima: f.data_incasso, dopo: d }); })(); return c.json({ ok: true });
  });
  app.post('/api/fatture/testo', async c => {
    const b = await c.req.json<any>(), f = db.prepare('SELECT f.nome, f.descrizione, d.tipo FROM fatture f LEFT JOIN documenti d ON d.id = f.documento_id WHERE f.id = ?').get(String(b.id)) as { nome: string | null; descrizione: string | null; tipo: string | null } | undefined;
    if (!f) throw new Error('Fattura non trovata.'); const nome = nomeFattura(b.nome), riga = b.descrizione === undefined ? f.descrizione : String(b.descrizione).trim().slice(0, 1000) || null;
    if (riga !== f.descrizione && f.tipo === 'fattura_xml') throw new Error('La riga arriva dal file XML della fattura: non si può cambiare.');
    db.transaction(() => { db.prepare('UPDATE fatture SET nome = ?, descrizione = ? WHERE id = ?').run(nome, riga, String(b.id)); registra(db, 'testo_fattura', { id: b.id, prima: { nome: f.nome, descrizione: f.descrizione }, dopo: { nome, descrizione: riga } }); })(); return c.json({ ok: true });
  });
  app.post('/api/profilo', async c => { salvaProfilo(db, await c.req.json()); return c.json({ ok: true }); });
  app.post('/api/requisiti', async c => { salvaRequisiti(db, await c.req.json()); return c.json({ ok: true }); });
  app.post('/api/aiuto/anteprima', async c => c.json(aiuto.anteprima(await c.req.json())));
  app.post('/api/aiuto/controlla', c => c.json(aiuto.controlla()));
  app.post('/api/aiuto/ripulisci', async c => c.json(aiuto.ripulisci((await c.req.json<any>()).testo)));
  app.post('/api/aiuto/note', async c => { aiuto.salvaNote((await c.req.json<any>()).testo); return c.json({ ok: true }); });
  app.post('/api/aiuto/noti', async c => { aiuto.segnaNoto(await c.req.json()); return c.json({ ok: true }); });
  app.post('/api/aiuto/noti/elimina', async c => { aiuto.togliNoto((await c.req.json<any>()).id); return c.json({ ok: true }); });
  app.post('/api/aiuto', async c => c.json(aiuto.chiedi(await c.req.json())));
  app.get('/api/aiuto/controllo', c => c.json(aiuto.parti()));
  app.get('/api/aiuto/:id', c => c.json(aiuto.esito(c.req.param('id'))));
  app.post('/api/fatture/nuova', async c => { const b = await c.req.json<NuovaFattura & { salva?: boolean }>(); return c.json(creaFattura(db, doc, b, oggi(), b.salva === true)); });
  app.post('/api/fatture/storna', async c => { const b = await c.req.json<NuovoStorno & { salva?: boolean }>(); return c.json(creaStorno(db, doc, b, oggi(), b.salva === true)); });
  app.post('/api/fatture/progetti', async c => { const { id, progetti } = await c.req.json<any>(); collegaFattura(db, String(id), progetti); return c.json({ ok: true }); });
  app.post('/api/progetti', async c => c.json({ id: salvaProgetto(db, await c.req.json()) }));
  app.get('/api/progetti/:id/icona', c => { const b = immagine(db, c.req.param('id')); return b ? c.body(new Uint8Array(b), 200, { 'Content-Type': 'image/png' }) : c.notFound(); });
  app.post('/api/progetti/elimina', async c => { const { id } = await c.req.json<any>(); all.con('progetto', id, () => eliminaProgetto(db, id)); return c.json({ ok: true }); });
  app.post('/api/preventivi', async c => c.json({ id: salvaPreventivo(db, await c.req.json()) }));
  app.post('/api/preventivi/elimina', async c => { const { id } = await c.req.json<any>(); all.con('preventivo', id, () => eliminaPreventivo(db, id)); return c.json({ ok: true }); });
  app.post('/api/preventivi/voce', async c => { const { id, fatta } = await c.req.json<any>(); segnaVoce(db, id, fatta); return c.json({ ok: true }); });
  app.post('/api/fatture/inviata', async c => { const { id } = await c.req.json<any>(); pec.libera(String(id)); const r = db.prepare(`UPDATE fatture SET stato = 'emessa' WHERE id = ? AND stato = 'da_inviare'`).run(String(id)); if (!r.changes) throw new Error('La fattura non è in attesa di invio.'); registra(db, 'fattura_inviata', { id, come: 'portale' }); return c.json({ ok: true }); });
  app.post('/api/fatture/annulla-bozza', async c => {
    const id = String((await c.req.json<any>()).id), f = db.prepare(`SELECT documento_id FROM fatture WHERE id = ? AND stato = 'da_inviare'`).get(id) as { documento_id: number | null } | undefined; if (!f) throw new Error('Si elimina solo una fattura non ancora inviata.');
    pec.libera(id); const spedita = db.prepare(`SELECT 1 FROM invii WHERE fattura_id = ? AND stato = 'scartata'`).get(id); // il file scartato resta in archivio con la sua ricevuta
    db.transaction(() => { db.prepare('DELETE FROM fatture WHERE id = ?').run(id); if (f.documento_id && !spedita) doc.elimina(f.documento_id); registra(db, 'bozza_eliminata', { id }); })(); return c.json({ ok: true });
  });
  app.post('/api/fatture/invia', async c => { const { id, copia } = await c.req.json<any>(); await pec.invia(String(id), oggi(), copia); return c.json({ ok: true }); });
  app.get('/api/fatture/copia', c => { const d = datiCopia(db, doc, String(c.req.query('id'))); return c.json({ a: d.cliente.email ?? '', oggetto: oggettoCopia(d), testo: testoCopia(d), frase: FRASE_MC }); });
  app.get('/api/fatture/copia.pdf', async c => { const d = datiCopia(db, doc, String(c.req.query('id'))); return c.body(new Uint8Array(await pdfCopia(d)), 200, { 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${d.file.replace(/[^\w.-]/g, '_')}"` }); });
  app.post('/api/fatture/copia', async c => { const b = await c.req.json<any>(); await pec.mandaCopia(String(b.id), b); return c.json({ ok: true }); });
  app.post('/api/clienti', async c => c.json({ id: salvaCliente(db, await c.req.json()) }));
  app.post('/api/clienti/disattiva', async c => { const { id, si } = await c.req.json<any>(); disattivaCliente(db, id, si); return c.json({ ok: true }); });
  app.post('/api/clienti/elimina', async c => { eliminaCliente(db, (await c.req.json<any>()).id); return c.json({ ok: true }); });
  app.post('/api/conti', async c => c.json({ id: salvaConto(db, await c.req.json()) }));
  app.post('/api/conti/elimina', async c => { eliminaConto(db, (await c.req.json<any>()).id); return c.json({ ok: true }); });
  app.post('/api/fatture/non-partita', async c => { await pec.nonPartita(String((await c.req.json<any>()).id)); return c.json({ ok: true }); });
  app.post('/api/pec', async c => {
    const b = await c.req.json<any>(); await pec.collega(b.indirizzo, b.password);
    const T = 'Prolunga la password PEC per programmi di posta'; db.prepare('DELETE FROM promemoria WHERE titolo = ? AND fatto_il IS NULL').run(T);
    if (b.scade) { const d = new Date(oggi() + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 170); db.prepare('INSERT INTO promemoria (titolo, nota, data, link) VALUES (?, ?, ?, ?)').run(T, 'Dura 6 mesi. Nelle ultime due settimane nella webmail compare “Posticipa scadenza”. Se scade, il gestionale non invia più.', d.toISOString().slice(0, 10), 'https://webmail.pec.it/'); }
    return c.json({ ok: true });
  });
  app.post('/api/pec/scollega', c => { pec.scollega(); return c.json({ ok: true }); });
  app.post('/api/pec/prova', async c => { await pec.prova((await c.req.json<any>()).a); return c.json({ ok: true }); });
  app.post('/api/pec/controlla', async c => c.json({ aggiornati: await pec.controlla() }));
  app.post('/api/versamenti', async c => {
    const v = await c.req.json<any>(), d = dataIso(String(v.data)); if (d > oggi()) throw new Error('Il versamento ha una data futura.');
    if (!/^[A-Z0-9]{3,5}$/.test(v.codice)) throw new Error('Codice tributo non valido.'); if (!Number.isInteger(v.anno_rif) || v.anno_rif < 2000 || v.anno_rif > 2100) throw new Error('Anno di riferimento non valido.');
    for (const k of ['debito_cent', 'credito_cent']) if (!Number.isSafeInteger(v[k]) || v[k] < 0) throw new Error('Importo non valido.'); if ((v.debito_cent > 0) === (v.credito_cent > 0)) throw new Error('Indicare un importo a debito oppure a credito.');
    db.transaction(() => { db.prepare('INSERT INTO versamenti (data, codice, anno_rif, debito_cent, credito_cent) VALUES (?, ?, ?, ?, ?)').run(d, v.codice, v.anno_rif, v.debito_cent, v.credito_cent); registra(db, 'versamento', v); })(); return c.json({ ok: true });
  });
  app.post('/api/conferme', async c => {
    const { anno, fatture, note_credito } = await c.req.json<any>(); if (![anno, fatture, note_credito].every(n => Number.isInteger(n) && n >= 0)) throw new Error('Conteggi non validi.');
    const x = impostazione<Record<string, any>>(db, 'conferme', {}); x[anno] = { ...x[anno], fatture, note_credito }; db.transaction(() => { imposta(db, 'conferme', x); registra(db, 'conferma', { anno, fatture, note_credito }); })(); return c.json({ ok: true });
  });
  app.post('/api/promemoria', async c => {
    const b = await c.req.json<any>(), titolo = String(b.titolo ?? '').trim(), nota = String(b.nota ?? '').trim() || null, data = b.data ? dataIso(String(b.data)) : null, link = String(b.link ?? '').trim() || null;
    if (!titolo || titolo.length > 150 || (nota?.length ?? 0) > 1000) throw new Error('Scrivi un titolo, massimo 150 caratteri.'); if (link && (!/^https?:\/\//i.test(link) || !URL.canParse(link))) throw new Error('Il link deve iniziare con https://');
    if (b.id) { if (!db.prepare('UPDATE promemoria SET titolo = ?, nota = ?, data = ?, link = ? WHERE id = ?').run(titolo, nota, data, link, +b.id).changes) throw new Error('Promemoria non trovato.'); } else db.prepare('INSERT INTO promemoria (titolo, nota, data, link) VALUES (?, ?, ?, ?)').run(titolo, nota, data, link);
    registra(db, 'promemoria', { id: b.id ?? null, titolo, data }); return c.json({ ok: true });
  });
  app.post('/api/promemoria/fatto', async c => { const { id, fatto } = await c.req.json<any>(); if (!db.prepare('UPDATE promemoria SET fatto_il = ? WHERE id = ?').run(fatto ? oggi() : null, +id).changes) throw new Error('Promemoria non trovato.'); return c.json({ ok: true }); });
  app.post('/api/promemoria/elimina', async c => { const { id } = await c.req.json<any>(), p = db.prepare('SELECT * FROM promemoria WHERE id = ?').get(+id); if (!p) throw new Error('Promemoria non trovato.'); db.prepare('DELETE FROM promemoria WHERE id = ?').run(+id); registra(db, 'promemoria_eliminato', p); return c.json({ ok: true }); });
  app.post('/api/attivita/non-prevista', async c => { const { id } = await c.req.json<{ id: string }>(); if (!/^[a-z0-9_]+-[\dT-]+$/.test(id)) throw new Error('Attività non valida.'); imposta(db, `non_previsto:${id}`, oggi()); registra(db, 'non_previsto', { id }); return c.json({ ok: true }); });
  const mia = () => { const a = impostazione<any>(db, 'anagrafica', {}); return [a.piva, a.cf] as [string | undefined, string | undefined]; };
  /** Sempre come file da scaricare: un allegato non deve mai aprirsi come pagina del gestionale. */
  const scarica = (c: any, d: { nome: string; dati: Buffer }) => c.body(new Uint8Array(d.dati), 200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(d.nome)}` });
  const file = async (c: any) => { const b = await c.req.parseBody(), f = b.file; if (!(f instanceof File) || !f.size) throw new Error('Manca il file.'); return { b, nome: f.name.normalize('NFC').replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(-120), dati: Buffer.from(await f.arrayBuffer()) }; };
  app.post('/api/allegati', async c => { const { b, nome, dati } = await file(c); return c.json({ id: all.aggiungi(b.preventivo, nome, dati) }); });
  app.post('/api/allegati/elimina', async c => { all.elimina((await c.req.json<any>()).id); return c.json({ ok: true }); });
  app.get('/api/allegati/:id', c => { const d = all.leggi(c.req.param('id')); return d ? scarica(c, d) : c.json({ errore: 'Allegato non trovato' }, 404); });
  app.post('/api/importa/anteprima', async c => { const { nome, dati } = await file(c), l = leggi(nome, dati, ...mia()); return c.json({ lettura: l, confronto: confronta(db, l), tipi: TIPI }); });
  app.post('/api/importa', async c => {
    const { b, nome, dati } = await file(c), l = leggi(nome, dati, ...mia()), tipo = String(b.tipo ?? 'altro'), anno = b.anno ? Number(b.anno) : null; if (!TIPI.includes(tipo)) throw new Error('Tipo non valido.'); if (anno !== null && !Number.isInteger(anno)) throw new Error('Anno non valido.');
    if (l.tipo === 'altro' && tipo !== 'altro' && !anno) throw new Error('Indicare l’anno del documento.');
    return c.json(salva(db, doc, nome, dati, l, { tipo, anno, storna: b.storna ? JSON.parse(String(b.storna)) : undefined }));
  });
  app.get('/api/documenti/:id', c => { const d = doc.leggi(Number(c.req.param('id'))); if (!d) return c.json({ errore: 'Documento non trovato' }, 404); return scarica(c, d); });
  app.get('/api/esporta/:nome', c => {
    const m = /^(tutto|\d{4})\.(xlsx|zip)$/.exec(c.req.param('nome')); if (!m) return c.json({ errore: 'Esportazione non trovata' }, 404);
    const anno = m[1] === 'tutto' ? null : +m[1]!, zip = m[2] === 'zip', b = zip ? pacchetto(db, doc, anno, all) : foglio(db, anno); registra(db, 'esporta', { nome: m[0] });
    return c.body(new Uint8Array(b), 200, { 'Content-Type': zip ? 'application/zip' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="partita-iva-${m[0]}"` });
  });
  app.get('/api/calendario.ics', c => {
    const r = calcola(db), ev = daScaricare(db, anni(), oggi()).filter(a => !a.fatto && a.entro >= oggi()).map(a => ({ id: a.id, data: a.entro, titolo: `Scaricare: ${a.titolo}`, nota: `${a.dove}. ${a.passi}` }));
    for (const x of Object.values(r.anni) as any[]) for (const s of x.scadenze) if (!s.passata) ev.push({ id: `${s.codice ?? 'dich'}-${s.anno_rif}-${s.data}`, data: s.data, titolo: spiega(s).titolo, nota: `${spiega(s).cos} Importo nel gestionale.`.trim() });
    for (const p of db.prepare('SELECT id, titolo, data FROM promemoria WHERE fatto_il IS NULL AND data >= ?').all(oggi()) as { id: number; titolo: string; data: string }[]) ev.push({ id: `promemoria-${p.id}`, data: p.data, titolo: p.titolo, nota: 'Dettagli nel gestionale.' });
    return c.body(ics(ev), 200, { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="scadenze.ics"' });
  });
  app.all('/api/*', c => c.json({ errore: 'Non trovato' }, 404));
  if (o.web) { app.use('*', serveStatic({ root: o.web })); app.get('/assets/*', c => c.notFound()); app.get('*', serveStatic({ root: o.web, path: 'index.html' })); }
  return app;
}
