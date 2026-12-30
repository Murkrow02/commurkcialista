import { useState, type FormEvent } from 'react';
import { Check, Pencil } from 'lucide-react';
import { Dialogo, api, giornoLungo, type P } from './comuni.tsx';

/** Dati del titolare: servono al motore per calcolare e alla fattura per l'intestazione. */
export function ModuloProfilo({ s, fai, fatto }: Pick<P, 's' | 'fai'> & { fatto?: () => void }) {
  const x = s.profilo, sede = x.sede ?? {}, scelta = (v: boolean | null) => v === null ? '' : v ? 'si' : 'no';
  const salva = (ev: FormEvent<HTMLFormElement>) => { ev.preventDefault(); const d = Object.fromEntries(new FormData(ev.currentTarget)); void fai(() => api('profilo', { ...d, altra_previdenza: d.altra_previdenza === 'si', nuova_attivita: d.nuova_attivita === 'si' }), 'Dati salvati').then(ok => { if (ok) fatto?.(); }); };
  return <form className="pila" onSubmit={salva}><div className="coppia"><label>Nome<input name="nome" defaultValue={x.nome ?? ''} maxLength={60} required data-primo autoComplete="given-name" /></label><label>Cognome<input name="cognome" defaultValue={x.cognome ?? ''} maxLength={60} required autoComplete="family-name" /></label></div>
    <div className="coppia"><label>Codice fiscale<input name="cf" defaultValue={x.cf ?? ''} maxLength={20} autoCapitalize="characters" required autoComplete="off" spellCheck={false} /></label><label>Partita IVA<input name="piva" defaultValue={x.piva ?? ''} maxLength={20} inputMode="numeric" required autoComplete="off" /></label></div>
    <label>Via e numero civico<input name="via" defaultValue={sede.via ?? ''} maxLength={60} required autoComplete="off" /></label><div className="tre"><label>CAP<input name="cap" defaultValue={sede.cap ?? ''} inputMode="numeric" maxLength={5} required autoComplete="off" /></label><label>Comune<input name="comune" defaultValue={sede.comune ?? ''} maxLength={60} required autoComplete="off" /></label><label>Prov.<input name="provincia" defaultValue={sede.provincia ?? ''} maxLength={2} autoCapitalize="characters" placeholder="RM" required autoComplete="off" /></label></div>
    <div className="coppia"><label>Inizio attività<input name="inizio_attivita" type="date" defaultValue={x.inizio_attivita ?? ''} min={`${x.primo_anno}-01-01`} max={s.oggi} required /></label><label>Codice ATECO, versione 2007<input name="ateco_2007" defaultValue={x.ateco_2007 ?? ''} maxLength={12} inputMode="decimal" placeholder="62.01.00" required autoComplete="off" /></label></div><p className="t piccolo">Li trovi nel certificato della partita IVA. Funziona solo per attività iniziate dal {x.primo_anno}.</p>
    <label>Hai i requisiti per l’imposta al 5% nei primi cinque anni?<select name="nuova_attivita" defaultValue={scelta(x.nuova_attivita)} required><option value="">Scegli</option><option value="si">Sì, 5%</option><option value="no">No, 15%</option></select></label>
    <label>Hai anche un altro lavoro con contributi, o una pensione?<select name="altra_previdenza" defaultValue={scelta(x.altra_previdenza)} required><option value="">Scegli</option><option value="no">No</option><option value="si">Sì: l’aliquota INPS è più bassa</option></select></label>
    <div className="riga"><button className="btn"><Check />Salva</button></div></form>;
}
export function Profilo({ s, fai }: Pick<P, 's' | 'fai'>) {
  const [ap, setAp] = useState(false), x = s.profilo;
  return <section className="blocco"><div className="testa"><h2>I tuoi dati</h2>{x.completo && <button type="button" className="piano" onClick={() => setAp(true)}><Pencil />Modifica</button>}</div>
    {x.completo ? <p className="t">{[x.nome, x.cognome].filter(Boolean).join(' ')}{x.piva ? `, P. IVA ${x.piva}` : ''}. Attività iniziata il {giornoLungo(x.inizio_attivita)} {x.inizio_attivita.slice(0, 4)}.</p> : <ModuloProfilo s={s} fai={fai} />}
    {ap && <Dialogo titolo="I tuoi dati" chiudi={() => setAp(false)}><p className="t">Data di inizio, codice ATECO e le due risposte cambiano tutti i calcoli.</p><ModuloProfilo s={s} fai={fai} fatto={() => setAp(false)} /></Dialogo>}</section>;
}
/** Primo avvio: senza questi dati nessun conto è possibile. */
export const Benvenuto = ({ s, fai }: Pick<P, 's' | 'fai'>) => <><div className="testa apre"><div><h1>Iniziamo dai tuoi dati</h1><p className="t">Servono per calcolare tasse e contributi. Restano nel tuo archivio e li cambi da Impostazioni.</p></div></div><section className="blocco"><ModuloProfilo s={s} fai={fai} /></section></>;
