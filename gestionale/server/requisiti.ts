import type { Db } from './db.ts';
import { imposta, impostazione, registra } from './db.ts';
import { calcola, oggi, parametri } from './calcolo.ts';
// @ts-ignore modulo JavaScript senza dichiarazioni di tipo
import { RISPOSTE, valutaRequisiti } from '../../sistema/motore/index.mjs';

export type Domanda = { codice: string; testo: string; aiuto: string; scelte: [string, string][] };
const NON_SO: [string, string] = ['non_so', 'Non lo so'], SI_NO: [string, string][] = [['no', 'No'], ['si', 'Sì'], NON_SO], intero = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, '.');
/** Le domande in parole semplici. Quali risposte escludono dal regime lo decide `sistema/motore/requisiti.mjs`; gli importi arrivano dai parametri dell'anno. */
function domande(anno: number, q: any): Domanda[] {
  const p = anno - 1, lavoro = intero(q.lavoro_dipendente_euro.valore), personale = intero(q.personale_euro.valore);
  return [
    { codice: 'lavoro', testo: `Nel ${p} hai avuto uno stipendio o una pensione?`, aiuto: 'Conta il reddito lordo della Certificazione Unica. Valgono anche collaborazioni e borse di studio tassate come lavoro dipendente.', scelte: [['no', 'No'], ['entro', `Sì, fino a ${lavoro} € lordi`], ['cessato', `Sì, di più, ma il lavoro è finito entro il 31 dicembre ${p}`], ['oltre', `Sì, più di ${lavoro} € lordi`], NON_SO] },
    { codice: 'datore', testo: `Nel ${p} hai lavorato soprattutto per un tuo datore di lavoro, o per uno degli ultimi due anni?`, aiuto: 'Vuol dire più di metà di quello che hai incassato con la partita IVA. Contano anche le aziende collegate a quel datore.', scelte: [['no', 'No'], ['eccezione', 'Sì, ma dopo il praticantato obbligatorio o con un contratto misto previsto dalla legge'], ['si', 'Sì'], NON_SO] },
    { codice: 'societa', testo: `Alla fine del ${p} eri socio di una società di persone, di uno studio associato o di un’impresa familiare?`, aiuto: 'Sono le snc, le sas e le società semplici che producono reddito d’impresa o di lavoro autonomo. Se hai ceduto la quota entro il 31 dicembre, rispondi No.', scelte: SI_NO },
    { codice: 'srl', testo: `Nel ${p} controllavi una srl che fa un lavoro collegato al tuo?`, aiuto: 'Conta anche il controllo tramite familiari o altre società. Una piccola quota senza controllo non conta.', scelte: SI_NO },
    { codice: 'personale', testo: `Nel ${p} hai speso più di ${personale} € lordi per dipendenti o collaboratori?`, aiuto: 'Non contano i professionisti con partita IVA che ti hanno fatto fattura.', scelte: SI_NO },
    { codice: 'residenza', testo: 'Dove hai la residenza fiscale?', aiuto: 'Di solito è il Paese dove vivi per più di metà dell’anno.', scelte: [['italia', 'In Italia'], ['ue', 'In un Paese UE, in Norvegia, Islanda o Liechtenstein, ma guadagno in Italia almeno il 75%'], ['altro', 'In un altro caso'], NON_SO] },
    { codice: 'regimi', testo: 'La tua attività usa un regime IVA speciale?', aiuto: 'Per esempio agricoltura, editoria, agenzie di viaggio, vendita di beni usati, tabacchi. Chi fa servizi o software di solito risponde No.', scelte: SI_NO },
    { codice: 'immobili', testo: 'Vendi soprattutto case, terreni edificabili o veicoli nuovi?', aiuto: 'Conta solo se è l’attività principale della partita IVA.', scelte: SI_NO },
  ];
}
type Salvate = { risposte: Record<string, string>; attesa: string[]; quando: string };
const salvate = (db: Db, anno: number): Partial<Salvate> => impostazione<Record<string, Salvate>>(db, 'requisiti', {})[anno] ?? {};
/** Controllo di inizio anno per l'anno in corso. Assente nel primo anno di attività: non c'è un anno prima da guardare. */
export function requisiti(db: Db, calcolo: any = calcola(db), data = oggi()) {
  const anno = +data.slice(0, 4), prima = anno - 1, profilo = impostazione<any>(db, 'profilo', null), precedente = calcolo.anni[prima]; if (!profilo || !precedente) return null;
  const s = salvate(db, anno), anni = [`${prima}-01-01`, `${prima}-12-31`], conferme = impostazione<Record<string, any>>(db, 'conferme', {})[prima];
  const conta = (tipo: string) => (db.prepare(`SELECT count(*) n FROM fatture WHERE stato = 'emessa' AND tipo = ? AND data BETWEEN ? AND ?`).get(tipo, ...anni) as { n: number }).n;
  const attesa = conferme?.incasso_entro_giorni != null ? [] : db.prepare(`SELECT f.id, f.nome, f.importo_cent, c.nome cliente FROM fatture f LEFT JOIN clienti c ON c.id = f.cliente_id WHERE f.stato = 'emessa' AND f.tipo = 'fattura' AND f.data_incasso IS NULL AND f.importo_cent > (SELECT coalesce(sum(n.importo_cent), 0) FROM fatture n WHERE n.storna = f.id AND n.stato = 'emessa') AND f.data BETWEEN ? AND ? ORDER BY f.data, f.id`).all(...anni) as { id: string; nome: string | null; importo_cent: number; cliente: string | null }[];
  const P = parametri[anno], v: { anno: number; esito: string; punti: Record<string, string>; ridotta: boolean | null } = (valutaRequisiti as any)({ anno, parametri: P, precedente, profilo, risposte: s.risposte, attesa: attesa.map(f => f.id), attesaConfermata: s.attesa });
  const q = P?.requisiti, F = P?.forfetario;
  return { ...v, quando: s.quando ?? null, risposte: s.risposte ?? {}, attesa, attesa_confermata: v.punti.incassi === 'ok' && !!s.quando, domande: q ? domande(anno, q) : [],
    conteggi: { fatture: conta('fattura'), note_credito: conta('nota_credito'), bozze: (db.prepare(`SELECT count(*) n FROM fatture WHERE stato = 'da_inviare' AND data BETWEEN ? AND ?`).get(...anni) as { n: number }).n, confermate: Number.isInteger(conferme?.fatture) && Number.isInteger(conferme?.note_credito) ? { fatture: conferme.fatture, note_credito: conferme.note_credito } : null },
    compensi_cent: precedente.regime?.compensi_ragguagliati_cent ?? null, blocchi: precedente.avvisi.filter((a: any) => a.gravita === 'blocco').map((a: any) => a.messaggio),
    soglie: q ? { imposte: F.soglia_anno_successivo_euro.valore * 100, iva: F.soglia_iva_anno_successivo_euro.valore * 100 } : null,
    previdenza_da_rivedere: profilo.altra_previdenza === false && ['entro', 'oltre'].includes(s.risposte?.lavoro ?? '') };
}
/** Salva risposte e conteggi insieme. I conteggi sono gli stessi di `conferme`: se non coincidono con le fatture il motore blocca l'anno, ed è voluto. */
export function salvaRequisiti(db: Db, b: any, data = oggi()) {
  const anno = +data.slice(0, 4), prima = anno - 1, r = requisiti(db, undefined, data); if (!r || !parametri[anno]?.requisiti) throw new Error(`Il controllo del ${anno} non è disponibile.`);
  if (b.anno !== anno) throw new Error('L’anno è cambiato: ricarica la pagina.');
  const risposte: Record<string, string> = {}; for (const [k, d] of Object.entries<any>(RISPOSTE)) { const x = b.risposte?.[k]; if (!d.ammesse.includes(x)) throw new Error('Rispondi a tutte le domande. Se non sei sicuro scegli “Non lo so”.'); risposte[k] = x; }
  if (![b.fatture, b.note_credito].every((n: unknown) => Number.isSafeInteger(n) && (n as number) >= 0)) throw new Error('Scrivi quante fatture e note di credito vedi sul portale. Se non ce ne sono scrivi 0.');
  const attesa = r.attesa.map(f => f.id); if (attesa.length && b.attesa !== true) throw new Error('Conferma le fatture non ancora pagate, oppure scrivi prima la data di incasso.');
  const conferme = impostazione<Record<string, any>>(db, 'conferme', {}), tutte = impostazione<Record<string, Salvate>>(db, 'requisiti', {}), nuovo = { risposte, attesa, quando: data };
  conferme[prima] = { ...conferme[prima], fatture: b.fatture, note_credito: b.note_credito };
  db.transaction(() => { imposta(db, 'conferme', conferme); imposta(db, 'requisiti', { ...tutte, [anno]: nuovo }); registra(db, 'requisiti', { anno, prima: tutte[anno] ?? null, dopo: nuovo, fatture: b.fatture, note_credito: b.note_credito }); })();
}
