import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { apri, imposta } from './db.ts';
import { impostaPassword } from './accesso.ts';
import { calcola, oggi } from './calcolo.ts';
import { daScaricare } from './calendario.ts';
import { salvaCliente } from './clienti.ts';
import { salvaConto } from './conti.ts';
import { Documenti } from './documenti.ts';
import { creaFattura } from './fattura.ts';
import { salvaPreventivo, salvaProgetto } from './progetti.ts';
import { salvaProfilo } from './profilo.ts';
// Uso: npm run demo   Crea un archivio di prova con dati inventati, per vedere il gestionale prima di usarlo davvero.
const dove = resolve(process.env.ARCHIVIO ?? join(import.meta.dirname, '../../archivio-demo'));
if (existsSync(dove)) throw new Error(`Esiste già: ${dove}. Per ricominciare elimina quella cartella.`);
const db = apri(dove), fine = +oggi().slice(0, 4), prima = fine - 1, PASSWORD = 'solo-per-prova';
/** Mesi contati dall'inizio dell'anno scorso: 1 è gennaio, 13 è gennaio di quest'anno. */
const mese = (n: number, giorno: number) => new Date(Date.UTC(prima, n - 1, giorno)).toISOString().slice(0, 10);
salvaProfilo(db, { nome: 'Mario', cognome: 'Rossi', cf: 'RSSMRA80A01H501U', piva: '12345678903', via: 'Via Inventata 1', cap: '00100', comune: 'Roma', provincia: 'RM', inizio_attivita: `${prima}-01-01`, ateco_2007: '620100', altra_previdenza: false, nuova_attivita: true });
salvaConto(db, { intestatario: 'Mario Rossi', iban: 'IT60X0542811101000000123456', banca: 'Banca di esempio' });
const clienti = ['Panificio Esempio srl', 'Studio Fittizio', 'Officina Inventata snc', 'Libreria Immaginaria', 'Palestra Finta ssd'].map((nome, i) => salvaCliente(db, { nome, piva: ['00000000018', '00000000026', '00000000034', '00000000042', '00000000059'][i], via: `Via di Prova ${i + 1}`, cap: '00100', comune: 'Roma', provincia: 'RM' }));
const progetti = ([['Sito del panificio', 'negozio', 'arancio', 0, 2], ['Prenotazioni online', 'calendario', 'azzurro', 1, 3], ['Magazzino officina', 'magazzino', 'grigio', 2, 5], ['Catalogo libreria', 'carta', 'viola', 3, 9], ['App della palestra', 'telefono', 'rosa', 4, 13], ['Statistiche vendite', 'grafico', 'blu', 0, 17]] as const)
  .map(([nome, icona, colore, c, m]) => salvaProgetto(db, { nome, icona, colore, cliente_id: clienti[c], inizio: mese(m, 1), url_produzione: `https://${nome.toLowerCase().replaceAll(' ', '-')}.example`, note: '## Accordi\n\n- Consegne ogni due settimane\n- Assistenza compresa per tre mesi' }));
const ore = (h: number) => h * 60, voce = (testo: string, h: number, fatta = false) => ({ testo, minuti: ore(h), fatta });
for (const [p, titolo, m, prezzo, voci] of [
  [0, 'Sito e negozio', 2, { fisso_cent: 420000 }, [{ testo: 'Catalogo dei prodotti', fatta: true }, { testo: 'Pagamenti con carta', fatta: true }, { testo: 'Ritiro in negozio', fatta: true }]],
  [1, 'Calendario e promemoria', 3, { tariffa_cent: 3000 }, [voce('Calendario condiviso', 80, true), voce('Promemoria via email', 40, true), voce('Pagina per i clienti', 60, true)]],
  [2, 'Gestione scorte', 5, { tariffa_cent: 3000 }, [voce('Carico e scarico', 90, true), voce('Etichette con codice a barre', 40, true), voce('Avviso scorta minima', 30, true)]],
  [2, 'Ordini ai fornitori', 15, { tariffa_cent: 3500 }, [voce('Ordine dalla scorta minima', 50, true), voce('Storico dei prezzi', 65)]],
  [3, 'Ricerca e prenotazione libri', 9, { fisso_cent: 560000 }, [{ testo: 'Ricerca per autore e titolo', fatta: true }, { testo: 'Prenotazione', fatta: true }, { testo: 'Avviso di arrivo', fatta: true }]],
  [4, 'Prima versione dell’app', 13, { tariffa_cent: 3500 }, [voce('Iscrizione ai corsi', 90, true), voce('Notifiche', 40, true), voce('Scheda di allenamento', 70, true), voce('Statistiche personali', 90)]],
  [5, 'Cruscotto delle vendite', 17, { tariffa_cent: 3500 }, [voce('Importazione degli incassi', 30, true), voce('Grafici per settimana', 50, true), voce('Esportazione', 45)]],
] as const) salvaPreventivo(db, { progetto_id: progetti[p], titolo, data: mese(m, 1), ...prezzo, voci: [...voci], testo: 'Preventivo di esempio, con dati inventati.' });

// mese dall'inizio, giorno, progetto, nome, importo, giorni per il pagamento
const f = db.prepare("INSERT INTO fatture (id, nome, tipo, data, cliente_id, descrizione, importo_cent, data_incasso, elettronica, bollo_virtuale, stato) VALUES (?, ?, 'fattura', ?, ?, ?, ?, ?, 1, 1, 'emessa')"), q = db.prepare('INSERT INTO fattura_progetti VALUES (?, ?, ?)'), quante: Record<string, number> = {};
for (const [m, g, p, nome, cent, attesa] of [
  [2, 20, 0, 'Acconto sito', 150000, 5], [4, 8, 1, 'Primo rilascio', 240000, 12], [5, 14, 0, 'Saldo sito', 270000, 9], [6, 18, 2, 'Carico e scarico', 270000, 20], [7, 22, 1, 'Pagina clienti', 300000, 14], [9, 16, 2, 'Etichette e avvisi', 210000, 11], [10, 9, 3, 'Acconto catalogo', 200000, 6], [11, 20, 3, 'Prenotazione libri', 180000, 15], [12, 5, 3, 'Saldo catalogo', 180000, 10],
  [14, 11, 4, 'Iscrizione ai corsi', 315000, 13], [15, 19, 2, 'Ordini ai fornitori', 175000, 18], [16, 10, 4, 'Notifiche', 140000, 8], [18, 12, 5, 'Importazione incassi', 105000, 9], [19, 17, 4, 'Scheda di allenamento', 245000, 16], [21, 15, 5, 'Grafici', 175000, 12], [22, 21, 2, 'Assistenza officina', 90000, 7], [23, 18, 4, 'Nuovi corsi', 140000, 14], [24, 11, 5, 'Report mensile', 70000, 30],
] as const) {
  const data = mese(m, g), incasso = new Date(+new Date(`${data}T00:00:00Z`) + attesa * 864e5).toISOString().slice(0, 10), anno = data.slice(0, 4); if (data > oggi()) break;
  const id = `${anno}/${quante[anno] = (quante[anno] ?? 0) + 1}`, cliente = (db.prepare('SELECT cliente_id FROM progetti WHERE id = ?').get(progetti[p]) as { cliente_id: number }).cliente_id;
  f.run(id, nome, data, cliente, `Sviluppo software: ${nome.toLowerCase()}`, cent, incasso > oggi() ? null : incasso); q.run(id, progetti[p], cent);
}
creaFattura(db, new Documenti(dove, db), { cliente_id: clienti[2]!, nome: 'Storico dei prezzi', data: oggi(), righe: [{ descrizione: 'Storico dei prezzi dei fornitori', importo_cent: 60000 }, { descrizione: 'Formazione, una giornata', importo_cent: 25000 }], giorni_pagamento: 30, progetti: [{ progetto_id: progetti[2]!, importo_cent: 85000 }] }, oggi(), true);
for (const [titolo, giorni, nota] of [['Rinnova il dominio del panificio', 12, 'Costa circa 12 € l’anno.'], ['Chiama la palestra per la nuova versione', 25, null], ['Rivedi le tariffe', 45, 'Ferme da un anno.']] as const) db.prepare('INSERT INTO promemoria (titolo, nota, data) VALUES (?, ?, ?)').run(titolo, nota, new Date(Date.now() + giorni * 864e5).toISOString().slice(0, 10));
imposta(db, 'demo', true); // blocca la PEC: vedi pec.ts
imposta(db, 'conferme', { [prima]: { fatture: quante[prima] ?? 0, note_credito: 0 } });
for (const x of daScaricare(db, [prima, fine], oggi())) if (x.dal <= oggi()) imposta(db, `non_previsto:${x.id}`, true);
for (const x of (calcola(db) as any).riconciliazione.righe) if (x.dovuto_cent > 0 && !x.versato_cent && x.scadenza && x.scadenza <= oggi()) db.prepare('INSERT INTO versamenti (data, codice, anno_rif, debito_cent) VALUES (?, ?, ?, ?)').run(x.scadenza, x.codice, x.anno_rif, x.dovuto_cent);
await impostaPassword(db, PASSWORD); db.close();
console.log(`Archivio di prova in ${dove}\nAvvio:    ARCHIVIO="${dove}" npm start\nPassword: ${PASSWORD}`);
