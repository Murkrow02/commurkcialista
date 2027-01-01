import { useEffect, useRef, type ReactNode } from 'react';
import type { Avvio } from './aiuto.tsx';

export const euro = (c: number | null | undefined, corto = false) => c == null ? '' : (c / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always', ...(corto && c % 100 === 0 ? { maximumFractionDigits: 0 } : {}) });
export const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
export const giorno = (d: string, anno = true) => `${+d.slice(8, 10)} ${MESI[+d.slice(5, 7) - 1]!.slice(0, 3)}${anno ? ` ${d.slice(0, 4)}` : ''}`;
export const giornoLungo = (d: string) => `${+d.slice(8, 10) === 1 ? '1°' : +d.slice(8, 10)} ${MESI[+d.slice(5, 7) - 1]}`;
export const giorniTra = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
export const traQuanto = (oggi: string, d: string) => { const n = giorniTra(oggi, d); return n === 0 ? 'oggi' : n === 1 ? 'domani' : n > 1 ? `tra ${n} giorni` : n === -1 ? 'ieri' : `${-n} giorni fa`; };
/** "1.234,5" in centesimi, senza virgola mobile. */
export const inCentesimi = (s: string) => { const m = /^(\d{1,9})(?:,(\d{1,2}))?$/.exec(s.trim().replace(/\.(?=\d{3}(\D|$))/g, '')); return m ? +m[1]! * 100 + +(m[2] ?? '').padEnd(2, '0') : null; };
export const NOMI: Record<string, string> = { cu: 'Certificazione unica', dichiarazione: 'Dichiarazione', f24_quietanza: 'F24 pagato', f24_predisposto: 'F24 da pagare', bollo: 'Bollo', inps_estratto: 'Estratto INPS', fattura_pdf: 'Fattura PDF', fattura_xml: 'Fattura XML', fatture_emesse_csv: 'Fatture emesse', fatture_ricevute_csv: 'Fatture ricevute', ricevuta_sdi: 'Ricevuta Agenzia', anagrafica: 'Anagrafica', altro: 'Altro' };

export class NonDentro extends Error {}
export async function api(u: string, corpo?: unknown): Promise<any> {
  const r = await fetch('/api/' + u, corpo === undefined ? {} : { method: 'POST', body: corpo instanceof FormData ? corpo : JSON.stringify(corpo) }).catch(() => { throw new Error('Il gestionale non risponde. Controlla la connessione, e la VPN se la usi.'); });
  const j = await r.json().catch(() => ({ errore: 'Il server non risponde correttamente.' })); if (r.status === 401 && !/entra$/.test(u)) throw new NonDentro(); if (!r.ok) throw new Error(j.errore); return j;
}
export type Fai = (f: () => Promise<unknown>, fatto?: string) => Promise<boolean>;
export type P = { s: any; fai: Fai; vai: (v: string) => void; importa: (nota?: string) => void; /** Quello che segue il nome della pagina nell'indirizzo. */ arg: string; cerca: () => void; /** Apre Claude; assente se gli agenti non sono collegati. */ aiuta?: (a: Avvio) => void };

/** Una fattura è incassata se ha la data, oppure se il titolare ha confermato gli incassi di tutto l'anno. */
export const incassoAnno = (s: any, anno: string) => s.conferme[anno]?.incasso_entro_giorni != null;
export const incassataIl = (s: any, f: any): string | null => f.data_incasso ?? (incassoAnno(s, f.data.slice(0, 4)) ? f.data : null);
/** Quanto resta di una fattura dopo le note di credito emesse. Con `bozze` toglie anche quelle non ancora inviate. */
export const resta = (s: any, f: any, bozze = false): number => s.fatture.filter((x: any) => x.storna === f.id && (bozze || x.stato === 'emessa')).reduce((t: number, x: any) => t - x.importo_cent, f.importo_cent);
/** Movimenti di cassa con le stesse regole del motore: la nota di credito vale dalla più tarda tra la sua data e l'incasso della fattura stornata. */
export const cassa = (s: any): { f: any; data: string; cent: number }[] => s.fatture.filter((f: any) => f.stato === 'emessa').flatMap((f: any) => {
  const o = f.tipo === 'nota_credito' ? s.fatture.find((x: any) => x.id === f.storna) : f, d = o && incassataIl(s, o); if (!d) return [];
  return f === o ? [{ f, data: d, cent: f.importo_cent }] : [{ f, data: f.data_incasso ?? (f.data > d ? f.data : d), cent: -f.importo_cent }];
});

export function Dialogo({ titolo, chiudi, children, largo }: { titolo: string; chiudi: () => void; children: ReactNode; largo?: boolean }) {
  const r = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = r.current!; d.showModal(); d.querySelector<HTMLElement>('[data-primo]')?.focus(); return () => d.close(); }, []);
  return <dialog ref={r} className={largo ? 'largo' : ''} aria-label={titolo} onCancel={e => { if (e.target !== r.current) return; e.preventDefault(); chiudi(); }} onMouseDown={e => { if (e.target === r.current) chiudi(); }}><div className="foglio"><div className="testa"><h2>{titolo}</h2><button type="button" className="tondo" aria-label="Chiudi" onClick={chiudi}><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8" /></svg></button></div>{children}</div></dialog>;
}
export const Tab = ({ testa, children, nome }: { testa: [string, string?][]; children: ReactNode; nome: string }) => <div className="scorri"><table aria-label={nome}><thead><tr>{testa.map(([t, c]) => <th key={t} className={c}>{t}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
export function Scelta<T extends string>({ nome, valori, valore, cambia }: { nome: string; valori: readonly (readonly [T, string])[]; valore: T; cambia: (v: T) => void }) {
  return <div className="scelta" role="group" aria-label={nome}>{valori.map(([v, t]) => <button type="button" key={v} aria-pressed={v === valore} onClick={() => cambia(v)}>{t}</button>)}</div>;
}

/**
 * Bordo che piega la luce, come una lente. Solo nei browser Chromium: gli altri non sanno usare un filtro SVG
 * dietro un elemento e tengono il vetro sfocato definito nel foglio di stile.
 */
export function Lente({ di }: { di: string }) {
  const r = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const e = document.querySelector<HTMLElement>(di), svg = r.current; if (!e || !svg || !('userAgentData' in navigator)) return;
    const disegna = () => {
      const w = Math.round(e.offsetWidth), h = Math.round(e.offsetHeight), k = Math.min(h / 2, 34), b = 9; if (!w || !h) return;
      const mappa = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><linearGradient id="x"><stop stop-color="#000"/><stop offset="1" stop-color="#f00"/></linearGradient><linearGradient id="y" x2="0" y2="1"><stop stop-color="#000"/><stop offset="1" stop-color="#00f"/></linearGradient></defs><rect width="${w}" height="${h}" fill="#000"/><rect width="${w}" height="${h}" rx="${k}" fill="url(#x)"/><rect width="${w}" height="${h}" rx="${k}" fill="url(#y)" style="mix-blend-mode:difference"/><rect x="${b}" y="${b}" width="${w - 2 * b}" height="${h - 2 * b}" rx="${k - b}" fill="rgb(128 128 128 / .96)" style="filter:blur(7px)"/></svg>`;
      const i = svg.querySelector('feImage')!; i.setAttribute('href', 'data:image/svg+xml,' + encodeURIComponent(mappa)); i.setAttribute('width', String(w)); i.setAttribute('height', String(h));
      e.style.setProperty('backdrop-filter', 'url(#lente) blur(5px) saturate(1.7)');
    };
    const o = new ResizeObserver(disegna); o.observe(e); return () => o.disconnect();
  }, [di]);
  return <svg ref={r} width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true"><filter id="lente" colorInterpolationFilters="sRGB" x="0" y="0" width="100%" height="100%"><feImage x="0" y="0" result="m" preserveAspectRatio="none" /><feDisplacementMap in="SourceGraphic" in2="m" scale="-48" xChannelSelector="R" yChannelSelector="B" /></filter></svg>;
}
