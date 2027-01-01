import { readFileSync } from 'node:fs';
export const radice = new URL('..', import.meta.url);
export const P = Object.fromEntries([2023, 2024, 2025, 2026, 2027].map(a => [a, JSON.parse(readFileSync(new URL(`parametri/${a}.json`, radice), 'utf8'))]));
export const profilo = { inizio_attivita: '2023-01-01', ateco_2007: '631100', regime: 'RF19', cassa: 'gestione_separata', altra_previdenza: false, nuova_attivita: true };
export const fatt = (id, data, euro, data_incasso = data, x = {}) => ({ id, tipo: 'fattura', data, cliente_piva: '00000000000', importo_cent: Math.round(euro * 100), data_incasso, elettronica: true, bollo_virtuale: true, storna: null, ...x });
export const nc = (id, data, euro, storna, data_incasso = null) => ({ ...fatt(id, data, euro, data_incasso), tipo: 'nota_credito', storna });
export const vers = (data, codice, anno_rif, debito, credito = 0) => ({ data, codice, anno_rif, debito_cent: Math.round(debito * 100), credito_cent: Math.round(credito * 100) });
export const prima = (anno, righi = {}, x = {}) => ({ anno, stato: 'DEFINITIVO', righi: { RX31_5: 0, RR8_2: 0, ...righi }, accontiSuccessivi: [], regime: { esce_anno_dopo: false }, ...x });
/** Conferma automatica: i casi di prova sono completi, salvo dove il test dice il contrario. */
export const conferma = fatture => Object.fromEntries([2022, 2023, 2024, 2025, 2026, 2027].map(a => { const n = t => fatture.filter(f => f.tipo === t && f.data?.startsWith?.(String(a))).length; return [a, { fatture: n('fattura'), note_credito: n('nota_credito') }]; }));
export const base = (anno, x = {}) => ({ conferme: conferma(x.fatture ?? []), anno, oggi: '2026-12-31', profilo, fatture: [], versamenti: [], precedente: anno > 2023 ? prima(anno - 1) : null, parametri: P[anno], parametriSuccessivi: P[anno + 1] ?? null, ...x });
export const codici = r => r.avvisi.map(a => a.codice);
export const avviso = (r, c) => r.avvisi.find(a => a.codice === c);
