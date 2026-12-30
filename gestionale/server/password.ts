import { ARCHIVIO } from './config.ts';
import { apri } from './db.ts';
import { impostaPassword } from './accesso.ts';
// Uso: node server/password.ts   La password si scrive nel terminale e non viene mostrata.
if (!process.stdin.isTTY) throw new Error('Va eseguito in un terminale.');
const chiedi = (t: string) => new Promise<string>(ok => { process.stdout.write(t); process.stdin.setRawMode(true).resume().setEncoding('utf8'); let s = ''; const f = (d: string) => { for (const c of d) { if (c === '\r' || c === '\n') { process.stdin.off('data', f).setRawMode(false).pause(); process.stdout.write('\n'); return ok(s); } if (c === '\u0003') process.exit(130); s = c === '\u007f' ? s.slice(0, -1) : s + c; } }; process.stdin.on('data', f); });
const a = await chiedi('Nuova password (almeno 12 caratteri): '), b = await chiedi('Ripeti: ');
if (a !== b) { console.error('Le password non coincidono.'); process.exit(1); }
await impostaPassword(apri(ARCHIVIO), a); console.log('Password impostata.');
