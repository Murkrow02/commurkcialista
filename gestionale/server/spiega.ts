/** Le scadenze del motore dette in parole semplici. Solo testo: nessun importo o data nasce qui. Condiviso tra server e pagine. */
export type Voce = { codice: string | null; descrizione: string; anno_rif: number };
export type Spiegata = { titolo: string; cos: string; fare: string; link?: [string, string] };
export const TRIMESTRI = ['gennaio, febbraio e marzo', 'aprile, maggio e giugno', 'luglio, agosto e settembre', 'ottobre, novembre e dicembre'];
const F24 = 'Si paga con il modello F24, dalla banca o dal sito dell’Agenzia. L’F24 già compilato te lo dà chi prepara la dichiarazione.';
export function spiega(x: Voce): Spiegata {
  const a = x.anno_rif, inps = /gestione separata/i.test(x.descrizione), rata = /rata (1|2|unica)/.exec(x.descrizione)?.[1], quale = rata === '1' ? ', prima parte' : rata === '2' ? ', seconda parte' : '';
  if (/^252[1-4]$/.test(x.codice ?? '')) return { titolo: `Marca da bollo sulle fatture di ${TRIMESTRI[+x.codice!.at(-1)! - 1]} ${a}`, cos: 'Sono 2 € per ogni fattura elettronica sopra 77,47 €. Le paghi tutte insieme, non una alla volta.', fare: 'Apri il portale, controlla che il numero di fatture sia giusto e paga da lì con addebito sul conto. In alternativa usa un F24.', link: ['Apri il bollo sul portale', 'https://ivaservizi.agenziaentrate.gov.it/cons/cons-web/fatture/bollo'] };
  if (!x.codice) return { titolo: `Invia la dichiarazione dei redditi ${a}`, cos: `È il modulo con cui dici all’Agenzia quanto hai incassato nel ${a} e quanto hai versato. Qui non si paga nulla.`, fare: 'Puoi inviarla tu dal sito dell’Agenzia: ti dico cosa scrivere, rigo per rigo. Se la manda un professionista, fatti dare la ricevuta e importala qui.' };
  if (/^Saldo/.test(x.descrizione)) return inps ? { titolo: `Contributi per la pensione ${a}: quello che manca`, cos: `Sono i contributi INPS sul guadagno del ${a}, meno gli anticipi che hai già versato.`, fare: F24 } : { titolo: `Tasse ${a}: quello che manca`, cos: `È l’imposta sul guadagno del ${a}, meno gli anticipi che hai già versato.`, fare: F24 };
  if (/^Acconto/.test(x.descrizione)) return inps ? { titolo: `Anticipo dei contributi per la pensione ${a}${quale}`, cos: `Versi prima una parte dei contributi INPS del ${a}. L’anno dopo paghi solo la differenza.`, fare: F24 } : { titolo: `Anticipo delle tasse ${a}${quale}`, cos: `Versi prima una parte delle tasse del ${a}. L’anno dopo paghi solo la differenza.`, fare: F24 };
  return { titolo: x.descrizione, cos: '', fare: F24 };
}
