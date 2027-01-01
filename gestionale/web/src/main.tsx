import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { browserSupportsWebAuthn, startAuthentication } from '@simplewebauthn/browser';
import { Ellipsis, BriefcaseBusiness, ChartColumn, CreditCard, CalendarDays, FileText, Fingerprint, FolderOpen, House, Settings, Sparkles, type LucideIcon } from 'lucide-react';
import '@fontsource-variable/onest/wght.css';
import './stile.css';
import { Lente, NonDentro, api, type Fai, type P } from './comuni.tsx';
import { Home } from './home.tsx';
import { Fatture } from './fatture.tsx';
import { Pagamenti } from './pagamenti.tsx';
import { Scadenze } from './scadenze.tsx';
import { Accesso, Documenti } from './documenti.tsx';
import { Cerca, Progetti } from './progetti.tsx';
import { Andamento } from './andamento.tsx';
import { Guida } from './guida.tsx';
import { Requisiti } from './requisiti.tsx';
import { Importa } from './importa.tsx';
import { Aiuto, useControllo, type Avvio } from './aiuto.tsx';
import { registraServiceWorker } from './installa.tsx';

function Entra({ ok }: { ok: () => void }) {
  const [e, setE] = useState(''), [att, setAtt] = useState(false);
  const prova = async (f: () => Promise<unknown>) => { setAtt(true); setE(''); try { await f(); ok(); } catch (x) { setE((x as Error).name === 'NotAllowedError' ? 'Accesso con passkey annullato.' : (x as Error).message); } finally { setAtt(false); } };
  const invia = (ev: FormEvent<HTMLFormElement>) => { ev.preventDefault(); const password = new FormData(ev.currentTarget).get('p'); void prova(() => api('entra', { password })); };
  return <main className="porta"><form className="blocco pila" onSubmit={invia}><h1>Ciao</h1>{browserSupportsWebAuthn() && <button type="button" className="btn" disabled={att} onClick={() => prova(async () => api('passkey/entra', await startAuthentication({ optionsJSON: await api('passkey/entra') })))}><Fingerprint />Entra con impronta o volto</button>}<label>Password<input name="p" type="password" autoComplete="current-password" required /></label>{e && <p className="errore" role="alert">{e}</p>}<button className="btn vetro" disabled={att}>Entra con password</button></form></main>;
}
const VISTE: Record<string, [string, (p: P) => ReactNode, LucideIcon]> = { home: ['Home', Home, House], progetti: ['Progetti', Progetti, BriefcaseBusiness], fatture: ['Fatture', Fatture, FileText], pagamenti: ['Pagamenti', Pagamenti, CreditCard], scadenze: ['Scadenze', Scadenze, CalendarDays], andamento: ['Andamento', Andamento, ChartColumn], documenti: ['Documenti', Documenti, FolderOpen], accesso: ['Impostazioni', Accesso, Settings] };
/** Pagine che si aprono da un pulsante e non stanno nel menu: nel menu resta accesa quella da cui dipendono. */
const DENTRO: Record<string, [string, (p: P) => ReactNode]> = { dichiarazione: ['scadenze', Guida], requisiti: ['home', Requisiti] };
/** Su telefono la barra tiene quattro pagine grandi: queste stanno dietro ai tre puntini. */
const ALTRE = ['pagamenti', 'andamento', 'documenti', 'accesso'];
const dalLink = () => { const n = location.hash.slice(1); const v = n.split('/')[0]!; return Object.hasOwn(VISTE, v) || Object.hasOwn(DENTRO, v) ? n : 'home'; };
function App() {
  const [s, setS] = useState<any>(null), [dentro, setD] = useState<boolean | null>(null), [msg, setMsg] = useState<{ t: string; male: boolean } | null>(null), [dove, setV] = useState(dalLink), [cerco, setCerco] = useState(false), v = dove.split('/')[0]!, [imp, setImp] = useState<{ file: File[]; nota?: string } | null>(null), [sopra, setSopra] = useState(false), [aiuto, setAiuto] = useState<Avvio | null>(null), timer = useRef(0);
  const dici = (t: string, male = false) => { clearTimeout(timer.current); setMsg({ t, male }); if (!male) timer.current = window.setTimeout(() => setMsg(null), 3500); };
  const guasto = (x: unknown) => { if (x instanceof NonDentro) { setS(null); setD(false); } else dici((x as Error).message, true); };
  const carica = useCallback(async () => { try { setS(await api('stato')); setD(true); } catch (x) { guasto(x); } }, []);
  useEffect(() => { void carica(); const h = () => { setV(dalLink()); scrollTo(0, 0); }; addEventListener('hashchange', h); return () => removeEventListener('hashchange', h); }, [carica]);
  useEffect(() => {
    if (!dentro) return; const file = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
    const su = (e: DragEvent) => { if (file(e)) { e.preventDefault(); setSopra(true); } }, via = (e: DragEvent) => { if (!e.relatedTarget) setSopra(false); }, giu = (e: DragEvent) => { if (!file(e)) return; e.preventDefault(); setSopra(false); setImp({ file: [...e.dataTransfer!.files] }); };
    addEventListener('dragover', su); addEventListener('dragleave', via); addEventListener('drop', giu); return () => { removeEventListener('dragover', su); removeEventListener('dragleave', via); removeEventListener('drop', giu); };
  }, [dentro]);
  useEffect(() => { if (!dentro) return; const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && (cerco || !document.querySelector('dialog[open]'))) { e.preventDefault(); setCerco(!cerco); } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [dentro, cerco]);
  useControllo(s, carica, male => dici(male ? 'Controllo finito, ma una parte non è riuscita.' : 'Controllo finito: apri “Vedi risultato” in Home.', male));
  const fai: Fai = async (f, fatto) => { try { await f(); await carica(); fatto ? dici(fatto) : setMsg(null); return true; } catch (x) { await carica(); guasto(x); return false; } };
  const avviso = <div className="avvisi" role="status" popover="manual" ref={e => { if (!e) return; try { e.hidePopover(); if (msg) e.showPopover(); } catch { /* browser senza popover: resta nel flusso */ } }}>{msg && <p className={msg.male ? 'male' : ''}>{msg.t}{msg.male && <button type="button" className="piano" onClick={() => setMsg(null)}>Chiudi</button>}</p>}</div>;
  if (dentro === false) return <Entra ok={carica} />; if (!s) return <><main className="porta"><p className="t">Apro l’archivio…</p></main>{avviso}</>;
  const Vista = DENTRO[v]?.[1] ?? VISTE[v]![1], voce = DENTRO[v]?.[0] ?? v, vai = (n: string) => { location.hash = n; }, p: P = { s, fai, vai, importa: nota => setImp({ file: [], nota }), arg: dove.slice(v.length + 1), cerca: () => setCerco(true), aiuta: s.aiuto.attivo ? setAiuto : undefined };
  return <><Lente di=".menu" /><nav className="menu" aria-label="Pagine">{Object.entries(VISTE).map(([k, [n, , Icona]]) => <button type="button" key={k} aria-current={k === voce ? 'page' : undefined} aria-label={n} title={n} className={`${k === 'accesso' ? 'solo' : ''} ${ALTRE.includes(k) ? 'extra' : ''}`} onClick={() => vai(k)}><Icona /><span>{n}</span></button>)}<button type="button" className="altro" popoverTarget="altre" aria-label="Altre pagine" aria-current={ALTRE.includes(v) ? 'true' : undefined}><Ellipsis /></button></nav>
    <div id="altre" popover="auto" role="navigation" aria-label="Altre pagine">{ALTRE.map(k => { const [n, , Icona] = VISTE[k]!; return <button type="button" key={k} popoverTarget="altre" popoverTargetAction="hide" aria-current={k === v ? 'page' : undefined} onClick={() => vai(k)}><Icona />{n}</button>; })}</div><main key={dove.split('/').slice(0, dove.startsWith('fatture/progetto/') ? 3 : 2).join('/')}><Vista {...p} /></main>
    {p.aiuta && <button type="button" className="btn chiedi" aria-label="Chiedi a Claude" onClick={() => setAiuto({})}><Sparkles /><span>Chiedi</span></button>}{aiuto && <Aiuto {...p} avvio={aiuto} chiudi={() => setAiuto(null)} />}
    {cerco && <Cerca s={s} vai={vai} chiudi={() => setCerco(false)} />}{imp && <Importa key={String(imp.nota) + imp.file.length} iniziali={imp.file} nota={imp.nota} fai={fai} chiudi={() => setImp(null)} />}{sopra && <div className="calamita"><p>Lascia qui il file</p></div>}{avviso}</>;
}
createRoot(document.getElementById('radice')!).render(<App />); registraServiceWorker();
