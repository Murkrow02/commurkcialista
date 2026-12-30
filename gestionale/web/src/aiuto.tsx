import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUp, Check, RotateCcw, Sparkles, Undo2 } from 'lucide-react';
import { Dialogo, api, giorno, type P } from './comuni.tsx';
import { Testo } from './markdown.tsx';

export type Avvio = { domanda?: string; preventivo?: { id: number; titolo: string }; controllo?: boolean };
type Messaggio = { chi: 'tu' | 'ai'; testo: string };
/** Conversazioni di questa visita: chiudere la finestra non perde la risposta in arrivo. Spariscono ricaricando la pagina. */
const memoria = new Map<string, { m: Messaggio[]; lavoro?: string; visto?: boolean }>();
async function aspetta(id: string, vivo: () => boolean): Promise<string | null> {
  for (let buchi = 0; vivo();) { try { const r = await api(`aiuto/${id}`); buchi = 0; if (r.stato === 'finito') return r.risposta; if (r.stato === 'errore') throw Object.assign(new Error(r.errore), { fine: true }); } catch (e) { if ((e as any).fine || ++buchi > 5 || /non più disponibile/.test((e as Error).message)) throw e; } await new Promise(r => setTimeout(r, 1500)); }
  return null;
}
const Pensa = ({ t }: { t: string }) => <p className="pensa" role="status"><Sparkles />{t}</p>;
const GENERALI = ['Cosa devo fare adesso?', 'Quanto devo mettere da parte?', 'Quali progetti devo fatturare?'], SUL_PREVENTIVO = ['Cosa manca in questo preventivo?', 'Le ore sono realistiche?', 'Riscrivilo più chiaro per il cliente'];

export function Aiuto({ avvio, chiudi, s, fai }: P & { avvio: Avvio; chiudi: () => void }) { return avvio.controllo ? <Controllo s={s} fai={fai} chiudi={chiudi} /> : <Chat avvio={avvio} chiudi={chiudi} />; }
function Chat({ avvio, chiudi }: { avvio: Avvio; chiudi: () => void }) {
  const q = avvio.preventivo, k = q ? `q${q.id}` : 'tutto'; if (!memoria.has(k)) memoria.set(k, { m: [] }); const c = memoria.get(k)!;
  const [, disegna] = useState(0), [testo, setTesto] = useState(''), [errore, setErrore] = useState(''), [ante, setAnte] = useState<{ testo: string; domanda?: string } | null>(null), vivo = useRef(true), fondo = useRef<HTMLDivElement>(null), rifai = () => { if (vivo.current) disegna(n => n + 1); };
  const corpo = (m: Messaggio[]) => ({ messaggi: m, preventivo: q?.id });
  const segui = async () => { try { const r = await aspetta(c.lavoro!, () => vivo.current); if (r === null) return; c.m = [...c.m, { chi: 'ai', testo: r }]; c.lavoro = undefined; } catch (e) { c.lavoro = undefined; setErrore((e as Error).message); } rifai(); };
  const manda = async (domanda: string) => {
    const d = domanda.trim(); if (!d || c.lavoro) return; setErrore(''); const m: Messaggio[] = [...(c.m.at(-1)?.chi === 'tu' ? c.m.slice(0, -1) : c.m), { chi: 'tu', testo: d }];
    try { // Le note di un preventivo sono testo libero: la prima volta si guarda cosa parte.
      if (q && !c.visto) { setAnte({ ...await api('aiuto/anteprima', corpo(m)), domanda: d }); return; }
      c.m = m; setTesto(''); rifai(); c.lavoro = (await api('aiuto', corpo(m))).id; rifai(); void segui();
    } catch (e) { setErrore((e as Error).message); }
  };
  useEffect(() => { vivo.current = true; if (c.lavoro) void segui(); else if (avvio.domanda) void manda(avvio.domanda); return () => { vivo.current = false; }; }, []);
  useEffect(() => { fondo.current?.scrollIntoView({ block: 'nearest' }); }, [c.m.length, c.lavoro, errore]);
  const guarda = async () => { try { setErrore(''); setAnte(await api('aiuto/anteprima', corpo([...c.m.filter((_, i) => i < c.m.length - 1 || c.m[i]!.chi === 'ai'), { chi: 'tu', testo: testo.trim() || c.m.findLast(x => x.chi === 'tu')?.testo || '(la tua domanda)' }]))); } catch (e) { setErrore((e as Error).message); } };
  if (ante) return <Dialogo key="ante" titolo="Cosa parte" chiudi={chiudi} largo><div className="pila"><p>{ante.domanda ? 'Le note possono contenere nomi che non riconosco. Controlla che non ci sia nulla di privato.' : 'Questo è il testo che riceve Claude.'} I nomi che conosco sono già sostituiti da sigle. Importi e date restano veri.</p><pre className="cosa-parte" tabIndex={0}>{ante.domanda ? ante.testo.slice(ante.testo.indexOf('\n<dati>') + 1) : ante.testo}</pre><div className="riga">{ante.domanda && <button type="button" className="btn" onClick={() => { const d = ante.domanda!; c.visto = true; setAnte(null); void manda(d); }}><ArrowUp />Manda a Claude</button>}<button type="button" className="btn vetro" onClick={() => setAnte(null)}>Torna indietro</button></div></div></Dialogo>;
  return <Dialogo key="chat" titolo={q ? q.titolo : 'Chiedi a Claude'} chiudi={chiudi} largo><div className="chat">
    {!c.m.length && !c.lavoro && <><p className="t">{q ? 'Conosco questo preventivo: ore, voci e note.' : 'Conosco i tuoi conti, le fatture, le scadenze e i progetti.'} Non cambio nulla da solo.</p><div className="riga">{(q ? SUL_PREVENTIVO : GENERALI).map(x => <button type="button" className="btn vetro" key={x} onClick={() => manda(x)}>{x}</button>)}</div></>}
    <div className="messaggi" aria-live="polite">{c.m.map((x, i) => x.chi === 'tu' ? <p key={i} className="mio a-capo">{x.testo}</p> : <div key={i} className="suo"><Testo t={x.testo} /></div>)}{c.lavoro && <Pensa t="Ci penso…" />}{errore && <p className="errore" role="alert">{errore}</p>}<div ref={fondo} /></div>
    <form className="scrivi" onSubmit={(e: FormEvent) => { e.preventDefault(); void manda(testo); }}><textarea aria-label="Domanda" rows={2} maxLength={4000} value={testo} placeholder="Scrivi una domanda" data-primo onChange={e => setTesto(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void manda(testo); } }} /><button className="btn" aria-label="Manda" disabled={!testo.trim() || !!c.lavoro}><ArrowUp /></button></form>
    <div className="riga sotto"><button type="button" className="piano" onClick={guarda}>Vedi cosa parte</button>{c.m.length > 0 && !c.lavoro && <button type="button" className="piano" onClick={() => { c.m = []; setErrore(''); rifai(); }}><RotateCcw />Ricomincia</button>}<span className="t piccolo">Può sbagliare: verifica prima di pagare.</span></div></div></Dialogo>;
}
/** Mostra come parte un testo scritto a mano: i nomi conosciuti diventano sigle, gli altri no. */
function CosaLegge({ t }: { t: string }) {
  const [r, setR] = useState({ da: '', testo: '', errore: '' });
  useEffect(() => { if (!t.trim()) return; let via = false; const x = window.setTimeout(() => api('aiuto/ripulisci', { testo: t }).then(y => { if (!via) setR({ da: t, testo: y.testo, errore: '' }); }, e => { if (!via) setR({ da: t, testo: '', errore: (e as Error).message }); }), 500); return () => { via = true; clearTimeout(x); }; }, [t]);
  if (r.errore && r.da === t) return <p className="errore" role="alert">{r.errore}</p>;
  return <p className="t piccolo a-capo">{t.trim() && r.da === t && r.testo !== t ? <>Claude leggerà: “{r.testo}”</> : 'I nomi che conosco diventano sigle. Quelli che non conosco partono così: meglio non scriverli.'}</p>;
}
const titoloPunto = (t: string) => t.split('\n')[0]!.replace(/^\d+[.)]\s*/, '').replace(/\*\*/g, '');
/** Quello che Claude deve sapere sempre: note libere e punti segnati con “Lo so già”. */
export function Ricorda({ s, fai }: Pick<P, 's' | 'fai'>) {
  const [t, setT] = useState<string>(s.aiuto.note), uguale = t.trim() === s.aiuto.note;
  return <div className="pila"><label>Note fisse<textarea rows={5} maxLength={4000} value={t} placeholder="Una cosa per riga. Per esempio: le fatture del 2023 non hanno un progetto, va bene così." onChange={e => setT(e.target.value)} /></label><CosaLegge t={t} /><div className="riga"><button type="button" className="btn" disabled={uguale} onClick={() => void fai(() => api('aiuto/note', { testo: t }), 'Note salvate')}><Check />Salva note</button></div>
    {s.aiuto.noti.length > 0 && <div><h3>Punti che sai già</h3><ul className="note">{s.aiuto.noti.map((x: any) => <li key={x.id}><div><strong>{titoloPunto(x.punto)}</strong>{x.motivo && <p className="t">{x.motivo}</p>}<p className="t piccolo">Segnato il {giorno(x.creato_il)}</p></div><button type="button" className="piano" aria-label={`Togli ${titoloPunto(x.punto)}`} onClick={() => void fai(() => api('aiuto/noti/elimina', { id: x.id }), 'Al prossimo controllo ne riparla')}><Undo2 />Togli</button></li>)}</ul></div>}</div>;
}
/** Un punto da sistemare, con la possibilità di dire che è già noto. */
function Punto({ t, s, fai }: { t: string } & Pick<P, 's' | 'fai'>) {
  const [apri, setA] = useState(false), [motivo, setM] = useState(''), noto = s.aiuto.noti.find((x: any) => x.punto === t);
  return <div className={`punto-controllo${noto ? ' noto' : ''}`}><Testo t={t} />{noto ? <p className="t piccolo"><Check /> Lo sai già{noto.motivo ? `: ${noto.motivo}` : ''}</p>
    : apri ? <div className="pila"><label>Perché va bene così, se vuoi<textarea rows={2} maxLength={500} value={motivo} onChange={e => setM(e.target.value)} /></label><CosaLegge t={motivo} /><div className="riga"><button type="button" className="btn" onClick={() => void fai(() => api('aiuto/noti', { punto: t, motivo }), 'Segnato: non te lo ripropongo finché resta uguale')}><Check />Segna</button><button type="button" className="btn vetro" onClick={() => setA(false)}>Annulla</button></div></div>
      : <button type="button" className="piano" aria-label={`Lo so già: ${titoloPunto(t)}`} onClick={() => setA(true)}><Check />Lo so già</button>}</div>;
}
/** Divide il risultato: ogni punto numerato di "Da sistemare" ha il suo pulsante. Se il testo ha un'altra forma si mostra intero. */
function Risultato({ t, s, fai }: { t: string } & Pick<P, 's' | 'fai'>) {
  const pezzi: { punto: boolean; r: string[] }[] = [{ punto: false, r: [] }]; let dentro = false;
  for (const r of t.split(/\r?\n/)) { const titolo = /^#{1,6}\s/.test(r); if (titolo) dentro = /da sistemare/i.test(r); if (dentro && /^\d+[.)]\s/.test(r)) pezzi.push({ punto: true, r: [] }); else if (titolo && pezzi.at(-1)!.punto) pezzi.push({ punto: false, r: [] }); pezzi.at(-1)!.r.push(r); }
  return <>{pezzi.map((x, i) => { const y = x.r.join('\n').trim(); return !y ? null : x.punto ? <Punto key={y} t={y} s={s} fai={fai} /> : <Testo key={i} t={y} />; })}</>;
}
const PARTI = [['conti', 'I tuoi conti', 'Rifaccio le somme e cerco cose mancanti…'], ['norme', 'Le regole fiscali', 'Cerco novità sui siti ufficiali…']] as const;
/** Vero se una parte del controllo sta girando. Lo dice il server, quindi vale anche dopo aver chiuso la finestra o ricaricato. */
export const staControllando = (s: any) => Object.values<any>(s.aiuto.parti).some(x => x.stato === 'in_corso');
/** Finché il controllo gira chiede al server a che punto è; quando una parte finisce ricarica i dati. */
export function useControllo(s: any, carica: () => Promise<void>, finito: (male: boolean) => void) {
  const gira = !!s && staControllando(s), foto = s ? JSON.stringify(s.aiuto.parti) : '', prima = useRef(false), f = useRef({ carica, finito }); f.current = { carica, finito };
  useEffect(() => { if (!gira) return; let via = false, t = 0; const giro = () => { t = window.setTimeout(async () => { try { if (JSON.stringify(await api('aiuto/controllo')) !== foto && !via) await f.current.carica(); } catch { /* rete assente: si riprova */ } if (!via) giro(); }, 3000); }; giro(); return () => { via = true; clearTimeout(t); }; }, [gira, foto]);
  useEffect(() => { if (prima.current && !gira && s) f.current.finito(Object.values<any>(s.aiuto.parti).some(x => x.stato === 'errore')); prima.current = gira; }, [gira]);
}
function Controllo({ s, fai, chiudi }: { s: any; fai: P['fai']; chiudi: () => void }) {
  const { controllo: fatto, parti } = s.aiuto, [parte, setParte] = useState(false), gira = parte || staControllando(s);
  const via = async () => { setParte(true); await fai(() => api('aiuto/controlla', {})); setParte(false); };
  const att = (k: string) => parti[k]?.stato === 'in_corso', err = (k: string) => parti[k]?.stato === 'errore' ? parti[k].errore : '';
  return <Dialogo titolo="Controlla tutto" chiudi={chiudi} largo><div className="chat"><p className="t">Claude rilegge i conti e cerca novità sui siti ufficiali. Non cambia nulla. Servono alcuni minuti: puoi chiudere, in Home vedi a che punto è.</p><div><button type="button" className="btn" disabled={gira} onClick={via}><Sparkles />{gira ? 'Controllo in corso' : fatto.conti || fatto.norme ? 'Controlla di nuovo' : 'Avvia il controllo'}</button></div>
    {PARTI.map(([k, n, t]) => (att(k) || err(k) || fatto[k]) && <section key={k} className="parte"><div className="testa"><h3>{n}</h3>{!att(k) && fatto[k] && <span className="t">{giorno(fatto[k].quando)}</span>}</div>{att(k) ? <Pensa t={t} /> : <>{err(k) && <p className="errore" role="alert">{err(k)}</p>}{fatto[k] && (k === 'conti' ? <Risultato t={fatto[k].testo} s={s} fai={fai} /> : <Testo t={fatto[k].testo} />)}</>}</section>)}
    <details><summary>Cose che Claude sa sempre</summary><Ricorda s={s} fai={fai} /></details>
    <p className="t piccolo">Può sbagliare. I nomi che conosco diventano sigle prima di uscire; la ricerca sulle regole non riceve nessun tuo dato.</p></div></Dialogo>;
}
