import type { Db } from './db.ts';
import { imposta, impostazione, registra } from './db.ts';
import { cfValido, pivaValida } from './clienti.ts';
import { dataIso } from './leggi.ts';
import { testo } from './fattura.ts';
import { oggi, parametri } from './calcolo.ts';
// @ts-ignore modulo JavaScript senza dichiarazioni di tipo
import { coefficiente } from '../../sistema/motore/anno.mjs';

const pulito = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim(), codice = (v: unknown) => String(v ?? '').replace(/\s/g, '').toUpperCase();
/** Il motore parte dal primo anno di attività e deve avere le regole di tutti gli anni: prima di questo non può calcolare. */
export const primoAnno = () => Math.min(...Object.keys(parametri).map(Number));
export function profilo(db: Db) {
  const a = impostazione<any>(db, 'anagrafica', {}), p = impostazione<any>(db, 'profilo', null);
  return { completo: !!p, primo_anno: primoAnno(), nome: a.nome ?? null, cognome: a.cognome ?? null, cf: a.cf ?? null, piva: a.piva ?? null, sede: a.sede ?? null, inizio_attivita: p?.inizio_attivita ?? null, ateco_2007: p?.ateco_2007 ?? null, ateco_2025: p?.ateco_2025 ?? null, altra_previdenza: p?.altra_previdenza ?? null, nuova_attivita: p?.nuova_attivita ?? null };
}
/** Dati del titolare e scelte fiscali da cui dipende ogni calcolo. Regime e cassa sono fissi: il motore non ne conosce altri. */
export function salvaProfilo(db: Db, b: any) {
  const nome = testo(pulito(b.nome), 60, 'il nome'), cognome = testo(pulito(b.cognome), 60, 'il cognome'), cf = codice(b.cf), piva = codice(b.piva).replace(/^IT(?=\d{11}$)/, ''), cap = codice(b.cap), provincia = codice(b.provincia);
  if (!cfValido(cf)) throw new Error('Codice fiscale sbagliato: ricontrollalo.'); if (!pivaValida(piva)) throw new Error('Partita IVA sbagliata: ricontrolla le 11 cifre.');
  const via = testo(pulito(b.via), 60, 'l’indirizzo'), comune = testo(pulito(b.comune), 60, 'il comune'); if (!/^\d{5}$/.test(cap)) throw new Error('Il CAP ha 5 cifre.'); if (!/^[A-Z]{2}$/.test(provincia)) throw new Error('La provincia ha 2 lettere, come RM.');
  const inizio = dataIso(String(b.inizio_attivita ?? '')), anno = +inizio.slice(0, 4), ateco = String(b.ateco_2007 ?? '').replace(/\D/g, ''); if (inizio > oggi()) throw new Error('La data di inizio è nel futuro.');
  if (anno < primoAnno()) throw new Error(`Ho le regole fiscali solo dal ${primoAnno()}: non so calcolare un’attività iniziata prima.`);
  if (ateco.length !== 6 || !coefficiente(ateco, parametri[anno])) throw new Error('Codice ATECO non riconosciuto: servono le 6 cifre della versione 2007.');
  if (typeof b.altra_previdenza !== 'boolean' || typeof b.nuova_attivita !== 'boolean') throw new Error('Rispondi a tutte e due le domande su contributi e aliquota.');
  const prima = impostazione<any>(db, 'profilo', null), dopo = { ...prima, inizio_attivita: inizio, ateco_2007: ateco, regime: 'RF19', cassa: 'gestione_separata', altra_previdenza: b.altra_previdenza, nuova_attivita: b.nuova_attivita };
  db.transaction(() => {
    imposta(db, 'anagrafica', { ...impostazione<any>(db, 'anagrafica', {}), nome, cognome, cf, piva, sede: { via, cap, comune, provincia } }); imposta(db, 'profilo', dopo); registra(db, 'profilo', { prima, dopo });
  })();
}
