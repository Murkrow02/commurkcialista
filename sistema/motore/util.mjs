// Aritmetica intera e date. Nessun accesso a orologio, file o rete.

/** n / d arrotondato all'intero, mezzo per eccesso (n può essere negativo: simmetrico). */
export function dividi(n, d) {
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d) || d <= 0) throw new Error(`Operazione non sicura: ${n}/${d}`);
  const s = n < 0 ? -1 : 1, a = Math.abs(n), r = a % d;
  const q = (a - r) / d + (2 * r >= d ? 1 : 0);
  return q === 0 ? 0 : s * q;
}
export const centInEuro = c => dividi(c, 100);
export const percento = (n, bp) => dividi(n * bp, 10000);
export const somma = (a, f = x => x) => a.reduce((t, x) => t + f(x), 0);
export const euro = c => {
  const a = Math.abs(c), i = String(Math.floor(a / 100)).replace(/\B(?=(\d{3})+$)/g, '.');
  return `${c < 0 ? '-' : ''}${i},${String(a % 100).padStart(2, '0')} €`;
};

const G = 86400000;
export function dataValida(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8));
  return iso(t) === s;
}
const iso = t => new Date(t).toISOString().slice(0, 10);
const ms = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8));
export const annoDi = s => +s.slice(0, 4);
export const piuGiorni = (s, n) => iso(ms(s) + n * G);
export const giorniTra = (a, b) => Math.round((ms(b) - ms(a)) / G);
const max = (a, b) => (a > b ? a : b);
export { max as ultimaData };

/** Pasqua gregoriana (algoritmo di Meeus/Jones/Butcher). */
export function pasqua(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = b >> 2, e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = c >> 2, k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return `${y}-${String(Math.floor(n / 31)).padStart(2, '0')}-${String((n % 31) + 1).padStart(2, '0')}`;
}

/** Sposta la scadenza: sospensione di agosto (solo se fiscale), poi primo giorno feriale. */
export function spostaScadenza(s, calendario, { agosto = true } = {}) {
  const [da, a] = calendario.sospensione_agosto.valore, md = s.slice(5);
  if (agosto && md >= da && md <= a) s = `${s.slice(0, 4)}-${a}`;
  const festivo = x => {
    const w = new Date(ms(x)).getUTCDay();
    return w === 0 || w === 6 || calendario.feste_fisse.valore.includes(x.slice(5))
      || (calendario.lunedi_di_pasqua.valore && x === piuGiorni(pasqua(annoDi(x)), 1));
  };
  while (festivo(s)) s = piuGiorni(s, 1);
  return s;
}
