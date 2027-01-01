import { randomUUID } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { XMLParser } from 'fast-xml-parser';
import { ImapFlow } from 'imapflow';
import { simpleParser, type Attachment } from 'mailparser';
import nodemailer from 'nodemailer';
import type { Db } from './db.ts';
import { imposta, impostazione, registra } from './db.ts';
import type { Documenti } from './documenti.ts';
import { conFraseMc, datiCopia, oggettoCopia, pdfCopia } from './copia.ts';

/** Le credenziali stanno fuori dall'archivio: non finiscono nei backup, nelle esportazioni o nelle copie della cartella. */
export const FILE_PEC = resolve(process.env.FILE_PEC ?? join(process.env.HOME ?? '/', '.config/commurkcialista/pec.json'));
export type Conto = { indirizzo: string; password: string };
export type Lettera = { from: string; to: string; subject: string; text: string; messageId: string; attachments: { filename: string; content: Buffer; contentType: string }[] };
export type Rete = { verifica(c: Conto): Promise<void>; spedisci(c: Conto, l: Lettera): Promise<void>; leggi(c: Conto, dal: Date, nuovo: (id: string) => boolean): AsyncIterable<{ id: string; dati: Buffer }> };

const PRIMO = 'sdi01@pec.fatturapa.it', SDI = /^sdi\d+@pec\.fatturapa\.it$/i, GIORNO = 864e5;
/** Aruba. Certificati sempre controllati: `rejectUnauthorized` resta quello predefinito. */
const posta = (c: Conto) => nodemailer.createTransport({ host: 'smtps.pec.aruba.it', port: 465, secure: true, auth: { user: c.indirizzo, pass: c.password }, connectionTimeout: 20e3, greetingTimeout: 20e3, socketTimeout: 60e3 });
const imap = (c: Conto) => { const i = new ImapFlow({ host: 'imaps.pec.aruba.it', port: 993, secure: true, auth: { user: c.indirizzo, pass: c.password }, logger: false, connectionTimeout: 20e3, greetingTimeout: 20e3, socketTimeout: 60e3 }); i.on('error', () => { /* l'errore arriva già dalla chiamata in corso */ }); return i; };
export const aruba: Rete = {
  async verifica(c) { const p = posta(c); try { await p.verify(); } finally { p.close(); } const i = imap(c); await i.connect(); await i.logout(); },
  async spedisci(c, l) { const p = posta(c); try { await p.sendMail(l); } finally { p.close(); } },
  async *leggi(c, dal, nuovo) {
    const i = imap(c); await i.connect();
    try {
      const l = await i.getMailboxLock('INBOX', { readOnly: true });
      try { const v = String(i.mailbox && i.mailbox.uidValidity), uid = await i.search({ since: dal }, { uid: true }) || []; for (const u of uid) { const id = `${v}/${u}`; if (!nuovo(id)) continue; const m = await i.fetchOne(String(u), { source: { maxLength: 35 * 1024 * 1024 } }, { uid: true }); if (m && m.source) yield { id, dati: m.source }; } } finally { l.release(); }
    } finally { await i.logout().catch(() => i.close()); }
  },
};
/** L'invio è fallito di sicuro prima che il gestore prendesse in carico il messaggio? Nel dubbio la risposta è no. */
const maiPartito = (e: any) => ['EAUTH', 'EDNS', 'ETLS', 'EENVELOPE', 'EMESSAGE'].includes(e?.code) || e?.command === 'CONN' || (Number.isInteger(e?.responseCode) && e.responseCode >= 400);
const chiaro = (e: any) => new Error(e?.code === 'EAUTH' || e?.authenticationFailed ? 'La casella PEC rifiuta indirizzo o password. Con la verifica in due passaggi serve la password per programmi di posta.' : 'Non riesco a collegarmi alla PEC. Riprova tra poco.');

export type Messaggio = { ricevuta: string | null; riferimento: string | null; certificata: boolean; mittente: string; testo: string; allegati: { nome: string; dati: Buffer }[] };
/** Il messaggio dentro la busta va tenuto intero, altrimenti si perde chi l'ha scritto davvero. */
const INTERO = { skipImageLinks: true, ignoreEmbedded: true };
/** Apre la busta del gestore PEC e il messaggio originale al suo interno. Valgono solo le intestazioni della busta esterna, scritte dal gestore. */
export async function apriBusta(dati: Buffer): Promise<Messaggio> {
  const m = await simpleParser(dati, INTERO), h = (k: string) => { const v = m.headers.get(k); return typeof v === 'string' ? v.trim().toLowerCase() : null; }, rif = m.headers.get('x-riferimento-message-id');
  const eml = (a: Attachment) => a.contentType === 'message/rfc822' || /\.eml$/i.test(a.filename ?? ''), busta = m.attachments.find(eml), certificata = h('x-trasporto') === 'posta-certificata';
  const d = busta && certificata ? await simpleParser(busta.content, INTERO) : null;
  return { ricevuta: h('x-ricevuta'), riferimento: typeof rif === 'string' ? `<${rif.trim().replace(/^<|>$/g, '')}>` : null, certificata, mittente: (d ?? m).from?.value[0]?.address?.toLowerCase() ?? '', testo: d?.text ?? m.text ?? '', allegati: [...m.attachments.filter(a => a !== busta), ...(d?.attachments ?? [])].map(a => ({ nome: a.filename ?? '', dati: a.content })) };
}
export type Ricevuta = { tipo: 'RC' | 'NS' | 'MC'; file: string; sdi: string; errori: { codice: string; descrizione: string; suggerimento: string | null }[] };
export function leggiRicevuta(xml: string): Ricevuta | null {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) return null;
  let x: any; try { x = new XMLParser({ removeNSPrefix: true, parseTagValue: false, ignoreAttributes: true, isArray: n => n === 'Errore' }).parse(xml); } catch { return null; }
  const nomi = { RicevutaConsegna: 'RC', RicevutaScarto: 'NS', NotificaScarto: 'NS', RicevutaImpossibilitaRecapito: 'MC', NotificaMancataConsegna: 'MC' } as const;
  for (const [k, tipo] of Object.entries(nomi)) { const r = x[k]; if (!r?.NomeFile || !/^\d+$/.test(String(r.IdentificativoSdI ?? ''))) continue; return { tipo, file: String(r.NomeFile).trim(), sdi: String(r.IdentificativoSdI), errori: (r.ListaErrori?.Errore ?? []).map((e: any) => ({ codice: String(e.Codice), descrizione: String(e.Descrizione ?? ''), suggerimento: e.Suggerimento ? String(e.Suggerimento) : null })) }; }
  return null;
}

type Invio = { id: number; tipo: 'prova' | 'fattura' | 'copia'; fattura_id: string | null; file: string | null; destinatario: string; message_id: string; stato: string; creato_il: string };
/** Stati: in_corso, spedita, accettata, consegnata (al Sistema di Interscambio) e poi recapitata, non_recapitata o scartata. Oppure errore (mai partita) e incerta (forse partita).
 * Una copia di cortesia ha anche in_attesa (parte dopo l'esito) e annullata; verso una email normale finisce ad accettata, perché la consegna non è certificata. */
const FINITI = ['errore', 'scartata'], IN_VOLO = ['in_corso', 'incerta', 'spedita', 'accettata', 'consegnata'];
export class Pec {
  readonly db: Db; readonly doc: Documenti; readonly rete: Rete; readonly file: string; private lettura: Promise<number> | null = null; private guasto: string | null = null; private letta: string | null = null;
  constructor(db: Db, doc: Documenti, o: { rete?: Rete; file?: string } = {}) {
    this.db = db; this.doc = doc; this.rete = o.rete ?? aruba; this.file = o.file ?? FILE_PEC;
    db.prepare(`UPDATE invii SET stato = 'incerta' WHERE stato = 'in_corso'`).run(); // spento durante un invio: non si sa se è partito
  }
  /** Un archivio di prova non legge, non scrive e non cancella mai le credenziali: una fattura inventata non deve poter partire. */
  private diProva() { return impostazione(this.db, 'demo', false); }
  private vera() { if (this.diProva()) throw new Error('Questo è un archivio di prova: la PEC qui non si collega.'); }
  private conto(): Conto | null { return !this.diProva() && existsSync(this.file) ? JSON.parse(readFileSync(this.file, 'utf8')) as Conto : null; }
  private serve(): Conto { this.vera(); const c = this.conto(); if (!c) throw new Error('Collega prima la PEC, in Impostazioni.'); return c; }
  stato() { return { indirizzo: this.conto()?.indirizzo ?? null, sdi: impostazione<string | null>(this.db, 'pec_sdi', null), letta: this.letta, guasto: this.guasto, prove: this.db.prepare(`SELECT id, destinatario, stato, creato_il FROM invii WHERE tipo = 'prova' ORDER BY id DESC LIMIT 1`).all() }; }
  invii() { return (this.db.prepare(`SELECT id, fattura_id, file, stato, creato_il, dettaglio FROM invii WHERE tipo = 'fattura' ORDER BY id DESC`).all() as any[]).map(x => ({ ...x, dettaglio: JSON.parse(x.dettaglio) })); }
  copie() { return this.db.prepare(`SELECT id, fattura_id, destinatario, stato, creato_il FROM invii WHERE tipo = 'copia' AND stato <> 'annullata' ORDER BY id DESC`).all(); }
  async collega(indirizzo: unknown, password: unknown) {
    this.vera();
    const c = { indirizzo: String(indirizzo ?? '').trim().toLowerCase(), password: String(password ?? '') }; if (!/^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/.test(c.indirizzo) || !c.password || c.password.length > 500) throw new Error('Scrivi indirizzo PEC e password.');
    const prima = this.conto(); if (prima && prima.indirizzo !== c.indirizzo && this.aperti()) throw new Error('C’è un invio in corso: aspetta la ricevuta prima di cambiare casella.');
    try { await this.rete.verifica(c); } catch (e) { throw chiaro(e); }
    mkdirSync(dirname(this.file), { recursive: true, mode: 0o700 }); writeFileSync(this.file + '.tmp', JSON.stringify(c), { mode: 0o600 }); chmodSync(this.file + '.tmp', 0o600); renameSync(this.file + '.tmp', this.file); this.guasto = null;
    if (prima?.indirizzo !== c.indirizzo) imposta(this.db, 'pec_sdi', null); registra(this.db, 'pec_collegata', { indirizzo: c.indirizzo });
  }
  scollega() { this.vera(); if (this.aperti()) throw new Error('C’è un invio in corso: aspetta la ricevuta.'); rmSync(this.file, { force: true }); registra(this.db, 'pec_scollegata', {}); }
  private aperti() { return (this.db.prepare(`SELECT count(*) n FROM invii WHERE tipo = 'fattura' AND stato IN (${IN_VOLO.map(() => '?')})`).get(...IN_VOLO) as { n: number }).n; }
  /** Un invio non finito blocca ogni altra operazione sulla stessa fattura. */
  libera(fattura: string) { const x = this.db.prepare(`SELECT stato FROM invii WHERE tipo = 'fattura' AND fattura_id = ? ORDER BY id DESC LIMIT 1`).get(fattura) as { stato: string } | undefined; if (x && !FINITI.includes(x.stato)) throw new Error('Questa fattura è già stata inviata via PEC: aspetta la ricevuta.'); }
  private scrivi(c: Conto, tipo: Invio['tipo'], fattura: string | null, file: string | null, a: string, stato = 'in_corso', dettaglio: object = {}) {
    const messageId = `<${randomUUID()}@${c.indirizzo.split('@')[1]}>`; return { messageId, id: Number(this.db.prepare(`INSERT INTO invii (tipo, fattura_id, file, destinatario, message_id, stato, creato_il, dettaglio) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(tipo, fattura, file, a, messageId, stato, new Date().toISOString(), JSON.stringify(dettaglio)).lastInsertRowid) };
  }
  /** Spedisce un invio già scritto come "in_corso". */
  private async manda(c: Conto, { id, messageId }: { id: number; messageId: string }, tipo: Invio['tipo'], fattura: string | null, file: string | null, l: Omit<Lettera, 'from' | 'messageId'>) {
    const segna = (s: string) => this.db.prepare(`UPDATE invii SET stato = ? WHERE id = ? AND stato = 'in_corso'`).run(s, id);
    try { await this.rete.spedisci(c, { ...l, from: c.indirizzo, messageId }); segna('spedita'); registra(this.db, 'pec_inviata', { id, tipo, fattura, file, a: l.to }); }
    catch (e) { const no = maiPartito(e); segna(no ? 'errore' : 'incerta'); registra(this.db, 'pec_errore', { id, fattura, codice: (e as any)?.code ?? null, risposta: (e as any)?.responseCode ?? null }); throw no ? chiaro(e) : new Error('Collegamento caduto durante l’invio: non so se è partito. Non rinviare: controllo io le ricevute.'); }
  }
  /** Un solo indirizzo, senza virgole, spazi o a capo: niente destinatari o intestazioni in più. */
  private indirizzo(a: unknown) { const to = String(a ?? '').trim(); if (to.length > 254 || !/^[^\s@<>,;:"()\\]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(to) || /fatturapa\.it$/i.test(to)) throw new Error('Scrivi un indirizzo email valido.'); return to; }
  async prova(a: unknown) {
    const to = this.indirizzo(a), c = this.serve();
    await this.manda(c, this.scrivi(c, 'prova', null, null, to), 'prova', null, null, { to, subject: 'Prova di invio dal gestionale', text: 'Questo è un messaggio di prova: la PEC è collegata correttamente. Non serve rispondere.', attachments: [] });
  }
  async invia(fattura: string, oggi: string, copia?: unknown) {
    const c = this.serve(), f = this.db.prepare(`SELECT f.data, f.documento_id FROM fatture f WHERE f.id = ? AND f.stato = 'da_inviare'`).get(fattura) as { data: string; documento_id: number } | undefined; if (!f) throw new Error('La fattura non è in attesa di invio.');
    this.libera(fattura); if (Date.parse(oggi) - Date.parse(f.data) > 12 * GIORNO) throw new Error('La data della fattura è più vecchia di 12 giorni: eliminala e ricreala con la data di oggi.');
    const sdi = impostazione<string | null>(this.db, 'pec_sdi', null); if (!sdi && this.aperti()) throw new Error('Aspetta la prima risposta dell’Agenzia: indica l’indirizzo da usare per le fatture successive.');
    const d = this.doc.leggi(f.documento_id)!; if (this.db.prepare(`SELECT 1 FROM invii WHERE file = ? AND stato <> 'errore'`).get(d.nome)) throw new Error('Questo file è già stato inviato: elimina la bozza e ricreala.');
    const k = copia ? this.leggiCopia(fattura, copia) : null; imposta(this.db, 'copia_cliente', !!k);
    const x = this.db.transaction(() => { const x = this.scrivi(c, 'fattura', fattura, d.nome, sdi ?? PRIMO); if (k) this.scrivi(c, 'copia', fattura, null, k.a, 'in_attesa', { testo: k.testo, invio: x.id }); return x; })();
    await this.manda(c, x, 'fattura', fattura, d.nome, { to: sdi ?? PRIMO, subject: d.nome, text: 'Invio fattura elettronica.', attachments: [{ filename: d.nome, content: d.dati, contentType: 'application/xml' }] });
  }
  private leggiCopia(fattura: string, x: any) {
    const a = this.indirizzo(x?.a), testo = String(x?.testo ?? '').replace(/\r\n?/g, '\n').trim(); if (!testo || testo.length > 5000) throw new Error('Scrivi il testo per il cliente, massimo 5000 caratteri.'); datiCopia(this.db, this.doc, fattura);
    this.db.prepare('UPDATE clienti SET email = ? WHERE id = (SELECT cliente_id FROM fatture WHERE id = ?)').run(a, fattura); return { a, testo };
  }
  /** Copia di una fattura già emessa, chiesta adesso. Per rimandarla serve `ripeti`: un doppio clic non ne spedisce due. */
  async mandaCopia(fattura: string, x: any) {
    const c = this.serve(), f = this.db.prepare('SELECT stato FROM fatture WHERE id = ?').get(fattura) as { stato: string } | undefined; if (f?.stato !== 'emessa') throw new Error('La copia si manda quando la fattura è emessa.');
    const u = this.db.prepare(`SELECT stato FROM invii WHERE tipo = 'copia' AND fattura_id = ? AND stato <> 'annullata' ORDER BY id DESC LIMIT 1`).get(fattura) as { stato: string } | undefined; if (u && ['in_attesa', 'in_corso'].includes(u.stato)) throw new Error('La copia sta già partendo.'); if (u && u.stato !== 'errore' && !x?.ripeti) throw new Error('Questa copia l’hai già mandata.');
    const k = this.leggiCopia(fattura, x); await this.partiCopia(c, this.scrivi(c, 'copia', fattura, null, k.a, 'in_corso', { testo: k.testo }), fattura, k.a, k.testo);
  }
  private async partiCopia(c: Conto, i: { id: number; messageId: string }, fattura: string, a: string, testo: string) {
    let l: Omit<Lettera, 'from' | 'messageId'>; try { const d = datiCopia(this.db, this.doc, fattura); l = { to: a, subject: oggettoCopia(d), text: d.mc ? conFraseMc(testo) : testo, attachments: [{ filename: d.file, content: await pdfCopia(d), contentType: 'application/pdf' }] }; }
    catch (e) { this.db.prepare(`UPDATE invii SET stato = 'errore' WHERE id = ?`).run(i.id); registra(this.db, 'copia_non_creata', { id: i.id, fattura }); throw e; }
    await this.manda(c, i, 'copia', fattura, null, l);
  }
  /** Fa partire le copie chieste insieme all'invio, solo dopo l'esito dell'Agenzia. Il passaggio a "in_corso" avviene una volta sola: rileggere la posta o riavviare non ne manda un'altra. */
  private async copieDovute() {
    const c = this.conto(); if (!c) return;
    for (const x of this.db.prepare(`SELECT * FROM invii WHERE tipo = 'copia' AND stato = 'in_attesa' ORDER BY id`).all() as (Invio & { dettaglio: string })[]) {
      const d = JSON.parse(x.dettaglio) as { testo: string; invio: number }, s = (this.db.prepare('SELECT stato FROM invii WHERE id = ?').get(d.invio) as { stato: string }).stato, cambia = (a: string) => this.db.prepare(`UPDATE invii SET stato = ?, creato_il = ? WHERE id = ? AND stato = 'in_attesa'`).run(a, new Date().toISOString(), x.id).changes;
      if (FINITI.includes(s)) cambia('annullata'); else if (['recapitata', 'non_recapitata'].includes(s) && cambia('in_corso')) await this.partiCopia(c, { id: x.id, messageId: x.message_id }, x.fattura_id!, x.destinatario, d.testo).catch(() => { /* stato già scritto: la fattura resta emessa e la copia si rimanda a mano */ });
    }
  }
  /** Solo per invii incerti, dopo aver letto la posta senza trovare traccia per almeno un'ora. */
  async nonPartita(fattura: string) {
    await this.controlla(); const x = this.db.prepare(`SELECT id, stato, creato_il FROM invii WHERE tipo = 'fattura' AND fattura_id = ? ORDER BY id DESC LIMIT 1`).get(fattura) as Invio | undefined; if (x?.stato !== 'incerta') throw new Error('Stato aggiornato: ora si sa com’è andata.');
    if (Date.now() - Date.parse(x.creato_il) < 3600e3) throw new Error('Troppo presto per dirlo: riprova un’ora dopo l’invio.'); this.db.prepare(`UPDATE invii SET stato = 'errore' WHERE id = ?`).run(x.id); registra(this.db, 'pec_non_partita', { id: x.id, fattura });
  }
  /** Legge la posta in arrivo e aggiorna gli invii. Non segna i messaggi come letti e non ne cancella. */
  controlla(): Promise<number> { return this.lettura ??= this.leggiPosta().finally(() => this.copieDovute()).finally(() => { this.lettura = null; }); }
  /** Va controllata da sola? Sì finché una fattura aspetta l'esito, per un mese, o una prova o una copia aspetta la ricevuta di Aruba, per un'ora. La consegna di una copia non si aspetta. */
  attende() { const o = Date.now(), f = this.db.prepare(`SELECT 1 FROM invii WHERE (tipo = 'fattura' AND stato IN ('incerta','spedita','accettata','consegnata') AND creato_il > ?) OR (tipo IN ('prova','copia') AND stato IN ('incerta','spedita') AND creato_il > ?) OR (tipo = 'copia' AND stato = 'in_attesa' AND creato_il > ?)`), mese = new Date(o - 31 * GIORNO).toISOString(); return !!this.conto() && !!f.get(mese, new Date(o - 3600e3).toISOString(), mese); }
  private async leggiPosta() {
    const c = this.serve(), primo = this.db.prepare(`SELECT min(creato_il) d FROM invii WHERE (tipo <> 'copia' AND stato IN ('incerta','spedita','accettata','consegnata')) OR (tipo = 'copia' AND stato IN ('incerta','spedita','accettata') AND creato_il > ?)`).get(new Date(Date.now() - 3 * GIORNO).toISOString()) as { d: string | null }, visto = this.db.prepare('SELECT 1 FROM pec_visti WHERE id = ?'); let n = 0; if (!primo.d) { this.letta = new Date().toISOString(); return 0; }
    try {
      for await (const m of this.rete.leggi(c, new Date(Date.parse(primo.d) - GIORNO), id => !visto.get(`${c.indirizzo}/${id}`))) {
        const b = await apriBusta(m.dati).catch(() => null); this.db.transaction(() => { if (b && this.applica(b)) n++; this.db.prepare('INSERT OR IGNORE INTO pec_visti VALUES (?)').run(`${c.indirizzo}/${m.id}`); })();
      }
      this.guasto = null; this.letta = new Date().toISOString(); return n;
    } catch (e) { this.guasto = chiaro(e).message; throw chiaro(e); }
  }
  private applica(b: Messaggio): boolean {
    if (b.ricevuta && b.riferimento) {
      const x = this.db.prepare('SELECT * FROM invii WHERE message_id = ?').get(b.riferimento) as Invio | undefined; if (!x) return false;
      const [da, a] = ({ accettazione: [['in_corso', 'incerta', 'spedita', 'errore'], 'accettata'], 'avvenuta-consegna': [['in_corso', 'incerta', 'spedita', 'accettata', 'errore'], 'consegnata'], 'non-accettazione': [['in_corso', 'incerta', 'spedita'], 'errore'], 'errore-consegna': [['in_corso', 'incerta', 'spedita', 'accettata'], 'errore'] } as Record<string, [string[], string]>)[b.ricevuta] ?? [[], ''];
      if (!da.includes(x.stato)) return false; this.db.prepare('UPDATE invii SET stato = ? WHERE id = ?').run(a, x.id); registra(this.db, 'pec_ricevuta', { id: x.id, fattura: x.fattura_id, ricevuta: b.ricevuta }); return true;
    }
    if (!b.certificata || !SDI.test(b.mittente)) return false; let fatto = false;
    for (const a of b.allegati) {
      if (!/_(RC|NS|MC)_[A-Z0-9]{1,3}\.xml$/i.test(a.nome)) continue; const r = leggiRicevuta(a.dati.toString('utf8')); if (!r) continue;
      const x = this.db.prepare(`SELECT * FROM invii WHERE tipo = 'fattura' AND file = ? ORDER BY id DESC LIMIT 1`).get(r.file) as Invio | undefined; if (!x || ['recapitata', 'scartata'].includes(x.stato) || (x.stato === 'non_recapitata' && r.tipo !== 'RC')) continue;
      const stato = { RC: 'recapitata', MC: 'non_recapitata', NS: 'scartata' }[r.tipo], d = this.doc.salva(a.nome, a.dati, 'ricevuta_sdi', { anno: x.fattura_id ? +x.fattura_id.slice(0, 4) : null });
      this.db.prepare('UPDATE invii SET stato = ?, dettaglio = ? WHERE id = ?').run(stato, JSON.stringify({ sdi: r.sdi, errori: r.errori, documento: d.id }), x.id);
      if (r.tipo !== 'NS') this.db.prepare(`UPDATE fatture SET stato = 'emessa', sdi = ? WHERE id = ?`).run(r.sdi, x.fattura_id); registra(this.db, 'sdi_ricevuta', { fattura: x.fattura_id, tipo: r.tipo, sdi: r.sdi, errori: r.errori.map(e => e.codice) }); fatto = true;
    }
    if (fatto && !impostazione(this.db, 'pec_sdi', null)) { const n = [...new Set((b.testo.match(/sdi\d+@pec\.fatturapa\.it/gi) ?? []).map(x => x.toLowerCase()))].filter(x => x !== PRIMO); imposta(this.db, 'pec_sdi', n.length === 1 ? n[0] : b.mittente); }
    return fatto;
  }
}
