import type { Db } from './db.ts';
import { TRIMESTRI } from './spiega.ts';

export type Attivita = { id: string; titolo: string; dal: string; entro: string; tipo: string; anno: number; periodo: string | null; dove: string; link: string; passi: string; perche: string; fatto: boolean };
const PORTALE = 'https://ivaservizi.agenziaentrate.gov.it/portale/', CASSETTO = 'https://portale.agenziaentrate.gov.it/', INPS = 'https://www.inps.it/';
/** L'anno nell'indirizzo è quello della certificazione, cioè l'anno dopo i redditi. */
const cu = (anno: number) => `https://cassetto.agenziaentrate.gov.it/cassfisc-web/CassettoFiscaleServlet?Ric=CUK&Anno=${anno}`;
/** Pagine utili dei portali. Quelle interne si aprono solo dopo l'accesso con SPID o CIE. */
export const collegamenti = (oggi: string) => [
  { gruppo: 'Fatture e Corrispettivi', voci: [{ nome: 'Pagina iniziale', nota: 'Accesso, fatture emesse e ricevute', link: PORTALE }, { nome: 'Imposta di bollo', nota: 'Elenchi A e B, importi e pagamento', link: 'https://ivaservizi.agenziaentrate.gov.it/cons/cons-web/fatture/bollo' }] },
  { gruppo: 'Cassetto fiscale', voci: [{ nome: 'Area riservata', nota: 'Accesso, F24 e dichiarazioni', link: CASSETTO }, { nome: `Certificazioni uniche ${oggi.slice(0, 4)}`, nota: 'Inviate quest’anno, sui redditi dell’anno prima', link: cu(+oggi.slice(0, 4)) }] },
  { gruppo: 'Altri', voci: [{ nome: 'INPS', nota: 'Estratto conto contributivo', link: INPS }] },
];
const p2 = (n: number) => String(n).padStart(2, '0');

/** File da scaricare e importare, per anno d'imposta. Le date sono promemoria, non termini di legge. */
export function daScaricare(db: Db, anni: number[], oggi: string): Attivita[] {
  const out: Attivita[] = [], c = (tipo: string, anno: number, periodo: string | null) => !!db.prepare('SELECT 1 FROM documenti WHERE tipo = ? AND anno = ? AND (? IS NULL OR periodo = ?)').get(tipo, anno, periodo, periodo);
  const metti = (a: Omit<Attivita, 'fatto' | 'id'>, fine?: string) => out.push({ ...a, id: `${a.tipo}-${a.periodo ?? a.anno}`, fatto: a.tipo === 'inps_estratto' ? !!db.prepare('SELECT 1 FROM documenti WHERE tipo = ? AND anno >= ?').get(a.tipo, a.anno) : fine ? !!db.prepare('SELECT 1 FROM documenti WHERE tipo = ? AND periodo = ? AND substr(caricato_il, 1, 10) > ?').get(a.tipo, a.periodo, fine) : c(a.tipo, a.anno, a.periodo) }); // l'estratto INPS è cumulativo; un elenco scaricato prima della fine del trimestre non è completo
  for (const a of anni) {
    for (let t = 1; t <= 4; t++) {
      const fine = `${a}-${p2(t * 3)}-${t === 1 || t === 4 ? 31 : 30}`, dopo = t === 4 ? `${a + 1}-01` : `${a}-${p2(t * 3 + 1)}`, n = (db.prepare('SELECT count(*) n FROM fatture WHERE elettronica = 1 AND data BETWEEN ? AND ?').get(`${a}-${p2(t * 3 - 2)}-01`, fine) as { n: number }).n;
      if (fine < oggi && !n && !c('fatture_emesse_csv', a, `${a}-T${t}`)) continue; // trimestre senza fatture: il portale non dà un file
      metti({ titolo: `Elenco delle fatture di ${TRIMESTRI[t - 1]} ${a}`, dal: `${dopo}-05`, entro: `${dopo}-20`, tipo: 'fatture_emesse_csv', anno: a, periodo: `${a}-T${t}`, dove: 'Fatture e Corrispettivi', link: PORTALE, passi: 'Consultazione, Fatture elettroniche, Le tue fatture emesse. Scegli il trimestre ed esporta in CSV.', perche: 'Confronto l’elenco dell’Agenzia con il mio: se manca una fattura, me ne accorgo.' }, fine);
    }
    metti({ titolo: `Certificazioni dei clienti per il ${a}`, dal: `${a + 1}-03-20`, entro: `${a + 1}-04-10`, tipo: 'cu', anno: a, periodo: null, dove: 'Certificazioni uniche', link: cu(a + 1), passi: 'Se la pagina non si apre, entra prima nel Cassetto fiscale: Dichiarazioni fiscali, Certificazione unica. Dal 2024 potrebbero non esserci: in quel caso segna come non prevista.', perche: 'Alcuni clienti dichiarano all’Agenzia quanto ti hanno pagato (la chiamano CU). Controllo che torni.' });
    metti({ titolo: `Copia della dichiarazione dei redditi ${a}, con ricevuta`, dal: `${a + 1}-06-20`, entro: `${a + 1}-11-10`, tipo: 'dichiarazione', anno: a, periodo: null, dove: 'Cassetto fiscale', link: CASSETTO, passi: 'Cassetto fiscale, Dichiarazioni fiscali, Redditi persone fisiche. Scarica il PDF completo.', perche: 'La confronto riga per riga con i miei calcoli.' });
    metti({ titolo: `Ricevute degli F24 pagati nel ${a}`, dal: `${a}-12-05`, entro: `${a}-12-31`, tipo: 'f24_quietanza', anno: a, periodo: null, dove: 'Cassetto fiscale', link: CASSETTO, passi: 'Cassetto fiscale, Versamenti, F24. Scarica la quietanza di ogni versamento dell’anno.', perche: 'Sono la prova di quello che hai già pagato: senza, potrei chiederti soldi due volte.' });
    metti({ titolo: `Estratto dei contributi INPS ${a}`, dal: `${a}-12-15`, entro: `${a + 1}-01-31`, tipo: 'inps_estratto', anno: a, periodo: null, dove: 'MyINPS', link: INPS, passi: 'Cerca “Estratto conto contributivo”, apri quello parasubordinati e scarica l’XML.', perche: 'Controllo che l’INPS abbia registrato tutti i contributi che hai pagato.' });
  }
  const saltate = new Set((db.prepare(`SELECT chiave FROM impostazioni WHERE chiave LIKE 'non_previsto:%'`).all() as { chiave: string }[]).map(x => x.chiave.slice(13)));
  return out.filter(x => !saltate.has(x.id)).sort((x, y) => x.entro.localeCompare(y.entro));
}

const esc = (s: string) => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
/** Righe di al massimo 75 ottetti, come chiede RFC 5545. */
function piega(r: string) { const out: string[] = []; let c = ''; for (const x of r) { if (Buffer.byteLength(c + x) > (out.length ? 74 : 75)) { out.push(c); c = ''; } c += x; } out.push(c); return out.join('\r\n '); }
/** Calendario per Apple e Google. Senza importi né nomi: finisce su servizi esterni. */
export function ics(eventi: { id: string; data: string; titolo: string; nota: string }[]): string {
  const r = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//commurkcialista//IT', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Scadenze partita IVA'];
  for (const e of eventi) { const d = new Date(e.data + 'T00:00:00Z'), f = new Date(+d + 864e5).toISOString().slice(0, 10); r.push('BEGIN:VEVENT', `UID:${esc(e.id)}@commurkcialista`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`, `DTSTART;VALUE=DATE:${e.data.replaceAll('-', '')}`, `DTEND;VALUE=DATE:${f.replaceAll('-', '')}`, `SUMMARY:${esc(e.titolo)}`, `DESCRIPTION:${esc(e.nota)}`); for (const g of [7, 1]) r.push('BEGIN:VALARM', 'ACTION:DISPLAY', `TRIGGER:-P${g}D`, `DESCRIPTION:${esc(e.titolo)}`, 'END:VALARM'); r.push('END:VEVENT'); }
  return [...r, 'END:VCALENDAR', ''].map(piega).join('\r\n');
}
