import type { Db } from './db.ts';
import { centesimi, dataIso, type Lettura } from './leggi.ts';

export type Dichiarazione = { righi: Record<string, number>; presentata_il: string; protocollo: string; integrativa: boolean | null };
const IMPORTO = /(?<![\d.,])(?:\d[\d.]*)?,\d{2}(?!\d)/g;
const AMANO = (perche: string) => new Error(`${perche}: i righi vanno inseriti a mano.`);

/**
 * Legge i righi del forfetario da un PDF di Redditi PF: la copia del Cassetto fiscale e quella dell'intermediario con la ricevuta.
 * Le due impaginazioni sono diverse, quindi ogni rigo è il testo tra la sua etichetta e la successiva. Se un totale non torna, si ferma.
 */
export function leggiDichiarazione(tutto: string, mioCf?: string): Lettura | null {
  const anni = new Set([...tutto.matchAll(/PERIODO D.IMPOSTA (20\d\d)/g)].map(m => +m[1]!)); if (!anni.size || !/LM34\s+Reddito lordo/.test(tutto)) return null;
  if (mioCf && !tutto.includes(mioCf)) throw new Error('Il documento è intestato a un altro codice fiscale.'); if (anni.size > 1) throw AMANO('Il file contiene più anni');
  const anno = [...anni][0]!, t = tutto.replace(/(\d) (,\d{2})(?!\d)/g, '$1$2'); // "1.234 ,00" è un numero solo
  const cassetto = /Identificativo dichiarazione:\s*(\d+)\s*-\s*(\d+)\s+del\s+(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t), ricevuta = /PROTOCOLLO N\.\s*(\d+)\s*-\s*(\d+)\s+DICHIARAZIONE presentata il (\d{2})\/(\d{2})\/(\d{4})/.exec(t), m = ricevuta && /DICHIARAZIONE E' STATA ACCOLTA/.test(t) ? ricevuta : cassetto;
  if (!m) return { tipo: 'altro', anno, avvisi: ['È una dichiarazione senza ricevuta dell’Agenzia: può essere una bozza. Posso archiviarla, ma non aggiorno i numeri.'] };
  const tra = (da: RegExp, a: RegExp, min: number) => {
    const inizi = [...t.matchAll(new RegExp(da, 'g'))]; if (inizi.length !== 1) throw AMANO(`Rigo ${da.source.slice(0, 6).replace(/\W/g, '')} ${inizi.length ? 'ripetuto' : 'non trovato'}`);
    const resto = t.slice(inizi[0]!.index + inizi[0]![0].length), fine = resto.search(a), v = (resto.slice(0, fine < 0 ? 0 : fine).match(IMPORTO) ?? []).map(x => { const c = centesimi(x.startsWith(',') ? `0${x}` : x); if (c % 100) throw AMANO(`Importo con i centesimi (${x})`); return c / 100; });
    if (v.length < min) throw AMANO(`Rigo ${da.source.slice(0, 5).replace(/\W/g, '')} non leggibile`); return v;
  };
  const ATT = tra(/LM22\b/, /LM23\b/, 3), altre = tra(/LM23\b/, /LM34\s/, 0), lordo = tra(/LM34\s+Reddito/, /LM35\s/, 1).at(-1)!, contr = tra(/LM35\s+Contributi/, /LM36\s/, 1), netto = tra(/LM36\s+Reddito/, /LM37\s/, 1)[0]!;
  if (altre.some(x => x > 0)) throw AMANO('Ci sono più attività');
  const imp = tra(/LM39\s+Imposta/, /LM40\s/, 1), primaRiga = imp.slice(0, 2), diff = tra(/LM42\s+Differenza/, /LM43\s/, 1)[0]!, LM39 = Math.max(...primaRiga); if (primaRiga.filter(x => x > 0).length > 1) throw AMANO('Imposta divisa in due');
  const LM43 = tra(/LM43\s+Eccedenza/, /LM44\s/, 1)[0]!, LM44 = tra(/LM44\s+Eccedenza/, /LM45\s/, 1)[0]!, LM45_2 = tra(/LM45\s+Acconti/, /LM46\s/, 1).at(-1)!, LM46 = tra(/LM46\s+Imposta/, /LM47\s/, 1)[0]!, LM47 = tra(/LM47\s+Imposta/, /LM48\s/, 1)[0]!;
  const rr = tra(/RR5\b/, /RR6\b/, 3), tot = tra(/RR6\b/, /RR7\b/, 2), RR7 = tra(/RR7\s+Contributo/, /RR8\b/, 1)[0]!, RR8_1 = tra(/RR8\b/, /RR9\b/, 1)[0]!, rx = tra(/LM46 e LM47\)/, /RX3[2-9]\b/, 5);
  const righi: Record<string, number> = { LM22_3: ATT[0]!, LM34_3: lordo, LM35_1: contr[0]!, LM38: tra(/LM38\s+Reddito/, /LM39\s/, 1).at(-1)!, LM39, LM43, LM44, LM45_2, LM46, LM47, RX31_3: rx[2]!, RX31_4: rx[3]!, RX31_5: rx[4]!, RR5_11: rr[0]!, RR5_15: rr[1]!, RR5_16: rr[2]!, RR7, RR8_1 };
  if (/RR12\b/.test(t)) { const v = tra(/RR12\b/, /\f/, 4); righi.RR12_6 = v[1]!; righi.RR12_8 = v[3]!; }
  const torna = netto === lordo - contr.at(-1)! && diff <= LM39 && LM46 - LM47 === diff - LM43 + LM44 - LM45_2 && rx[0] === LM46 && rx[1] === LM47 && rx[1]! + rx[2]! === rx[3]! + rx[4]! && tot[0] === rr[1] && tot[1] === rr[2] && RR7 - RR8_1 === rr[1]! - rr[2]!;
  if (!torna) throw AMANO('I totali della dichiarazione non tornano');
  const tipo = ricevuta && m === ricevuta ? /Dichiarazione integrativa\s*:\s*(\S+)/.exec(t)?.[1] : undefined, presentata_il = dataIso(`${m[3]!.padStart(2, '0')}/${m[4]!.padStart(2, '0')}/${m[5]}`), d: Dichiarazione = { righi, presentata_il, protocollo: `${m[1]}-${m[2]}`, integrativa: tipo === undefined ? null : tipo !== 'NO' };
  return { tipo: 'dichiarazione', anno, dichiarazione: d, campi: { presentata_il, protocollo: d.protocollo, integrativa: d.integrativa }, avvisi: [] };
}
/** Che cosa cambia rispetto a quella registrata. Una dichiarazione più vecchia si archivia e non tocca i numeri. */
export function confrontaDichiarazione(db: Db, anno: number, d: Dichiarazione) {
  const r = db.prepare('SELECT righi, presentata_il FROM dichiarazioni WHERE anno = ?').get(anno) as { righi: string; presentata_il: string | null } | undefined;
  return { prima: r ? JSON.parse(r.righi) as Record<string, number> : null, prima_del: r?.presentata_il ?? null, sostituisce: !r?.presentata_il || d.presentata_il >= r.presentata_il };
}
