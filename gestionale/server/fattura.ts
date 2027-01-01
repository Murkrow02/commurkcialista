import type { Db } from './db.ts';
import { imposta, impostazione, registra } from './db.ts';
import type { Documenti } from './documenti.ts';
import type { Emittente, Riga } from './leggi.ts';
import { dataIso } from './leggi.ts';
import { contoScelto } from './conti.ts';
import { collega, controllaQuote, type Quota } from './progetti.ts';
import { XMLParser } from 'fast-xml-parser';

export type NuovaFattura = { cliente_id: number; nome: string; data: string; righe: Riga[]; giorni_pagamento: number; progetti?: Quota[]; conto_id?: number | null };
const SOGLIA_BOLLO = 7747; // bollo di 2 € sopra 77,47 €
export function prossimoNumero(db: Db, anno: number): number {
  const n = (db.prepare(`SELECT id FROM fatture WHERE tipo = 'fattura' AND id LIKE ?`).all(`${anno}/%`) as { id: string }[]).map(x => +x.id.split('/')[1]!); return Math.max(0, ...n) + 1;
}
/** Il tracciato ammette solo caratteri latini: le virgolette tipografiche diventano semplici, il resto viene rifiutato. */
export function testo(s: string, max: number, campo: string) {
  const t = s.normalize('NFC').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/€/g, 'EUR').replace(/\s+/g, ' ').trim();
  if (!t) throw new Error(`Manca ${campo}.`); if (t.length > max) throw new Error(`Troppo lungo: ${campo} (massimo ${max} caratteri).`);
  const strano = /[^\x20-\x7e\xa0-\xff]/u.exec(t); if (strano) throw new Error(`Carattere non ammesso in ${campo}: ${strano[0]}`); return t;
}
/** Il nome serve solo al titolare: non finisce nel file inviato al cliente. */
export const nomeFattura = (s: unknown) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 120) || null;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const dec = (c: number) => `${Math.floor(c / 100)}.${String(c % 100).padStart(2, '0')}`;
const giorni = (d: string, n: number) => new Date(+new Date(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

/** Dal 2027 il regime forfetario sta nel nuovo testo unico (D.Lgs. 117/2026): conta la data del documento. */
export const normaForfetario = (data: string) => data < '2027-01-01' ? 'Non soggetta art. 1/54-89 L. 190/2014 e succ. modifiche/integrazioni' : 'Non soggetta artt. 232-243 D.Lgs. 117/2026, regime forfetario';
const normaVariazioni = (data: string) => data < '2027-01-01' ? 'art. 26 DPR 633/1972' : 'art. 92 D.Lgs. 10/2026 (già art. 26 DPR 633/1972)';
type Documento = { tipo: 'TD01' | 'TD04'; numero: string; data: string; righe: Riga[]; bollo: boolean; causale?: string; collegata?: { numero: string; data: string }; pagamento?: { scadenza: string; iban: string | undefined } };
function mittente(db: Db) { const io = impostazione<Partial<Emittente>>(db, 'anagrafica', {}); if (!io.piva || !io.cf || !io.nome || !io.cognome || !io.sede) throw new Error('Mancano i tuoi dati: scrivili in Impostazioni.'); return io as Emittente; }
function completo(c: any) { if (!c) throw new Error('Cliente non trovato.'); if (!c.via || !c.cap || !c.comune || !(c.piva || c.cf)) throw new Error(`Manca l’indirizzo o la partita IVA di ${c.nome}: completalo in Impostazioni, in “Clienti”.`); return c; }
const progressivo = (db: Db) => { const seq = impostazione(db, 'progressivo_invio', 0) + 1; return { seq, prog: seq.toString(36).toUpperCase().padStart(5, '0') }; };
/** Il file per il Sistema di Interscambio, uguale per fatture e note di credito. Una nota porta importi positivi: il segno lo dà il tipo TD04. */
function creaXml(io: Emittente, c: any, prog: string, d: Documento): string {
  const imp = dec(d.righe.reduce((s, r) => s + r.importo_cent, 0));
  const t = (k: string, v: string | null | undefined) => v ? `<${k}>${esc(v)}</${k}>` : '', sede = (s: { via: string; cap: string; comune: string; provincia: string | null }) => `<Sede>${t('Indirizzo', testo(s.via, 60, 'l’indirizzo'))}${t('CAP', s.cap)}${t('Comune', testo(s.comune, 60, 'il comune'))}${t('Provincia', s.provincia)}<Nazione>IT</Nazione></Sede>`;
  const sdi = c.sdi && /^[A-Z0-9]{7}$/.test(c.sdi) ? c.sdi : '0000000';
  return `<?xml version="1.0" encoding="UTF-8"?>
<p:FatturaElettronica xmlns:p="http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2" versione="FPR12"><FatturaElettronicaHeader><DatiTrasmissione><IdTrasmittente><IdPaese>IT</IdPaese>${t('IdCodice', io.cf)}</IdTrasmittente><ProgressivoInvio>${prog}</ProgressivoInvio><FormatoTrasmissione>FPR12</FormatoTrasmissione><CodiceDestinatario>${sdi}</CodiceDestinatario>${sdi === '0000000' ? t('PECDestinatario', c.pec) : ''}</DatiTrasmissione><CedentePrestatore><DatiAnagrafici><IdFiscaleIVA><IdPaese>IT</IdPaese>${t('IdCodice', io.piva)}</IdFiscaleIVA>${t('CodiceFiscale', io.cf)}<Anagrafica>${t('Nome', io.nome)}${t('Cognome', io.cognome)}</Anagrafica><RegimeFiscale>RF19</RegimeFiscale></DatiAnagrafici>${sede(io.sede)}</CedentePrestatore><CessionarioCommittente><DatiAnagrafici>${c.piva ? `<IdFiscaleIVA><IdPaese>IT</IdPaese>${t('IdCodice', c.piva)}</IdFiscaleIVA>` : ''}${t('CodiceFiscale', c.cf)}<Anagrafica>${t('Denominazione', testo(c.nome, 80, 'il nome del cliente'))}</Anagrafica></DatiAnagrafici>${sede(c)}</CessionarioCommittente></FatturaElettronicaHeader><FatturaElettronicaBody><DatiGenerali><DatiGeneraliDocumento><TipoDocumento>${d.tipo}</TipoDocumento><Divisa>EUR</Divisa><Data>${d.data}</Data><Numero>${d.numero}</Numero>${d.bollo ? '<DatiBollo><BolloVirtuale>SI</BolloVirtuale><ImportoBollo>2.00</ImportoBollo></DatiBollo>' : ''}<ImportoTotaleDocumento>${imp}</ImportoTotaleDocumento>${t('Causale', d.causale)}</DatiGeneraliDocumento>${d.collegata ? `<DatiFattureCollegate>${t('IdDocumento', d.collegata.numero)}${t('Data', d.collegata.data)}</DatiFattureCollegate>` : ''}</DatiGenerali><DatiBeniServizi>${d.righe.map((r, i) => `<DettaglioLinee><NumeroLinea>${i + 1}</NumeroLinea>${t('Descrizione', r.descrizione)}<Quantita>1.00</Quantita><PrezzoUnitario>${dec(r.importo_cent)}</PrezzoUnitario><PrezzoTotale>${dec(r.importo_cent)}</PrezzoTotale><AliquotaIVA>0.00</AliquotaIVA><Natura>N2.2</Natura></DettaglioLinee>`).join('')}<DatiRiepilogo><AliquotaIVA>0.00</AliquotaIVA><Natura>N2.2</Natura><ImponibileImporto>${imp}</ImponibileImporto><Imposta>0.00</Imposta><RiferimentoNormativo>${normaForfetario(d.data)}</RiferimentoNormativo></DatiRiepilogo></DatiBeniServizi>${d.pagamento ? `<DatiPagamento><CondizioniPagamento>TP02</CondizioniPagamento><DettaglioPagamento><ModalitaPagamento>MP05</ModalitaPagamento><DataScadenzaPagamento>${d.pagamento.scadenza}</DataScadenzaPagamento><ImportoPagamento>${imp}</ImportoPagamento>${t('IBAN', d.pagamento.iban)}</DettaglioPagamento></DatiPagamento>` : ''}</FatturaElettronicaBody></p:FatturaElettronica>
`;
}

/** Prepara la fattura. Senza `salva` è solo un'anteprima. Salvata resta "da inviare" e non entra nei calcoli finché non è inviata. */
export function creaFattura(db: Db, doc: Documenti, n: NuovaFattura, oggi: string, salva = false) {
  const titolo = nomeFattura(n.nome); if (!titolo) throw new Error('Dai un nome alla fattura.');
  const io = mittente(db), c = db.prepare('SELECT * FROM clienti WHERE id = ?').get(n.cliente_id) as any, data = dataIso(String(n.data));
  if (!c) throw new Error('Cliente non trovato.'); if (c.disattivato) throw new Error(`${c.nome} è disattivato: riattivalo in Impostazioni per fargli una fattura.`); completo(c);
  if (!Array.isArray(n.righe) || !n.righe.length || n.righe.length > 50) throw new Error('Serve almeno una riga, massimo 50.');
  const righe = n.righe.map((r, i): Riga => { if (!Number.isSafeInteger(r?.importo_cent) || r.importo_cent <= 0) throw new Error(`Prezzo non valido nella riga ${i + 1}.`); return { descrizione: testo(String(r.descrizione ?? ''), 1000, `la descrizione della riga ${i + 1}`), importo_cent: r.importo_cent }; }), totale = righe.reduce((s, r) => s + r.importo_cent, 0);
  const conto = contoScelto(db, n.conto_id), quote = controllaQuote(db, n.progetti, totale);
  if (!Number.isInteger(n.giorni_pagamento) || n.giorni_pagamento < 0 || n.giorni_pagamento > 365) throw new Error('Giorni di pagamento non validi.');
  if (data > oggi) throw new Error('La data della fattura è nel futuro.'); if (data < giorni(oggi, -12)) throw new Error('La data è più vecchia di 12 giorni: la fattura sarebbe inviata in ritardo.');
  const ultima = (db.prepare(`SELECT max(data) d FROM fatture WHERE tipo = 'fattura' AND substr(data, 1, 4) = ?`).get(data.slice(0, 4)) as { d: string | null }).d; if (ultima && data < ultima) throw new Error(`Esiste già una fattura del ${ultima.split('-').reverse().join('/')}: la data non può essere precedente.`);
  const numero = prossimoNumero(db, +data.slice(0, 4)), id = `${data.slice(0, 4)}/${numero}`, bollo = totale > SOGLIA_BOLLO, desc = righe.map(r => r.descrizione).join('; '), { seq, prog } = progressivo(db);
  const xml = creaXml(io, c, prog, { tipo: 'TD01', numero: String(numero), data, righe, bollo, pagamento: { scadenza: giorni(data, n.giorni_pagamento), iban: conto?.iban } });
  const file = `IT${io.cf}_${prog}.xml`, esito = { id, numero, nome: titolo, file, cliente: c.nome, data, importo_cent: totale, bollo, descrizione: desc, righe, scadenza: giorni(data, n.giorni_pagamento), progetti: quote, conto: conto?.id ?? null };
  if (!salva) return esito;
  return db.transaction(() => {
    const d = doc.salva(file, Buffer.from(xml, 'utf8'), 'fattura_xml', { anno: +data.slice(0, 4) }); imposta(db, 'progressivo_invio', seq);
    db.prepare(`INSERT INTO fatture (id, nome, tipo, data, cliente_id, descrizione, importo_cent, elettronica, bollo_virtuale, documento_id, righe, stato, pagamento) VALUES (?, ?, 'fattura', ?, ?, ?, ?, 1, ?, ?, ?, 'da_inviare', ?)`).run(id, titolo, data, c.id, desc, totale, +bollo, d.id, JSON.stringify(righe), JSON.stringify({ scadenza: esito.scadenza, conto: conto && { intestatario: conto.intestatario, iban: conto.iban, banca: conto.banca, bic: conto.bic, paypal: conto.paypal, altro: conto.altro } })); collega(db, id, quote);
    registra(db, 'fattura_creata', esito); return { ...esito, documento: d.id };
  })();
}

/** Motivi dello storno. Errori e accordi hanno un anno di tempo dall'operazione (art. 92, comma 3, D.Lgs. 10/2026), gli altri no. */
export const MOTIVI: Record<string, { testo: string; anno: boolean }> = { errore: { testo: 'errore in fattura', anno: true }, accordo: { testo: 'accordo con il cliente', anno: true }, contratto: { testo: 'contratto annullato o risolto, o sconto previsto dal contratto', anno: false } };
export type NuovoStorno = { id: string; importo_cent: number; motivo: string; descrizione: string; data: string };
const stornate = (db: Db, id: string) => db.prepare(`SELECT id, importo_cent FROM fatture WHERE tipo = 'nota_credito' AND storna = ?`).all(id) as { id: string; importo_cent: number }[];
/** Il numero com'è scritto nell'originale, se abbiamo il file: una fattura importata può chiamarsi "3/2025". */
function numeroOriginale(doc: Documenti, f: any): string {
  const breve = f.id.split('/')[1]!; if (f.documento_tipo !== 'fattura_xml') return breve;
  try { const b = [new XMLParser({ removeNSPrefix: true, parseTagValue: false, ignoreAttributes: true }).parse(doc.leggi(f.documento_id)!.dati.toString('utf8')).FatturaElettronica.FatturaElettronicaBody].flat(), n = b.length === 1 ? String(b[0].DatiGenerali.DatiGeneraliDocumento.Numero).trim() : ''; return n && n.length <= 20 ? n : breve; } catch { return breve; }
}
/** Divide lo storno tra i progetti come la fattura. Quando la fattura si esaurisce toglie esattamente quello che resta. */
function quoteStorno(db: Db, f: any, note: { id: string }[], importo: number, resta: number): Quota[] {
  const di = (id: string) => db.prepare('SELECT progetto_id, importo_cent FROM fattura_progetti WHERE fattura_id = ? ORDER BY progetto_id').all(id) as Quota[], gia = note.flatMap(n => di(n.id)); let libero = importo;
  return di(f.id).map(q => { const avanza = q.importo_cent - gia.filter(g => g.progetto_id === q.progetto_id).reduce((t, g) => t + g.importo_cent, 0), c = Math.max(0, Math.min(libero, avanza, importo === resta ? avanza : Math.round(q.importo_cent * importo / f.importo_cent))); libero -= c; return { progetto_id: q.progetto_id, importo_cent: c }; }).filter(q => q.importo_cent > 0);
}
/** Prepara una nota di credito che storna tutta o parte di una fattura emessa. Senza `salva` è solo un'anteprima; salvata segue la stessa strada di una fattura. */
export function creaStorno(db: Db, doc: Documenti, n: NuovoStorno, oggi: string, salva = false) {
  const f = db.prepare('SELECT f.*, d.tipo documento_tipo FROM fatture f LEFT JOIN documenti d ON d.id = f.documento_id WHERE f.id = ?').get(String(n.id)) as any; if (!f || f.tipo !== 'fattura') throw new Error('Fattura non trovata.');
  if (f.stato !== 'emessa') throw new Error('Questa fattura non è ancora emessa: eliminala, non serve stornarla.');
  const io = mittente(db), c = completo(db.prepare('SELECT * FROM clienti WHERE id = ?').get(f.cliente_id)), data = dataIso(String(n.data)), m = Object.hasOwn(MOTIVI, n.motivo) ? MOTIVI[n.motivo]! : null; if (!m) throw new Error('Scegli il motivo dello storno.');
  const note = stornate(db, f.id), resta = f.importo_cent - note.reduce((t, x) => t + x.importo_cent, 0); if (resta <= 0) throw new Error('Questa fattura è già stornata per intero.');
  if (!Number.isSafeInteger(n.importo_cent) || n.importo_cent <= 0) throw new Error('Importo da stornare non valido.'); if (n.importo_cent > resta) throw new Error('Lo storno supera quello che resta della fattura.');
  if (data > oggi) throw new Error('La data della nota è nel futuro.'); if (data < giorni(oggi, -12)) throw new Error('La data è più vecchia di 12 giorni: la nota sarebbe inviata in ritardo.'); if (data < f.data) throw new Error('La nota non può avere una data precedente alla fattura.');
  const termine = `${+f.data.slice(0, 4) + 1}${f.data.slice(4)}`; if (m.anno && data > termine) throw new Error(`Per errori e accordi c’è un anno dalla fattura: il termine era il ${termine.split('-').reverse().join('/')}. Senti un commercialista.`);
  const anno = data.slice(0, 4), ultima = (db.prepare(`SELECT max(data) d FROM fatture WHERE tipo = 'nota_credito' AND substr(data, 1, 4) = ?`).get(anno) as { d: string | null }).d; if (ultima && data < ultima) throw new Error(`Esiste già una nota di credito del ${ultima.split('-').reverse().join('/')}: la data non può essere precedente.`);
  const numeri = (db.prepare(`SELECT id FROM fatture WHERE id LIKE ?`).all(`${anno}/NC%`) as { id: string }[]).map(x => +x.id.slice(7) || 0), numero = `NC${Math.max(0, ...numeri) + 1}`, id = `${anno}/${numero}`;
  const righe: Riga[] = [{ descrizione: testo(String(n.descrizione ?? ''), 1000, 'la descrizione'), importo_cent: n.importo_cent }], bollo = n.importo_cent > SOGLIA_BOLLO, originale = numeroOriginale(doc, f), quote = quoteStorno(db, f, note, n.importo_cent, resta), { seq, prog } = progressivo(db);
  const totale = n.importo_cent === f.importo_cent, file = `IT${io.cf}_${prog}.xml`, nome = nomeFattura(`Storno${totale ? '' : ' parziale'}: ${f.nome ?? `fattura ${originale}`}`), esito = { id, numero, nome, file, cliente: c.nome, data, importo_cent: n.importo_cent, bollo, righe, storna: f.id, progetti: quote, resta_cent: resta - n.importo_cent, incassata: !!f.data_incasso };
  if (!salva) return esito;
  const xml = creaXml(io, c, prog, { tipo: 'TD04', numero, data, righe, bollo, collegata: { numero: originale, data: f.data }, causale: `Nota di variazione in diminuzione, ${normaVariazioni(data)}. Motivo: ${testo(m.testo, 90, 'il motivo')}` });
  return db.transaction(() => {
    const d = doc.salva(file, Buffer.from(xml, 'utf8'), 'fattura_xml', { anno: +anno }); imposta(db, 'progressivo_invio', seq);
    db.prepare(`INSERT INTO fatture (id, nome, tipo, data, cliente_id, descrizione, importo_cent, elettronica, bollo_virtuale, storna, documento_id, righe, stato) VALUES (?, ?, 'nota_credito', ?, ?, ?, ?, 1, ?, ?, ?, ?, 'da_inviare')`).run(id, nome, data, c.id, righe[0]!.descrizione, n.importo_cent, +bollo, f.id, d.id, JSON.stringify(righe)); collega(db, id, quote);
    registra(db, 'storno_creato', esito); return { ...esito, documento: d.id };
  })();
}
