import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Check, Mail, Pencil, Plus, Send, Trash2 } from 'lucide-react';
import { Dialogo, api, euro, giorno, type P } from './comuni.tsx';

const aSpazi = (t: string) => t.replace(/(.{4})(?=.)/g, '$1 ');
export const nomeConto = (c: any) => `Finisce con ${c.iban.slice(-4)}${c.banca ? ', ' + c.banca : ''}`;

export function ModuloConto({ fai, x, primo, chiudi }: Pick<P, 'fai'> & { x: any; primo: boolean; chiudi: (id?: number) => void }) {
  const salva = (ev: FormEvent<HTMLFormElement>) => { ev.preventDefault(); ev.stopPropagation(); const d = Object.fromEntries(new FormData(ev.currentTarget)); let id = 0; void fai(async () => { id = (await api('conti', { ...d, id: x.id, predefinito: primo || !!d.predefinito })).id; }, 'Conto salvato').then(ok => { if (ok) chiudi(id); }); };
  const elimina = () => { if (confirm('Elimino questo conto? Le fatture già create non cambiano.')) void fai(() => api('conti/elimina', { id: x.id }), 'Conto eliminato').then(ok => { if (ok) chiudi(); }); };
  return createPortal(<Dialogo titolo={x.id ? 'Modifica conto' : 'Nuovo conto'} chiudi={() => chiudi()}><form className="pila" onSubmit={salva}><label>Intestato a<input name="intestatario" defaultValue={x.intestatario} maxLength={100} required data-primo /></label><label>IBAN<input name="iban" defaultValue={x.iban ? aSpazi(x.iban) : ''} maxLength={50} autoComplete="off" autoCapitalize="characters" spellCheck={false} required /></label>
    <div className="coppia"><label>Banca, se vuoi<input name="banca" defaultValue={x.banca ?? ''} maxLength={100} /></label><label>BIC, se vuoi<input name="bic" defaultValue={x.bic ?? ''} maxLength={20} autoCapitalize="characters" /></label></div><label>Link PayPal, se vuoi<input name="paypal" type="url" defaultValue={x.paypal ?? ''} placeholder="https://paypal.me/" maxLength={300} /></label><label>Altro modo, se vuoi<input name="altro" defaultValue={x.altro ?? ''} maxLength={300} /></label>
    {!primo && !x.predefinito && <label className="spunta"><input type="checkbox" name="predefinito" value="1" />Usa questo per le nuove fatture</label>}<div className="riga"><button className="btn"><Check />Salva</button>{x.id && <button type="button" className="piano" onClick={elimina}><Trash2 />Elimina</button>}</div></form></Dialogo>, document.body);
}
/** Scelta del conto nella nuova fattura, con la possibilità di aggiungerne uno. */
export function CampoConto({ s, fai, iniziale }: Pick<P, 's' | 'fai'> & { iniziale: number | undefined }) {
  const [v, setV] = useState(String(iniziale ?? s.conti[0]?.id ?? '')), [nuovo, setN] = useState(false);
  return <div className="con-nuovo">{s.conti.length ? <label>Conto per il pagamento<select name="conto" value={v} onChange={e => setV(e.target.value)}>{s.conti.map((c: any) => <option key={c.id} value={c.id}>{nomeConto(c)}</option>)}</select></label> : <p className="attento">Senza IBAN il cliente non sa dove pagarti.</p>}<button type="button" className="piano" onClick={() => setN(true)}><Plus />Nuovo conto</button>{nuovo && <ModuloConto fai={fai} x={{}} primo={!s.conti.length} chiudi={id => { setN(false); if (id) setV(String(id)); }} />}</div>;
}
export function Conti({ s, fai }: Pick<P, 's' | 'fai'>) {
  const [x, setX] = useState<any>(null);
  return <section className="blocco"><div className="testa"><h2>Come farti pagare</h2><button type="button" className="piano" onClick={() => setX({})}><Plus />Aggiungi un conto</button></div><p className="t">L’IBAN va nella fattura. PayPal e altri modi solo nella copia per il cliente. Le fatture già create non cambiano.</p>
    {s.conti.length > 0 && <ul className="note">{s.conti.map((c: any) => <li key={c.id}><div><strong className="iban">{aSpazi(c.iban)}</strong><p className="t">{[c.intestatario, c.banca, c.paypal && 'PayPal', c.altro].filter(Boolean).join(', ')}{s.conti.length > 1 && c.predefinito ? '. Usato per le nuove fatture' : ''}</p></div><button type="button" className="piano" onClick={() => setX(c)}><Pencil />Modifica</button></li>)}</ul>}{x && <ModuloConto fai={fai} x={x} primo={!s.conti.length} chiudi={() => setX(null)} />}</section>;
}

type Testo = { a: string; testo: string; oggetto: string; frase: string };
/** Destinatario e testo della copia, proposti dal server e sempre modificabili. */
export function useCopia(id: string) {
  const [x, setX] = useState<Testo | null>(null), [e, setE] = useState(''); useEffect(() => { let vivo = true; api(`fatture/copia?id=${encodeURIComponent(id)}`).then(r => { if (vivo) setX(r); }, y => { if (vivo) setE((y as Error).message); }); return () => { vivo = false; }; }, [id]); return { x, setX, e };
}
export function CampiCopia({ c }: { c: ReturnType<typeof useCopia> }) {
  const { x, setX, e } = c; if (e) return <p className="errore" role="alert">{e}</p>; if (!x) return <p className="t">Preparo la copia…</p>;
  return <><label>Email del cliente<input type="email" value={x.a} onChange={y => setX({ ...x, a: y.target.value })} placeholder="nome@example.org" maxLength={254} required /></label><label>Testo<textarea rows={7} value={x.testo} onChange={y => setX({ ...x, testo: y.target.value })} maxLength={5000} required /></label><p className="t piccolo">Oggetto: {x.oggetto}. Allego il PDF. Arriva dalla tua PEC: il cliente vede una busta con il messaggio dentro.</p></>;
}
export const ultimaCopia = (s: any, id: string) => s.copie.find((x: any) => x.fattura_id === id);
export function StatoCopia({ s, id }: { s: any; id: string }) {
  const x = ultimaCopia(s, id); if (!x) return null; const a = x.destinatario, il = giorno(new Date(x.creato_il).toLocaleDateString('sv', { timeZone: 'Europe/Rome' }));
  const t: Record<string, string> = { in_attesa: `La copia per ${a} parte quando l’Agenzia accetta la fattura.`, in_corso: `Sto mandando la copia a ${a}.`, spedita: `Copia inviata a ${a}. Aspetto la conferma della PEC.`, accettata: `Copia spedita al cliente, ${a}, il ${il}.`, consegnata: `Copia consegnata a ${a} il ${il}.`, incerta: `Collegamento caduto: non so se la copia per ${a} è partita.`, errore: `La copia per ${a} non è arrivata. Controlla l’indirizzo e rimandala.` };
  return <p className={['errore', 'incerta'].includes(x.stato) ? 'attento' : 't'} role="status">{t[x.stato]}</p>;
}
export function MandaCopia({ s, fai, id, cliente, importo, chiudi }: Pick<P, 's' | 'fai'> & { id: string; cliente: string; importo: number; chiudi: () => void }) {
  const c = useCopia(id), u = ultimaCopia(s, id), gia = u && u.stato !== 'errore';
  return <Dialogo titolo="Mando la copia al cliente?" chiudi={chiudi}><form className="pila" onSubmit={ev => { ev.preventDefault(); const x = c.x!; chiudi(); void fai(() => api('fatture/copia', { id, a: x.a, testo: x.testo, ripeti: !!gia }), 'Copia inviata'); }}><p>{id.includes('/NC') ? 'Nota di credito' : 'Fattura'} {id.split('/').reverse().join('/')} per {cliente}, <strong className="num">{euro(importo)}</strong>. Parte subito.</p>{gia && <p className="attento">{u.stato === 'incerta' ? 'Forse una copia è già partita: così rischi di mandarne due.' : 'L’hai già mandata: così il cliente ne riceve un’altra.'}</p>}<CampiCopia c={c} /><div className="riga"><button className="btn" disabled={!c.x}><Send />{gia ? 'Manda di nuovo' : 'Manda adesso'}</button><button type="button" className="btn vetro" onClick={chiudi}>Annulla</button></div></form></Dialogo>;
}
/** Conferma dell'invio all'Agenzia, con la copia facoltativa per il cliente. */
export function ConfermaInvio({ s, fai, x, riepilogo, chiudi }: Pick<P, 's' | 'fai'> & { x: any; riepilogo: ReactNode; chiudi: () => void }) {
  const [si, setSi] = useState<boolean>(s.copia_cliente), c = useCopia(x.id);
  return <Dialogo titolo={`Invio la ${x.tipo === 'fattura' ? 'fattura' : 'nota di credito'} ${x.id.split('/')[1]}?`} chiudi={chiudi}><form className="pila" onSubmit={ev => { ev.preventDefault(); const k = si && c.x ? { a: c.x.a, testo: c.x.testo } : undefined; chiudi(); void fai(() => api('fatture/invia', { id: x.id, copia: k }), x.tipo === 'fattura' ? 'Fattura inviata all’Agenzia' : 'Nota di credito inviata all’Agenzia'); }}>{riepilogo}
    <label className="spunta"><input type="checkbox" checked={si} onChange={e => setSi(e.target.checked)} />Manda anche la copia al cliente</label>{si && <><p className="t">Parte da sola solo quando l’Agenzia accetta l’originale. Se lo scarta, non parte nulla.</p><CampiCopia c={c} />{c.x && <p className="t piccolo">Se l’Agenzia non riesce a consegnarlo aggiungo: “{c.x.frase}”</p>}</>}
    <div className="riga"><button className="btn" disabled={si && !c.x}><Send />Invia adesso</button><button type="button" className="btn vetro" onClick={chiudi}>Annulla</button></div></form></Dialogo>;
}
export const BottoneCopia = ({ apri }: { apri: () => void }) => <button type="button" className="btn vetro" onClick={apri}><Mail />Manda al cliente</button>;
export const linkCopia = (id: string) => `/api/fatture/copia.pdf?id=${encodeURIComponent(id)}`;
