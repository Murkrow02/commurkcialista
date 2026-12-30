import { join, resolve } from 'node:path';

/** Cartella con database e documenti: sempre fuori dal codice. Non è cifrata, per scelta del titolare: la proteggono i permessi e il server. */
export const ARCHIVIO = resolve(process.env.ARCHIVIO ?? join(import.meta.dirname, '../../archivio'));
