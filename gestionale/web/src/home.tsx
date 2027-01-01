import { useState } from 'react';
import { CalendarDays, Check, ClipboardCheck, FileText, Sparkles, StickyNote } from 'lucide-react';
import { MESI, Tab, api, euro, giorniTra, giornoLungo, cassa, incassataIl, incassoAnno, resta, traQuanto, type P } from './comuni.tsx';
import { spiega } from '../../server/spiega.ts';
import { Fattura, RigaFattura, TESTA_FATTURE } from './fatture.tsx';
import { Benvenuto } from './profilo.tsx';
import { esitoRequisiti } from './requisiti.tsx';
import { staControllando } from './aiuto.tsx';
import { ApriCerca, DaFatturare } from './progetti.tsx';

/** Totale incassato mese per mese. Per gli anni senza date di incasso vale la data della fattura. */
export function cumulato(s: any, anno: string): number[] {
  const m = Array<number>(12).fill(0);
  for (const x of cassa(s)) if (x.data.startsWith(anno)) m[+x.data.slice(5, 7) - 1]! += x.cent;
  let t = 0; return m.map(x => t += x);
}
function Crescita({ s, anno }: { s: any; anno: string }) {
  const [su, setSu] = useState<number | null>(null), fine = anno === s.oggi.slice(0, 4) ? +s.oggi.slice(5, 7) : 12, v = cumulato(s, anno).slice(0, fine), max = Math.max(...v) || 100000, base = 10 ** Math.floor(Math.log10(max)), tetto = [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map(x => x * base).find(x => x >= max)!;
  const X = (i: number) => (i + .5) / 12 * 100, Y = (c: number) => 100 - c / tetto * 100, pt = v.map((c, i) => `${X(i)} ${Y(c)}`), i = su ?? fine - 1;
  return <section className="blocco"><div className="testa"><h2>Incassato da inizio anno</h2><p className="t">{su === null ? '' : `${MESI[i]}: `}<strong className="num scuro">{euro(v[i])}</strong></p></div>
    <div className="graf" onPointerLeave={() => setSu(null)}><span className="livello" style={{ top: 0 }}>{euro(tetto, true)}</span><span className="livello" style={{ top: '50%' }}>{euro(tetto / 2, true)}</span>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="acqua" x2="0" y2="1"><stop stopColor="#00826e" stopOpacity=".3" /><stop offset="1" stopColor="#00826e" stopOpacity=".02" /></linearGradient></defs><path d={`M${pt.join('L')}V100H${X(0)}Z`} fill="url(#acqua)" /><path className="tratto" d={`M${pt.join('L')}`} pathLength={1} /></svg>
      <i className="punto" style={{ left: `${X(i)}%`, top: `${Y(v[i]!)}%` }} />{su !== null && <i className="filo" style={{ left: `${X(i)}%` }} />}
      <div className="zone">{v.map((c, k) => <button type="button" key={k} aria-label={`${MESI[k]}: ${euro(c)}`} onPointerEnter={() => setSu(k)} onFocus={() => setSu(k)} onBlur={() => setSu(null)} />)}</div></div>
    <div className="assi" aria-hidden="true">{MESI.map(m => <span key={m}>{m.slice(0, 3)}</span>)}</div>{incassoAnno(s, anno) && <p className="t piccolo">Per il {anno} uso la data della fattura: hai confermato che i pagamenti sono arrivati entro pochi giorni.</p>}</section>;
}
/** Quello che entra, diviso in tre parti in proporzione. */
function Divisione({ parti }: { parti: { nome: string; cent: number; c: string }[] }) {
  return <><div className="divisione" aria-hidden="true">{parti.filter(p => p.cent > 0).map(p => <i key={p.nome} style={{ flexGrow: p.cent, background: p.c }} />)}</div>
    <ul className="legenda">{parti.map(p => <li key={p.nome}><i style={{ background: p.c }} /><span>{p.nome}</span><strong className="num">{euro(p.cent, true)}</strong></li>)}</ul></>;
}
const CHIARI: Record<string, (a: string) => [string, string] | null> = {
  PARAMETRI_SUCCESSIVI_ASSENTI: a => [`Le regole ufficiali ${+a + 1} non sono ancora caricate.`, `Quando ci saranno, qui compariranno saldo ${a} e acconti ${+a + 1}.`],
  ISTRUZIONI_NON_DEFINITIVE: a => [`L’Agenzia non ha ancora pubblicato le istruzioni definitive per il ${a}.`, 'Gli importi possono cambiare di poco.'],
  CREDITI_DA_INTEGRATIVA: a => [`Il credito riportato nel ${a} vale solo se la dichiarazione ${a} viene corretta.`, 'Non usarlo finché la correzione non è stata inviata.'],
  DICHIARATO_DIVERSO: () => null, DOCUMENTI_NON_CONFERMATI: a => [`Le fatture del ${a} ci sono tutte?`, ''],
};
/** Riga del controllo: sempre visibile, anche mentre Claude lavora a finestra chiusa. */
function StatoControllo({ s, aiuta }: P) {
  const { controllo: k, parti } = s.aiuto, gira = staControllando(s), male = Object.values<any>(parti).some(x => x.stato === 'errore'), d = [k.conti?.quando, k.norme?.quando].filter(Boolean).sort()[0], apri = () => aiuta!({ controllo: true });
  if (gira) return <div className="riga controllo"><p className="pensa" role="status"><Sparkles />{parti.conti?.stato === 'in_corso' ? 'Sto controllando i conti e le regole fiscali…' : parti.norme?.stato === 'in_corso' ? 'Conti controllati. Cerco novità nelle regole fiscali…' : 'Controllo in corso…'}</p><button type="button" className="btn vetro" onClick={apri}>Vedi</button></div>;
  return <div className="riga controllo"><button type="button" className="btn vetro" onClick={apri}><Sparkles />{d || male ? 'Vedi risultato' : 'Controlla tutto'}</button><span className={male ? 'attento' : 't'}>{male ? 'L’ultimo controllo non è riuscito del tutto.' : d ? `Controllato il ${giornoLungo(d)} ${d.slice(0, 4)}.` : 'Mai controllato finora.'}</span></div>;
}
export function Home(p: P) { return p.s.profilo.completo ? <Quadro {...p} /> : <Benvenuto s={p.s} fai={p.fai} />; }
function Quadro(p: P) {
  const { s, fai } = p, anni = Object.keys(s.calcolo.anni).reverse(), [y, setY] = useState(anni[0]!), [ap, setAp] = useState<any>(null), a = s.calcolo.anni[y], r = a.righi;
  const pagamenti = Object.values<any>(s.calcolo.anni).flatMap(x => x.scadenze).filter(x => !x.passata && x.importo_cent > 0).sort((x, z) => x.data.localeCompare(z.data)), file = s.attivita.filter((x: any) => !x.fatto && x.dal <= s.oggi), pross = pagamenti[0], mie = s.promemoria.filter((x: any) => !x.fatto_il && (!x.data || giorniTra(s.oggi, x.data) <= 60));
  const nonPagati = s.calcolo.riconciliazione.righe.filter((x: any) => x.dovuto_cent > 0 && x.versato_cent === 0 && x.scadenza < s.oggi), attesa = s.fatture.filter((x: any) => x.stato === 'emessa' && x.tipo === 'fattura' && !incassataIl(s, x) && resta(s, x) > 0), bozze = s.fatture.filter((x: any) => x.stato === 'da_inviare');
  const diversi = a.avvisi.filter((x: any) => x.codice === 'DICHIARATO_DIVERSO').length, avvisi = a.avvisi.filter((x: any) => x.gravita !== 'info' && (x.codice !== 'DOCUMENTI_NON_CONFERMATI' || y < s.oggi.slice(0, 4)) && (x.codice !== 'PARAMETRI_SUCCESSIVI_ASSENTI' || s.oggi >= `${y}-10-01`)).map((x: any) => { const k = CHIARI[x.codice]; return { ...x, t: k ? k(y) : [x.messaggio, x.azione] }; }).filter((x: any) => x.t);
  const incassato = (r.LM22_3 ?? 0) * 100, inps = (r.RR5_15 ?? 0) * 100, imposta = (r.LM39 ?? 0) * 100, delAnno = s.fatture.filter((x: any) => x.stato === 'emessa' && x.data.startsWith(y));
  const stato = nonPagati.length ? ['C’è un pagamento scaduto', `${nonPagati[0].voce} ${nonPagati[0].anno_rif}: ${euro(nonPagati[0].dovuto_cent)} non risulta pagato.`] : bozze.length ? [`Una ${bozze[0].tipo === 'fattura' ? 'fattura' : 'nota di credito'} aspetta di partire`, `La ${bozze[0].id} è pronta ma non ancora inviata.`] : pross && giorniTra(s.oggi, pross.data) <= 7 ? ['Pagamento in arrivo', `${spiega(pross).titolo}: ${euro(pross.importo_cent)} ${traQuanto(s.oggi, pross.data)}.`] : ['Oggi niente da pagare', pross ? `Il prossimo pagamento è di ${euro(pross.importo_cent, true)}, il ${giornoLungo(pross.data)}: ${traQuanto(s.oggi, pross.data)}.` : 'Nessun pagamento in calendario.'];
  /* Il prossimo appuntamento che non è un pagamento: promemoria, invii e file da scaricare. */
  const evento = [...s.promemoria.filter((x: any) => x.data && !x.fatto_il), ...Object.values<any>(s.calcolo.anni).flatMap(x => x.scadenze).filter(x => !x.passata && !x.codice).map(x => ({ data: x.data, titolo: spiega(x).titolo })), ...s.attivita.filter((x: any) => !x.fatto).map((x: any) => ({ data: x.entro, titolo: `Scaricare: ${x.titolo}` }))].filter(x => x.data >= s.oggi).sort((x, z) => x.data.localeCompare(z.data))[0];
  return <>
    <div className="testa apre"><div><h1>{stato[0]}</h1><p className="t">{stato[1]}</p>{evento && <p className="t a-capo">Prossimo in calendario: {evento.titolo}, {giornoLungo(evento.data)} ({traQuanto(s.oggi, evento.data)}).</p>}</div><label className="anno"><span className="nascosto">Anno</span><select value={y} onChange={e => setY(e.target.value)}>{anni.map(x => <option key={x}>{x}</option>)}</select></label></div>{p.aiuta && <StatoControllo {...p} />}<ApriCerca {...p} />
    <section className="blocco eroe">{a.stato === 'BLOCCATO' ? <><h2>Calcolo del {y} fermo</h2><p className="errore">Manca un dato necessario: vedi sotto.</p></> : <><div className="testa"><h2>Nel {y} ti restano</h2>{a.stato === 'PROVVISORIO' && <span className="etichetta">Provvisorio</span>}</div><p className="grande">{euro(incassato - inps - imposta)}</p><p className="t">su {euro(incassato, true)} incassati, tolti contributi e imposta</p><Divisione parti={[{ nome: 'Tuoi', cent: incassato - inps - imposta, c: '#00826e' }, { nome: 'INPS', cent: inps, c: '#d9622b' }, { nome: 'Imposta', cent: imposta, c: '#5a5bd6' }]} /></>}</section>
    <div className="due"><Crescita key={y} s={s} anno={y} /><section className="blocco"><div className="testa"><h2>Da fare</h2><button type="button" className="piano" onClick={() => p.vai('scadenze')}><CalendarDays />Calendario</button></div>
      <ul className="agenda">{s.requisiti && s.requisiti.esito !== 'ok' && <li><div className="quando"><ClipboardCheck /></div><div>{esitoRequisiti(s.requisiti)[0]}<p className="t">Controllo di inizio anno</p></div><button type="button" className="btn vetro" onClick={() => p.vai('requisiti')}>{s.requisiti.esito === 'manca' ? 'Inizia' : 'Vedi'}</button></li>}
        {attesa.length > 0 && <li><div className="quando"><strong>{attesa.length}</strong><span>{attesa.length === 1 ? 'fattura' : 'fatture'}</span></div><div>In attesa di pagamento<p className="t num">{euro(attesa.reduce((t: number, x: any) => t + resta(s, x), 0))}</p></div><button type="button" className="btn vetro" onClick={() => p.vai('fatture')}>Vedi</button></li>}
        {pagamenti.slice(0, 3).map((x: any, i: number) => <li key={i}><div className="quando"><strong>{+x.data.slice(8)}</strong><span>{MESI[+x.data.slice(5, 7) - 1]!.slice(0, 3)}</span></div><div>{spiega(x).titolo}<p className="t num">{euro(x.importo_cent)}</p></div></li>)}
        {mie.slice(0, 3).map((x: any) => <li key={`p${x.id}`}><div className="quando">{x.data ? <><strong>{+x.data.slice(8)}</strong><span>{MESI[+x.data.slice(5, 7) - 1]!.slice(0, 3)}</span></> : <StickyNote />}</div><div>{x.titolo}{!x.data && <p className="t">Senza data</p>}</div><button type="button" className="btn vetro" onClick={() => p.vai('scadenze')}>Vedi</button></li>)}
        {file.length > 0 && <li><div className="quando"><strong>{file.length}</strong><span>file</span></div><div>Da scaricare e importare<p className="t">{file[0].titolo}{file.length > 1 ? ' e altri' : ''}</p></div><button type="button" className="btn vetro" onClick={() => p.vai('scadenze')}>Vedi</button></li>}
        {!pagamenti.length && !file.length && !attesa.length && !mie.length && (!s.requisiti || s.requisiti.esito === 'ok') && <li className="vuoto">Niente da fare. Torna quando vuoi.</li>}</ul></section></div>
    <DaFatturare {...p} />
    <section className="blocco"><div className="testa"><h2>Ultime fatture</h2><button type="button" className="piano" onClick={() => p.vai('fatture')}><FileText />Tutte le fatture</button></div>{!s.fatture.some((x: any) => x.stato === 'emessa') ? <p className="t">Ancora nessuna fattura. Creane una da Fatture, oppure importa gli XML che hai già.</p> : <Tab nome="Ultime fatture" testa={TESTA_FATTURE}>{s.fatture.filter((x: any) => x.stato === 'emessa').slice(0, 4).map((x: any) => <RigaFattura key={x.id} s={s} f={x} apri={() => setAp(x.id)} />)}</Tab>}</section>
    {(avvisi.length > 0 || diversi > 0) && <section className="blocco"><h2>Da chiarire per il {y}</h2><ul className="note">{avvisi.map((x: any, i: number) => <li key={i}><div><strong>{x.t[0]}</strong>{x.t[1] && <p className="t">{x.t[1]}</p>}</div>{x.codice === 'DOCUMENTI_NON_CONFERMATI' && (() => { const n = delAnno.filter((f: any) => f.tipo === 'fattura').length, c = delAnno.length - n; return <button type="button" className="btn vetro" onClick={() => fai(() => api('conferme', { anno: +y, fatture: n, note_credito: c }), 'Confermato')}><Check />Sì, {n} fatture{c ? ` e ${c} ${c === 1 ? 'nota' : 'note'} di credito` : ''}</button>; })()}</li>)}
      {diversi > 0 && <li><div><strong>La dichiarazione inviata per il {y}{(() => { const d = s.dichiarazioni.find((x: any) => String(x.anno) === y); return d?.presentata_il ? ` (${d.integrativa ? 'corretta e inviata' : 'inviata'} il ${giornoLungo(d.presentata_il)})` : ''; })()} è diversa dal mio calcolo in {diversi} {diversi === 1 ? 'punto' : 'punti'}.</strong><details><summary>Vedi quali</summary><ul className="righe">{a.avvisi.filter((x: any) => x.codice === 'DICHIARATO_DIVERSO').map((x: any, i: number) => <li key={i}>{x.messaggio}</li>)}</ul></details></div></li>}</ul></section>}
    {a.stato !== 'BLOCCATO' && <details className="blocco"><summary>Come ho calcolato il {y}</summary><Tab nome="Righi della dichiarazione" testa={[['Rigo'], ['Valore', 'd'], ['Come si ottiene'], ['Fonte']]}>{Object.entries<any>(r).map(([k, v]) => <tr key={k}><td>{k.replace('_', ' col. ')}</td><td className="d num">{v}</td><td>{a.spiegazioni[k]?.formula}</td><td className="t">{a.spiegazioni[k] && `${a.spiegazioni[k].fonte}, riga ${a.spiegazioni[k].riga}`}</td></tr>)}</Tab></details>}
    {ap && <Fattura {...p} id={ap} chiudi={() => setAp(null)} />}
  </>;
}
