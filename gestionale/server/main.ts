import { serve } from '@hono/node-server';
import { join } from 'node:path';
import { ARCHIVIO } from './config.ts';
import { apri } from './db.ts';
import { Documenti } from './documenti.ts';
import { crea } from './app.ts';
import { Pec } from './pec.ts';
import { backup } from './backup.ts';
import { oggi } from './calcolo.ts';

const porta = Number(process.env.PORTA ?? 4170), origine = process.env.ORIGINE ?? `http://localhost:${porta}`, indirizzo = process.env.INDIRIZZO ?? '127.0.0.1';
if (!origine.startsWith('https:') && new URL(origine).hostname !== 'localhost') throw new Error('Fuori da localhost serve HTTPS: impostare ORIGINE=https://...');
const db = apri(ARCHIVIO);
if (!db.prepare('SELECT 1 FROM utente').get()) console.log('Nessuna password impostata: eseguire node server/password.ts');
const copia = () => { try { backup(db, ARCHIVIO, oggi()); } catch (e) { console.error('Backup non riuscito:', (e as Error).message); } };
copia(); setInterval(copia, 3600e3).unref();
const doc = new Documenti(ARCHIVIO, db), pec = new Pec(db, doc);
setInterval(() => { if (pec.attende()) pec.controlla().catch(e => console.error('PEC:', (e as Error).message)); }, 2 * 60e3).unref();
serve({ fetch: crea(db, doc, { origine, pec, web: join(import.meta.dirname, '../web/dist') }).fetch, port: porta, hostname: indirizzo }, () => console.log(`Gestionale su ${origine}`));
