import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from '@simplewebauthn/server';
import type { Db } from './db.ts';
import { imposta, impostazione } from './db.ts';

const N = 131072, ORE = 12;
const calcola = (p: string, sale: Buffer) => new Promise<Buffer>((ok, no) => scrypt(p.normalize('NFKC'), sale, 32, { N, r: 8, p: 1, maxmem: 256 * 1024 * 1024 }, (e, k) => e ? no(e) : ok(k)));
const sha = (t: string) => createHash('sha256').update(t).digest('hex');
export async function impostaPassword(db: Db, p: string) {
  if (p.length < 12) throw new Error('La password deve avere almeno 12 caratteri.');
  const s = randomBytes(16), v = `${s.toString('hex')}:${(await calcola(p, s)).toString('hex')}`;
  db.transaction(() => { db.prepare('INSERT INTO utente VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET password = excluded.password').run(v); db.prepare('DELETE FROM sessioni').run(); })();
}
export class Accesso {
  readonly db: Db; errori: number[] = []; inCorso = false;
  constructor(db: Db) { this.db = db; }
  async entra(p: string): Promise<{ token: string } | { attesa: true } | null> {
    const ora = Date.now(); this.errori = this.errori.filter(t => ora - t < 15 * 60e3);
    if (this.errori.length >= 8 || this.inCorso) return { attesa: true };
    this.inCorso = true;
    try {
      const u = this.db.prepare('SELECT password FROM utente').get() as { password: string } | undefined, [s, h] = (u?.password ?? `${'0'.repeat(32)}:${'0'.repeat(64)}`).split(':') as [string, string];
      const ok = timingSafeEqual(await calcola(p, Buffer.from(s, 'hex')), Buffer.from(h, 'hex'));
      if (!u || !ok) { this.errori.push(ora); return null; }
      this.errori = []; return { token: this.sessione() };
    } finally { this.inCorso = false; }
  }
  sessione() { const ora = Date.now(), t = randomBytes(32).toString('base64url'); this.db.prepare('DELETE FROM sessioni WHERE scade < ?').run(ora); this.db.prepare('INSERT INTO sessioni VALUES (?, ?)').run(sha(t), ora + ORE * 3600e3); return t; }
  valida(t?: string) { return !!t && !!this.db.prepare('SELECT 1 FROM sessioni WHERE hash = ? AND scade > ?').get(sha(t), Date.now()); }
  esci(t?: string) { if (t) this.db.prepare('DELETE FROM sessioni WHERE hash = ?').run(sha(t)); }
}

type Riga = { id: string; chiave: Buffer; contatore: number; trasporti: string };
/** Passkey: sfide usa e getta di 5 minuti, verifica dell'utente (impronta, volto o PIN) sempre obbligatoria. */
export class Passkey {
  readonly db: Db; readonly origine: string; readonly rp: string; sfide = new Map<string, { uso: string; scade: number }>();
  constructor(db: Db, origine: string) { this.db = db; this.origine = origine; this.rp = new URL(origine).hostname; }
  private ricorda(s: string, uso: string) { const ora = Date.now(); for (const [k, v] of this.sfide) if (v.scade < ora) this.sfide.delete(k); if (this.sfide.size >= 200) this.sfide.delete(this.sfide.keys().next().value!); this.sfide.set(s, { uso, scade: ora + 300e3 }); }
  private consuma(uso: string) { return (s: string) => { const v = this.sfide.get(s); this.sfide.delete(s); return !!v && v.uso === uso && v.scade > Date.now(); }; }
  private tutte() { return this.db.prepare('SELECT id, chiave, contatore, trasporti FROM passkey').all() as Riga[]; }
  async opzioniNuova() {
    let id = impostazione<string | null>(this.db, 'utente_passkey', null); if (!id) { id = randomBytes(32).toString('hex'); imposta(this.db, 'utente_passkey', id); }
    const o = await generateRegistrationOptions({ rpName: 'Partita IVA', rpID: this.rp, userName: 'titolare', userID: new Uint8Array(Buffer.from(id, 'hex')), excludeCredentials: this.tutte().map(p => ({ id: p.id, transports: JSON.parse(p.trasporti) })), authenticatorSelection: { residentKey: 'required', userVerification: 'required' } });
    this.ricorda(o.challenge, 'nuova'); return o;
  }
  async nuova(risposta: any, nome: string) {
    const v = await verifyRegistrationResponse({ response: risposta, expectedChallenge: this.consuma('nuova'), expectedOrigin: this.origine, expectedRPID: this.rp, requireUserVerification: true });
    if (!v.verified) throw new Error('Passkey non verificata.'); const c = v.registrationInfo.credential;
    this.db.prepare('INSERT INTO passkey VALUES (?, ?, ?, ?, ?, ?)').run(c.id, Buffer.from(c.publicKey), c.counter, JSON.stringify(c.transports ?? []), nome.slice(0, 60) || 'Passkey', new Date().toISOString());
  }
  async opzioniEntra() { const o = await generateAuthenticationOptions({ rpID: this.rp, userVerification: 'required' }); this.ricorda(o.challenge, 'entra'); return o; }
  async entra(risposta: any): Promise<boolean> {
    const p = this.db.prepare('SELECT id, chiave, contatore, trasporti FROM passkey WHERE id = ?').get(String(risposta?.id)) as Riga | undefined; if (!p) return false;
    try {
      const v = await verifyAuthenticationResponse({ response: risposta, expectedChallenge: this.consuma('entra'), expectedOrigin: this.origine, expectedRPID: this.rp, requireUserVerification: true, credential: { id: p.id, publicKey: new Uint8Array(p.chiave), counter: p.contatore, transports: JSON.parse(p.trasporti) } });
      if (v.verified) this.db.prepare('UPDATE passkey SET contatore = ? WHERE id = ?').run(v.authenticationInfo.newCounter, p.id); return v.verified;
    } catch { return false; }
  }
}
