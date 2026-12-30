import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Bold, Heading, Italic, Link, List, ListChecks, ListOrdered, Strikethrough, Table, type LucideIcon } from 'lucide-react';
import { Scelta } from './comuni.tsx';
import type { Comando } from './editor.ts';

const PEZZI = /(`[^`]+`|\[(?:[^\[\]]|\[[^\]]*\])+\]\(https?:\/\/[^\s)]+\)|https?:\/\/[^\s<>)|\]]+|\*\*(?=\S)(?:.+?)\*\*|~~(?=\S).+?~~|(?<![\w*])\*(?=[^\s*])[^*]*[^\s*]\*(?![\w*])|(?<![\w_])_(?=[^\s_])[^_]*[^\s_]_(?!\w))/g;
function frase(s: string): ReactNode[] {
  return s.split(PEZZI).map((x, i) => {
    if (!(i % 2)) return x; const l = /^\[(.+)\]\((https?:[^)]+)\)$/.exec(x);
    if (l) return <a key={i} href={l[2]} target="_blank" rel="noreferrer">{l[1]!.replace(/[*`]/g, '')}</a>; if (/^https?:/.test(x)) return <a key={i} href={x} target="_blank" rel="noreferrer">{x}</a>;
    return x[0] === '`' ? <code key={i}>{x.slice(1, -1)}</code> : x.startsWith('**') ? <strong key={i}>{frase(x.slice(2, -2))}</strong> : x.startsWith('~~') ? <s key={i}>{frase(x.slice(2, -2))}</s> : <em key={i}>{frase(x.slice(1, -1))}</em>;
  });
}
/** Mostra il Markdown delle note e dei preventivi. Crea solo elementi React, mai HTML preso dal testo. */
export function Testo({ t }: { t: string }) {
  const righe = t.split(/\r?\n/), fuori: ReactNode[] = [];
  for (let i = 0; i < righe.length; i++) {
    const r = righe[i]!, titolo = /^(#{1,6})\s+(.+?)\s*#*$/.exec(r), punto = /^(\s*)([-*+]|\d+[.)])\s+(?:\[([ xX])\]\s+)?(.+)/.exec(r);
    if (/^\s*```/.test(r)) { const c: string[] = []; for (i++; i < righe.length && !/^\s*```/.test(righe[i]!); i++) c.push(righe[i]!); fuori.push(<pre key={i}>{c.join('\n')}</pre>); }
    else if (/^\s*\|/.test(r)) { const tab: string[][] = []; for (; i < righe.length && /^\s*\|/.test(righe[i]!); i++) if (!/^[\s|:-]+$/.test(righe[i]!) || !righe[i]!.includes('-')) tab.push(righe[i]!.trim().replace(/^\||\|$/g, '').split('|')); i--; if (!tab.length) continue; fuori.push(<div className="scorri" key={i}><table><thead><tr>{tab[0]!.map((c, k) => <th key={k}>{frase(c.trim())}</th>)}</tr></thead><tbody>{tab.slice(1).map((x, k) => <tr key={k}>{x.map((c, j) => <td key={j}>{frase(c.trim())}</td>)}</tr>)}</tbody></table></div>); }
    else if (/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(r)) fuori.push(<hr key={i} />);
    else if (titolo) fuori.push(<p className={`capitolo l${Math.min(3, titolo[1]!.length)}`} role="heading" aria-level={Math.min(6, titolo[1]!.length + 2)} key={i}>{frase(titolo[2]!)}</p>);
    else if (punto) { const n = /\d/.test(punto[2]!), casella = punto[3]; fuori.push(<p className={`punto-elenco ${casella ? 'casella' : n ? 'numero-elenco' : ''}`} key={i} style={{ marginLeft: Math.min(5, punto[1]!.replace(/\t/g, '  ').length / 2) * 18 }}>{casella ? <span className={casella === ' ' ? '' : 'si'} role="img" aria-label={casella === ' ' ? 'Da fare' : 'Fatto'} /> : n && <span className="num">{punto[2]}</span>}{frase(punto[4]!)}</p>); }
    else if (/^\s*>/.test(r)) { const c: string[] = []; for (; i < righe.length && /^\s*>/.test(righe[i]!); i++) c.push(righe[i]!.replace(/^\s*>\s?/, '')); i--; fuori.push(<blockquote key={i}>{c.map((x, k) => <p key={k}>{frase(x)}</p>)}</blockquote>); }
    else if (r.trim()) fuori.push(<p key={i}>{frase(r)}</p>);
  }
  return <div className="testo-note">{fuori}</div>;
}

const TASTI: [Comando, string, LucideIcon][] = [['titolo', 'Titolo', Heading], ['grassetto', 'Grassetto', Bold], ['corsivo', 'Corsivo', Italic], ['barrato', 'Barrato', Strikethrough], ['punti', 'Elenco puntato', List], ['numeri', 'Elenco numerato', ListOrdered], ['caselle', 'Cose da fare', ListChecks], ['link', 'Link', Link], ['tabella', 'Tabella', Table]];
/** Editor Markdown con pulsanti e anteprima. Finché il pacchetto non è arrivato, o se non arriva, resta un campo di testo che funziona lo stesso. */
export function EditorMarkdown({ nome, valore, cambia }: { nome: string; valore: string; cambia: (t: string) => void }) {
  const [vista, setVista] = useState<'scrivi' | 'anteprima'>('scrivi'), [pronto, setPronto] = useState(false), dove = useRef<HTMLDivElement>(null), ed = useRef<{ m: typeof import('./editor.ts'); v: ReturnType<typeof import('./editor.ts')['crea']> } | null>(null), ora = useRef({ valore, cambia }); ora.current = { valore, cambia };
  useEffect(() => { let via = false; import('./editor.ts').then(m => { if (via || !dove.current) return; ed.current = { m, v: m.crea(dove.current, ora.current.valore, t => ora.current.cambia(t)) }; setPronto(true); }).catch(() => {}); return () => { via = true; ed.current?.v.destroy(); ed.current = null; }; }, []);
  const premi = (c: Comando) => { const e = ed.current; if (e) { e.m.comandi[c](e.v); e.v.focus(); } };
  return <div className="editor" role="group" aria-label={nome}><div className="testa"><span>{nome}</span><Scelta nome="Vista" valori={[['scrivi', 'Scrivi'], ['anteprima', 'Anteprima']] as const} valore={vista} cambia={setVista} /></div>
    <div className="foglio-md" hidden={vista !== 'scrivi'}>{pronto && <div className="tasti-md" role="toolbar" aria-label="Formattazione">{TASTI.map(([c, n, D]) => <button type="button" key={c} aria-label={n} title={n} onMouseDown={e => e.preventDefault()} onClick={() => premi(c)}><D /></button>)}</div>}<div ref={dove} />{!pronto && <textarea aria-label={nome} rows={8} maxLength={50000} value={valore} onChange={e => cambia(e.target.value)} />}</div>
    {vista === 'anteprima' && <div className="foglio-md letto">{valore.trim() ? <Testo t={valore} /> : <p className="t">Niente da mostrare.</p>}</div>}</div>;
}
