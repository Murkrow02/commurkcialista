/** Regole condivise tra server e pagine: niente dipendenze, solo testo. */
export const ICONE = ['cartella', 'valigetta', 'casa', 'palazzo', 'negozio', 'magazzino', 'fabbrica', 'pizza', 'ristorante', 'frutta', 'olio', 'letto', 'auto', 'camion', 'nave', 'cambio', 'monete', 'carta', 'carrello', 'pacco', 'bilancia', 'salute', 'cuore', 'grafico', 'calendario', 'persone', 'telefono', 'mondo', 'codice', 'server', 'robot', 'musica'] as const;
export const COLORI = ['verde', 'azzurro', 'blu', 'viola', 'rosa', 'rosso', 'arancio', 'grigio'] as const;

export const linkValido = (t: string) => /^https?:\/\//i.test(t) && URL.canParse(t);
/** Servizi con indirizzi `proprietario/repository` e issue in `/issues`. Tutti gli altri seguono lo schema di GitLab: sottogruppi e `/-/issues`. */
const semplice = (u: URL) => /(^|\.)(github|codeberg|gitea|forgejo|bitbucket)\./i.test(u.hostname);
/** Base di un repository da qualunque suo indirizzo: pagina, issue, singola issue, ".git", sottogruppi, domini propri. Null se non è un repository. */
export function baseRepo(url: string): string | null {
  if (!linkValido(url)) return null; const u = new URL(url), pulito = u.pathname.replace(/\/{2,}/g, '/'), pezzi = pulito.split('/-/')[0]!.split('/').filter(Boolean);
  if (semplice(u)) pezzi.splice(2);
  if (!pulito.includes('/-/')) { const i = pezzi.findIndex((p, k) => k > 1 && /^(issues|work_items)$/.test(p) && (k === pezzi.length - 1 || (k === pezzi.length - 2 && /^\d+$/.test(pezzi[k + 1]!)))); if (i > 0) pezzi.splice(i); } // indirizzi vecchi, senza "/-/"
  if (pezzi.length) pezzi.push(pezzi.pop()!.replace(/\.git$/i, '')); return pezzi.length < 2 || /^(groups|orgs)$/.test(pezzi[0]!) || pezzi.includes('') ? null : `${u.origin}/${pezzi.join('/')}`;
}
export const nomeRepo = (base: string) => decodeURIComponent(base.split('/').at(-1)!);
/** Repository e numero, se l'indirizzo è quello di una singola issue. */
export function unaIssue(url: string): { base: string; numero: number } | null { const base = baseRepo(url), n = base && /\/(?:issues|work_items)\/(\d{1,9})\/?$/.exec(new URL(url).pathname); return n ? { base, numero: +n[1]! } : null; }
export const stessaBase = (a: string, b: string) => a.toLowerCase() === b.toLowerCase(); // maiuscole e minuscole sono uguali per tutti questi servizi
export const pagineIssue = (base: string) => `${base}${semplice(new URL(base)) ? '' : '/-'}/issues`;
