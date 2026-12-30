import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';

type Invito = Event & { prompt(): Promise<unknown>; userChoice: Promise<{ outcome: string }> };
// L'evento arriva una volta sola, spesso prima che si apra la pagina Accesso: si conserva qui.
let invito: Invito | null = null; const avvisa = new Set<() => void>(), cambia = (x: Invito | null) => { invito = x; avvisa.forEach(f => f()); };
addEventListener('beforeinstallprompt', e => { e.preventDefault(); cambia(e as Invito); }); addEventListener('appinstalled', () => cambia(null));
export const installata = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
export const registraServiceWorker = () => { navigator.serviceWorker?.register('/sw.js', { updateViaCache: 'none' }).catch(() => { /* senza, tutto funziona lo stesso */ }); };

export function Installa() {
  const [, ridisegna] = useState(0); useEffect(() => { const f = () => ridisegna(n => n + 1); avvisa.add(f); return () => { avvisa.delete(f); }; }, []); if (installata()) return null;
  return <section className="blocco"><h2>Installa sul telefono</h2>{invito ? <><p className="t">La apri dalla schermata Home, come le altre app.</p><div><button type="button" className="btn" onClick={() => { const x = invito!; void x.prompt().then(() => x.userChoice).finally(() => cambia(null)); }}><Download />Installa</button></div></> : <ul className="note"><li><div><strong>iPhone</strong><p className="t">Apri questa pagina in Safari, tocca Condividi, poi “Aggiungi alla schermata Home”.</p></div></li><li><div><strong>Android</strong><p className="t">Apri questa pagina in Chrome, tocca il menu, poi “Installa app”.</p></div></li></ul>}<p className="t">Se il gestionale è dietro una VPN, tienila accesa sul telefono.</p></section>;
}
