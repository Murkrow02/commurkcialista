import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { apri } from './db.ts';
import { impostaPassword } from './accesso.ts';
import { calcola, oggi } from './calcolo.ts';
import { salvaCliente } from './clienti.ts';
import { salvaConto } from './conti.ts';
import { salvaPreventivo, salvaProgetto } from './progetti.ts';
import { salvaProfilo } from './profilo.ts';
// Uso: npm run demo   Crea un archivio di prova con dati inventati, per vedere il gestionale prima di usarlo davvero.
const dove = resolve(process.env.ARCHIVIO ?? join(import.meta.dirname, '../../archivio-demo'));
if (existsSync(dove)) throw new Error(`Esiste già: ${dove}. Per ricominciare elimina quella cartella.`);
const db = apri(dove), fine = +oggi().slice(0, 4), prima = fine - 1, PASSWORD = 'solo-per-prova';
salvaProfilo(db, { nome: 'Mario', cognome: 'Rossi', cf: 'RSSMRA80A01H501U', piva: '12345678903', via: 'Via Inventata 1', cap: '00100', comune: 'Roma', provincia: 'RM', inizio_attivita: `${prima}-01-01`, ateco_2007: '620100', altra_previdenza: false, nuova_attivita: true });
salvaConto(db, { intestatario: 'Mario Rossi', iban: 'IT60X0542811101000000123456', banca: 'Banca di esempio' });
const clienti = [['Panificio Esempio srl', '00000000018'], ['Studio Fittizio', '00000000026'], ['Officina Inventata snc', '00000000034']].map(([nome, piva], i) => salvaCliente(db, { nome, piva, via: `Via di Prova ${i + 1}`, cap: '00100', comune: 'Roma', provincia: 'RM' }));
const progetti = [['Sito del panificio', 'negozio'], ['Prenotazioni online', 'calendario'], ['Magazzino officina', 'magazzino']].map(([nome, icona], i) => salvaProgetto(db, { nome, icona, cliente_id: clienti[i], inizio: `${prima}-02-01` }));
salvaPreventivo(db, { progetto_id: progetti[0], titolo: 'Sito e negozio', data: `${prima}-02-01`, fisso_cent: 900000, voci: [{ testo: 'Catalogo', fatta: true }, { testo: 'Pagamenti', fatta: true }] });
salvaPreventivo(db, { progetto_id: progetti[1], titolo: 'Calendario e promemoria', data: `${prima}-05-10`, tariffa_cent: 3000, voci: [{ testo: 'Calendario', minuti: 7200, fatta: true }, { testo: 'Promemoria via email', minuti: 3600 }, { testo: 'Esportazione', minuti: 1800 }] });
salvaPreventivo(db, { progetto_id: progetti[2], titolo: 'Gestione scorte', data: `${fine}-01-15`, tariffa_cent: 3500, voci: [{ testo: 'Carico e scarico', minuti: 9600, fatta: true }, { testo: 'Etichette', minuti: 2400 }] });
const f = db.prepare("INSERT INTO fatture (id, nome, tipo, data, cliente_id, descrizione, importo_cent, data_incasso, elettronica, bollo_virtuale, stato) VALUES (?, ?, 'fattura', ?, ?, ?, ?, ?, 1, 1, 'emessa')"), q = db.prepare('INSERT INTO fattura_progetti VALUES (?, ?, ?)');
const cent = [180000, 150000, 210000, 160000, 190000, 240000];
for (const a of [prima, fine]) { let n = 0; for (let m = 2; m <= 12; m += 2) {
  const data = `${a}-${String(m).padStart(2, '0')}-10`, i = m / 2 - 1; if (data > oggi()) break; const id = `${a}/${++n}`, incasso = `${data.slice(0, 8)}24`;
  f.run(id, ['Primo acconto', 'Sviluppo', 'Consegna', 'Assistenza', 'Nuove funzioni', 'Saldo'][i], data, clienti[i % 3], 'Sviluppo software', cent[i], incasso > oggi() ? null : incasso); q.run(id, progetti[i % 3], cent[i]); } }
for (const x of (calcola(db) as any).riconciliazione.righe) if (x.dovuto_cent > 0 && !x.versato_cent && x.scadenza && x.scadenza <= oggi()) db.prepare('INSERT INTO versamenti (data, codice, anno_rif, debito_cent) VALUES (?, ?, ?, ?)').run(x.scadenza, x.codice, x.anno_rif, x.dovuto_cent);
await impostaPassword(db, PASSWORD); db.close();
console.log(`Archivio di prova in ${dove}\nAvvio:    ARCHIVIO="${dove}" npm start\nPassword: ${PASSWORD}`);
