import type { Db } from './db.ts';
import { imposta, impostazione, registra } from './db.ts';
import type { Documenti } from './documenti.ts';
import type { Emittente, Riga } from './leggi.ts';
import { dataIso } from './leggi.ts';
import { contoScelto } from './conti.ts';
import { collega, controllaQuote, type Quota } from './progetti.ts';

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

/** Prepara la fattura. Senza `salva` è solo un'anteprima. Salvata resta "da inviare" e non entra nei calcoli finché non è inviata. */
export function creaFattura(db: Db, doc: Documenti, n: NuovaFattura, oggi: string, salva = false) {
  const titolo = nomeFattura(n.nome); if (!titolo) throw new Error('Dai un nome alla fattura.');
  const io = impostazione<Partial<Emittente>>(db, 'anagrafica', {}), c = db.prepare('SELECT * FROM clienti WHERE id = ?').get(n.cliente_id) as any, data = dataIso(String(n.data));
  if (!io.piva || !io.cf || !io.nome || !io.cognome || !io.sede) throw new Error('Mancano i tuoi dati: scrivili in Impostazioni.');
  if (!c) throw new Error('Cliente non trovato.'); if (c.disattivato) throw new Error(`${c.nome} è disattivato: riattivalo in Impostazioni per fargli una fattura.`); if (!c.via || !c.cap || !c.comune || !(c.piva || c.cf)) throw new Error(`Manca l’indirizzo o la partita IVA di ${c.nome}: completalo in Impostazioni, in “Clienti”.`);
  if (!Array.isArray(n.righe) || !n.righe.length || n.righe.length > 50) throw new Error('Serve almeno una riga, massimo 50.');
  const righe = n.righe.map((r, i): Riga => { if (!Number.isSafeInteger(r?.importo_cent) || r.importo_cent <= 0) throw new Error(`Prezzo non valido nella riga ${i + 1}.`); return { descrizione: testo(String(r.descrizione ?? ''), 1000, `la descrizione della riga ${i + 1}`), importo_cent: r.importo_cent }; }), totale = righe.reduce((s, r) => s + r.importo_cent, 0);
  const conto = contoScelto(db, n.conto_id), quote = controllaQuote(db, n.progetti, totale);
  if (!Number.isInteger(n.giorni_pagamento) || n.giorni_pagamento < 0 || n.giorni_pagamento > 365) throw new Error('Giorni di pagamento non validi.');
  if (data > oggi) throw new Error('La data della fattura è nel futuro.'); if (data < giorni(oggi, -12)) throw new Error('La data è più vecchia di 12 giorni: la fattura sarebbe inviata in ritardo.');
  const ultima = (db.prepare(`SELECT max(data) d FROM fatture WHERE tipo = 'fattura' AND substr(data, 1, 4) = ?`).get(data.slice(0, 4)) as { d: string | null }).d; if (ultima && data < ultima) throw new Error(`Esiste già una fattura del ${ultima.split('-').reverse().join('/')}: la data non può essere precedente.`);
  const numero = prossimoNumero(db, +data.slice(0, 4)), id = `${data.slice(0, 4)}/${numero}`, bollo = totale > SOGLIA_BOLLO, desc = righe.map(r => r.descrizione).join('; '), seq = impostazione(db, 'progressivo_invio', 0) + 1, prog = seq.toString(36).toUpperCase().padStart(5, '0'), imp = dec(totale);
  const t = (k: string, v: string | null | undefined) => v ? `<${k}>${esc(v)}</${k}>` : '', sede = (s: { via: string; cap: string; comune: string; provincia: string | null }) => `<Sede>${t('Indirizzo', testo(s.via, 60, 'l’indirizzo'))}${t('CAP', s.cap)}${t('Comune', testo(s.comune, 60, 'il comune'))}${t('Provincia', s.provincia)}<Nazione>IT</Nazione></Sede>`;
  const sdi = c.sdi && /^[A-Z0-9]{7}$/.test(c.sdi) ? c.sdi : '0000000';
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<p:FatturaElettronica xmlns:p="http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2" versione="FPR12"><FatturaElettronicaHeader><DatiTrasmissione><IdTrasmittente><IdPaese>IT</IdPaese>${t('IdCodice', io.cf)}</IdTrasmittente><ProgressivoInvio>${prog}</ProgressivoInvio><FormatoTrasmissione>FPR12</FormatoTrasmissione><CodiceDestinatario>${sdi}</CodiceDestinatario>${sdi === '0000000' ? t('PECDestinatario', c.pec) : ''}</DatiTrasmissione><CedentePrestatore><DatiAnagrafici><IdFiscaleIVA><IdPaese>IT</IdPaese>${t('IdCodice', io.piva)}</IdFiscaleIVA>${t('CodiceFiscale', io.cf)}<Anagrafica>${t('Nome', io.nome)}${t('Cognome', io.cognome)}</Anagrafica><RegimeFiscale>RF19</RegimeFiscale></DatiAnagrafici>${sede(io.sede)}</CedentePrestatore><CessionarioCommittente><DatiAnagrafici>${c.piva ? `<IdFiscaleIVA><IdPaese>IT</IdPaese>${t('IdCodice', c.piva)}</IdFiscaleIVA>` : ''}${t('CodiceFiscale', c.cf)}<Anagrafica>${t('Denominazione', testo(c.nome, 80, 'il nome del cliente'))}</Anagrafica></DatiAnagrafici>${sede(c)}</CessionarioCommittente></FatturaElettronicaHeader><FatturaElettronicaBody><DatiGenerali><DatiGeneraliDocumento><TipoDocumento>TD01</TipoDocumento><Divisa>EUR</Divisa><Data>${data}</Data><Numero>${numero}</Numero>${bollo ? '<DatiBollo><BolloVirtuale>SI</BolloVirtuale><ImportoBollo>2.00</ImportoBollo></DatiBollo>' : ''}<ImportoTotaleDocumento>${imp}</ImportoTotaleDocumento></DatiGeneraliDocumento></DatiGenerali><DatiBeniServizi>${righe.map((r, i) => `<DettaglioLinee><NumeroLinea>${i + 1}</NumeroLinea>${t('Descrizione', r.descrizione)}<Quantita>1.00</Quantita><PrezzoUnitario>${dec(r.importo_cent)}</PrezzoUnitario><PrezzoTotale>${dec(r.importo_cent)}</PrezzoTotale><AliquotaIVA>0.00</AliquotaIVA><Natura>N2.2</Natura></DettaglioLinee>`).join('')}<DatiRiepilogo><AliquotaIVA>0.00</AliquotaIVA><Natura>N2.2</Natura><ImponibileImporto>${imp}</ImponibileImporto><Imposta>0.00</Imposta><RiferimentoNormativo>Non soggetta art. 1/54-89 L. 190/2014 e succ. modifiche/integrazioni</RiferimentoNormativo></DatiRiepilogo></DatiBeniServizi><DatiPagamento><CondizioniPagamento>TP02</CondizioniPagamento><DettaglioPagamento><ModalitaPagamento>MP05</ModalitaPagamento><DataScadenzaPagamento>${giorni(data, n.giorni_pagamento)}</DataScadenzaPagamento><ImportoPagamento>${imp}</ImportoPagamento>${t('IBAN', conto?.iban)}</DettaglioPagamento></DatiPagamento></FatturaElettronicaBody></p:FatturaElettronica>
`;
  const file = `IT${io.cf}_${prog}.xml`, esito = { id, numero, nome: titolo, file, cliente: c.nome, data, importo_cent: totale, bollo, descrizione: desc, righe, scadenza: giorni(data, n.giorni_pagamento), progetti: quote, conto: conto?.id ?? null };
  if (!salva) return esito;
  return db.transaction(() => {
    const d = doc.salva(file, Buffer.from(xml, 'utf8'), 'fattura_xml', { anno: +data.slice(0, 4) }); imposta(db, 'progressivo_invio', seq);
    db.prepare(`INSERT INTO fatture (id, nome, tipo, data, cliente_id, descrizione, importo_cent, elettronica, bollo_virtuale, documento_id, righe, stato, pagamento) VALUES (?, ?, 'fattura', ?, ?, ?, ?, 1, ?, ?, ?, 'da_inviare', ?)`).run(id, titolo, data, c.id, desc, totale, +bollo, d.id, JSON.stringify(righe), JSON.stringify({ scadenza: esito.scadenza, conto: conto && { intestatario: conto.intestatario, iban: conto.iban, banca: conto.banca, bic: conto.bic, paypal: conto.paypal, altro: conto.altro } })); collega(db, id, quote);
    registra(db, 'fattura_creata', esito); return { ...esito, documento: d.id };
  })();
}
