import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
/** Scrive sw.js con l'elenco dei file di questa versione: elenco diverso, cache nuova, e la vecchia si elimina. */
const serviceWorker = (): Plugin => ({ name: 'service-worker', apply: 'build', generateBundle(_, b) {
  const file = Object.keys(b).filter(f => /^assets\/.*\.(js|css)$|^assets\/onest-latin-wght.*\.woff2$/.test(f)).map(f => '/' + f).sort(), testo = readFileSync('web/sw.js', 'utf8'), versione = createHash('sha256').update(testo + file + readFileSync('web/public/non-raggiungibile.html')).digest('hex').slice(0, 12);
  this.emitFile({ type: 'asset', fileName: 'sw.js', source: testo.replace('__FILE__', JSON.stringify(file)).replace('__VERSIONE__', versione) });
} });
// assetsInlineLimit 0: i caratteri restano file, la politica di sicurezza non ammette quelli incorporati.
export default defineConfig({ root: 'web', plugins: [react(), serviceWorker()], build: { outDir: 'dist', emptyOutDir: true, assetsInlineLimit: 0 } });
